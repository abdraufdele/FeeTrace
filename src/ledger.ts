import {
  Contract,
  Networks,
  StrKey,
  hash,
  rpc,
  scValToNative as decode,
  xdr as X,
} from '@stellar/stellar-sdk'
import proof from '../evidence/testnet.json' with { type: 'json' }

const { wasm } = proof
export type Storage = Record<string, unknown>
export type Instance = { id: string; hash: string; data: Storage }
export type Stamp = { ledger: number; time: number }
export function guard(ok: unknown, message = 'Inconsistent vault evidence'): asserts ok {
  if (!ok) throw Error(message)
}
export class StaleEvidence extends Error {}

export function requireFresh(stamp: Stamp) {
  if (!fresh(stamp)) throw new StaleEvidence('Ledger outside freshness window')
}

export function fresh(s: Stamp, now = Date.now() / 1000) {
  return (
    Number.isSafeInteger(s.ledger) &&
    s.ledger > 0 &&
    Number.isSafeInteger(s.time) &&
    now >= s.time - 3 &&
    now - s.time < 30
  )
}

export function contract(v: unknown): asserts v is string {
  guard(typeof v === 'string' && StrKey.isValidContract(v))
}

type Batch = rpc.Api.GetLedgerEntriesResponse

// Match the outer key AND the identity in the entry. RPC may reorder results.
function entry(batch: Batch, key: X.LedgerKey) {
  const matches = batch.entries.filter((e) => e.key.toXdr('hex') === key.toXdr('hex'))
  guard(matches.length === 1)
  const { lastModifiedLedgerSeq: modified, liveUntilLedgerSeq: ttl, val } = matches[0]
  guard(
    Number.isSafeInteger(batch.latestLedger) &&
      batch.latestLedger > 0 &&
      modified &&
      Number.isSafeInteger(modified) &&
      modified > 0 &&
      modified <= batch.latestLedger &&
      ttl &&
      Number.isSafeInteger(ttl) &&
      ttl > batch.latestLedger,
  )
  return val
}

const addresses = new Set([
  'Manager',
  'EmergencyManager',
  'RebalanceManager',
  'VaultFeeReceiver',
  'DeFindexProtocolFeeReceiver',
  'SoroswapRouter',
  'UnderlyingAsset',
  'address',
  'operator',
  'vault',
])
const u32 = new Set([
  'VaultFee',
  'DeFindexProtocolFeeRate',
  'TotalAssets',
  'Apr',
  'decimal',
  'cap',
  'rate',
  'old',
  'new',
])

// Reject type aliases that would decode to the same JS strings or numbers.
function field(name: string, value: X.ScVal): unknown {
  if (addresses.has(name)) guard(value.type === 'scvAddress')
  if (u32.has(name)) guard(value.type === 'scvU32')
  if (['delay', 'last_id', 'id', 'scheduled', 'earliest'].includes(name))
    guard(value.type === 'scvU64')
  if (['Upgradable', 'bound', 'paused'].includes(name)) guard(value.type === 'scvBool')
  if (['policy', 'AssetStrategySet,0', 'METADATA', 'strategy', 'proposal'].includes(name)) {
    guard(value.type === 'scvMap' && value.value)
    const fields: Storage = Object.create(null)
    for (const item of value.value) {
      guard(item.key.type === 'scvSymbol')
      const key = String(decode(item.key))
      guard(!(key in fields))
      fields[key] = field(key, item.val)
    }
    return fields
  }
  if (name === 'strategies') {
    guard(value.type === 'scvVec' && value.value)
    return value.value.map((item) => field('strategy', item))
  }
  if (name === 'pending') {
    guard(value.type === 'scvVec' && value.value && value.value[0]?.type === 'scvSymbol')
    return value.value.map((item, i) => (i === 0 ? decode(item) : field('proposal', item)))
  }
  return decode(value)
}

function instance(batch: Batch, id: string, strict: boolean): Instance {
  const key = new Contract(id).getFootprint()
  const val = entry(batch, key)
  guard(
    key.type === 'contractData' &&
      val.type === 'contractData' &&
      val.value.contract.toXdr('hex') === key.value.contract.toXdr('hex') &&
      val.value.key.type === 'scvLedgerKeyContractInstance' &&
      val.value.durability === key.value.durability &&
      val.value.val.type === 'scvContractInstance',
  )
  const inst = val.value.val.value
  guard(inst.executable.type === 'contractExecutableWasm' && inst.storage)
  const data: Storage = Object.create(null)
  for (const item of inst.storage) {
    const name = String(decode(item.key))
    guard(!(name in data))
    if (strict) {
      if (name === 'policy' || name === 'METADATA') guard(item.key.type === 'scvSymbol')
      else {
        guard(
          item.key.type === 'scvVec' && item.key.value && item.key.value[0]?.type === 'scvSymbol',
        )
        if (name === 'AssetStrategySet,0') {
          guard(item.key.value.length === 2 && item.key.value[1].type === 'scvU32')
        } else if (!name.includes(',')) guard(item.key.value.length === 1)
      }
    }
    data[name] = strict ? field(name, item.val) : decode(item.val)
  }
  return { id, data, hash: inst.executable.wasmHash.toXdr('hex') }
}

const codeKey = (digest: string) =>
  X.LedgerKey.contractCode(new X.LedgerKeyContractCode({ hash: X.Hash.fromXdr(digest, 'hex') }))

function discover(v: Instance) {
  guard(v.hash === wasm.defindex_vault && v.data.Upgradable === false && v.data.TotalAssets === 1)
  const set = v.data['AssetStrategySet,0'] as { strategies: { address: string }[] }
  guard(Array.isArray(set?.strategies) && set.strategies.length === 1)
  const manager = v.data.Manager,
    strategy = set.strategies[0].address
  contract(manager)
  contract(strategy)
  guard(new Set([v.id, manager, strategy]).size === 3)
  return [manager, strategy]
}

// Discovery only selects keys. Never combine its data with the final snapshot.
export async function readLedger(server: rpc.Server, id: string, testnet: boolean) {
  contract(id)
  const footprint = new Contract(id).getFootprint()
  const [net, first] = await Promise.all([
    server.getNetwork(),
    testnet ? server.getLedgerEntries(footprint) : undefined,
  ])
  guard(net.passphrase === (testnet ? Networks.TESTNET : Networks.PUBLIC))
  const ids = [id]
  const hashes: string[] = []
  if (first) {
    guard(first.entries.length === 1)
    ids.push(...discover(instance(first, id, true)))
    hashes.push(wasm.defindex_vault, wasm.feetrace, wasm.fixed_apr_strategy)
  }
  const keys = [...ids.map((a) => new Contract(a).getFootprint()), ...hashes.map(codeKey)]
  const { batch, stamp } = await freshBatch(server, keys, first)
  const states = ids.map((address) => instance(batch, address, testnet))
  for (const [i, digest] of hashes.entries()) {
    guard(states[i].hash === digest)
    checkCode(batch, digest)
  }
  if (testnet) {
    const [manager, strategy] = discover(states[0])
    guard(manager === ids[1] && strategy === ids[2])
  }
  return { stamp, vault: states[0], policy: states[1], strategy: states[2] }
}

async function freshBatch(server: rpc.Server, keys: X.LedgerKey[], first?: Batch) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const [batch, health] = await Promise.all([
      server.getLedgerEntries(...keys),
      server.getHealth(),
    ])
    const ledger = batch.latestLedger
    guard(
      health.status === 'healthy' &&
        Number.isSafeInteger(health.latestLedger) &&
        Number.isSafeInteger(ledger) &&
        batch.entries.length === keys.length &&
        (!first || (ledger >= first.latestLedger && ledger - first.latestLedger <= 3)),
    )
    // Reads can straddle a close. Retry the whole batch, never borrow another ledger's clock.
    if (health.latestLedger !== ledger && Math.abs(health.latestLedger - ledger) === 1) continue
    guard(
      health.latestLedger === ledger &&
        'latestLedgerCloseTime' in health &&
        typeof health.latestLedgerCloseTime === 'string' &&
        /^\d+$/.test(health.latestLedgerCloseTime),
    )
    const stamp = { ledger, time: Number(health.latestLedgerCloseTime) }
    requireFresh(stamp)
    return { batch, stamp }
  }
  throw Error('Could not match ledger close time')
}

function checkCode(batch: Batch, digest: string) {
  const code = entry(batch, codeKey(digest))
  guard(
    code.type === 'contractCode' &&
      code.value.hash.toXdr('hex') === digest &&
      X.Hash.fromXdr(hash(code.value.code)).toXdr('hex') === digest,
  )
}

// Before any launch signature, authenticate the uploaded code and any reused strategy.
export async function launchPreflight(server: rpc.Server, asset: string, strategy?: string) {
  guard((await server.getNetwork()).passphrase === Networks.TESTNET)
  const hashes = [wasm.defindex_vault, wasm.feetrace, wasm.fixed_apr_strategy]
  const keys: X.LedgerKey[] = hashes.map(codeKey)
  if (strategy !== undefined) {
    contract(strategy)
    keys.push(new Contract(strategy).getFootprint())
  }
  const { batch, stamp } = await freshBatch(server, keys)
  for (const digest of hashes) checkCode(batch, digest)
  if (strategy !== undefined) {
    const t = instance(batch, strategy, true)
    guard(
      t.hash === wasm.fixed_apr_strategy && t.data.Apr === 1000 && t.data.UnderlyingAsset === asset,
      'Strategy must be the pinned fixed-APR contract for this asset',
    )
  }
  return stamp
}

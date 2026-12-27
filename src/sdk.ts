import {
  Account,
  Address,
  Asset,
  Contract,
  Networks,
  Keypair,
  StrKey,
  TransactionBuilder as TB,
  Transaction,
  nativeToScVal,
  scValToNative as decode,
  rpc,
  xdr as X,
} from '@stellar/stellar-sdk'
import proof from '../evidence/testnet.json' with { type: 'json' }
const { ids, keys, wasm } = proof
export const vault = ids.vault
export const mainVault = 'CCFWKCD52JNSQLN5OS4F7EG6BPDT4IRJV6KODIEIZLWPM35IKHOKT6S2'
const mainHash = 'ae3409a4090bc087b86b4e9b444d2b8017ccd97b90b069d44d005ab9f8e1468b'
const test = new rpc.Server('https://soroban-testnet.stellar.org', { timeout: 12000 })
const main = new rpc.Server('https://mainnet.sorobanrpc.com', { timeout: 12000 })
export type Network = 'testnet' | 'mainnet'
export type Proposal = { id: bigint; old: number; new: number; scheduled: bigint; earliest: bigint }
type Stamp = { ledger: number; time: number }
export type Passport = Stamp & {
  network: Network
  vault: string
  manager: string
  hash: string
  fee: number
  protocol: number
  upgradeable: boolean
} & (
    | { status: 'verified'; cap: number; delay: number; lastId: bigint; pending: Proposal | null }
    | { status: 'unverified' }
  )
export type Unknown = { status: 'unknown'; reason: string }
type Storage = Record<string, unknown>
type Instance = { hash: string; data: Storage }
export function guard(ok: unknown, message = 'Inconsistent vault evidence'): asserts ok {
  if (!ok) throw Error(message)
}
const validBps = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 9000
export function fresh(s: Stamp, now = Date.now() / 1000) {
  return (
    Number.isSafeInteger(s.ledger) &&
    s.ledger > 0 &&
    Number.isSafeInteger(s.time) &&
    now >= s.time - 3 &&
    now - s.time < 30
  )
}
export function verify(
  network: Network,
  id: string,
  s: Stamp,
  v: Instance,
  c?: Instance,
  strat?: Instance,
): Passport {
  guard(fresh(s), 'Ledger outside freshness window')
  const a = v.data
  guard(
    validBps(a.VaultFee) &&
      validBps(a.DeFindexProtocolFeeRate) &&
      typeof a.Upgradable === 'boolean' &&
      typeof a.Manager === 'string',
  )
  const base = {
    ...s,
    network,
    vault: id,
    manager: a.Manager,
    hash: v.hash,
    fee: a.VaultFee,
    protocol: a.DeFindexProtocolFeeRate,
    upgradeable: a.Upgradable,
  }
  if (network === 'mainnet') {
    guard(
      id === mainVault &&
        v.hash === mainHash &&
        a.Upgradable &&
        a.Manager === 'GCPQGBNORKRVM4HNJI42QHN4DU23MZWWNMVMQIBUQY4HS7Z7C5AWEL25' &&
        a.EmergencyManager === 'GA74Q3IJTK3WHJHHCZIQSCI4WRFXOU5BXZF5SDMBLQO45YCUCDKJT5LT' &&
        a.RebalanceManager === 'GAG4PFMIBNX64T3BMIPAJKPMUMQP4WFZ7HC75LCWZBUNQGJKQQ54VJ73' &&
        a.VaultFeeReceiver === 'GCFREQQW2WFXH2S6APLVAXNYJWBOK6U4PC4OHHUQ7G6ZKWWIG4SIL4OK' &&
        a.DeFindexProtocolFeeReceiver === 'GCTQL76FD4EHJJ6V7NQO4BA2CHRALBLEVPD5EANNQYIOZLO3LIW7EAQ6',
    )
    return { ...base, status: 'unverified' }
  }
  guard(
    network === 'testnet' &&
      id === vault &&
      v.hash === wasm.defindex_vault &&
      c?.hash === wasm.feetrace &&
      strat?.hash === wasm.fixed_apr_strategy,
  )
  guard(
    !a.Upgradable &&
      a.Manager === ids.policy &&
      a.VaultFeeReceiver === keys.receiver &&
      a.DeFindexProtocolFeeReceiver === keys.protocol &&
      a.DeFindexProtocolFeeRate === 2500 &&
      a.EmergencyManager === keys.emergency &&
      a.RebalanceManager === keys.rebalance &&
      a.SoroswapRouter === keys.issuer,
  )
  const set = a['AssetStrategySet,0'] as {
    address: string
    strategies: { address: string; paused: boolean }[]
  }
  guard(
    a.TotalAssets === 1 &&
      set.address === ids.asset &&
      set.strategies.length === 1 &&
      set.strategies[0].address === ids.strategy &&
      set.strategies[0].paused === false &&
      strat.data.UnderlyingAsset === ids.asset &&
      strat.data.Apr === 1000,
  )
  guard(
    new Asset('FTUSD', keys.issuer).contractId(Networks.TESTNET) === ids.asset &&
      (a.METADATA as Storage).decimal === 7,
  )
  const p = c.data.policy as Storage
  guard(
    p.bound === true &&
      p.vault === vault &&
      p.operator === keys.operator &&
      p.rate === a.VaultFee &&
      p.cap === 2000 &&
      p.rate <= p.cap &&
      p.delay === 180n,
  )
  guard(typeof p.last_id === 'bigint' && p.last_id >= 0n && Array.isArray(p.pending))
  let pending: Proposal | null = null
  if (p.pending[0] === 'Change') {
    const q = p.pending[1] as Proposal
    guard(
      p.pending.length === 2 &&
        q.id === p.last_id &&
        q.id > 0n &&
        q.old === p.rate &&
        validBps(q.new) &&
        q.new <= p.cap &&
        q.new !== p.rate &&
        typeof q.scheduled === 'bigint' &&
        q.scheduled >= 0n && q.scheduled <= BigInt(s.time) &&
        q.earliest === q.scheduled + p.delay,
    )
    pending = q
  } else guard(p.pending[0] === 'Empty' && p.pending.length === 1)
  return { ...base, status: 'verified', cap: p.cap, delay: Number(p.delay), lastId: p.last_id, pending }
}
// Fetch all instance entries in one ledger read. Match keys before decoding.
export async function passport(network: Network, id: string): Promise<Passport | Unknown> {
  try {
    const live = network === 'testnet',
      server = live ? test : main
    guard(live ? id === vault : network === 'mainnet' && id === mainVault, 'Unsupported vault')
    const wanted = (live ? [vault, ids.policy, ids.strategy] : [id]).map((a) =>
      new Contract(a).getFootprint(),
    )
    const [net, batch] = await Promise.all([server.getNetwork(), server.getLedgerEntries(...wanted)])
    guard(net.passphrase === (live ? Networks.TESTNET : Networks.PUBLIC))
    const health = await server.getHealth()
    guard(
      health.status === 'healthy' &&
        Number.isSafeInteger(health.latestLedger) &&
        health.latestLedger >= batch.latestLedger &&
        health.latestLedger - batch.latestLedger <= 2,
    )
    const stamp = {
      ledger: batch.latestLedger,
      time: Number('latestLedgerCloseTime' in health ? health.latestLedgerCloseTime : NaN),
    }
    guard(
      fresh(stamp) &&
        Date.now() / 1000 - stamp.time + 6 * (health.latestLedger - batch.latestLedger) < 30,
    )
    guard(batch.entries.length === wanted.length)
    const states = wanted.map((key) => {
      const e = batch.entries.find((entry) => entry.key.toXdr('base64') === key.toXdr('base64'))
      guard(
        e &&
          e.lastModifiedLedgerSeq !== undefined &&
          Number.isSafeInteger(e.lastModifiedLedgerSeq) && e.lastModifiedLedgerSeq > 0 &&
          Number.isSafeInteger(e.liveUntilLedgerSeq) &&
          e.lastModifiedLedgerSeq <= batch.latestLedger &&
          e.liveUntilLedgerSeq &&
          e.liveUntilLedgerSeq > health.latestLedger,
      )
      guard(e.val.type === 'contractData' && e.val.value.val.type === 'scvContractInstance')
      guard(key.type === 'contractData' &&
        e.val.value.contract.toXdr('hex') === key.value.contract.toXdr('hex') &&
        e.val.value.key.type === 'scvLedgerKeyContractInstance' &&
        e.val.value.durability === key.value.durability)
      const inst = e.val.value.val.value
      guard(inst.executable.type === 'contractExecutableWasm' && inst.storage)
      const data: Storage = Object.create(null)
      for (const entry of inst.storage) {
        const k = String(decode(entry.key))
        guard(!(k in data))
        data[k] = decode(entry.val)
      }
      return { data, hash: inst.executable.wasmHash.toXdr('hex') }
    })
    return verify(network, id, stamp, states[0], states[1], states[2])
  } catch {
    return { status: 'unknown', reason: 'Could not verify a fresh vault state. Try again.' }
  }
}
const I128 = (1n << 127n) - 1n
export function units(s: string) {
  guard(/^(0|[1-9]\d{0,31})(\.\d{1,7})?$/.test(s), 'Enter shares with up to 7 decimal places.')
  const [a, b = ''] = s.split('.'),
    n = BigInt(a + b.padEnd(7, '0'))
  guard(n > 0n && n <= I128, 'Enter a positive share amount within range.')
  return n
}
export function format(n: bigint, places = 7) {
  const s = n.toString().padStart(places + 1, '0')
  return (s.slice(0, -places) + '.' + s.slice(-places)).replace(/\.?0+$/, '')
}
export const percent = (bps: number) => format(BigInt(bps), 2) + '%'

export type Request = { network: 'testnet'; vault: string; account: string; shares: bigint }
export type Quote = Request &
  Stamp & {
    asset: string
    balance: bigint
    min: bigint
    liquid: bigint
    expiry: number
    policy: string
    maxFee: bigint
    sequence: string
  }
export type Wallet = {
  account: () => Promise<string>
  sign: (xdr: string, address: string) => Promise<string>
}
const addr = (s: string) => new Address(s).toScVal(),
  amount = (n: bigint) => nativeToScVal(n, { type: 'i128' })
const pack = (v: unknown) => JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? String(x) : x))
const asAmount = (x: unknown) => {
  guard(typeof x === 'bigint' && x >= 0n && x <= I128, 'Balance unavailable')
  return x
}
const single = (x: unknown) => {
  guard(Array.isArray(x) && x.length === 1)
  return asAmount(x[0])
}
async function prepare(input: Request, expiry?: number) {
  const { network, account, shares } = input
  guard(
    network === 'testnet' &&
      input.vault === vault &&
      StrKey.isValidEd25519PublicKey(account) &&
      typeof shares === 'bigint' &&
      shares > 0n &&
      shares <= I128,
  )
  const [state, source] = await Promise.all([passport(network, vault), test.getAccount(account)])
  guard(state.status === 'verified' && fresh(state), 'Fresh Testnet passport required.')
  const until = expiry ?? state.time + 55
  guard(until > Date.now() / 1000 + 6 && until <= state.time + 60, 'Preview expired. Refresh it.')
  const invoke = async (id: string, fn: string, ...args: X.ScVal[]) => {
    const tx = new TB(new Account(account, source.sequenceNumber()), {
      networkPassphrase: Networks.TESTNET,
      fee: '10000',
      timebounds: { minTime: 0, maxTime: until },
    })
      .addOperation(new Contract(id).call(fn, ...args))
      .build()
    const sim = await test.simulateTransaction(tx)
    guard(
      !rpc.Api.isSimulationError(sim) && !('restorePreamble' in sim) && sim.result,
      'Simulation unavailable. Check account and liquidity.',
    )
    guard(sim.latestLedger >= state.ledger && sim.latestLedger - state.ledger <= 4)
    return { tx, sim, value: decode(sim.result.retval) }
  }
  const [owned, idle, quote, dec] = await Promise.all([
    invoke(vault, 'balance', addr(account)),
    invoke(ids.asset, 'balance', addr(vault)),
    invoke(vault, 'get_asset_amounts_per_shares', amount(shares)),
    invoke(ids.asset, 'decimals'),
  ])
  const balance = asAmount(owned.value),
    liquid = asAmount(idle.value),
    min = single(quote.value)
  guard(dec.value === 7 && shares <= balance, 'Insufficient shares or unsupported asset.')
  guard(min > 0n && liquid >= min, 'Insufficient idle liquidity for this preview.')
  const { tx, sim, value } = await invoke(
    vault,
    'withdraw',
    amount(shares),
    X.ScVal.scvVec([amount(min)]),
    addr(account),
  )
  guard(
    single(value) === min &&
      sim.result?.auth.length === 1 &&
      sim.result.auth[0].credentials.type === 'sorobanCredentialsSourceAccount',
  )
  const exact = rpc.assembleTransaction(tx, sim).build()
  const [enforced, after] = await Promise.all([
    test.simulateTransaction(exact, undefined, 'enforce'),
    passport(network, vault),
  ])
  guard(
    !rpc.Api.isSimulationError(enforced) &&
      !('restorePreamble' in enforced) &&
      enforced.result &&
      single(decode(enforced.result.retval)) === min,
  )
  guard(enforced.latestLedger >= sim.latestLedger && enforced.latestLedger - state.ledger <= 5)
  const fingerprint = ({ time, ledger, ...p }: Passport) => pack(p)
  guard(
    after.status === 'verified' &&
      after.ledger >= state.ledger &&
      fresh(state) &&
      fingerprint(state) === fingerprint(after),
    'Policy changed. Refresh the preview.',
  )
  const result: Quote = {
    network,
    vault,
    account,
    shares,
    asset: ids.asset,
    balance,
    liquid,
    min,
    ledger: enforced.latestLedger,
    time: state.time,
    expiry: until,
    policy: fingerprint(state),
    sequence: exact.sequence,
    maxFee: BigInt(exact.fee),
  }
  return { result, exact }
}
export async function preview(input: Request): Promise<Quote> {
  return Object.freeze((await prepare({ ...input })).result)
}
export function sameIntent(a: Quote, b: Quote) {
  guard(
    fresh(a) && fresh(b) && a.expiry > Date.now() / 1000 + 3 && a.ledger <= b.ledger && a.time <= b.time,
    'Preview expired.',
  )
  for (const key of Object.keys(b) as (keyof Quote)[])
    if (key !== 'time' && key !== 'ledger')
      guard(a[key] === b[key], 'Withdrawal changed. Preview again.')
}
export async function withdraw(
  q: Quote,
  wallet: Wallet,
  valid: () => boolean,
  submitted: (hash: string) => void,
) {
  q = Object.freeze({ ...q })
  const check = async () =>
    guard(
      (await wallet.account()) === q.account && valid() && fresh(q) && q.expiry > Date.now() / 1000 + 3,
      'Account, network or preview changed.',
    )
  await check()
  const { result, exact } = await prepare(q, q.expiry)
  sameIntent(q, result)
  await check()
  const signed = TB.fromXDR(await wallet.sign(exact.toXdr(), q.account), Networks.TESTNET)
  guard(
    signed instanceof Transaction && signed.signatures.length === 1,
    'Unexpected signed transaction.',
  )

  guard(signed.toEnvelope().value.tx.toXdr('hex') === exact.toEnvelope().value.tx.toXdr('hex'))
  guard(Keypair.fromPublicKey(q.account).verify(signed.hash(), signed.signatures[0].signature),
    'Invalid Testnet account signature.')
  await check()
  const again = await prepare(q, q.expiry)
  sameIntent(q, again.result)
  guard(again.exact.toXdr() === exact.toXdr(), 'Transaction changed. Preview again.')
  await check()
  const txid = Array.from(exact.hash(), (b) => b.toString(16).padStart(2, '0')).join('')
  submitted(txid)
  const sent = await test.sendTransaction(signed)
  guard(
    sent.hash === txid && ['PENDING', 'DUPLICATE'].includes(sent.status),
    'Submission was not accepted.',
  )
  for (let i = 0; i < 25; i++) {
    await new Promise((resolve) => setTimeout(resolve, 2000))
    const confirmed = await receipt(sent.hash, q)
    if (confirmed) return confirmed
  }
  throw Error('Confirmation pending. Check the transaction before retrying.')
}
export async function receipt(txid: string, q: Pick<Quote, 'account' | 'ledger' | 'shares' | 'min'>) {
  guard(/^[0-9a-f]{64}$/.test(txid) && q.shares > 0n && q.min > 0n)
  const [t, net] = await Promise.all([test.getTransaction(txid), test.getNetwork()])
  guard(net.passphrase === Networks.TESTNET)
  if (t.status === 'NOT_FOUND') return null
  guard(
    t.status === 'SUCCESS' && t.returnValue && t.txHash === txid && t.ledger >= q.ledger,
    'Withdrawal failed.',
  )
  const envelope = TB.fromXDR(t.envelopeXdr.toXdr('base64'), Networks.TESTNET)
  guard(
    envelope instanceof Transaction && envelope.source === q.account && envelope.operations.length === 1,
  )
  guard(Array.from(envelope.hash(), (b) => b.toString(16).padStart(2, '0')).join('') === txid)
  const wire = envelope.toEnvelope()
  guard(wire.type === 'envelopeTypeTx')
  const actual = wire.value.tx.operations[0].body
  const expected = new Contract(vault).call(
    'withdraw',
    amount(q.shares),
    X.ScVal.scvVec([amount(q.min)]),
    addr(q.account),
  ).body
  guard(
    actual.type === 'invokeHostFunction' &&
      expected.type === 'invokeHostFunction' &&
      actual.value.hostFunction.toXdr('base64') === expected.value.hostFunction.toXdr('base64'),
  )
  const received = single(decode(t.returnValue))
  guard(received >= q.min)
  const events = t.events.contractEventsXdr
    .flat()
    .map((e) => ({
      id: e.contractId && StrKey.encodeContract(e.contractId.toXdr()),
      topics: e.body.value.topics.map((x) => decode(x)),
      data: decode(e.body.value.data),
    }))
  guard(
    events.filter(
      (e) =>
        e.id === vault && e.topics[0] === 'burn' && e.topics[1] === q.account && e.data === q.shares,
    ).length === 1 &&
      events.filter(
        (e) =>
          e.id === ids.asset &&
          e.topics[0] === 'transfer' &&
          e.topics[1] === vault &&
          e.topics[2] === q.account &&
          e.data === received,
      ).length === 1,
    'Receipt could not be reconciled.',
  )
  return {
    hash: txid,
    ledger: t.ledger,
    received,
    shares: q.shares,
    fee: BigInt(t.resultXdr.feeCharged),
  }
}

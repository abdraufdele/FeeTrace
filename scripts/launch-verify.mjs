// Run from the repository root with Node 22.19 --experimental-strip-types.
// No writes by default. --deploy is limited to one deterministic Testnet deployment.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import {
  Address,
  Asset,
  Contract,
  Keypair,
  Networks,
  Operation,
  StrKey,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr as X,
} from '@stellar/stellar-sdk'
import p2 from '../evidence/testnet.json' with { type: 'json' }
import { fresh, readLedger } from '../src/ledger.ts'
import { passport, verify, matchesDemo } from '../src/sdk.ts'

const mode = process.argv[2] ?? '--check'
assert(['--check', '--deploy', '--rpc'].includes(mode) && process.argv.length <= 3)
const network = Networks.TESTNET,
  url = 'https://soroban-testnet.stellar.org'
const server = new rpc.Server(url, { timeout: 20000 })
const file = 'evidence/launch-verify.json'
const { keys: k, wasm } = p2
const hex = (b) => Buffer.from(b).toString('hex')
const sha = (b) => createHash('sha256').update(b).digest()
const json = (obj) =>
  JSON.stringify(obj, (_, v) => (typeof v === 'bigint' ? v.toString() : v), 2) + '\n'
const terms = { initial: 1000, cap: 1500, delay: 300, protocol: 2500 }
const addr = (id) => new Address(id).toScVal()
const u = (n) => nativeToScVal(n, { type: 'u32' })
const sym = (s) => nativeToScVal(s, { type: 'symbol' })
const str = (s) => X.ScVal.scvString(s)
const vec = (...items) => X.ScVal.scvVec(items)
const map = (...items) => X.ScVal.scvMap(items.map(([key, val]) => new X.ScMapEntry({ key, val })))
const deployer = new Address(k.issuer)
const ids = { asset: new Asset('FTUSD', k.issuer).contractId(network) }
const salts = {}
for (const name of ['strategy', 'policy', 'vault']) {
  const salt = sha('FeeTrace/launch-verify/' + p2.run + '/' + name)
  salts[name] = hex(salt)
  const contractIdPreimage = X.ContractIdPreimage.contractIdPreimageFromAddress(
    new X.ContractIdPreimageFromAddress({ address: deployer.toScAddress(), salt }),
  )
  const preimage = X.HashIdPreimage.envelopeTypeContractId(
    new X.HashIdPreimageContractId({ networkId: sha(network), contractIdPreimage }),
  )
  ids[name] = StrKey.encodeContract(sha(preimage.toXdr()))
  assert(!Object.values(p2.ids).includes(ids[name]))
}
const config = { network, url, deployer: k.issuer, salts, ids, wasm, terms }
const journal = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : { config, tx: {} }
assert.deepEqual(journal.config, config)
const save = () => {
  assert.equal(mode, '--deploy')
  fs.writeFileSync(file + '.tmp', json(journal))
  fs.renameSync(file + '.tmp', file)
}
assert.equal((await server.getNetwork()).passphrase, network)
assert.equal(ids.asset, p2.ids.asset)

function cli(args, input) {
  const win = process.platform === 'win32'
  const r = spawnSync(
    win ? 'wsl.exe' : 'stellar',
    [...(win ? ['-e', './.build/stellar'] : []), '--quiet', ...args],
    { input, encoding: 'utf8', timeout: 30000 },
  )
  assert.equal(r.status, 0, 'Stellar CLI failed')
  return r.stdout.trim()
}
const alias = (who) => 'ft-' + p2.run + '-' + who
async function confirmed(hash) {
  for (let i = 0; i < 30; i++) {
    const t = await server.getTransaction(hash)
    if (t.status === 'NOT_FOUND') {
      await new Promise((done) => setTimeout(done, 2000))
      continue
    }
    assert.equal(t.status, 'SUCCESS')
    assert.equal(t.txHash, hash)
    return t
  }
  throw Error('Transaction not found. Inspect the recorded hash before proceeding.')
}

async function submit(name, who, op) {
  assert.equal(mode, '--deploy')
  if (!journal.tx[name]) {
    const head = await server.getLatestLedger()
    assert(fresh({ ledger: head.sequence, time: Number(head.closeTime) }))
    const raw = new TransactionBuilder(await server.getAccount(k[who]), {
      networkPassphrase: network,
      fee: '10000',
    })
      .addOperation(op)
      .setTimeout(90)
      .build()
    const sim = await server.simulateTransaction(raw)
    assert(rpc.Api.isSimulationSuccess(sim) && sim.result && !sim.restorePreamble, sim.error)
    for (const auth of sim.result.auth) {
      assert.equal(auth.credentials.type, 'sorobanCredentialsSourceAccount')
      assert.equal(auth.rootInvocation.subInvocations.length, 0)
    }
    if (name !== 'bind') assert.equal(scValToNative(sim.result.retval), ids[name])
    const tx = rpc.assembleTransaction(raw, sim).build()
    assert.equal(tx.operations.length, 1)
    assert.equal(tx.source, k[who])
    assert(BigInt(tx.fee) < 100000000n)
    const body = tx.toEnvelope().value.tx.operations[0].body
    assert.equal(body.value.hostFunction.toXdr('hex'), op.body.value.hostFunction.toXdr('hex'))
    const signed = TransactionBuilder.fromXDR(
      cli(
        [
          'tx',
          'sign',
          '--sign-with-key',
          alias(who),
          '--rpc-url',
          url,
          '--network-passphrase',
          network,
        ],
        tx.toXdr(),
      ),
      network,
    )
    assert.deepEqual(signed.hash(), tx.hash())
    assert.equal(signed.signatures.length, 1)
    assert(Keypair.fromPublicKey(k[who]).verify(signed.hash(), signed.signatures[0].signature))
    const hash = hex(tx.hash())
    journal.tx[name] = { hash, source: k[who], status: 'ATTEMPTING' }
    save()
    console.log(name, hash)
    const sent = await server.sendTransaction(signed)
    assert.equal(sent.hash, hash)
    assert(['PENDING', 'DUPLICATE'].includes(sent.status), sent.status)
  }
  const item = journal.tx[name]
  const t = await confirmed(item.hash)
  const tx = TransactionBuilder.fromXDR(t.envelopeXdr.toXdr('base64'), network)
  assert.equal(hex(tx.hash()), item.hash)
  assert.equal(tx.source, k[who])
  assert.equal(tx.operations.length, 1)
  assert.equal(
    tx.toEnvelope().value.tx.operations[0].body.value.hostFunction.toXdr('hex'),
    op.body.value.hostFunction.toXdr('hex'),
  )
  if (name !== 'bind') assert.equal(scValToNative(t.returnValue), ids[name])
  Object.assign(item, {
    status: t.status,
    ledger: t.ledger,
    time: t.createdAt,
    feeStroops: t.resultXdr.feeCharged.toString(),
    envelope: t.envelopeXdr.toXdr('base64'),
    events: t.events.contractEventsXdr.flat().map((e) => e.toXdr('base64')),
  })
  save()
  console.log(name, t.status, t.ledger)
}

function deployment(name, code, ...constructorArgs) {
  return submit(
    name,
    'issuer',
    Operation.createCustomContract({
      address: deployer,
      salt: Buffer.from(salts[name], 'hex'),
      wasmHash: Buffer.from(wasm[code], 'hex'),
      constructorArgs,
    }),
  )
}

function inspect(state, bound) {
  const { stamp, vault: v, policy: c, strategy: t } = state
  assert(fresh(stamp))
  assert.deepEqual([v.id, c.id, t.id], [ids.vault, ids.policy, ids.strategy])
  assert.deepEqual(
    [v.hash, c.hash, t.hash],
    [wasm.defindex_vault, wasm.feetrace, wasm.fixed_apr_strategy],
  )
  const a = v.data
  assert.equal(a.Upgradable, false)
  assert.equal(a.VaultFee, terms.initial)
  assert.equal(a.DeFindexProtocolFeeRate, terms.protocol)
  assert.deepEqual(
    [
      a.EmergencyManager,
      a.VaultFeeReceiver,
      a.Manager,
      a.RebalanceManager,
      a.DeFindexProtocolFeeReceiver,
      a.SoroswapRouter,
    ],
    [k.emergency, k.receiver, ids.policy, k.rebalance, k.protocol, k.issuer],
  )
  assert.equal(a.TotalAssets, 1)
  assert.equal(a.METADATA.decimal, 7)
  assert.equal(a.METADATA.symbol, 'FTV2')
  const set = a['AssetStrategySet,0']
  assert.equal(set.address, ids.asset)
  assert.equal(set.strategies.length, 1)
  assert.equal(set.strategies[0].address, ids.strategy)
  assert.equal(set.strategies[0].paused, false)
  assert.equal(t.data.Apr, 1000)
  assert.equal(t.data.UnderlyingAsset, ids.asset)
  assert.deepEqual(
    { ...c.data.policy },
    {
      vault: ids.vault,
      bound,
      cap: terms.cap,
      delay: BigInt(terms.delay),
      operator: k.operator,
      rate: terms.initial,
      pending: ['Empty'],
      last_id: 0n,
    },
  )
  if (!bound) assert.throws(() => verify('testnet', ids.vault, stamp, v, c, t))
}

if (mode === '--deploy' && journal.tx.bind?.status !== 'SUCCESS') {
  for (const [name, digest] of Object.entries(wasm))
    assert.equal(hex(sha(fs.readFileSync('.build/' + name + '.wasm'))), digest)
  for (const who of ['issuer', 'operator'])
    assert.equal(cli(['keys', 'address', alias(who)]), k[who])
  assert(matchesDemo(await passport('testnet', p2.ids.vault)))
  await deployment('strategy', 'fixed_apr_strategy', addr(ids.asset), vec(u(1000)))
  await deployment(
    'policy',
    'feetrace',
    addr(k.operator),
    addr(ids.vault),
    u(terms.cap),
    nativeToScVal(BigInt(terms.delay), { type: 'u64' }),
    u(terms.initial),
  )
  const roles = map(
    ...[k.emergency, k.receiver, ids.policy, k.rebalance].map((id, i) => [u(i), addr(id)]),
  )
  const assets = vec(
    map(
      [sym('address'), addr(ids.asset)],
      [
        sym('strategies'),
        vec(
          map(
            [sym('address'), addr(ids.strategy)],
            [sym('name'), str('Synthetic APR')],
            [sym('paused'), X.ScVal.scvBool(false)],
          ),
        ),
      ],
    ),
  )
  const metadata = map([str('name'), str('FeeTrace Launch')], [str('symbol'), str('FTV2')])
  await deployment(
    'vault',
    'defindex_vault',
    assets,
    roles,
    u(terms.initial),
    addr(k.protocol),
    u(terms.protocol),
    addr(k.issuer),
    metadata,
    X.ScVal.scvBool(false),
  )
  if (!journal.tx.bind) {
    const rejected = await passport('testnet', ids.vault)
    assert.equal(rejected.status, 'unknown')
    const before = await readLedger(server, ids.vault, true)
    inspect(before, false)
    journal.unbound = { status: rejected.status, ...before }
    save()
    console.log('Unbound vault rejected at', before.stamp.ledger)
  }
  await submit('bind', 'operator', new Contract(ids.policy).call('bind', addr(ids.vault)))
}

assert.equal(journal.tx.bind?.status, 'SUCCESS')
if (mode === '--rpc') {
  for (const name of ['strategy', 'policy', 'vault', 'bind']) {
    const record = journal.tx[name]
    const t = await server.getTransaction(record.hash)
    assert.equal(t.status, 'SUCCESS', name + ' not retained or unsuccessful')
    assert.equal(t.txHash, record.hash)
    assert.equal(t.ledger, record.ledger)
    assert.equal(t.createdAt, record.time)
    assert.equal(t.envelopeXdr.toXdr('base64'), record.envelope)
    assert.equal(t.resultXdr.feeCharged.toString(), record.feeStroops)
    assert.deepEqual(
      t.events.contractEventsXdr.flat().map((e) => e.toXdr('base64')),
      record.events,
    )
    if (name !== 'bind') assert.equal(scValToNative(t.returnValue), ids[name])
    console.log('Matched', name, t.ledger, t.txHash)
  }
}
const [original, second, control] = await Promise.all(
  [p2.ids.vault, ids.vault, p2.ids.control].map((id) => passport('testnet', id)),
)
assert(matchesDemo(original))
assert.equal(second.status, 'verified')
assert.equal(second.manager, ids.policy)
assert.equal(second.strategy, ids.strategy)
assert.equal(second.cap, terms.cap)
assert.equal(second.delay, terms.delay)
assert.equal(matchesDemo(second), false)
assert.equal(control.status, 'unknown')
for (const p of [original, second])
  console.log(p.vault, p.manager, p.status, p.fee, p.cap, p.delay, p.ledger)
console.log('Unprotected control:', control.status)
if (mode === '--deploy' && !journal.passports) {
  const after = await readLedger(server, ids.vault, true)
  inspect(after, true)
  assert.equal(second.fee, terms.initial)
  journal.bound = after
  journal.passports = { original, second, control }
  save()
}

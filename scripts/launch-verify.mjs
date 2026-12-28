// No broadcasts without --deploy, an explicit config and matching local aliases.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
import { Keypair, TransactionBuilder, rpc, scValToNative } from '@stellar/stellar-sdk'
import p2 from '../evidence/testnet.json' with { type: 'json' }
import { fresh, readLedger, launchPreflight } from '../src/ledger.ts'
import { passport, verify, matchesDemo } from '../src/sdk.ts'
import { plan, checkOperation, checkEnvelope, network, url, hex, sha } from './launch-plan.mjs'

const [mode = '--check', path, ...extra] = process.argv.slice(2)
assert(
  ['--plan', '--check', '--preflight', '--rpc', '--deploy'].includes(mode) && extra.length === 0,
  'Use --plan, --preflight, --check, --rpc or --deploy followed by a JSON file',
)
assert(mode !== '--deploy' || path, 'Deployment requires an explicit config')
const rawConfig = fs.readFileSync(path ?? 'examples/launch.json', 'utf8')
let input
try {
  input = JSON.parse(rawConfig, (_, value, context) => {
    // Reject fractional tokens even when the JS parser rounds them to an integer.
    if (typeof value === 'number' && !/^\d+$/.test(context.source)) throw Error()
    return value
  })
} catch {
  throw Error('Invalid JSON or non-integer number in launch config')
}
const { config, operations, k, archived } = plan(input)
const { ids, wasm, terms } = config
const file = archived
  ? 'evidence/launch-verify.json'
  : 'evidence/launches/testnet-' + input.launchId + '.json'
const journal = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { config, tx: {} }
assert.deepEqual(journal.config, config, 'Launch ID already used with different parameters')
const json = (obj) =>
  JSON.stringify(obj, (_, v) => (typeof v === 'bigint' ? v.toString() : v), 2) + '\n'
for (const [name, item] of Object.entries(journal.tx)) {
  assert(Object.hasOwn(operations, name))
  if (item.status === 'SUCCESS') checkEnvelope(config, k, name, operations[name], item)
  else assert.equal(item.status, 'ATTEMPTING')
}
if (archived)
  assert(
    Object.keys(operations).every((n) => journal.tx[n]?.status === 'SUCCESS'),
    'P6 evidence required',
  )
if (mode === '--plan') {
  console.log(
    json({
      config,
      steps: Object.keys(operations),
      journal: file,
      matched: Object.keys(journal.tx).filter((n) => journal.tx[n].status === 'SUCCESS'),
    }),
  )
  process.exit(0)
}
const server = new rpc.Server(url, { timeout: 20000 })
const save = () => {
  assert(mode === '--deploy' && !archived)
  fs.mkdirSync('evidence/launches', { recursive: true })
  fs.writeFileSync(file + '.tmp', json(journal))
  fs.renameSync(file + '.tmp', file)
}
if (mode === '--preflight' || mode === '--deploy') {
  const existing = !operations.strategy || journal.tx.strategy?.status === 'SUCCESS'
  const stamp = await launchPreflight(server, ids.asset, existing ? ids.strategy : undefined)
  const accounts = new Set([config.deployer, ...Object.values(k)])
  await Promise.all([...accounts].map(async (key) => {
    const account = await server.getAccount(key)
    assert.equal(account.accountId(), key)
  }))
  assert(fresh(stamp))
  console.log(
    existing ? 'Testnet WASM, accounts and strategy verified' : 'Testnet WASM and accounts verified',
    stamp.ledger,
  )
  if (mode === '--preflight') process.exit(0)
} else assert.equal((await server.getNetwork()).passphrase, network)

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

const signers = { deployer: config.deployer, operator: k.operator }
const alias = (who) => {
  const label = process.env[who === 'operator' ? 'FT_OPERATOR_ALIAS' : 'FT_DEPLOYER_ALIAS']
  assert(
    label && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,47}$/.test(label),
    'Set local FT_DEPLOYER_ALIAS and FT_OPERATOR_ALIAS',
  )
  return label
}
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
    const raw = new TransactionBuilder(await server.getAccount(signers[who]), {
      networkPassphrase: network,
      fee: '10000',
    })
      .addOperation(op)
      .setTimeout(90)
      .build()
    const sim = await server.simulateTransaction(raw)
    assert(rpc.Api.isSimulationSuccess(sim) && sim.result && !sim.restorePreamble, sim.error)
    if (name !== 'bind') assert.equal(scValToNative(sim.result.retval), ids[name])
    const tx = rpc.assembleTransaction(raw, sim).build()
    checkOperation(tx, op)
    assert.equal(tx.source, signers[who])
    assert(BigInt(tx.fee) < 100000000n)
    assert.equal(tx.networkPassphrase, network)
    assert(Number(tx.timeBounds.maxTime) > Date.now() / 1000 + 5)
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
    assert(
      Keypair.fromPublicKey(signers[who]).verify(signed.hash(), signed.signatures[0].signature),
    )
    const hash = hex(tx.hash())
    journal.tx[name] = { hash, source: signers[who], status: 'ATTEMPTING' }
    save()
    console.log(name, hash)
    const sent = await server.sendTransaction(signed)
    assert.equal(sent.hash, hash)
    assert(['PENDING', 'DUPLICATE'].includes(sent.status), sent.status)
  }
  const item = journal.tx[name]
  const t = await confirmed(item.hash)
  checkEnvelope(config, k, name, op, { ...item, envelope: t.envelopeXdr.toXdr('base64') })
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
  assert(!archived)
  for (const [name, digest] of Object.entries(wasm))
    assert.equal(hex(sha(fs.readFileSync('.build/' + name + '.wasm'))), digest)
  for (const who of ['deployer', 'operator']) {
    assert.equal(cli(['keys', 'address', alias(who)]), signers[who])
  }
  for (const [name, op] of Object.entries(operations)) {
    if (name === 'bind') break
    await submit(name, 'deployer', op)
  }
  if (!journal.tx.bind) {
    const rejected = await passport('testnet', ids.vault)
    assert.equal(rejected.status, 'unknown')
    const before = await readLedger(server, ids.vault, true)
    inspect(before, false)
    journal.unbound = { status: rejected.status, ...before }
    save()
    console.log('Unbound vault rejected at', before.stamp.ledger)
  }

  await submit('bind', 'operator', operations.bind)
}

assert(
  Object.keys(operations).every((name) => journal.tx[name]?.status === 'SUCCESS'),
  'Incomplete launch journal',
)
if (mode === '--rpc') {
  for (const name of Object.keys(operations)) {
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

const current = await passport('testnet', ids.vault)
assert.equal(current.status, 'verified')
assert.equal(current.manager, ids.policy)
assert.equal(current.strategy, ids.strategy)
assert.equal(current.asset, ids.asset)
assert.equal(current.cap, terms.cap)
assert.equal(current.delay, terms.delay)
assert.deepEqual(current.roles, { ...input.roles, router: k.issuer })
const show = (p) => console.log(p.vault, p.manager, p.status, p.fee, p.cap, p.delay, p.ledger)
if (archived) {
  const [original, control] = await Promise.all(
    [p2.ids.vault, p2.ids.control].map((id) => passport('testnet', id)),
  )
  assert(matchesDemo(original))
  assert.equal(matchesDemo(current), false)
  assert.equal(control.status, 'unknown')
  show(original)
  console.log('Unprotected control:', control.status)
}
show(current)
if (mode === '--deploy' && !archived && !journal.bound) {
  const after = await readLedger(server, ids.vault, true)
  inspect(after, true)
  assert.equal(current.fee, terms.initial)
  journal.bound = after
  journal.passports = { current }
  save()
}

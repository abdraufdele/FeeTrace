// Single-use P8 proof. Only sign preselected Testnet calls for the bound P8 launch.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
import {
  rpc,
  Operation,
  xdr as X,
  Contract,
  Address,
  Keypair,
  nativeToScVal as val,
  scValToNative as native,
  TransactionBuilder as TB,
} from '@stellar/stellar-sdk'
import { network, url as endpoint, hex, sha, plan, checkEnvelope } from './launch-plan.mjs'
import { passport } from '../src/sdk.ts'
import { fresh } from '../src/ledger.ts'
import input from '../examples/p8.json' with { type: 'json' }
import launch from '../evidence/launches/testnet-p8-notice.json' with { type: 'json' }
import p2 from '../evidence/testnet.json' with { type: 'json' }
import p6 from '../evidence/launch-verify.json' with { type: 'json' }

const { config, operations, k: roles } = plan(input)
assert.deepEqual(config, launch.config)
for (const [name, op] of Object.entries(operations)) {
  assert.equal(launch.tx[name].status, 'SUCCESS')
  checkEnvelope(config, roles, name, op, launch.tx[name])
}
const { ids } = config,
  k = p2.keys
assert.equal(ids.vault, 'CC5OTADNBCG2HAKPBCJNG373L3EAF75VVCZGYSY4ENML2BU4OTM35KZ6')
for (const id of [ids.vault, ids.strategy, ids.policy])
  assert(![...Object.values(p2.ids), ...Object.values(p6.config.ids)].includes(id))
const r = new rpc.Server(endpoint, { timeout: 18000 })
const file = 'evidence/p8.json'
const json = (x) => JSON.stringify(x, (_, v) => (typeof v === 'bigint' ? v.toString() : v), 2)
const d = fs.existsSync(file)
  ? JSON.parse(fs.readFileSync(file))
  : { network, ids, synthetic: true, tx: {}, simulations: {} }
assert.deepEqual(d.ids, ids)
assert.equal(d.network, network)
const save = () => {
  fs.writeFileSync(file + '.tmp', json(d) + '\n')
  fs.renameSync(file + '.tmp', file)
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const alias = (name) => 'ft-' + p2.run + '-' + name

function cli(args, input) {
  const p = spawnSync(
    process.platform === 'win32' ? 'wsl.exe' : 'stellar',
    [...(process.platform === 'win32' ? ['-e', './.build/stellar'] : []), '--quiet', ...args],
    { input, encoding: 'utf8', timeout: 30000 },
  )
  if (p.status !== 0)
    throw Error('Stellar CLI failed: ' + args.slice(0, 2).join(' ') + ' ' + p.status)
  return p.stdout.trim()
}

const addr = (a) => new Address(a).toScVal()
const u = (n) => val(n, { type: 'u32' }),
  big = (n) => val(BigInt(n), { type: 'u64' }),
  i = (n) => val(BigInt(n), { type: 'i128' })
const sym = (s) => val(s, { type: 'symbol' }),
  vec = (...items) => X.ScVal.scvVec(items)
const call = (id, fn, ...args) => new Contract(id).call(fn, ...args)
async function build(who, ops, timeout = 90) {
  const b = new TB(await r.getAccount(k[who]), { networkPassphrase: network, fee: '10000' })
  for (const op of [ops].flat()) b.addOperation(op)
  return b.setTimeout(timeout).build()
}
async function confirm(label) {
  const t = d.tx[label]
  for (let n = 0; n < 35; n++) {
    const q = await r.getTransaction(t.hash)
    if (q.status === 'NOT_FOUND') {
      await sleep(2000)
      continue
    }
    Object.assign(t, {
      status: q.status,
      ledger: q.ledger,
      time: q.createdAt,
      feeStroops: q.resultXdr.feeCharged.toString(),
    })
    assert.equal(q.txHash, t.hash)
    assert.equal(q.envelopeXdr.toXdr('base64'), t.envelope)
    t.resultXdr = q.resultXdr.toXdr('base64')
    t.meta = q.resultMetaXdr.toXdr('base64')
    if (q.returnValue) t.result = native(q.returnValue)
    t.events = q.events.contractEventsXdr.flat().map((ev) => ev.toXdr('base64'))
    save()
    console.log(label, t.status, t.ledger, t.hash)
    assert.equal(t.status, 'SUCCESS')
    return t
  }
  throw Error('Unconfirmed ' + label)
}
async function send(label, who, ops, guard) {
  if (d.tx[label]) return d.tx[label].status === 'SUCCESS' ? d.tx[label] : confirm(label)
  const head = await r.getLatestLedger()
  assert(fresh({ ledger: head.sequence, time: Number(head.closeTime) }))
  console.log('Preparing', label)
  let tx = await build(who, ops, guard ? 45 : 90),
    sim
  assert.equal(process.argv[2], '--run')
  {
    sim = await r.simulateTransaction(tx)
    if (sim.error) throw Error(label + ' ' + sim.error)
    assert(!sim.restorePreamble)
    for (const a of sim.result.auth)
      assert.equal(a.credentials.type, 'sorobanCredentialsSourceAccount')
    tx = rpc.assembleTransaction(tx, sim).build()
  }
  const [op] = tx.toEnvelope().value.tx.operations
  assert.equal(tx.operations.length, 1)
  assert.equal(op.sourceAccount, null)
  assert.equal(op.body.value.hostFunction.toXdr('hex'), ops.body.value.hostFunction.toXdr('hex'))
  assert(BigInt(tx.fee) < 10000000n)
  if (guard) await guard(tx, sim)
  assert.equal(tx.source, k[who])
  assert.equal(tx.networkPassphrase, network)
  assert(Number(tx.timeBounds.maxTime) > Date.now() / 1000 + 5)
  const signed = TB.fromXDR(
    cli(
      [
        'tx',
        'sign',
        '--sign-with-key',
        alias(who),
        '--rpc-url',
        endpoint,
        '--network-passphrase',
        network,
      ],
      tx.toXdr(),
    ),
    network,
  )
  assert.equal(hex(signed.hash()), hex(tx.hash()))
  assert.equal(signed.signatures.length, 1)
  const hash = hex(tx.hash())
  assert(Keypair.fromPublicKey(k[who]).verify(tx.hash(), signed.signatures[0].signature))
  d.tx[label] = { hash, who, envelope: signed.toXdr(), status: 'ATTEMPTING' }
  save()
  const res = await r.sendTransaction(signed)
  assert.equal(res.hash, hash)
  d.tx[label].status = res.status
  save()
  if (!['PENDING', 'DUPLICATE'].includes(res.status)) throw Error(json(res.errorResult))
  return confirm(label)
}
async function read(id, fn, ...args) {
  const tx = await build('saver', call(id, fn, ...args))
  const sim = await r.simulateTransaction(tx)
  if (sim.error) throw Error(fn + ' ' + sim.error)
  return native(sim.result.retval)
}

async function snapshot(label) {
  if (d[label]) return d[label]
  const names = ['saver', 'vault', 'strategy', 'receiver', 'protocol']
  const ledger = await r.getLatestLedger()
  const results = await Promise.all([
    ...names.map((name) => read(ids.asset, 'balance', addr(k[name] || ids[name]))),
    read(ids.vault, 'balance', addr(k.saver)),
    read(ids.vault, 'balance', addr(ids.vault)),
    read(ids.vault, 'total_supply'),
    read(ids.strategy, 'balance', addr(ids.vault)),
    read(ids.vault, 'get_fees'),
    read(ids.policy, 'policy'),
  ])
  const [
    saver,
    vault,
    strategy,
    receiver,
    protocol,
    shares,
    minimum,
    supply,
    position,
    fees,
    policy,
  ] = results
  const end = await r.getLatestLedger()
  d[label] = {
    from: ledger.sequence,
    to: end.sequence,
    time: end.closeTime,
    saver,
    vault,
    strategy,
    receiver,
    protocol,
    shares,
    minimum,
    supply,
    position,
    fees,
    policy,
  }
  console.log(label, end.sequence, String(saver), String(shares), String(position), fees)
  save()
  return d[label]
}
async function report(label) {
  if (!d[label]) {
    const entry = await r.getContractData(ids.vault, vec(sym('Report'), addr(ids.strategy)))
    d[label] = {
      xdr: entry.val.toXdr('base64'),
      modified: entry.lastModifiedLedgerSeq,
      ...native(entry.val.value.val),
    }
    console.log(label, String(d[label].locked_fee))
    save()
  }
  return d[label]
}
async function exit(label, shares) {
  if (d.tx[label]) return send(label, 'saver')
  const account = addr(k.saver)
  const [quote, balance, liquid, policy, ledger] = await Promise.all([
    read(ids.vault, 'get_asset_amounts_per_shares', i(shares)),
    read(ids.vault, 'balance', account),
    read(ids.asset, 'balance', addr(ids.vault)),
    read(ids.policy, 'policy'),
    r.getLatestLedger(),
  ])
  const [min] = quote
  assert(quote.length === 1 && min === shares && balance >= shares && liquid >= min)
  assert.equal(policy.pending[0], 'Change')
  assert.equal(policy.rate, 800)
  const op = call(ids.vault, 'withdraw', i(shares), vec(i(min)), account)
  const expected = op.toXdr('base64')
  const t = await send(label, 'saver', op, async (tx, sim) => {
    assert.equal(tx.toEnvelope().value.tx.operations[0].body.type, 'invokeHostFunction')
    const raw = X.Operation.fromXdr(expected, 'base64')
    const actual = tx.toEnvelope().value.tx.operations[0].body.value
    assert.equal(actual.hostFunction.toXdr('base64'), raw.body.value.hostFunction.toXdr('base64'))
    assert.deepEqual(native(sim.result.retval), [min])
    const [latest, current, exact] = await Promise.all([
      r.getLatestLedger(),
      read(ids.policy, 'policy'),
      r.simulateTransaction(tx, undefined, 'enforce'),
    ])
    if (exact.error) throw Error(exact.error)
    assert.deepEqual(native(exact.result.retval), [min])
    assert.deepEqual(current, policy)
    assert(sim.latestLedger >= ledger.sequence && exact.latestLedger >= sim.latestLedger)
    assert(latest.sequence - ledger.sequence <= 4 && latest.sequence >= ledger.sequence)
    const expiry = Number(tx.timeBounds.maxTime)
    assert(expiry > Number(latest.closeTime) && expiry <= Number(ledger.closeTime) + 70)
    assert(expiry < Number(policy.pending[1].earliest))
    d[label + 'Intent'] = {
      account: k.saver,
      network,
      vault: ids.vault,
      asset: ids.asset,
      shares,
      min,
      balance,
      liquid,
      policy,
      ledger: ledger.sequence,
      time: ledger.closeTime,
      simulation: sim.latestLedger,
      enforced: exact.latestLedger,
      expiry,
      unsignedHash: hex(tx.hash()),
    }
    save()
  })
  assert.equal(BigInt(t.result[0]), min)
  assert.equal(t.hash, d[label + 'Intent'].unsignedHash)
  return t
}

async function checkedPassport(label, fee, pending = false) {
  const p = await passport('testnet', ids.vault)
  assert.equal(p.status, 'verified')
  assert.deepEqual(
    [p.manager, p.asset, p.strategy, p.fee, p.cap, p.delay, p.upgradeable],
    [ids.policy, ids.asset, ids.strategy, fee, 1250, 120, false],
  )
  assert.equal(Boolean(p.pending), pending)
  if (pending) assert.equal(p.pending.new, 1100)
  if (!d[label] && process.argv[2] === '--run') {
    d[label] = p
    save()
  }
  console.log(label, p.ledger, p.fee)
}
async function reject(label, who, op, code) {
  if (d.simulations[label]) return
  const tx = await build(who, op)
  if (who === 'operator') {
    const auth = new X.SorobanAuthorizationEntry({
      credentials: X.SorobanCredentials.sorobanCredentialsSourceAccount(),
      rootInvocation: new X.SorobanAuthorizedInvocation({
        function: X.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
          op.body.value.hostFunction.value,
        ),
        subInvocations: [],
      }),
    })
    return simulate(
      await build(
        who,
        Operation.invokeHostFunction({ func: op.body.value.hostFunction, auth: [auth] }),
      ),
    )
  }
  return simulate(tx)
  async function simulate(unsigned) {
    const sim = await r.simulateTransaction(unsigned, undefined, 'enforce')
    assert.match(sim.error, new RegExp('Contract, #' + code + '\\b'))
    d.simulations[label] = {
      submitted: false,
      authMode: 'enforce',
      ledger: sim.latestLedger,
      envelope: unsigned.toXdr(),
      error: sim.error,
    }
    console.log(label, sim.latestLedger, sim.error.split('\n')[0])
    save()
  }
}

const deposit = 2000000000n,
  invested = 1576800000n,
  shares = 100000000n
async function fund() {
  await checkedPassport('beforeFunding', 800)
  assert.equal(await read(ids.asset, 'decimals'), 7)
  const initial = await snapshot('initial')
  assert(BigInt(initial.saver) >= deposit)
  for (const key of ['vault', 'strategy', 'position', 'shares', 'supply'])
    assert.equal(BigInt(initial[key]), 0n)
  await send('reserve', 'issuer', call(ids.asset, 'mint', addr(ids.strategy), i(10000000)))
  await send(
    'deposit',
    'saver',
    call(
      ids.vault,
      'deposit',
      vec(i(deposit)),
      vec(i(deposit)),
      addr(k.saver),
      X.ScVal.scvBool(false),
    ),
  )
  await send(
    'invest',
    'rebalance',
    call(
      ids.vault,
      'rebalance',
      addr(k.rebalance),
      vec(vec(sym('Invest'), addr(ids.strategy), i(invested))),
    ),
  )
  const a = await snapshot('invested')
  assert.equal(BigInt(a.saver), BigInt(initial.saver) - deposit)
  assert.equal(BigInt(a.position), invested)
  assert.equal(BigInt(a.strategy), invested + 10000000n)
  assert.equal(BigInt(a.vault), deposit - invested)
  assert.equal(BigInt(a.shares), deposit - 1000n)
  const base = await report('baseReport')
  assert.equal(BigInt(base.prev_balance), invested)
  assert.equal(BigInt(base.locked_fee), 0n)
  await reject('aboveCap', 'operator', call(ids.policy, 'schedule', big(1), u(1251)), 5)
}
async function notice() {
  const t = await send('schedule', 'operator', call(ids.policy, 'schedule', big(1), u(1100)))
  const due = Number(t.time) + 120
  assert.equal(Number(t.result.earliest), due)
  await reject('early', 'saver', call(ids.policy, 'execute', big(1)), 7)
  await checkedPassport('pending', 800, true)
  const out = await exit('noticeExit', shares)
  assert(Number(out.time) < due && out.ledger > t.ledger)
  const a = await snapshot('duringNotice')
  assert.equal(BigInt(a.saver), BigInt(d.invested.saver) + shares)
  assert.equal(BigInt(a.shares), deposit - 1000n - shares)
  assert.equal(BigInt(a.supply), deposit - shares)
  assert.equal(BigInt(a.vault), deposit - invested - shares)
  assert.equal(a.fees[0], 800)
  return due
}

async function checkpoint(due) {
  for (;;) {
    const ledger = await r.getLatestLedger()
    const left = due - Number(ledger.closeTime)
    console.log('Ledger', ledger.sequence, 'seconds until eligible', left)
    if (left <= 0) break
    await sleep(Math.min(20000, left * 1000 + 500))
  }
  await send(
    'harvest',
    'rebalance',
    call(ids.strategy, 'harvest', addr(ids.vault), X.ScVal.scvVoid()),
  )
  const before = await snapshot('eligible')
  assert.equal(before.policy.pending[0], 'Change')
  assert.equal(before.fees[0], 800)
  const gain = BigInt(before.position) - invested
  assert(gain > 0n)
  const elapsed = BigInt(d.tx.harvest.time) - BigInt(d.tx.invest.time)
  assert.equal(gain, (invested * 1000n * elapsed) / (31536000n * 10000n))
  const stored = await report('beforeExecute')
  assert.equal(BigInt(stored.prev_balance), invested)
  assert.equal(BigInt(stored.locked_fee), 0n)
  const [preview] = await read(ids.vault, 'report')
  assert.equal(preview.gains_or_losses, gain)
  d.simulatedReport = preview
  save()
  await checkedPassport('due', 800, true)
  await send('execute', 'saver', call(ids.policy, 'execute', big(1)))
  await finish()
}

async function finish() {
  const a = await snapshot('executed')
  const gain = BigInt(d.eligible.position) - invested
  const locked = (gain * 800n) / 10000n
  const rep = await report('afterExecute')
  assert.equal(rep.modified, d.tx.execute.ledger)
  assert.equal(BigInt(rep.locked_fee), locked)
  assert.equal(BigInt(rep.gains_or_losses), 0n)
  assert.equal(BigInt(rep.prev_balance), invested + gain)
  assert.equal(a.policy.pending[0], 'Empty')
  assert.equal(a.policy.rate, 1100)
  assert.deepEqual(a.fees, [1100, 2500])
  assert(Number(d.tx.execute.time) >= Number(d.tx.schedule.result.earliest))

  assert.notEqual(locked, (gain * 1100n) / 10000n)
  await checkedPassport('after', 1100)
  d.checkpoint = { gain, locked, oldBps: 800, newBps: 1100, atNewRate: (gain * 1100n) / 10000n }
  save()
  console.log('Testnet checkpoint', json(d.checkpoint))
}

// As in the P2 checker, compare all state changes including entry types,
// independent of RPC ordering and node-local execution time. Keep original XDR.
function metadataDigest(xdr) {
  const m = X.TransactionMeta.fromXdr(xdr, 'base64')
  const diagnostics = m.value.diagnosticEvents
  const index = diagnostics.findIndex(
    (e) =>
      e.event.body.value.topics.map((x) => native(x)).join('/') ===
      'core_metrics/invoke_time_nsecs',
  )
  if (index >= 0) diagnostics.splice(index, 1)
  for (const op of m.value.operations)
    op.changes.sort((a, b) => Buffer.compare(a.toXdr(), b.toXdr()))
  return hex(sha(m.toXdr()))
}
assert.equal((await r.getNetwork()).passphrase, network)
if (process.argv[2] === '--run') {
  assert(!d.checkpoint, 'P8 already complete')
  for (const role of ['issuer', 'operator', 'saver', 'rebalance'])
    assert.equal(cli(['keys', 'address', alias(role)]), k[role])
  if (d.tx.execute) {
    await send('execute', 'saver')
    await finish()
  } else {
    await fund()
    await checkpoint(await notice())
  }
} else {
  const archive = process.argv[2] === '--archive'
  assert(archive || process.argv[2] === '--verify')
  const deployment = {}
  assert(d.checkpoint)
  for (const [label, t] of Object.entries({ ...launch.tx, ...d.tx })) {
    const q = await r.getTransaction(t.hash)
    assert.equal(q.status, 'SUCCESS')
    assert.equal(q.txHash, t.hash)
    assert.equal(q.ledger, t.ledger)
    assert.equal(q.createdAt, t.time)
    assert.equal(q.resultXdr.feeCharged.toString(), t.feeStroops)
    assert.equal(q.envelopeXdr.toXdr('base64'), t.envelope)
    assert.deepEqual(
      q.events.contractEventsXdr.flat().map((e) => e.toXdr('base64')),
      t.events,
    )
    if (launch.tx[label])
      deployment[label] = {
        hash: q.txHash,
        resultXdr: q.resultXdr.toXdr('base64'),
        meta: q.resultMetaXdr.toXdr('base64'),
      }
    if (d.tx[label]) {
      assert.equal(q.resultXdr.toXdr('base64'), t.resultXdr)
      assert.equal(
        metadataDigest(q.resultMetaXdr.toXdr('base64')),
        metadataDigest(t.meta),
        label + ' metadata',
      )
    }
    console.log('Matched', label, t.ledger)
  }
  await checkedPassport('after', 1100)
  const path = 'evidence/p8-launch-xdr.json'
  if (archive) fs.writeFileSync(path, json(deployment) + '\n', { flag: 'wx' })
  else {
    const local = JSON.parse(fs.readFileSync(path))
    for (const [name, item] of Object.entries(deployment)) {
      assert.equal(item.hash, local[name].hash)
      assert.equal(item.resultXdr, local[name].resultXdr)
      assert.equal(metadataDigest(item.meta), metadataDigest(local[name].meta), name + ' metadata')
    }
  }
}

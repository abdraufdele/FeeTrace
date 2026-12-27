// abdraufdele - disposable Testnet proof. Run from repo root.
const S = require('@stellar/stellar-sdk'),
  {
    rpc,
    xdr: X,
    Operation: Op,
    Address,
    Networks,
    TransactionBuilder: TB,
    Contract,
    Asset,
    StrKey,
    scValToNative: native,
  } = S
const fs = require('node:fs'),
  assert = require('node:assert/strict'),
  crypto = require('node:crypto'),
  { spawnSync } = require('node:child_process')
const endpoint = 'https://soroban-testnet.stellar.org',
  network = 'Test SDF Network ; September 2015'
const r = new rpc.Server(endpoint, { timeout: 18000 }),
  sleep = (ms) => new Promise((res) => setTimeout(res, ms))
const mode = process.argv[2],
  file = 'evidence/testnet.json'
const sha = (b) => crypto.createHash('sha256').update(b).digest(),
  hex = (b) => Buffer.from(b).toString('hex')
assert(
  [
    'init',
    'upload',
    'create',
    'inspect',
    'bind',
    'fund',
    'notice',
    'checkpoint',
    'verify',
    'all',
  ].includes(mode),
  'Specify a P2 stage or all',
)
const json = (a) => JSON.stringify(a, (_, v) => (typeof v === 'bigint' ? v.toString() : v), 2)
const d = fs.existsSync(file)
  ? JSON.parse(fs.readFileSync(file))
  : {
      network,
      endpoint,
      run: crypto.randomBytes(6).toString('hex'),
      keys: {},
      tx: {},
      ids: {},
      simulations: {},
    }
const save = () => {
  fs.writeFileSync(file + '.tmp', json(d) + '\n')
  fs.renameSync(file + '.tmp', file)
}
const ids = d.ids,
  k = d.keys
function cli(args, input) {
  const p = spawnSync(
    process.platform === 'win32' ? 'wsl.exe' : 'stellar',
    [...(process.platform === 'win32' ? ['-e', './.build/stellar'] : []), '--quiet', ...args],
    { input, encoding: 'utf8', timeout: 30000 },
  )
  if (p.status !== 0) throw Error('Stellar CLI failed: ' + args.slice(0, 2).join(' ') + ' ' + p.status)
  return p.stdout.trim()
}
const alias = (name) => 'ft-' + d.run + '-' + name
async function init() {
  assert.equal(network, Networks.TESTNET)
  assert.equal(network, d.network)
  assert.equal(endpoint, d.endpoint)
  const net = await r.getNetwork()
  assert.equal(net.passphrase, network)
  const latest = await r.getLatestLedger()
  assert(Math.abs(Date.now() / 1000 - Number(latest.closeTime)) < 60, 'stale RPC')
  console.log('Testnet', net.protocolVersion, latest.sequence, latest.closeTime)
  if (!d.started) {
    d.started = { sequence: latest.sequence, closeTime: latest.closeTime }
    d.protocol = net.protocolVersion
    save()
  }
  for (const name of [
    'issuer',
    'saver',
    'operator',
    'rebalance',
    'emergency',
    'receiver',
    'protocol',
  ]) {
    if (!k[name]) {
      cli(['keys', 'generate', alias(name)])
      const pub = cli(['keys', 'address', alias(name)])
      assert(StrKey.isValidEd25519PublicKey(pub))
      k[name] = pub
      save()
    }
  }
  assert.equal(new Set(Object.values(k)).size, 7)
  d.started = { sequence: d.started.sequence, closeTime: d.started.closeTime }
  save()
  if (!d.funded) {
    try {
      await r.getAccount(k.issuer)
      d.funded = true
      save()
      return
    } catch (e) {
      if (!String(e).includes('not found')) throw e
    }
    const res = await fetch('https://friendbot.stellar.org/?addr=' + k.issuer, {
      signal: AbortSignal.timeout(30000),
    })
    console.log('Friendbot', res.status)
    if (!res.ok) console.log((await res.text()).slice(0, 180))
    for (let attempt = 0; attempt < 15; attempt++) {
      await sleep(3000)
      try {
        await r.getAccount(k.issuer)
        d.funded = true
        save()
        return
      } catch (e) {
        if (!String(e).includes('not found')) throw e
      }
    }
    throw Error('Friendbot funding not visible')
  }
}
async function main() {
  await init()
  if (mode === 'init') return
  await deploy()
}
main().catch((err) => {
  console.error(
    String(err).slice(0, 1300),
    err.stack
      ?.split('\n')
      .filter((x) => x.includes('run.cjs'))
      .slice(-4),
  )
  process.exitCode = 1
})

const addr = (a) => new Address(a).toScVal(),
  val = (v, type) => S.nativeToScVal(v, { type })
const u = (n) => val(n, 'u32'),
  big = (n) => val(BigInt(n), 'u64'),
  i = (n) => val(BigInt(n), 'i128')
const sym = (s) => val(s, 'symbol'),
  str = (s) => val(s, 'string'),
  bool = (b) => X.ScVal.scvBool(b),
  vec = (...vs) => X.ScVal.scvVec(vs)
const map = (...pairs) => X.ScVal.scvMap(pairs.map(([key, val]) => new X.ScMapEntry({ key, val })))
const call = (id, fn, ...args) => new Contract(id).call(fn, ...args)
const wasm = {
  feetrace: 'e373c952ccf4f6a3a2904986db3452a1ba678c857a1a26364ae2edfc5848dc04',
  defindex_vault: 'f635f378297b3abef3366ac3571c0af6b2d7c3cc5e8e29d9fa61f2d467c15ac8',
  fixed_apr_strategy: '0bebf8f004962fcb803955a26f614732c529ced2d8a3c9dc8406a1b72d646bdf',
}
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
    if (label === 'execute' && q.status === 'SUCCESS')
      fs.writeFileSync('evidence/execute-meta.xdr', q.resultMetaXdr.toXdr('base64') + '\n')
    if (q.returnValue) t.result = native(q.returnValue)
    t.events = q.events.contractEventsXdr.flat().map((ev) => ev.toXdr('base64'))
    save()
    console.log(label, t.status, t.ledger, t.hash)
    assert.equal(t.status, 'SUCCESS')
    return t
  }
  throw Error('Unconfirmed ' + label)
}
async function send(label, who, ops, classic = false, guard) {
  if (d.tx[label]) return d.tx[label].status === 'SUCCESS' ? d.tx[label] : confirm(label)
  console.log('Preparing', label)
  let tx = await build(who, ops, guard ? 45 : 90),
    sim
  if (!classic) {
    sim = await r.simulateTransaction(tx)
    if (sim.error) throw Error(label + ' ' + sim.error)
    assert(!sim.restorePreamble)
    for (const a of sim.result.auth) assert.equal(a.credentials.type, 'sorobanCredentialsSourceAccount')
    tx = rpc.assembleTransaction(tx, sim).build()
  }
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
  d.tx[label] = { hash, who, status: 'ATTEMPTING' }
  save()
  const res = await r.sendTransaction(signed)
  assert.equal(res.hash, hash)
  d.tx[label].status = res.status
  save()
  if (!['PENDING', 'DUPLICATE'].includes(res.status)) throw Error(json(res.errorResult))
  return confirm(label)
}
function predict(name) {
  const salt = sha(d.run + name)
  const address = new Address(k.issuer)
  const pre = X.ContractIdPreimage.contractIdPreimageFromAddress(
    new X.ContractIdPreimageFromAddress({ address: address.toScAddress(), salt }),
  )
  const full = X.HashIdPreimage.envelopeTypeContractId(
    new X.HashIdPreimageContractId({ networkId: sha(network), contractIdPreimage: pre }),
  )
  const id = StrKey.encodeContract(sha(full.toXdr()))
  if (ids[name]) assert.equal(ids[name], id)
  ids[name] = id
  return { salt, address }
}
async function deploy() {
  const asset = new Asset('FTUSD', k.issuer)
  ids.asset = asset.contractId(network)
  d.asset = 'FTUSD:' + k.issuer
  d.wasm = wasm
  for (const name of ['strategy', 'vault', 'policy', 'control']) predict(name)
  save()
  await send(
    'fundAccounts',
    'issuer',
    Object.keys(k)
      .filter((n) => n !== 'issuer')
      .map((n) => Op.createAccount({ destination: k[n], startingBalance: '100' })),
    true,
  )
  await send('trust', 'saver', Op.changeTrust({ asset }), true)
  await send('issue', 'issuer', Op.payment({ destination: k.saver, asset, amount: '1000' }), true)
  await send('createAsset', 'issuer', Op.createStellarAssetContract({ asset }))
  for (const [name, hash] of Object.entries(wasm)) {
    const code = fs.readFileSync('.build/' + name + '.wasm')
    assert.equal(hex(sha(code)), hash)
    await send('upload_' + name, 'issuer', Op.uploadContractWasm({ wasm: code }))
  }
  if (mode === 'upload') return
  await create()
}

const delay = 180,
  invested = 3153600000n
async function create() {
  const publish = async (name, code, ...constructorArgs) => {
    const result = await send(
      'deploy_' + name,
      'issuer',
      Op.createCustomContract({
        ...predict(name),
        wasmHash: Buffer.from(wasm[code], 'hex'),
        constructorArgs,
      }),
    )
    assert.equal(result.result, ids[name])
  }
  await publish('strategy', 'fixed_apr_strategy', addr(ids.asset), vec(u(1000)))
  await publish('policy', 'feetrace', addr(k.operator), addr(ids.vault), u(2000), big(delay), u(1000))
  for (const name of ['vault', 'control']) {
    const roles = map(
      ...[k.emergency, k.receiver, name === 'vault' ? ids.policy : k.operator, k.rebalance].map(
        (v, j) => [u(j), addr(v)],
      ),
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
              [sym('paused'), bool(false)],
            ),
          ),
        ],
      ),
    )
    const metadata = map(
      [str('name'), str('FeeTrace ' + name)],
      [str('symbol'), str(name === 'vault' ? 'FTV' : 'FTC')],
    )
    // Single-asset demo. An account in the router slot disables contract swaps.
    await publish(
      name,
      'defindex_vault',
      assets,
      roles,
      u(1000),
      addr(k.protocol),
      u(2500),
      addr(k.issuer),
      metadata,
      bool(false),
    )
  }
  if (mode === 'create') return
  await bootstrap()
}

async function read(id, fn, ...args) {
  const tx = await build('saver', call(id, fn, ...args))
  const sim = await r.simulateTransaction(tx)
  if (sim.error) throw Error(fn + ' ' + sim.error)
  return native(sim.result.retval)
}
async function instance(name) {
  const entry = await r.getContractData(ids[name], X.ScVal.scvLedgerKeyContractInstance())
  const inst = entry.val.value.val.value
  const hash = hex(inst.executable.wasmHash.toXdr())
  const data = Object.fromEntries(
    inst.storage.map(({ key, val }) => [String(native(key)), native(val)]),
  )
  const code = await r.getLedgerEntries(
    X.LedgerKey.contractCode(new X.LedgerKeyContractCode({ hash: inst.executable.wasmHash })),
  )
  assert.equal(code.entries.length, 1)
  assert.equal(hex(sha(code.entries[0].val.value.code)), hash)
  return {
    hash,
    data,
    ledger: code.latestLedger,
    modified: entry.lastModifiedLedgerSeq,
    liveUntil: entry.liveUntilLedgerSeq,
    codeLiveUntil: code.entries[0].liveUntilLedgerSeq,
  }
}
async function inspect() {
  const names = ['vault', 'control', 'strategy', 'policy']
  const entries = await Promise.all(names.map(instance))
  const state = Object.fromEntries(names.map((n, j) => [n, entries[j]]))
  if (mode === 'inspect') console.log(json(state).slice(0, 4500))
  return state
}
async function bootstrap() {
  const state = await inspect()
  if (mode === 'inspect') return
  await verify(state)
}

async function reject(label, who, id, fn, args, pattern, authMode = 'record') {
  if (d.simulations[label]) return
  const tx = await build(who, call(id, fn, ...args))
  const sim = await r.simulateTransaction(tx, undefined, authMode)
  console.log(label, sim.latestLedger, sim.error?.slice(0, 350))
  assert.match(sim.error, pattern)
  d.simulations[label] = {
    submitted: false,
    authMode,
    source: k[who],
    contract: id,
    fn,
    args: args.map((a) => a.toXdr('base64')),
    ledger: sim.latestLedger,
    error: sim.error.slice(0, 1300),
  }
  save()
}
function check(state) {
  for (const [name, hash] of Object.entries({
    policy: wasm.feetrace,
    strategy: wasm.fixed_apr_strategy,
    vault: wasm.defindex_vault,
    control: wasm.defindex_vault,
  })) {
    const s = state[name]
    assert.equal(s.hash, hash)
    assert(s.liveUntil > s.ledger && s.codeLiveUntil > s.ledger)
  }
  for (const name of ['vault', 'control']) {
    const v = state[name].data
    assert.equal(v.Upgradable, false)
    assert.equal(v.Manager, name === 'vault' ? ids.policy : k.operator)
    assert.equal(v.EmergencyManager, k.emergency)
    assert.equal(v.RebalanceManager, k.rebalance)
    assert.equal(v.VaultFeeReceiver, k.receiver)
    assert.equal(v.DeFindexProtocolFeeReceiver, k.protocol)
    assert.equal(v.SoroswapRouter, k.issuer)
    assert.equal(v.DeFindexProtocolFeeRate, 2500)
    assert.equal(v.TotalAssets, 1)
    assert.equal(v.METADATA.decimal, 7)
    assert.deepEqual(v['AssetStrategySet,0'], {
      address: ids.asset,
      strategies: [{ address: ids.strategy, name: 'Synthetic APR', paused: false }],
    })
  }
  const p = state.policy.data.policy
  assert.equal(p.vault, ids.vault)
  assert.equal(p.cap, 2000)
  assert.equal(p.operator, k.operator)
  assert.equal(p.delay, BigInt(delay))
  assert.equal(p.rate, state.vault.data.VaultFee)
  assert.equal(state.strategy.data.Apr, 1000)
  assert.equal(state.strategy.data.UnderlyingAsset, ids.asset)
  if (d.tx.invest?.status === 'SUCCESS')
    assert.equal(
      state.strategy.data['LastHarvestTime,' + ids.vault],
      BigInt((d.tx.harvest || d.tx.invest).time),
    )
}
async function verify(state) {
  check(state)
  if (!d.preBind) {
    assert.equal(state.policy.data.policy.bound, false)
    assert.equal(state.vault.data.VaultFee, 1000)
    assert.equal(state.control.data.VaultFee, 1000)
    d.preBind = state
    save()
  }
  await send('bind', 'operator', call(ids.policy, 'bind', addr(ids.vault)))
  const p = await read(ids.policy, 'policy')
  assert.equal(p.bound, true)
  if (d.tx.execute?.status === 'SUCCESS') return finish()
  assert.equal(p.rate, 1000)
  await send('controlChange', 'operator', call(ids.control, 'lock_fees', u(2500)))
  d.controlFees = await read(ids.control, 'get_fees')
  assert.deepEqual(d.controlFees, [2500, 2500])
  save()
  await reject('aboveCap', 'operator', ids.policy, 'schedule', [big(1), u(2001)], /Contract, #5/)
  await reject('directFee', 'operator', ids.vault, 'lock_fees', [u(2500)], /Error\(Auth,/, 'enforce')
  await reject(
    'rotation',
    'operator',
    ids.vault,
    'set_manager',
    [addr(k.operator)],
    /Error\(Auth,/,
    'enforce',
  )
  await reject(
    'upgrade',
    'operator',
    ids.vault,
    'upgrade',
    [X.ScVal.scvBytes(Buffer.from(wasm.fixed_apr_strategy, 'hex'))],
    /Contract, #126/,
  )
  if (mode === 'bind') return
  await fund()
}

const deposit = (amount) =>
  call(ids.vault, 'deposit', vec(i(amount)), vec(i(amount)), addr(k.saver), bool(false))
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
  const [saver, vault, strategy, receiver, protocol, shares, minimum, supply, position, fees, policy] =
    results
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
  console.log(label, json(d[label]).slice(0, 340))
  save()
  return d[label]
}
async function report(label) {
  if (!d[label]) {
    const entry = await r.getContractData(ids.vault, vec(sym('Report'), addr(ids.strategy)))
    d[label] = { modified: entry.lastModifiedLedgerSeq, ...native(entry.val.value.val) }
    console.log(label, json(d[label]))
    save()
  }
  return d[label]
}
async function fund() {
  assert.equal(await read(ids.asset, 'decimals'), 7)
  for (const role of ['receiver', 'protocol'])
    await send('trust_' + role, role, Op.changeTrust({ asset: new Asset('FTUSD', k.issuer) }), true)
  await send('rewardReserve', 'issuer', call(ids.asset, 'mint', addr(ids.strategy), i(1000000000)))
  const b = await snapshot('initial')
  assert.equal(BigInt(b.saver), 10000000000n)
  assert.equal(BigInt(b.strategy), 1000000000n)
  assert.equal(BigInt(b.supply), 0n)
  await send('deposit', 'saver', deposit(4000000000n))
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
  assert.equal(BigInt(a.position), invested)
  assert.equal(BigInt(a.shares), 3999999000n)
  const base = await report('baseReport')
  assert.equal(BigInt(base.prev_balance), invested)
  assert.equal(BigInt(base.locked_fee), 0n)
  if (mode === 'fund') return
  await notice()
}

async function exit(label, shares, pending) {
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
  assert(quote.length === 1 && min > 0n && balance >= shares && liquid >= min)
  assert.equal(policy.pending[0], pending ? 'Change' : 'Empty')
  assert.equal(policy.rate, pending ? 1000 : 1800)
  const op = call(ids.vault, 'withdraw', i(shares), vec(i(min)), account)
  const expected = op.toXdr('base64')
  const t = await send(label, 'saver', op, false, async (tx, sim) => {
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
    if (pending) assert(expiry < Number(policy.pending[1].earliest))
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
async function notice() {
  const t = await send('schedule', 'operator', call(ids.policy, 'schedule', big(1), u(1800)))
  const due = Number(t.time) + delay
  assert.equal(Number(t.result.earliest), due)
  await reject('early', 'saver', ids.policy, 'execute', [big(1)], /Contract, #7/)
  await send('noticeDeposit', 'saver', deposit(100000000n))
  const out = await exit('noticeExit', 500000000n, true)
  assert(Number(out.time) < due && out.ledger > d.tx.noticeDeposit.ledger)
  const a = await snapshot('duringNotice')
  assert.equal(BigInt(a.shares), 3599999000n)
  assert.equal(a.fees[0], 1000)
  if (mode === 'notice') return
  await checkpoint(due)
}
async function checkpoint(due) {
  for (;;) {
    const ledger = await r.getLatestLedger()
    const left = due - Number(ledger.closeTime)
    console.log('Ledger', ledger.sequence, 'seconds until eligible', left)
    if (left <= 0) break
    await sleep(Math.min(20000, left * 1000 + 500))
  }
  await send('harvest', 'rebalance', call(ids.strategy, 'harvest', addr(ids.vault), X.ScVal.scvVoid()))
  const before = await snapshot('eligible')
  assert.equal(before.policy.pending[0], 'Change')
  assert.equal(before.fees[0], 1000)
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
  await send('execute', 'saver', call(ids.policy, 'execute', big(1)))
  if (mode !== 'checkpoint') await finish()
}

async function finish() {
  const a = await snapshot('executed')
  const gain = BigInt(d.eligible.position) - invested
  const locked = (gain * 1000n) / 10000n
  const rep = await report('afterExecute')
  assert.equal(rep.modified, d.tx.execute.ledger)
  assert.equal(BigInt(rep.locked_fee), locked)
  assert.equal(BigInt(rep.gains_or_losses), 0n)
  assert.equal(BigInt(rep.prev_balance), invested + gain)
  assert.equal(a.policy.pending[0], 'Empty')
  assert.equal(a.policy.rate, 1800)
  assert.deepEqual(a.fees, [1800, 2500])
  assert(Number(d.tx.execute.time) >= Number(d.tx.schedule.result.earliest))
  if (!d.boundState) {
    const state = await inspect()
    check(state)
    assert.equal(state.policy.data.policy.bound, true)
    assert.equal(state.vault.data.VaultFee, 1800)
    d.boundState = state
    save()
  }
  await compareAuth()
  await reject('replay', 'saver', ids.policy, 'execute', [big(1)], /Contract, #6/)
  if (mode === 'verify') return
  await send('distribute', 'receiver', call(ids.vault, 'distribute_fees', addr(k.receiver)))
  const b = await snapshot('distributed')
  const cut = (locked * 2500n) / 10000n
  assert.equal(BigInt(b.protocol), cut)
  assert.equal(BigInt(b.receiver), locked - cut)
  assert.equal(BigInt(b.position), invested + gain - locked)
  const reset = await report('afterDistribution')
  assert.equal(BigInt(reset.locked_fee), 0n)
  await exit('postExit', 100000000n, false)
  const final = await snapshot('final')
  const net = BigInt(d.tx.postExit.result[0])
  assert.equal(net, ((3600000000n + gain - locked) * 100000000n) / 3600000000n)
  assert.equal(BigInt(final.saver), 6400000000n + net)
  assert.equal(BigInt(final.shares), 3499999000n)
  assert.equal(BigInt(final.supply), 3500000000n)
  d.receipt = { gain, locked, cut, receiver: locked - cut, net, synthetic: true }
  save()
  console.log('Confirmed', json(d.receipt))
}

async function compareAuth() {
  if (d.authChecks) return
  const records = []
  for (const [name, fn, args] of [
    ['control', 'lock_fees', [u(2500)]],
    ['vault', 'lock_fees', [u(2500)]],
    ['control', 'set_manager', [addr(k.emergency)]],
    ['vault', 'set_manager', [addr(k.emergency)]],
    ['vault', 'upgrade', [X.ScVal.scvBytes(Buffer.from(wasm.fixed_apr_strategy, 'hex'))]],
    ['policy', 'schedule', [big(2), u(2001)]],
  ]) {
    const op = call(ids[name], fn, ...args)
    const auth = new X.SorobanAuthorizationEntry({
      credentials: X.SorobanCredentials.sorobanCredentialsSourceAccount(),
      rootInvocation: new X.SorobanAuthorizedInvocation({
        function: X.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
          op.body.value.hostFunction.value,
        ),
        subInvocations: [],
      }),
    })
    const tx = await build(
      'operator',
      Op.invokeHostFunction({ func: op.body.value.hostFunction, auth: [auth] }),
    )
    const sim = await r.simulateTransaction(tx, undefined, 'enforce')
    console.log('source auth simulation', name, fn, sim.error || 'success')
    if (name === 'control') assert(!sim.error && sim.result)
    else
      assert.match(
        sim.error,
        name === 'policy'
          ? /Contract, #5/
          : fn === 'upgrade'
            ? /Contract, #126/
            : /Auth, InvalidAction/,
      )
    records.push({
      submitted: false,
      source: k.operator,
      authMode: 'enforce',
      contract: ids[name],
      fn,
      authXdr: auth.toXdr('base64'),
      ledger: sim.latestLedger,
      outcome: sim.error || 'success',
    })
  }
  d.authChecks = records
  save()
}

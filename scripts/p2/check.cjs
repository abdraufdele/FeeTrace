// Read-only local reconciliation. --rpc additionally compares with retained Testnet records.
const S = require('@stellar/stellar-sdk'),
  assert = require('node:assert/strict')
const d = require('../../evidence/testnet.json'),
  { tx, ids, keys: k } = d
const { vault, asset, strategy, policy } = ids,
  { saver } = k
assert.equal(d.network, S.Networks.TESTNET)
const events = (name) =>
  tx[name].events.map((x) => {
    const ev = S.xdr.ContractEvent.fromXdr(x, 'base64')
    return {
      id: S.StrKey.encodeContract(ev.contractId.toXdr()),
      topics: ev.body.value.topics.map(S.scValToNative),
      data: S.scValToNative(ev.body.value.data),
    }
  })
function one(name, id, topic) {
  const e = events(name).filter((e) => e.id === id && e.topics[0] === topic)
  assert.equal(e.length, 1, name + ' ' + topic)
  return e[0]
}
function transfer(name, from, to, amount) {
  const e = events(name).filter(
    (e) => e.id === asset && e.topics[0] === 'transfer' && e.topics[1] === from && e.topics[2] === to,
  )
  assert.equal(e.length, 1)
  assert.equal(e[0].data, amount)
}
const meta = require('node:fs').readFileSync('evidence/execute-meta.xdr', 'ascii').trim()
function checkpoint() {
  const m = S.xdr.TransactionMeta.fromXdr(meta, 'base64')
  const seen = []
  for (const entry of m.value.operations[0].changes) {
    const c = entry.value.data.value
    const id = S.Address.fromScAddress(c.contract).toString()
    const before = entry.type === 'ledgerEntryState'
    if (!before) assert.equal(entry.type, 'ledgerEntryUpdated')
    const rate = before ? 1000 : 1800
    if (c.key.type === 'scvVec') {
      assert.equal(id, vault)
      assert.deepEqual(S.scValToNative(c.key), ['Report', strategy])
      const rep = S.scValToNative(c.val)
      assert.equal(rep.prev_balance, BigInt(before ? d.invested.position : d.eligible.position))
      assert.equal(rep.gains_or_losses, 0n)
      assert.equal(rep.locked_fee, before ? 0n : BigInt(d.afterExecute.locked_fee))
      seen.push('report' + rate)
    } else {
      const inst = c.val.value
      const state = Object.fromEntries(
        inst.storage.map(({ key, val }) => [String(S.scValToNative(key)), S.scValToNative(val)]),
      )
      const hash = Buffer.from(inst.executable.wasmHash.toXdr()).toString('hex')
      if (id === vault) {
        assert.equal(hash, d.wasm.defindex_vault)
        assert.equal(state.Manager, policy)
        assert.equal(state.Upgradable, false)
        assert.equal(state.VaultFee, rate)
        seen.push('vault' + rate)
      } else {
        assert.equal(id, policy)
        assert.equal(hash, d.wasm.feetrace)
        const p = state.policy
        assert.equal(p.rate, rate)
        assert.equal(p.bound, true)
        assert.equal(p.vault, vault)
        assert.equal(p.cap, 2000)
        assert.equal(p.delay, 180n)
        assert.equal(p.operator, k.operator)
        assert.deepEqual(
          p.pending,
          before ? ['Change', one('schedule', policy, 'scheduled').data] : ['Empty'],
        )
        seen.push('policy' + rate)
      }
    }
  }
  assert.deepEqual(seen.sort(), [
    'policy1000',
    'policy1800',
    'report1000',
    'report1800',
    'vault1000',
    'vault1800',
  ])
}
async function validate() {
  checkpoint()
  const server = new S.rpc.Server('https://soroban-testnet.stellar.org')
  const online = process.argv.includes('--rpc')
  if (online) assert.equal((await server.getNetwork()).passphrase, d.network)
  let fees = 0n,
    saverFees = 0n
  for (const [name, t] of Object.entries(tx)) {
    assert.equal(t.status, 'SUCCESS')
    assert.match(t.hash, /^[0-9a-f]{64}$/)
    fees += BigInt(t.feeStroops)
    if (t.who === 'saver') saverFees += BigInt(t.feeStroops)
    if (!online) continue
    const q = await server.getTransaction(t.hash)
    assert.equal(q.status, 'SUCCESS', name)
    if (name === 'execute') {
      // RPC backends can order independent ledger keys differently.
      // Canonicalize key groups, retaining each key's before/after order.
      function digest(m) {
        const changes = m.value.operations[0].changes
        const key = (c) => {
          const item = c.value.data.value
          return item.contract.toXdr('hex') + item.key.toXdr('hex')
        }
        changes.sort((a, b) => key(a).localeCompare(key(b)))
        // Node-local execution duration varies across RPC replicas.
        const diagnostics = m.value.diagnosticEvents
        const index = diagnostics.findIndex(
          (e) => e.event.body.value.topics.map(S.scValToNative).join('/') === 'core_metrics/invoke_time_nsecs',
        )
        if (index !== -1) diagnostics.splice(index, 1)
        return Buffer.from(S.hash(m.toXdr())).toString('hex')
      }
      assert.equal(digest(q.resultMetaXdr), digest(S.xdr.TransactionMeta.fromXdr(meta, 'base64')))
    }
    const envelope = S.TransactionBuilder.fromXDR(q.envelopeXdr.toXdr('base64'), d.network)
    assert.equal(Buffer.from(envelope.hash()).toString('hex'), t.hash)
    assert.equal(envelope.source, k[t.who])
    assert.equal(q.ledger, t.ledger)
    assert.equal(q.createdAt, t.time)
    assert.equal(String(q.resultXdr.feeCharged), t.feeStroops)
    assert.deepEqual(
      q.events.contractEventsXdr.flat().map((e) => e.toXdr('base64')),
      t.events,
    )
    if (q.returnValue)
      assert.deepEqual(
        JSON.parse(
          JSON.stringify(S.scValToNative(q.returnValue) ?? null, (_, v) =>
            typeof v === 'bigint' ? String(v) : v,
          ),
        ),
        t.result ?? null,
      )
  }
  for (const [label, error] of Object.entries({
    aboveCap: 'Contract, #5',
    early: 'Contract, #7',
    directFee: 'Auth, InvalidAction',
    rotation: 'Auth, InvalidAction',
    upgrade: 'Contract, #126',
    replay: 'Contract, #6',
  })) {
    const s = d.simulations[label]
    assert.equal(s.submitted, false)
    assert(s.error.includes(error))
  }
  assert.deepEqual(
    d.authChecks.map((a) => a.outcome),
    [
      'success',
      'HostError: Error(Auth, InvalidAction)',
      'success',
      'HostError: Error(Auth, InvalidAction)',
      'HostError: Error(Contract, #126)',
      'HostError: Error(Contract, #5)',
    ],
  )
  const q = one('schedule', policy, 'scheduled').data
  assert.equal(q.earliest, q.scheduled + 180n)
  assert.equal(q.scheduled, BigInt(tx.schedule.time))
  assert.deepEqual(one('execute', policy, 'executed').data, q)
  assert.equal(q.old, 1000)
  assert.equal(q.new, 1800)
  assert(BigInt(tx.execute.time) >= q.earliest)
  for (const name of ['noticeDeposit', 'noticeExit']) {
    assert(tx[name].ledger > tx.schedule.ledger && BigInt(tx[name].time) < q.earliest)
  }
  transfer('deposit', saver, vault, 4000000000n)
  transfer('noticeDeposit', saver, vault, 100000000n)
  transfer('invest', vault, strategy, 3153600000n)
  const minted = events('deposit').filter((e) => e.id === vault && e.topics[0] === 'mint')
  assert.deepEqual(
    minted.map((e) => [e.topics[2], e.data]),
    [
      [vault, 1000n],
      [saver, 3999999000n],
    ],
  )
  assert.equal(one('noticeDeposit', vault, 'mint').data, 100000000n)
  for (const name of ['noticeExit', 'postExit']) {
    const intent = d[name + 'Intent'],
      burn = one(name, vault, 'burn')
    assert.equal(burn.topics[1], saver)
    assert.equal(burn.data, BigInt(intent.shares))
    assert.equal(intent.unsignedHash, tx[name].hash)
    assert(Number(tx[name].time) <= intent.expiry)
    transfer(name, vault, saver, BigInt(tx[name].result[0]))
  }
  const gain = BigInt(d.eligible.position) - BigInt(d.invested.position)
  const fee = (gain * 1000n) / 10000n,
    cut = (fee * 2500n) / 10000n
  assert.equal(BigInt(d.beforeExecute.locked_fee), 0n)
  assert.equal(BigInt(d.afterExecute.locked_fee), fee)
  assert.equal(d.afterExecute.modified, tx.execute.ledger)
  assert.deepEqual(d.executed.fees, [1800, 2500])
  assert.equal(BigInt(d.afterDistribution.locked_fee), 0n)
  transfer('distribute', strategy, vault, fee)
  transfer('distribute', vault, k.receiver, fee - cut)
  transfer('distribute', vault, k.protocol, cut)
  for (const name of [
    'initial',
    'invested',
    'duringNotice',
    'eligible',
    'executed',
    'distributed',
    'final',
  ]) {
    const a = d[name]
    assert.equal(BigInt(a.shares) + BigInt(a.minimum), BigInt(a.supply))
    assert.equal(
      ['saver', 'vault', 'strategy', 'receiver', 'protocol'].reduce((s, key) => s + BigInt(a[key]), 0n),
      11000000000n,
    )
  }
  assert.equal(BigInt(d.final.saver), 6400000000n + BigInt(tx.postExit.result[0]))
  console.log(online ? 'RPC + local' : 'local', Object.keys(tx).length, 'confirmed records', {
    gain,
    fee,
    cut,
    fees,
    saverFees,
  })
}
validate().catch((e) => {
  console.error(e.stack)
  process.exitCode = 1
})

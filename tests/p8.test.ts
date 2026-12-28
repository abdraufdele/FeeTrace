import assert from 'node:assert/strict'
import test from 'node:test'
import * as S from '@stellar/stellar-sdk'
import input from '../examples/p8.json' with { type: 'json' }
import launch from '../evidence/launches/testnet-p8-notice.json' with { type: 'json' }
import interrupted from '../evidence/p8-interruption.json' with { type: 'json' }
import unsent from '../evidence/p8-unsent.json' with { type: 'json' }
import creation from '../evidence/p8-launch-xdr.json' with { type: 'json' }
import d from '../evidence/p8.json' with { type: 'json' }
import p2 from '../evidence/testnet.json' with { type: 'json' }
import p6 from '../evidence/launch-verify.json' with { type: 'json' }
import { plan, checkEnvelope, hex } from '../scripts/launch-plan.mjs'
const { config, operations, k: roles } = plan(input)
const k = p2.keys,
  { tx, ids } = d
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
    (e) =>
      e.id === asset && e.topics[0] === 'transfer' && e.topics[1] === from && e.topics[2] === to,
  )
  assert.equal(e.length, 1)
  assert.equal(e[0].data, amount)
}

function verifyResult(item, raw) {
  const result = S.xdr.TransactionResult.fromXdr(raw.resultXdr, 'base64')
  assert.equal(result.result.type, 'txSuccess')
  assert.equal(result.feeCharged, BigInt(item.feeStroops))
  const meta = S.xdr.TransactionMeta.fromXdr(raw.meta, 'base64').value
  assert.equal(meta.operations.length, 1)
  assert.deepEqual(
    meta.operations[0].events.map((e) => e.toXdr('base64')),
    item.events,
  )
}

test('P8 resumes the accepted Testnet hash and binds once with no duplicate creates', () => {
  assert.deepEqual(launch.config, config)
  assert.deepEqual(interrupted.journal.config, config)
  assert.deepEqual(ids, config.ids)
  for (const id of [vault, strategy, policy])
    assert(![...Object.values(p2.ids), ...Object.values(p6.config.ids)].includes(id))
  assert.equal(unsent.lookup, 'NOT_FOUND')
  assert.equal(unsent.instanceCount, 0)
  assert.equal(unsent.submitted, false)
  assert.equal(interrupted.status, 'PENDING')
  assert.equal(interrupted.journal.tx.strategy.status, 'ATTEMPTING')
  assert.equal(interrupted.accepted, interrupted.journal.tx.strategy.hash)
  assert.equal(interrupted.accepted, launch.tx.strategy.hash)
  assert.notEqual(interrupted.accepted, unsent.journal.tx.strategy.hash)
  assert(launch.tx.strategy.ledger > interrupted.latestLedger)
  assert.deepEqual(Object.keys(launch.tx), Object.keys(operations))
  const sequences = []
  for (const [name, item] of Object.entries(launch.tx)) {
    checkEnvelope(config, roles, name, operations[name], item)
    assert.equal(creation[name].hash, item.hash)
    verifyResult(item, creation[name])
    if (name !== 'bind')
      sequences.push(BigInt(S.TransactionBuilder.fromXDR(item.envelope, d.network).sequence))
  }
  assert.deepEqual(sequences, [sequences[0], sequences[0] + 1n, sequences[0] + 2n])
  assert.equal(launch.unbound.status, 'unknown')
  assert.equal(launch.unbound.policy.data.policy.bound, false)
  assert.equal(launch.bound.policy.data.policy.bound, true)
  assert.equal(launch.bound.vault.data.Manager, policy)
  assert.equal(launch.bound.vault.data.Upgradable, false)
  assert.equal(launch.passports.current.status, 'verified')
})

test('P8 signed operations and results match Testnet receipts and expected sources', () => {
  const expected = {
    reserve: ['issuer', asset, 'mint'],
    deposit: ['saver', vault, 'deposit'],
    invest: ['rebalance', vault, 'rebalance'],
    schedule: ['operator', policy, 'schedule'],
    noticeExit: ['saver', vault, 'withdraw'],
    harvest: ['rebalance', strategy, 'harvest'],
    execute: ['saver', policy, 'execute'],
  }
  assert.deepEqual(Object.keys(tx), Object.keys(expected))
  for (const [name, t] of Object.entries(tx)) {
    const signed = S.TransactionBuilder.fromXDR(t.envelope, d.network)
    const [role, target, fn] = expected[name]
    assert.equal(signed.source, k[role])
    assert.equal(signed.signatures.length, 1)
    assert(
      S.Keypair.fromPublicKey(signed.source).verify(signed.hash(), signed.signatures[0].signature),
    )
    assert.equal(hex(signed.hash()), t.hash)
    assert.equal(signed.operations.length, 1)
    const op = signed.toEnvelope().value.tx.operations[0]
    assert.equal(op.sourceAccount, null)
    const call = op.body.value.hostFunction.value
    assert.equal(S.Address.fromScAddress(call.contractAddress).toString(), target)
    assert.equal(call.functionName.toString(), fn)
    const args = call.args.map((x) => S.scValToNative(x))
    if (name === 'schedule') assert.deepEqual(args, [1n, 1100])
    if (name === 'noticeExit') assert.deepEqual(args, [100000000n, [100000000n], saver])
    if (name === 'execute') assert.deepEqual(args, [1n])
    verifyResult(t, t)
  }
})
test('P8 simulations rejected and confirmed exit occurred during notice', () => {
  const start = BigInt(tx.schedule.time)
  assert.deepEqual(one('schedule', policy, 'scheduled').data, {
    id: 1n,
    old: 800,
    new: 1100,
    scheduled: start,
    earliest: start + 120n,
  })
  for (const [label, code] of [
    ['aboveCap', 5],
    ['early', 7],
  ]) {
    const item = d.simulations[label]
    assert.equal(item.submitted, false)
    assert.equal(item.authMode, 'enforce')
    assert.match(item.error, new RegExp('Contract, #' + code + '\\b'))
    const envelope = S.TransactionBuilder.fromXDR(item.envelope, d.network)
    assert.equal(envelope.signatures.length, 0)
    assert.equal(envelope.source, label === 'aboveCap' ? k.operator : saver)
    const fn = envelope.toEnvelope().value.tx.operations[0].body.value.hostFunction.value
    assert.equal(S.Address.fromScAddress(fn.contractAddress).toString(), policy)
    assert.equal(fn.functionName.toString(), label === 'aboveCap' ? 'schedule' : 'execute')
    assert.deepEqual(
      fn.args.map((x) => S.scValToNative(x)),
      label === 'aboveCap' ? [1n, 1251] : [1n],
    )
  }
  assert(d.simulations.aboveCap.ledger < tx.schedule.ledger)
  assert(
    d.simulations.early.ledger >= tx.schedule.ledger &&
      d.simulations.early.ledger <= tx.noticeExit.ledger,
  )
  assert(start < BigInt(tx.noticeExit.time) && BigInt(tx.noticeExit.time) < start + 120n)
  assert(BigInt(tx.execute.time) >= start + 120n)
  assert.equal(one('reserve', asset, 'mint').data, 10000000n)
  transfer('deposit', saver, vault, 2000000000n)
  transfer('invest', vault, strategy, 1576800000n)
  const minted = events('deposit').filter((e) => e.id === vault && e.topics[0] === 'mint')
  assert.deepEqual(
    minted.map((e) => [e.topics[2], e.data]),
    [
      [vault, 1000n],
      [saver, 1999999000n],
    ],
  )
  const burn = one('noticeExit', vault, 'burn')
  assert.equal(burn.topics[1], saver)
  assert.equal(burn.data, 100000000n)
  assert.equal(d.noticeExitIntent.unsignedHash, tx.noticeExit.hash)
  assert(tx.noticeExit.time <= d.noticeExitIntent.expiry)
  transfer('noticeExit', vault, saver, 100000000n)
  assert.equal(BigInt(d.initial.saver) - BigInt(d.duringNotice.saver), 1900000000n)
  assert.equal(BigInt(d.duringNotice.shares), 1899999000n)
  assert.equal(BigInt(d.duringNotice.supply), 1900000000n)
  assert.equal(BigInt(d.duringNotice.vault), 323200000n)
})

test('P8 execute metadata atomically locks the old rate and activates the new rate', () => {
  assert.deepEqual(
    one('execute', policy, 'executed').data,
    one('schedule', policy, 'scheduled').data,
  )
  const gain = BigInt(d.eligible.position) - BigInt(d.invested.position)
  assert.equal(
    gain,
    (1576800000n * 1000n * (BigInt(tx.harvest.time) - BigInt(tx.invest.time))) /
      (31536000n * 10000n),
  )
  assert(gain > 0n)
  const locked = BigInt(d.afterExecute.locked_fee)
  assert.equal(locked, (gain * 800n) / 10000n)
  assert.notEqual(locked, (gain * 1100n) / 10000n)
  assert.equal(d.afterExecute.modified, tx.execute.ledger)
  assert.deepEqual(d.eligible.fees, [800, 2500])
  assert.deepEqual(d.executed.fees, [1100, 2500])
  assert.equal(d.after.status, 'verified')
  assert.equal(d.after.fee, 1100)
  const m = S.xdr.TransactionMeta.fromXdr(tx.execute.meta, 'base64')
  const seen = []
  for (const entry of m.value.operations[0].changes) {
    const c = entry.value.data.value
    const id = S.Address.fromScAddress(c.contract).toString()
    const before = entry.type === 'ledgerEntryState'
    if (!before) assert.equal(entry.type, 'ledgerEntryUpdated')
    const rate = before ? 800 : 1100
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
        assert.equal(hash, config.wasm.defindex_vault)
        assert.equal(state.Manager, policy)
        assert.equal(state.Upgradable, false)
        assert.equal(state.VaultFee, rate)
        seen.push('vault' + rate)
      } else {
        assert.equal(id, policy)
        assert.equal(hash, config.wasm.feetrace)
        const p = state.policy
        assert.equal(p.rate, rate)
        assert.equal(p.bound, true)
        assert.equal(p.vault, vault)
        assert.equal(p.cap, 1250)
        assert.equal(p.delay, 120n)
        assert.equal(p.operator, k.operator)
        assert.deepEqual(
          p.pending,
          before ? ['Change', one('schedule', policy, 'scheduled').data] : ['Empty'],
        )
        seen.push('policy' + rate)
      }
    }
  }
  assert.deepEqual(
    seen.sort(),
    ['policy800', 'policy1100', 'report800', 'report1100', 'vault800', 'vault1100'].sort(),
  )
})

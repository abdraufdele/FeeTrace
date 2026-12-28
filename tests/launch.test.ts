import test from 'node:test'
import assert from 'node:assert/strict'
import {
  Address,
  Keypair,
  Networks,
  StrKey,
  TransactionBuilder,
  hash,
  scValToNative as decode,
  xdr as X,
} from '@stellar/stellar-sdk'
import p2 from '../evidence/testnet.json' with { type: 'json' }
import launch from '../evidence/launch-verify.json' with { type: 'json' }
import { matchesDemo, preview, verify } from '../src/sdk.ts'

const { config, tx } = launch
const { ids } = config
const hex = (bytes) => Buffer.from(bytes).toString('hex')

test('second deployment: signed Testnet constructors, predicted addresses and bind event', () => {
  assert.equal(config.network, Networks.TESTNET)
  assert.deepEqual(config.wasm, p2.wasm)
  const code = { vault: 'defindex_vault', policy: 'feetrace', strategy: 'fixed_apr_strategy' }
  for (const [name, item] of Object.entries(tx)) {
    assert.equal(item.status, 'SUCCESS')
    const t = TransactionBuilder.fromXDR(item.envelope, Networks.TESTNET)
    assert.equal(hex(t.hash()), item.hash)
    assert.equal(t.source, name === 'bind' ? p2.keys.operator : p2.keys.issuer)
    assert.equal(t.signatures.length, 1)
    assert(Keypair.fromPublicKey(t.source).verify(t.hash(), t.signatures[0].signature))
    assert.equal(t.operations.length, 1)
    const op = t.toEnvelope().value.tx.operations[0].body.value
    assert.equal(op.auth.length, 1)
    assert.equal(op.auth[0].credentials.type, 'sorobanCredentialsSourceAccount')
    const fn = op.hostFunction
    if (name === 'bind') {
      assert.equal(fn.type, 'hostFunctionTypeInvokeContract')
      assert.equal(Address.fromScAddress(fn.value.contractAddress).toString(), ids.policy)
      assert.equal(fn.value.functionName.toString(), 'bind')
      assert.deepEqual(
        fn.value.args.map((x) => decode(x)),
        [ids.vault],
      )
      continue
    }
    assert.equal(fn.type, 'hostFunctionTypeCreateContractV2')
    const { contractIdPreimage, executable, constructorArgs } = fn.value
    const preimage = X.HashIdPreimage.envelopeTypeContractId(
      new X.HashIdPreimageContractId({
        networkId: hash(Buffer.from(Networks.TESTNET)),
        contractIdPreimage,
      }),
    )
    assert.equal(StrKey.encodeContract(hash(preimage.toXdr())), ids[name])
    assert.equal(contractIdPreimage.value.salt.toXdr('hex'), config.salts[name])
    assert.equal(executable.wasmHash.toXdr('hex'), p2.wasm[code[name]])
    const args = constructorArgs.map((x) => decode(x))
    if (name === 'policy') assert.deepEqual(args, [p2.keys.operator, ids.vault, 1500, 300n, 1000])
    if (name === 'strategy') assert.deepEqual(args, [p2.ids.asset, [1000]])
    if (name === 'vault') {
      assert.equal(args[0][0].strategies[0].address, ids.strategy)
      assert.deepEqual(Object.values(args[1]), [
        p2.keys.emergency,
        p2.keys.receiver,
        ids.policy,
        p2.keys.rebalance,
      ])
      assert.equal(args[2], 1000)
      assert.equal(args[7], false)
    }
  }
  const event = X.ContractEvent.fromXdr(tx.bind.events[0], 'base64')
  assert.equal(StrKey.encodeContract(event.contractId.toXdr()), ids.policy)
  assert.deepEqual(
    event.body.value.topics.map((x) => decode(x)),
    ['bound'],
  )
  assert.deepEqual(decode(event.body.value.data), {
    bound: true,
    cap: 1500,
    delay: 300n,
    last_id: 0n,
    operator: p2.keys.operator,
    pending: ['Empty'],
    rate: 1000,
    vault: ids.vault,
  })
})

test('archived Testnet states: unbound, substituted, upgradeable and expired evidence fails', async (t) => {
  // Evaluate the archived snapshot at its own close time. No RPC is mocked.
  const { bound, unbound } = launch
  assert(unbound.stamp.ledger < tx.bind.ledger && bound.stamp.ledger >= tx.bind.ledger)
  t.mock.timers.enable({ apis: ['Date'], now: bound.stamp.time * 1000 })
  const check = (snapshot) => {
    const { stamp, vault, policy, strategy } = structuredClone(snapshot)
    const p = policy.data.policy
    p.delay = BigInt(p.delay)
    p.last_id = BigInt(p.last_id)
    return verify('testnet', ids.vault, stamp, vault, policy, strategy)
  }
  assert.throws(() => check(unbound))
  const pass = check(bound)
  assert.equal(pass.status, 'verified')
  assert.equal(matchesDemo(pass), false)
  assert.deepEqual([pass.fee, pass.cap, pass.delay, pass.manager], [1000, 1500, 300, ids.policy])
  for (const mutate of [
    (x) => (x.vault.data.Upgradable = true),
    (x) => (x.vault.data.Manager = p2.ids.policy),
    (x) => (x.policy.id = p2.ids.policy),
    (x) => (x.policy.data.policy.vault = p2.ids.vault),
    (x) => (x.policy.data.policy.operator = x.vault.data.EmergencyManager),
    (x) => (x.vault.data.VaultFee = 1001),
    (x) => (x.policy.data.policy.cap = 999),
    (x) => (x.policy.hash = x.vault.hash),
    (x) => (x.strategy.id = p2.ids.strategy),
    (x) => (x.strategy.data.UnderlyingAsset = ids.strategy),
  ]) {
    const altered = structuredClone(bound)
    mutate(altered)
    assert.throws(() => check(altered))
  }
  t.mock.timers.tick(30000)
  assert.throws(() => check(bound), /freshness/)
  await assert.rejects(
    preview({ network: 'testnet', vault: ids.vault, account: p2.keys.saver, shares: 1n }),
  )
})

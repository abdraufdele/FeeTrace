import assert from 'node:assert/strict'
import test from 'node:test'
import { Address, scValToNative } from '@stellar/stellar-sdk'
import archived from '../evidence/launch-verify.json' with { type: 'json' }
import example from '../examples/launch.json' with { type: 'json' }
import { plan, checkEnvelope } from '../scripts/launch-plan.mjs'

const custom = { ...example, launchId: 'offline-7' }
const { roles } = custom

test('P6 plan reproduces all signed host functions and their source authorization', () => {
  const { config, k, operations } = plan(example)
  assert.deepEqual(config, archived.config)
  assert.deepEqual(Object.keys(operations), ['strategy', 'policy', 'vault', 'bind'])
  for (const [name, item] of Object.entries(archived.tx)) {
    checkEnvelope(config, k, name, operations[name], item)
  }
  const other = plan(custom)
  assert.notEqual(other.config.ids.vault, config.ids.vault)
  assert.throws(() => checkEnvelope(config, k, 'vault', other.operations.vault, archived.tx.vault))
  assert.throws(() => plan({ ...example, noticeSeconds: 301 }), /reserved/)
})

test('changed terms, roles and existing strategy are encoded without a new strategy deployment', () => {
  const input = {
    ...custom,
    initialFeeBps: 800,
    capBps: 1200,
    noticeSeconds: 600,
    strategy: archived.config.ids.strategy,
    roles: {
      ...roles,
      emergency: roles.rebalance,
      rebalance: roles.emergency,
      operator: roles.receiver,
      receiver: roles.protocol,
      protocol: roles.operator,
    },
  }
  const { config, operations } = plan(input)
  const { ids } = config
  assert.deepEqual(plan(structuredClone(input)).config, config)
  assert.deepEqual(Object.keys(operations), ['policy', 'vault', 'bind'])
  assert.equal(ids.strategy, input.strategy)
  assert.deepEqual(config.wasm, archived.config.wasm)
  const args = (name) =>
    operations[name].body.value.hostFunction.value.constructorArgs.map((x) => scValToNative(x))
  assert.deepEqual(args('policy'), [input.roles.operator, ids.vault, 1200, 600n, 800])
  const vault = args('vault')
  assert.equal(vault[0][0].strategies[0].address, input.strategy)
  assert.deepEqual(Object.values(vault[1]), [
    input.roles.emergency,
    input.roles.receiver,
    ids.policy,
    input.roles.rebalance,
  ])
  assert.deepEqual(vault.slice(2, 6), [800, input.roles.protocol, 2500, example.deployer])
  assert.equal(vault[7], false)
  const bind = operations.bind.body.value.hostFunction.value
  assert.equal(Address.fromScAddress(bind.contractAddress).toString(), ids.policy)
  assert.equal(bind.functionName.toString(), 'bind')
  assert.deepEqual(
    bind.args.map((x) => scValToNative(x)),
    [ids.vault],
  )
})

test('integer covenant limits and notice bounds', () => {
  for (const capBps of [0, 9000]) {
    assert.doesNotThrow(() => plan({ ...custom, capBps, initialFeeBps: capBps, noticeSeconds: 1 }))
  }
  for (const value of [-1, 1.5, '2', null, true, Number.MAX_SAFE_INTEGER + 1]) {
    for (const field of ['initialFeeBps', 'capBps', 'noticeSeconds']) {
      assert.throws(() => plan({ ...custom, [field]: value }))
    }
  }
  for (const patch of [{ initialFeeBps: 1501 }, { noticeSeconds: 0 }, { capBps: 9001 }]) {
    assert.throws(() => plan({ ...custom, ...patch }))
  }
})

test('reject unsafe strategy, launch identity, signer, roles and policy overrides', () => {
  const ids = plan(custom).config.ids
  for (const patch of [
    { network: 'mainnet' },
    { launchId: '../escape' },
    { launchId: '' },
    { deployer: ids.policy },
    { deployer: roles.operator },
    { strategy: 'other' },
    { strategy: roles.operator },
    { strategy: ids.asset },
    { strategy: ids.policy },
    { strategy: ids.vault },
    { roles: null },
    { roles: {} },
    { roles: { ...roles, manager: roles.operator } },
    { roles: { ...roles, emergency: roles.rebalance } },
    { roles: { ...roles, operator: roles.receiver } },
    { roles: { ...roles, protocol: example.deployer } },
    { roles: { ...roles, receiver: ids.vault } },
    { roles: { ...roles, operator: roles.operator.slice(0, -1) } },
    { upgradeable: true },
    { manager: roles.operator },
    { wasm: {} },
    { url: 'localhost' },
  ])
    assert.throws(() => plan({ ...custom, ...patch }))
})

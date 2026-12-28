// Pure planning. No RPC, wallet access or filesystem writes.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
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
  xdr as X,
} from '@stellar/stellar-sdk'
import p2 from '../evidence/testnet.json' with { type: 'json' }
import example from '../examples/launch.json' with { type: 'json' }

export const network = Networks.TESTNET,
  url = 'https://soroban-testnet.stellar.org'
const { wasm } = p2
export const hex = (b) => Buffer.from(b).toString('hex')
export const sha = (b) => createHash('sha256').update(b).digest()
const addr = (id) => new Address(id).toScVal()
const u = (n) => nativeToScVal(n, { type: 'u32' })
const sym = (s) => nativeToScVal(s, { type: 'symbol' })
const str = (s) => X.ScVal.scvString(s)
const vec = (...items) => X.ScVal.scvVec(items)
const map = (...items) => X.ScVal.scvMap(items.map(([key, val]) => new X.ScMapEntry({ key, val })))

function fields(obj, expected, label) {
  if (
    !obj ||
    typeof obj !== 'object' ||
    Array.isArray(obj) ||
    Object.keys(obj).length !== expected.length ||
    !expected.every((key) => Object.hasOwn(obj, key))
  )
    throw Error('Missing or unsupported ' + label + ' fields')
}
function publicKey(key) {
  return typeof key === 'string' && StrKey.isValidEd25519PublicKey(key)
}
export function plan(input) {
  fields(
    input,
    [
      'network',
      'launchId',
      'deployer',
      'initialFeeBps',
      'capBps',
      'noticeSeconds',
      'strategy',
      'roles',
    ],
    'launch',
  )
  const {
    launchId,
    initialFeeBps: initial,
    capBps: cap,
    noticeSeconds: delay,
    strategy,
    roles: accounts,
  } = input
  assert(input.network === 'testnet', 'Only Stellar Testnet is supported')
  assert(
    typeof launchId === 'string' && /^[a-z0-9][a-z0-9-]{0,47}$/.test(launchId),
    'Invalid launch ID',
  )
  assert(Number.isSafeInteger(cap) && cap >= 0 && cap <= 9000, 'Cap must be 0–9000 integer bps')
  assert(
    Number.isSafeInteger(initial) && initial >= 0 && initial <= cap,
    'Initial fee must be 0–cap integer bps',
  )
  assert(
    Number.isSafeInteger(delay) && delay > 0,
    'Notice must be a positive safe integer in seconds',
  )
  fields(accounts, ['operator', 'emergency', 'rebalance', 'receiver', 'protocol'], 'role')
  const k = { ...accounts, issuer: p2.keys.issuer }
  const keys = Object.values(k)
  assert(publicKey(input.deployer) && keys.every(publicKey), 'Use public Stellar G addresses only')
  assert(
    new Set(keys).size === keys.length,
    'Operator, emergency, rebalance, receivers and router must be distinct',
  )
  assert(
    !Object.values(accounts).includes(input.deployer),
    'Keep the deployment key separate from vault roles',
  )
  const createStrategy = strategy === 'new-fixed-apr'
  assert(
    createStrategy || (typeof strategy === 'string' && StrKey.isValidContract(strategy)),
    'Expected new-fixed-apr or a strategy contract ID',
  )
  const archived = launchId === p2.run
  if (archived)
    assert.deepEqual(input, example, 'P6 launch ID is reserved for the original configuration')
  const terms = { initial, cap, delay, protocol: 2500 }
  const deployer = new Address(input.deployer)
  const ids = { asset: new Asset('FTUSD', k.issuer).contractId(network) }
  assert.equal(ids.asset, p2.ids.asset)
  const salts = {}
  for (const name of ['strategy', 'policy', 'vault']) {
    if (name === 'strategy' && !createStrategy) {
      ids.strategy = strategy
      continue
    }
    const salt = sha('FeeTrace/launch-verify/' + launchId + '/' + name)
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
  assert.equal(new Set(Object.values(ids)).size, 4, 'Contract identities must not overlap')
  const config = { network, url, deployer: input.deployer, salts, ids, wasm, terms }
  if (!archived) config.request = input
  const operations = {}
  function deployment(name, code, ...constructorArgs) {
    operations[name] = Operation.createCustomContract({
      address: deployer,
      salt: Buffer.from(salts[name], 'hex'),
      wasmHash: Buffer.from(wasm[code], 'hex'),
      constructorArgs,
    })
  }
  if (createStrategy) deployment('strategy', 'fixed_apr_strategy', addr(ids.asset), vec(u(1000)))
  deployment(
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
  deployment(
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

  operations.bind = new Contract(ids.policy).call('bind', addr(ids.vault))
  return { config, operations, k, archived }
}

export function checkOperation(tx, op) {
  assert.equal(tx.operations.length, 1)
  const actual = tx.toEnvelope().value.tx.operations[0]
  assert.equal(actual.sourceAccount, null)
  const { hostFunction, auth } = actual.body.value
  assert.equal(hostFunction.toXdr('hex'), op.body.value.hostFunction.toXdr('hex'))
  assert.equal(auth.length, 1)
  assert.equal(auth[0].credentials.type, 'sorobanCredentialsSourceAccount')
  const root = auth[0].rootInvocation
  assert.equal(root.subInvocations.length, 0)
  assert.equal(
    root.function.type,
    hostFunction.type === 'hostFunctionTypeInvokeContract'
      ? 'sorobanAuthorizedFunctionTypeContractFn'
      : 'sorobanAuthorizedFunctionTypeCreateContractV2HostFn',
  )
  assert.equal(root.function.value.toXdr('hex'), hostFunction.value.toXdr('hex'))
}

export function checkEnvelope(config, k, name, op, item) {
  const tx = TransactionBuilder.fromXDR(item.envelope, network)
  const source = name === 'bind' ? k.operator : config.deployer
  assert.equal(tx.source, source)
  assert.equal(item.source, source)
  assert.equal(hex(tx.hash()), item.hash)
  assert.equal(tx.signatures.length, 1)
  assert(Keypair.fromPublicKey(source).verify(tx.hash(), tx.signatures[0].signature))
  checkOperation(tx, op)
}

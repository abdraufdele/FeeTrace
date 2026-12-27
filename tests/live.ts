import assert from 'node:assert/strict'
import { passport, preview, vault, mainVault, units } from '../src/sdk.ts'
import d from '../evidence/testnet.json' with { type: 'json' }
const a = await passport('testnet', vault),
  b = await passport('mainnet', mainVault)
assert.equal(a.status, 'verified')
assert.equal(b.status, 'unverified')
const q = await preview({ network: 'testnet', vault, account: d.keys.saver, shares: units('10') })
assert(q.min > 0n && q.min <= q.liquid)
console.log(a.status, a.ledger, b.status, b.ledger, q.min, q.ledger)

const { withdraw, receipt } = await import('../src/sdk.ts')
// Run up to the signer boundary without any key or signature.
await assert.rejects(withdraw(q, {
  account: async () => q.account,
  sign: async () => { throw Error('Stopped before signing') }
}, () => true, () => assert.fail()), /Stopped before signing/)
const exit = d.tx.noticeExit
const record = await receipt(exit.hash, {
  account: q.account, shares: units('50'), min: units('50'), ledger: d.noticeExitIntent.ledger
})
assert.equal(record?.ledger, exit.ledger)
console.log('Pre-sign check passed, historical exit confirmed',record?.ledger)

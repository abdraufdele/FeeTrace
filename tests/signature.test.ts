import assert from 'node:assert/strict'
import test from 'node:test'
import { Networks, Transaction, TransactionBuilder } from '@stellar/stellar-sdk'
import receipt from '../evidence/varial-withdrawal.json' with { type: 'json' }
import { checkedSignature } from '../src/signature.ts'

const { transactionEnvelopeXdr: wire, account, issuer } = receipt
function original(network: string = Networks.TESTNET) {
  const tx = TransactionBuilder.fromXDR(wire, network)
  assert(tx instanceof Transaction)
  return tx
}

test('only the original Testnet account and exact Varial transaction body verify', () => {
  const exact = original()
  const signed = checkedSignature(exact, wire, account)
  assert.equal(Buffer.from(signed.hash()).toString('hex'), receipt.hash)
  assert.throws(() => checkedSignature(original(Networks.PUBLIC), wire, account))
  assert.throws(() => checkedSignature(exact, wire, issuer))
  const changed = original().toEnvelope()
  changed.value.tx.fee++
  assert.throws(() => checkedSignature(exact, changed.toXdr('base64'), account))
})

test('missing, duplicate and damaged signatures fail closed', () => {
  const exact = original()
  const envelope = original().toEnvelope()
  const signatures = envelope.value.signatures
  const [signature] = signatures
  function reject() {
    const xdr = envelope.toXdr('base64')
    assert.throws(() => checkedSignature(exact, xdr, account))
  }
  signatures.length = 0
  reject()
  signatures.push(signature, signature)
  reject()
  const damaged = Buffer.from(wire, 'base64')
  damaged[damaged.length - 1] ^= 1
  assert.throws(() => checkedSignature(exact, damaged.toString('base64'), account), /Invalid Testnet/)
})

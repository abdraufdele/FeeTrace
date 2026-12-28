import { Keypair, Networks, Transaction, TransactionBuilder } from '@stellar/stellar-sdk'
import { guard } from './ledger.ts'

// Same validation for production withdrawals and the isolated, sign-only check.
export function checkedSignature(exact: Transaction, xdr: string, account: string) {
  guard(exact.networkPassphrase === Networks.TESTNET && exact.source === account)
  const signed = TransactionBuilder.fromXDR(xdr, Networks.TESTNET)
  guard(
    signed instanceof Transaction && signed.signatures.length === 1,
    'Unexpected signed transaction.',
  )
  guard(signed.toEnvelope().value.tx.toXdr('hex') === exact.toEnvelope().value.tx.toXdr('hex'))
  guard(
    Keypair.fromPublicKey(account).verify(signed.hash(), signed.signatures[0].signature),
    'Invalid Testnet account signature.',
  )
  return signed
}

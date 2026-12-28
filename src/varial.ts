import { Networks, StrKey } from '@stellar/stellar-sdk'
import { guard } from './ledger.ts'
import type { Wallet } from './sdk.ts'

// Only connect or a previously connected wallet may load the extension adapter.
const api = async () => (await import('@stellar/varial-sdk')).default

async function account() {
  const varial = await api()
  const [net, user] = await Promise.all([varial.getNetworkDetails(), varial.getAddress()])
  guard(
    !net.error && !user.error && net.networkPassphrase === Networks.TESTNET &&
      StrKey.isValidEd25519PublicKey(user.address),
    'Select Stellar Testnet in Varial.',
  )
  return user.address
}

export async function connectVarial() {
  const varial = await api()
  const connection = await varial.isConnected()
  guard(!connection.error && connection.isConnected)
  const access = await varial.requestAccess()
  guard(!access.error && access.address === (await account()))
  return access.address
}

export const wallet: Wallet = {
  account,
  async sign(xdr, address) {
    const varial = await api()
    guard((await account()) === address, 'Testnet account changed.')
    const res = await varial.signTransaction(xdr, { address, networkPassphrase: Networks.TESTNET })
    guard(!res.error && res.signerAddress === address && res.signedTxXdr, 'Varial did not sign.')
    guard((await account()) === address, 'Testnet account changed.')
    return res.signedTxXdr
  },
}

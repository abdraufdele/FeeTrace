import { passport, preview, units, vault } from '../src/sdk.ts'

export async function earnExit(account: string, shares: string) {
  const state = await passport('testnet', vault)
  if (state.status !== 'verified') throw Error('Policy unavailable')
  const quote = await preview({
    network: 'testnet',
    vault,
    account,
    shares: units(shares),
  })
  return { state, quote }
}

# FeeTrace P3 | abdraufdele

Use Node 22.19.0 and npm. From the root run `npm ci`, `npm run build` and
`npm run preview -- --host 127.0.0.1 --port 4173 --strictPort`.
On Windows use npm.cmd if PowerShell blocks npm.ps1. Open http://127.0.0.1:4173/.
The dist directory is static. No server credentials are needed.

Use Preview withdrawal while signed out for an actual simulation using the
public P2 saver. Check receipt on Testnet verifies a separate, dated withdrawal.
Use On-chain proof for the control, timeline, hashes, failed simulations and
downloadable record. Changing Testnet to Mainnet opens the read-only Palta
Vault example from index 0 of the pinned DeFindex factory. The upstream
public/mainnet.contracts.json code hash matches its executable. A recognized
DeFindex executable alone cannot establish a FeeTrace policy.

## Earn integration

[Example](../examples/earn.ts) and [typed SDK](../src/sdk.ts). Use the root
package lock and keep the relative reference to evidence/testnet.json.
The SDK uses the three pinned code hashes. The P5 UI and withdrawal path
also pin the original deployment, its roles and its immutable terms.

## Testnet passport by address

```ts
import { passport } from './src/sdk.ts'

export async function terms(address: string) {
  const p = await passport('testnet', address)
  if (p.status !== 'verified') throw Error('Fresh verified policy required')
  return { vault: p.vault, manager: p.manager, roles: p.roles, feeBps: p.fee,
    capBps: p.cap, noticeSeconds: p.delay, pending: p.pending, ledger: p.ledger }
}
```

The first vault read selects the manager and strategy keys only. A second RPC
batch reads all three instances and all three code entries. It checks embedded
identities, executable hashes, actual WASM digests, live TTLs and modification
sequences. The health close time must match the batch ledger. A one-ledger race
retries the batch. Evidence expires at 30 seconds. The configured RPC and
local clock are trusted. Never use decoded offline fixtures as live evidence.

The supported profile uses a non-upgradeable vault, a bound covenant, one
active fixed-APR strategy (1,000 bps), seven-decimal FTUSD derived from the
Testnet issuer in the disabled router slot, and a 2,500 bps protocol share.
Operator, emergency, rebalance, receiver, protocol receiver and router must
be distinct account addresses. The role check establishes separation of
addresses only. Integrators should compare identities with their own provider
records. The rate must equal the vault rate and fit the immutable cap
(0–9,000 bps). Delay must be positive and exactly representable in seconds.
Any pending proposal must match the current rate, last ID, cap and notice.

Invalid or incomplete evidence returns `unknown`. The pinned Mainnet example
is read-only and can only return `unverified` or `unknown`. The two
[Testnet examples](../evidence/launch-verify.json) use the same discovery path.
Only the original vault supports the following P5 exit operations.

## Testnet exit
- preview({network, vault, account, shares}) returns a Testnet quote or rejects.
  Use units(text) for seven-decimal shares. This integration supports one asset
  and idle liquidity only. The full quote is the minimum output. Check the
  policy, network fee ceiling, expiry and account before offering approval.
- withdraw(quote, wallet, valid, submitted) checks account, fresh simulation,
  fee, amount, policy and signed envelope. valid must confirm that the current
  selection still matches. The adapter must check the Testnet passphrase with
  each account request. The user must own funded FTV shares and an FTUSD
  trustline, plus test XLM. Connecting a new wallet does not fund it.
  No wallet can spend from the signed-out example through a demo button.
- submitted receives the expected hash before broadcast. If confirmation
  times out, use receipt(hash, quote) before retrying. A successful receipt
  requires the matching withdrawal, share burn and token transfer. A null
  result means the RPC has no retained confirmation. It is not proof of failure.
  Testnet resets and RPC retention can prevent historical verification.

Run `npm test` for offline SDK checks, `npm run live` for unsigned RPC tests
and `npm run ui` with Chrome installed and the preview running. The UI test
intentionally blocks Testnet RPC at the end to exercise the unknown state.
P2 history is synthetic yield. See [evidence](evidence.md) for accounting and
[deployment](deployment.md) for trust assumptions and operational limitations.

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
The SDK reads allowlisted IDs, role identities and hashes from that manifest.
Fee, policy, eligibility and quotes always require fresh RPC evidence.

- passport(network, vault) returns verified, unverified or unknown. The Testnet
  deployment must match the instance executable hashes, role configuration,
  strategy and policy. The RPC is trusted for ledger contents. Health time
  accompanies the instance ledger, allowing up to two ledgers of skew.
  Stale evidence expires within 30 seconds. Mainnet can never return verified.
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

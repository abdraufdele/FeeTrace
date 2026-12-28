# FeeTrace threat model

## Claim and boundary

A depositor in a supported Testnet vault can check the maximum performance fee and the earliest time a proposed rate can take effect. A wallet can simulate an exit during notice. The vault holds funds and issues shares. The covenant is the sole manager, with no custody or arbitrary call interface. The user controls the withdrawal signature.

| Threat | Enforced control | Residual exposure |
| --- | --- | --- |
| Operator raises fees immediately or bypasses the cap | Both directions obey each vault’s immutable cap and delay. P5 uses 2,000 bps and 180 seconds. The second vault uses 1,500 bps and 300 seconds. Operator authorization for binding, scheduling and cancellation. | Operator can repeatedly schedule within the cap. Three minutes is a demo interval. Key loss freezes future scheduling and cancellation. |
| Stale proposal, replay or replacement | Single pending ID, checked arithmetic, monotonic sequence and timestamp. Execution rechecks manager and rate, then clears the matching proposal atomically. | Anyone can execute once eligible. There is no automatic execution or guaranteed window beyond the minimum. |
| Upgrade or manager takeover | Pinned vault has Upgradable false. The manager is the covenant. Its public API excludes rotation, upgrade, arbitrary dispatch, fund transfer and configuration setters. | Immutable code cannot be patched. A new deployment would require a separate migration decision. |
| Retroactive fee applied to recognized gains | In one execution the manager reports, locks the old fee, sets the new fee, and reads it back. Failure reverts the transaction. | Unharvested yield may become visible after the change. Strategy balances and report history must be correct. A vault-level lock is insufficient evidence for a person's historical fee. |
| Lookalike vault or stale RPC | The reader checks passphrase, keyed instance identities, code bytes and hashes, role separation, strategy, asset, policy, pending fields, TTL and matched ledger time. The P5 signer also checks its original deployment pins. Bad evidence produces unknown. | The SDK trusts the configured RPC and local clock. Role separation cannot prove independent ownership. The SDK does not verify consensus proofs or provider identity. A lying RPC, modified frontend or corrupted pin file can deceive the viewer. |
| Wallet, shares, quote or policy changes | Recheck the account, Testnet passphrase in the wallet adapter, input version, simulation, minimum, sequence, fee, liquidity and expiry before signing. Check exact XDR and account signature before submission and repeat simulation. | Browser compromise or malicious wallet software remains a risk. Users must review wallet prompts. This flow supports a single direct account signature. |
| Failed or ambiguous exit | Enforced simulation, minimum output and short time bounds. The receipt verifies source, transaction hash, call, success, return value, share burn and asset transfer. | Idle liquidity may change. The vault does not enforce a FeeTrace policy version at withdrawal. A ledger change after simulation can still cause failure. Look up the hash before retrying. |
| Storage archival or reset | Renew the policy instance. Missing policy data fails closed. Monitor code, instances, reports and share balances separately. | No restoration drill on a live network. Archived data needs restoration and revalidation. Upstream missing reports can default to zero. Testnet history may disappear. |

## Remaining authorizations

| Role | What remains possible |
| --- | --- |
| Emergency manager | Pause, unpause or rescue a strategy. Availability and asset allocation can change. |
| Rebalance manager | Invest, unwind and invoke vault-supported rebalances. This single-asset demo uses an account in the router slot, so swaps are unavailable. |
| Vault fee receiver | Distribute locked fees and change its receiver address. A role mismatch invalidates the pinned passport. |
| Protocol receiver | Receives a share of the performance fee. No independent claim on principal follows from the fee policy. |
| FTUSD issuer | Controls the test asset and synthetic reward inventory. Issuance demonstrates no market return. |

The direct control vault deliberately uses an external manager. Its immediate rate change demonstrates the underlying permission. Mainnet is restricted to a pinned read-only example with no positive policy badge. The P4 signing transport is confined to an isolated test page and the local CLI keystore. No signer bridge belongs in the public build.

See [deployment assumptions](deployment.md), [proof](evidence.md) and [SDK limits](integration.md). This is a scoped engineering review.

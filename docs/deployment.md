# P1 deployment design

Use a clean Rust 1.85.1 toolchain with wasm32v1-none, Python 3.8+, Bash and Git.
Run `bash scripts/p1.sh`. The script archives the exact upstream Git object and
checks the original lock before building and after testing. It overlays only
vault/src/test.rs in a disposable tree, following evidence/poc. The independent
covenant uses a separate lock derived from the same SDK resolution. Preserve
upstream GPL-3.0 terms and corresponding sources for vault and strategy distribution.
The independent covenant is authored by abdraufdele.

## Reproducing the deployed bytes

Soroban SDK 22.0.6 embeds absolute paths for panic locations in the covenant.
The original Testnet WASM contains the registry prefix
`/home/abdraufdele/.cargo/registry/src`. The script uses Rust's
`--remap-path-prefix` for that build so a different Linux home directory
produces the same paths. This does not require creating that directory.
Use the default crates.io registry and a clean toolchain, then run
`node scripts/hashes.mjs` to compare all three unmodified binaries against
the archived deployment.

## Bootstrap for Testnet only

1. Record network passphrase, ledger, deployer, fresh salts and three local WASM
   hashes. Compute the expected vault contract ID from the network, deployer
   and vault salt before deployment. Reserve independent operator, emergency,
   rebalance, fee receiver and protocol receiver identities. Verify the asset,
   strategy configuration, funded reward inventory and router separately.
2. Deploy the covenant with the operator, predicted vault ID, cap, positive
   delay in seconds and expected initial bps. Deploy the pinned vault at that ID
   with upgradeability false and roles 0 emergency, 1 fee receiver, 2 covenant,
   3 rebalance. Review the actual constructor inputs and resulting ledger state.
3. Before authorizing bind, independently read live ledger entries for both
   instances and code, compare hashes, roles, upgrade flag, fee tuple, policy
   fields, asset and strategy against the deployment record. Submit operator
   bind only on exact agreement. Recheck including bound state after confirmation
   and before any protection claim. Treat missing, stale or mismatched evidence
   as unverified. A callback can lie about its manager and fee. The covenant
   checks the committed address and those two values only. A successful bind
   alone cannot authenticate a deployment. No RPC verifier is delivered in P1.

## Operations and limits

Schedule signs the next exact ID and rate. Cancellation consumes the ID.
Both directions wait the full delay. Eligibility leaves the active rate unchanged
until anyone executes the matching ID. Operator loss prevents new schedules
and cancellation. There is no recovery or upgrade route through the covenant.
Emergency can pause, unpause or rescue. Rebalance can invest, unwind or swap.
The fee receiver can distribute fees. These roles retain material operational
risk. Manager-only actions outside checkpointing are deliberately unavailable.
The protocol cut comes out of the performance fee.

Only gains visible to strategy balance at report time enter the checkpoint.
Fixed APR requires explicit harvest to recognize synthetic rewards. Unharvested
amounts may appear after a rate change. No guarantee covers yield, liquidity,
withdrawal, rounding, strategy integrity or individual historical attribution.

Keep the single policy instance and code live by submitting a policy call
before expiry (simulation alone does not persist renewal). Threshold 120960
ledgers, target 518400. Independently monitor and extend vault, strategy,
token, code and persistent report entries. If archived, restore original entries
through the network restoration workflow and reverify configuration, pending
ID and accounting before use. Never replace missing state with fresh defaults.
The upstream report getter returns a zero report for absent data. Reconcile
report history separately. Native TTL tests cannot prove network restoration.

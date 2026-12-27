# P2 Testnet reproduction

Use the repository root. The pinned project artifacts come from `bash scripts/p1.sh`.
The original run used Windows Node 22.19.0, npm and WSL Stellar CLI 30.1.0.
On Linux place Stellar CLI on PATH. On Windows place the Linux binary at
`.build/stellar` for WSL. The GitHub release x86_64-unknown-linux-gnu tarball
SHA-256 was 3b63e324c205273d06bced9a629b8b797b39bd160c75badfc261cebf0fcba67b.
Keep the CLI configuration local and private. Use a private shell (umask 077).

```sh
npm ci --prefix scripts/p2 --ignore-scripts --no-audit --no-fund
node scripts/p2/check.cjs
node scripts/p2/check.cjs --rpc
```

The first check is offline against evidence/testnet.json. The RPC check also
recomputes transaction hashes and compares sources, results, events, fees and
ledgers during RPC retention. No keys are needed. A Testnet reset or pruned
history can make fresh verification unavailable. Never treat this file as live.

## Fresh deployment (writes to Testnet)

Use a **separate clean working copy** with P1 WASMs and no evidence/testnet.json.
Keep the original evidence. Run `node scripts/p2/run.cjs all` once. The script
journals each confirmation. Never run concurrent writers. A second invocation
resumes from the journal using the same CLI identities. Investigate any
unconfirmed transaction by hash before retrying. If the window closes before
withdrawal, do not backdate an exit or sign the old intent.

Stages can stop at init, upload, create, inspect, bind, fund, notice, checkpoint
or verify. Continue promptly from schedule through execution. All amounts are
integer base units (seven decimals). The CLI signs transaction envelopes via
stdin for the fixed Testnet passphrase. Public IDs only are stored in evidence.
The issuer funds disposable roles in test XLM, issues FTUSD, and mints a
separate reserve for the upstream fixed APR strategy. No market yield.
The single-asset demo deliberately has no swap router (issuer account in the
router slot). The control has the same code and strategy but no deposits.
A 180-second notice is for demonstration only. No production suitability claim.

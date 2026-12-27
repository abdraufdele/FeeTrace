# FeeTrace

**Know the fee before you deposit. See the change before it takes effect.**

FeeTrace gives a Stellar wallet or Earn provider a way to commit to a maximum performance fee and advance notice on a participating DeFindex vault. Savers can inspect the policy, follow a proposed change and simulate an exit. The Testnet example uses controlled synthetic yield and a three-minute demo notice.

[90-second walkthrough](docs/walkthrough.md) · [Evidence manifest](evidence/manifest.json) · [Transaction ledger](docs/evidence.md) · [Threat model](docs/threat-model.md)

**Start with the [notice-period withdrawal](https://stellar.expert/explorer/testnet/tx/508a946e922a5af3379b52bf65dfe05ca7256cd7fc9bb51dedb81408200b9bad).** The saver exited 15 seconds after the proposal. The new rate took effect 185 seconds later. [Submission summary](docs/submission.md) · [Validation and gaps](docs/validation.md)

## Try it signed out

Use Node 22.19.0 and npm from the project root. On Windows, use npm.cmd if PowerShell blocks npm.ps1.

```sh
git clone https://github.com/abdraufdele/FeeTrace.git
cd FeeTrace
npm ci --ignore-scripts
npm run build
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

Open [the local preview](http://127.0.0.1:4173/) or jump to [dated proof](http://127.0.0.1:4173/#proof). The static output is in `dist/`. Live checks require Stellar RPC. If history expires, use the offline checks below.

1. Inspect **Fee passport**. The Testnet vault has a 20% cap. Both increases and decreases require 180 seconds of notice. A scheduled change stays pending until someone executes it.
2. Select **Preview withdrawal** to simulate the exact call for the public demo account. Previewing requires no signature. Liquidity is not reserved.
3. Select **Check receipt on Testnet** for the dated 50 FTUSD exit. Open **On-chain proof** to compare the control vault, rejected simulations and confirmed transactions. The separate Mainnet view is read-only.

## What the ledger shows

| Testnet event on 27 Dec 2026 | Evidence |
| --- | --- |
| Ordinary manager changed 10% to 25% immediately | [Control · 6469729](https://stellar.expert/explorer/testnet/tx/aa863de1ec3574e428f3f6cfffaa389e01b4f572ec2f53236165c8ad4a28c1ff) |
| Operator proposed 10% to 18% on the protected vault | [Schedule · 6469759](https://stellar.expert/explorer/testnet/tx/de4a3dfb722106f6a20a837d6fac9a38ad806642da30f7b58281091b8fc1185b) |
| Saver burned 50 shares for 50 FTUSD during notice | [Withdrawal · 6469762](https://stellar.expert/explorer/testnet/tx/508a946e922a5af3379b52bf65dfe05ca7256cd7fc9bb51dedb81408200b9bad) |
| Old 10% fee locked 275 of 2,750 recognized gain units before 18% became active | [Execution · 6469799](https://stellar.expert/explorer/testnet/tx/5eee047f6139e870b25e9a1c40e4ba8b7ace544beff4f048bae3f328ed6f0e74) |
| Separate signed browser test burned 1 FTV for 1.0000006 FTUSD | [Withdrawal · 6472753](https://stellar.expert/explorer/testnet/tx/eaab433b528647ed2bc070690ca047834f4e3245eef4b20ea214ba021e425c1c) |

The later Chrome test used an isolated adapter to the local Stellar CLI wallet. The transaction and signature were real. **Freighter and Varial extension signing remain unverified.** The test adapter is excluded from the site. RPC history can expire. Archived records are dated evidence only.

The protocol took 68 of the 275 locked units. The fee receiver received 207. The covenant checkpoints gains visible to the strategy at execution. It cannot guarantee when unharvested yield is recognized, liquidity, principal or a return.

## Verify without making transactions

| Command | Scope |
| --- | --- |
| `npm test` | Exact amounts, policy identity, expiry and intent rejection |
| `node scripts/release-check.mjs` | Source and build patterns, recorded digests and P4 receipt events after build |
| `npm ci --prefix scripts/p2 --ignore-scripts` then `node scripts/p2/check.cjs` | Offline P2 accounting, events and execution metadata |
| `node scripts/p2/check.cjs --rpc` | Compare the 25 P2 records with retained Testnet history |
| `node --experimental-strip-types tests/receipt.ts` | Check the P4 receipt and reject changed shares |
| `npm run live` | Live reads and unsigned Testnet simulation through the pre-sign check |
| `npm run ui` and `node tests/evidence.mjs` | Chrome against the running preview, including deliberate RPC failures |
| `bash scripts/p1.sh` then `node scripts/hashes.mjs` | Build pinned WASMs and run the regression fixture on Linux or WSL |

See [toolchain and deployment design](docs/deployment.md), [typed SDK](docs/integration.md), [Earn example](examples/earn.ts), [release evidence](docs/evidence.md) and [CI](.github/workflows/check.yml). No deployment or funding is needed for verification. The archived wallet test and deployment scripts are separate from the read-only checks.

## Source and licenses

- [Covenant](covenant/src/lib.rs), [SDK](src/sdk.ts), [site](src/main.ts) and independently authored FeeTrace code by abdraufdele are under the [MIT license](LICENSE).
- The vault and fixed APR strategy come from [DeFindex stellar-contracts at 3b1938e](https://github.com/defindex-io/stellar-contracts/tree/3b1938ecef02b18bf20166fabbbbc451029ec24d). The workspace declares GPL-3.0. The disposable fixture overlays tests only. The release source and site exclude upstream archives and WASMs. Keep the upstream license, notices and corresponding source with any separate distribution that requires them. No third-party code is relicensed.
- The production build generates `dist/THIRD-PARTY.txt` with dependency licenses. No public deployment, independent audit, user adoption or market return is claimed.

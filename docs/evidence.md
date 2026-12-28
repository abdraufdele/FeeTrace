# FeeTrace evidence | 27–28 December 2026

## Warning cleanup | 28 Dec 2026

Local `warning-cleanup` from P10 `4c77c92`. The build groups generated Stellar transaction XDR separately. The wallet loads on Connect. No warning threshold or runtime security check was relaxed.

| JS bytes | P10 | Cleanup |
|---|---:|---:|
| Largest minified file | 621,280 | 336,831 |
| Initial scripts and preloads | 621,280 | 623,686 |
| Initial gzip | 132,126 | 133,886 |
| All minified JS | 709,523 | 713,438 |
| All gzip | 154,865 | 156,980 |

Node `gzipSync` per file. The split permits separate caching and increases cold-load bytes. `npm run build` passed with 45 runtime notices and no Vite warning. `npm test` passed 18/18 with Node 22.19.0’s experimental MockTimers warning. Both `npm audit` and `npm audit --prefix scripts/p2` returned zero vulnerabilities.

Chrome against local production output passed `node tests/verify.mjs` (three Testnet examples at ledgers 6491013–6491015, keyboard, mobile, rapid switching, offline and stale reads), `node tests/ui.mjs` (desktop, mobile, dated replay) and `node tests/evidence.mjs` (negative cases). Blocked RPC requests during offline testing were intentional.

`node tests/wallet.mjs` without submission passed wrong network, changed shares and simulated rejection with zero sends on a fresh run. Some attempts stopped before the wallet. One traced re-simulation changed the maximum from 107086 to 107088 stroops, correctly invalidating the intent. No tolerance was added.

Chrome loaded `@stellar/varial-sdk@7.0.0` on Connect only and failed closed without an extension. The [archived on-chain withdrawal](../evidence/varial-withdrawal.json) at ledger 6483927 used Varial through `@stellar/freighter-api`. Its signature passed offline validation. The tests rejected a changed source, network or fee and missing, duplicate or damaged signatures.

### Varial SDK 7.0.0 signing

**Testnet signing passed at 17:44:27.942 UTC on 28 December 2026.** On commit `67b3146`, the user approved one signature in the Varial Chrome extension. A temporary loopback page used the production [wallet adapter](../src/varial.ts) and [signature checks](../src/signature.ts). The browser and local verifier checked the exact XDR body and one valid Ed25519 signature for the expected Testnet source. The local verifier also matched the signature hint and transaction hash.

- The account was `GDNOPZVEZU2YFMHFDWQYUVXNQVMZQQLDBNXJ3W54TKYZLOOKBME6VBST`.
- The single operation was Bump Sequence to 0 with a 100-stroop fee limit, previously consumed sequence `27193417930899460` and expiry at 17:54 UTC.
- The signed transaction hash was `df17d566be54bb4225c8afa957827a4765c3d18d2730fad572a0deacdc2c3534`.

Nothing was broadcast. This check incurred no fee, moved no funds and has no ledger entry. The [manifest](../evidence/manifest.json) records the observed result under `varialSignOnly`. The signed envelope was discarded, so the signature cannot be independently rechecked from this record. The earlier withdrawal remains the on-chain proof.

## P10 read-only verifier | 28 Dec 2026

P10 adds a local `#verify` page on `p10-verify` from P9 `e521420`. See the [design decisions](p10-design-decisions.md) and [browser checks](../tests/verify.mjs). The verifier uses the same address-based SDK for pasted addresses and examples.

| Testnet example | Verified ledger | Current fee | Cap | Notice |
| --- | ---: | ---: | ---: | ---: |
| [Original](https://stellar.expert/explorer/testnet/contract/CD55V6TUH63ASSJYXKBPM57M35LYDPO6DURYUHW4BGL3SBSRS34OUHV5) | 6488172 | 18% | 20% | 180 s |
| [Second](https://stellar.expert/explorer/testnet/contract/CA2YZEDUT52ZKBKRBQ2E4GIHO6435GUHXPSO3O5QK37VPT5OI46WM2VM) | 6488173 | 10% | 15% | 300 s |
| [Recovered](https://stellar.expert/explorer/testnet/contract/CC5OTADNBCG2HAKPBCJNG373L3EAF75VVCZGYSY4ENML2BU4OTM35KZ6) | 6488173 | 11% | 12.5% | 120 s |

TypeScript, Vite production build and `npm test` (16/16) passed. Chrome checked the layout down to 320 px, Tab, Space, Enter, address validation without RPC, the unsupported control, aged health data, offline and retry, real 30-second expiry and a deliberately delayed earlier discovery. Only Testnet network, ledger-entry and health reads occurred on the verifier. The original preview, dated history, Mainnet view and RPC fault tests passed separately. No wallet signature, submitted transaction, contract change or new dependency. These observations are dated. The verifier never uses them as a fallback.

## Release review | launch-verify | 28 Dec 2026

The local candidate at `ff2bd62` passed the checks below. P5 remains available at `57c0abc`. The review used read-only RPC calls and unsigned simulations. No launch, signature or transfer was repeated.

| Check | Observed result |
| --- | --- |
| `node --experimental-strip-types scripts/launch-verify.mjs --rpc examples/launch.json` | P5 and P6 verified at Testnet ledger 6487566 with 18% / 20% / 180 s and 10% / 15% / 300 s. Control returned unknown. Four P6 receipts matched. |
| `node --experimental-strip-types scripts/p8.mjs --verify` | Eleven P8 receipts matched and P8 verified at 6487569. The clean clone’s `--check examples/p8.json` confirmed 11% / 12.5% / 120 s at 6487656. [Recovery and checkpoint](#p8-recovered-launch-and-notice-withdrawal--stellar-testnet--28-dec-2026) |
| `node scripts/p2/check.cjs --rpc` and SDK receipt reads | 25 original receipts matched. CLI and Varial withdrawals at 6472753 and 6483927 matched 1.0000006 FTUSD and 14,870 stroops each. Varial setup receipts at 6483767 and 6483789 also matched. |
| Rejection evidence | Archived P2 simulations rejected above-cap, direct fee, rotation, upgrade, early and replay calls. P8 tests checked the above-cap and early simulation envelopes. None of these rejections were submitted transactions. |
| `bash scripts/p1.sh` and `node scripts/hashes.mjs` | WSL Rust 1.85.1 passed 10/10, including rollback, manager restrictions, missing state, renewal and the WASM checkpoint. The original upstream lock and all three WASM digests matched. Upstream emitted two unused-code warnings. |
| Fresh local Git clone of the candidate | `npm ci --ignore-scripts`, `npm run build`, `npm test` (16/16) and the separate P2 lockfile install and offline checker passed. `node scripts/release-check.mjs` checked source, Git history, production output, evidence hashes and withdrawal proofs. Both npm audits reported zero known vulnerabilities. |
| `npm run live`, signed-out Chrome UI and `node tests/evidence.mjs` | Mainnet stayed read-only. Testnet preview returned 10.0000068 FTUSD for 10 FTV. Desktop 1366×940 and mobile 390×844 passed. With RPC blocked, the dated proof matched 10 transaction links and five contract links. The browser rejected wrong network, missing, spoofed, duplicated, tampered, expired, future, mixed-ledger and stale evidence. |

The browser checks used a temporary loopback preview of the clean production build. Vite warned about a 617.42 kB minified chunk (131.39 kB gzip). npm reported the pinned Freighter adapter as deprecated. Browser signing remains scoped to the original demo and was not re-tested during this review. These checks do not measure slow-device performance or constitute a security audit.

## P8 recovered launch and notice withdrawal | Stellar Testnet | 28 Dec 2026

[Configuration](../examples/p8.json) · [Launcher journal](../evidence/launches/testnet-p8-notice.json) · [Deployment results and metadata](../evidence/p8-launch-xdr.json) · [Funding, simulations and checkpoint receipts](../evidence/p8.json)

One fresh deployment reused the P2 WASM hashes, FTUSD and disposable CLI accounts. The new [vault](https://stellar.expert/explorer/testnet/contract/CC5OTADNBCG2HAKPBCJNG373L3EAF75VVCZGYSY4ENML2BU4OTM35KZ6) is `CC5OTADNBCG2HAKPBCJNG373L3EAF75VVCZGYSY4ENML2BU4OTM35KZ6`. Its sole manager is `CDUTNPHAUKFZSUZ36ZYSY3UMDW5P45EPCMBQADJZIHNJKKK2I57RCWEO`. A separate strategy `CBI7M4B6RUMHIXRWMPEI37WKTNIDFM3ZOIZ33MD35WEGPGMHW6WM3KY2` isolates synthetic rewards. The address-only passport returned `unknown` before binding at 6487369 and verified 8% / 12.5% cap / 120 seconds at 6487371.

**Recovery.** The first test hook compared different hash encodings and stopped before sending. [The unsent attempt](../evidence/p8-unsent.json) expired with no transaction or strategy instance at 6487357. After correcting the hook, [the controlled interruption](../evidence/p8-interruption.json) recorded RPC `PENDING` at head 6487362 while the journal still said `ATTEMPTING`. The unmodified launcher resumed with the same configuration and recovered that hash at 6487363. The three creates used consecutive deployer sequences. No repeat submission or second vault.

| Confirmed operation | Ledger | UTC | Testnet transaction |
| --- | ---: | --- | --- |
| Create isolated fixed-APR strategy | 6487363 | 12:21:16 | [b5d9104f8de772b45d0c37d4f76c0a3e53ee5216a07ccd67f422fdc913dfe6a6](https://stellar.expert/explorer/testnet/tx/b5d9104f8de772b45d0c37d4f76c0a3e53ee5216a07ccd67f422fdc913dfe6a6) |
| Create covenant | 6487368 | 12:21:41 | [2cf7e1614cb9cc24cf928308ad96818834f4f6b16ffece4848fb11c88f404235](https://stellar.expert/explorer/testnet/tx/2cf7e1614cb9cc24cf928308ad96818834f4f6b16ffece4848fb11c88f404235) |
| Create non-upgradeable vault | 6487369 | 12:21:46 | [f0239449a03e2b098a748b7e76602b58f0e70212ed47518860d651730038c868](https://stellar.expert/explorer/testnet/tx/f0239449a03e2b098a748b7e76602b58f0e70212ed47518860d651730038c868) |
| Operator bind | 6487371 | 12:21:56 | [fb247fe43e54b7a0243d6b848a9b7dd3bd87dbbbbf00ab738de61e0b8ab045fe](https://stellar.expert/explorer/testnet/tx/fb247fe43e54b7a0243d6b848a9b7dd3bd87dbbbbf00ab738de61e0b8ab045fe) |
| Mint 1 FTUSD reward reserve | 6487382 | 12:22:51 | [0431b6926174d87130b1913dd1bba3c9b6e28abe25edecf48a8ef71ce2603fe4](https://stellar.expert/explorer/testnet/tx/0431b6926174d87130b1913dd1bba3c9b6e28abe25edecf48a8ef71ce2603fe4) |
| Deposit 200 FTUSD | 6487383 | 12:22:56 | [d001eb3ac7d0a2f7648c3ab5245b6da12c5567f8772ae718ca109bec903601aa](https://stellar.expert/explorer/testnet/tx/d001eb3ac7d0a2f7648c3ab5245b6da12c5567f8772ae718ca109bec903601aa) |
| Invest 157.68 FTUSD | 6487384 | 12:23:01 | [ede99bc194f973bdf18d9e467cd72499f39e4eccf51c92aed6a7cb9813e60eb5](https://stellar.expert/explorer/testnet/tx/ede99bc194f973bdf18d9e467cd72499f39e4eccf51c92aed6a7cb9813e60eb5) |
| Schedule 11% | 6487386 | 12:23:11 | [f25a70673bac6a17c42c34544a8720f9618390ac91c693c5abae33ceb923fcb7](https://stellar.expert/explorer/testnet/tx/f25a70673bac6a17c42c34544a8720f9618390ac91c693c5abae33ceb923fcb7) |
| Burn 10 FTV2 for 10 FTUSD | 6487388 | 12:23:21 | [b5738796a7fde86e5100df7461e6ce213e7ef5cc90650efb38d067e527111e9e](https://stellar.expert/explorer/testnet/tx/b5738796a7fde86e5100df7461e6ce213e7ef5cc90650efb38d067e527111e9e) |
| Harvest synthetic gain | 6487411 | 12:25:16 | [080cdec631b3b3b3d4a4fdd1748da2fb4328d502aaf95013fec95a1db697c5f7](https://stellar.expert/explorer/testnet/tx/080cdec631b3b3b3d4a4fdd1748da2fb4328d502aaf95013fec95a1db697c5f7) |
| Checkpoint and execute | 6487413 | 12:25:26 | [e197b3ff82cd6ebebe369babbf45c2624751d01f69e148982591e9aa4190aca8](https://stellar.expert/explorer/testnet/tx/e197b3ff82cd6ebebe369babbf45c2624751d01f69e148982591e9aa4190aca8) |

**Rejections were unsigned, unsubmitted simulations** with enforced authorization. A proposed 1,251 bps exceeded the 1,250 bps cap at 6487385 (contract error #5). Execution of proposal 1 at 6487386 was early (#7). The 10-share exit confirmed with 110 seconds remaining before 12:25:11 UTC. Its exact minimum and payout were 10 FTUSD. Of 190 outstanding FTV2, the saver held 189.9999000 and the vault held the 0.0001000 minimum. The vault held 32.32 FTUSD idle.

**Old-rate checkpoint.** The upstream strategy credited 675 FTUSD base units over 135 seconds, using a synthetic 10% APR and seven decimals. At 6487412 the eligible proposal still had an 8% active fee. Execution metadata shows the strategy report increasing from 1,576,800,000 to 1,576,800,675 units and the locked fee from 0 to `floor(675 × 800 / 10000) = 54` in the same operation that cleared the proposal and changed the fee to 11%. At 11% the fee would have been 74. This test stopped before fee distribution. The 11% passport verified at 6487414 and 6487431. Read-only P5 and P6 checks verified their original terms at 6487433.

**Recheck without signing** while RPC history is retained.

```sh
node --experimental-strip-types scripts/p8.mjs --verify
node --experimental-strip-types --test tests/p8.test.ts
npm test
```

All 11 RPC receipts matched. Envelopes, transaction results and events are exact. Raw metadata is preserved. Like the P2 check, the comparison ignores node-local invocation timing and sorts ledger changes. The offline P8 tests passed 4/4 and the full suite passed 16/16.

The original run used the [P7 signing prerequisites](launch.md) with `node --experimental-strip-types --import ./tests/p8-interrupt.mjs scripts/launch-verify.mjs --deploy examples/p8.json`, then the same launcher without the interrupt import. `node --experimental-strip-types scripts/p8.mjs --run` performed the single funded flow and `--archive` captured the deployment XDR. Preserve these journals and use only the read-only commands above to verify P8.

## P7 parameterized launcher | Stellar Testnet | 28 Dec 2026

The [example](../examples/launch.json) reproduced all four P6 signed calls below offline, including source authorization, predicted addresses and constructor inputs. `node --experimental-strip-types scripts/launch-verify.mjs --rpc examples/launch.json` matched the retained envelopes, fees and events. Both passports verified at 6484679 and the control returned `unknown`. No new transactions were signed or submitted. The [P6 journal](../evidence/launch-verify.json) SHA-256 remains `b84b71f55452fdc95089bfb69b31e7c545584186627d7cac1c9e9e459df55523`.

With `--preflight`, all three code hashes and P6 strategy matched at 6484678. Testnet account lookups also passed. A separate 800/1200 bps, 600-second configuration reusing the P6 strategy passed the code and strategy check at 6484638. Substituting the P6 vault as strategy failed the pinned strategy check. These were read-only checks. The new configuration was never launched.

`npm test` passed 12/12, including [four launcher tests](../tests/launcher.test.ts). TypeScript, Vite production build and `node scripts/hashes.mjs` passed. See the [launch guide](launch.md) for safe replay and signing prerequisites.

## Address discovery on launch-verify | Stellar Testnet | 28 Dec 2026

The same `passport('testnet', address)` call verified both deployments at **ledger 6484467** (08:19:56 UTC). Fresh reads at 6484503 and 6484537 reproduced both results. The reader takes only the network and vault address. It discovers the manager and strategy from storage. [Signed deployment envelopes, bind event and dated snapshots](../evidence/launch-verify.json) are independent of the P5 archive.

| Vault | Current fee | Cap | Notice |
| --- | ---: | ---: | ---: |
| [CD55V6TUH63ASSJYXKBPM57M35LYDPO6DURYUHW4BGL3SBSRS34OUHV5](https://stellar.expert/explorer/testnet/contract/CD55V6TUH63ASSJYXKBPM57M35LYDPO6DURYUHW4BGL3SBSRS34OUHV5) | 18% | 20% | 180 s |
| [CA2YZEDUT52ZKBKRBQ2E4GIHO6435GUHXPSO3O5QK37VPT5OI46WM2VM](https://stellar.expert/explorer/testnet/contract/CA2YZEDUT52ZKBKRBQ2E4GIHO6435GUHXPSO3O5QK37VPT5OI46WM2VM) | 10% | 15% | 300 s |

The new vault uses manager [CDU7ZYOVBUQ53QFNRGB5RRIGK2DHHUJV6JXMUFUQILBZF3C4PXYVGRGT](https://stellar.expert/explorer/testnet/contract/CDU7ZYOVBUQ53QFNRGB5RRIGK2DHHUJV6JXMUFUQILBZF3C4PXYVGRGT) and strategy [CB55LOFKBHHPTKAEBM45ECGNRKMDOPPNMRNVPKZYDVCAUM62PZ4VHF4T](https://stellar.expert/explorer/testnet/contract/CB55LOFKBHHPTKAEBM45ECGNRKMDOPPNMRNVPKZYDVCAUM62PZ4VHF4T). The existing P2 Testnet role accounts, FTUSD and three uploaded WASMs were reused. The new strategy has no funded reward inventory. No deposits, withdrawals or yield tests were performed on it.

| Operation | Ledger | Confirmed transaction |
| --- | ---: | --- |
| Create fixed-APR strategy | 6484463 | [36621845706f52394dd5d89511a1a3d4ae16eb2eb49a44dc85b6ca9b0076e7fd](https://stellar.expert/explorer/testnet/tx/36621845706f52394dd5d89511a1a3d4ae16eb2eb49a44dc85b6ca9b0076e7fd) |
| Create covenant | 6484464 | [9979894937a2ac91d26f68de186749e8795408946e3b8acdb488e9c7b383e40d](https://stellar.expert/explorer/testnet/tx/9979894937a2ac91d26f68de186749e8795408946e3b8acdb488e9c7b383e40d) |
| Create non-upgradeable vault | 6484465 | [8779a48c7f4c50a1682ddb4af9948c54698fd95eb9312f70b7a0448e70edd1e7](https://stellar.expert/explorer/testnet/tx/8779a48c7f4c50a1682ddb4af9948c54698fd95eb9312f70b7a0448e70edd1e7) |
| Bind by operator | 6484467 | [48a836f82a4c00eef57379487a4e5f2f8f9be49a85df5569c1236c6aeb976703](https://stellar.expert/explorer/testnet/tx/48a836f82a4c00eef57379487a4e5f2f8f9be49a85df5569c1236c6aeb976703) |

Before binding, the new vault returned `unknown` and the ledger 6484465 inspection showed `bound = false`. The ordinary control also returned `unknown`. After binding, the transaction archive matched all four RPC results, including the exact envelopes and events. Changes to upgradeability, addresses, role separation, fee terms and freshness were tested offline against copies of recorded evidence. No upgradeable vault was deployed.

Run `node --experimental-strip-types scripts/launch-verify.mjs` for current reads or append `--rpc` to compare all four historical transactions while retained. `npm test` checks the archived signatures, predicted addresses, constructor arguments and bind event offline. The original P5 demo and signer remain scoped to the first vault. See the [verification rules](integration.md#testnet-passport-by-address).

Branch checks passed on 28 Dec. `npm test` passed 8/8 and `npm run live` stopped before signing. `npm run build`, `node scripts/hashes.mjs` and `node scripts/release-check.mjs` passed. The isolated branch build passed `npm run ui` and `node tests/evidence.mjs` with `FEETRACE_UI_ORIGIN=http://127.0.0.1:4176/`. Chrome rejected missing simulation results, wrong network, missing, substituted or duplicate entries, tampered WASM bytes, expired TTL, future modifications, mixed ledgers and stale health. The two resource errors in the simulated outage were expected.

The deployment used `node --experimental-strip-types scripts/launch-verify.mjs --deploy` with local disposable keys. Do not run this write mode for verification. Archive SHA-256 is `b84b71f55452fdc95089bfb69b31e7c545584186627d7cac1c9e9e459df55523`.

## Varial Chrome extension | Stellar Testnet | 28 Dec 2026

[Live signed-out demo](https://feetrace-stellar.netlify.app/) · [Withdrawal receipt](../evidence/varial-withdrawal.json) · [Manifest](../evidence/manifest.json)

The user approved one completed withdrawal through Varial in Chrome on the local production preview. FeeTrace matched the selected Testnet account and network. The signature proves which account authorized the call. The observed browser flow and user confirmation identify Varial. The [earlier CLI test](../evidence/p4-withdrawal.json) at ledger 6472753 used a different signer.

| Testnet event | Ledger | Result |
| --- | ---: | --- |
| [FTUSD trustline](https://stellar.expert/explorer/testnet/tx/4bbee6eb362434a8b61f98b72f03748be07a9915bc71a0b0b30640c07b954f2b) | 6483767 | Varial account authorized the P2 asset with a limit of 1.0000006 FTUSD. Existing test XLM covered the reserve and fee. |
| [Share transfer](https://stellar.expert/explorer/testnet/tx/9c82b9c083681f9743d8efdc7cd72eef0dd1f0811f199a4d9b929092083dd962) | 6483789 | The disposable P2 saver sent 1 FTV through the Stellar CLI. |
| [Withdrawal](https://stellar.expert/explorer/testnet/tx/bc5823bb10f455557dbef6481e1e3779a0d42fe3f15fb0eda52f34be41cf1402) | 6483927 | At 07:34:56 UTC the vault burned 1 FTV and paid 1.0000006 FTUSD to the signer. The fee was 0.001487 test XLM. |

The first preview at 6483833 expired without submission. The account sequence was unchanged at 6483891. A fresh preview at 6483922 specified a minimum of 1.0000006 FTUSD and a maximum fee of 0.0029991 test XLM. The wallet balance went from 1 FTV to zero and from zero FTUSD to 1.0000006. Vault supply fell from 349 to 348 FTV. These movements occurred after the 27 December fee execution.

The Testnet RPC recheck matched all three hashes, ledgers and fees, the share transfer events, and the withdrawal envelope, result and events. The [release check](../scripts/release-check.mjs) verifies the archived signature, call and movements offline. Receipt SHA-256 is `eac44968514f17f244334cc70e63e1bc73ea7cd4a619e43bbd64f23550a07ef0`.

The [Netlify site](https://feetrace-stellar.netlify.app/) returned HTTP 200. Signed-out Chrome showed the 18% Testnet rate and the [27 December proof](https://feetrace-stellar.netlify.app/#proof) at 1366×940 and 390×844 with no page errors. The hosted origin was tested signed out only.

The release recheck passed `npm test` (6/6), `npm run build`, `node scripts/hashes.mjs` (three WASMs), `node scripts/p2/check.cjs --rpc` (25 confirmed P2 records), `node --experimental-strip-types tests/receipt.ts` (CLI receipt and altered-share rejection) and `node scripts/release-check.mjs` (both archived withdrawals). No transactions were submitted during these checks.

## Earlier local work | 27 Dec 2026

P0 supplied native fixture 2/2. See ../evidence/poc/test-results.txt.
No strategy in P0. P1 uses the same role mapping and per-invocation authorization
pattern in a disposable copy of the actual vault.

## P1 local builds

Upstream https://github.com/defindex-io/stellar-contracts at
3b1938ecef02b18bf20166fabbbbc451029ec24d. Original Cargo.lock SHA-256
abb49bc56e73e2008909200e4fe63060502f5191693db9a42732de0c3dd53e49.
Rust 1.85.1, SDK 22.0.6, WSL Linux, release wasm32v1-none. No optimizer
postprocessing. See [deployment design](deployment.md).

| .build artifact | SHA-256 |
| --- | --- |
| feetrace.wasm | e373c952ccf4f6a3a2904986db3452a1ba678c857a1a26364ae2edfc5848dc04 |
| defindex_vault.wasm | f635f378297b3abef3366ac3571c0af6b2d7c3cc5e8e29d9fa61f2d467c15ac8 |
| fixed_apr_strategy.wasm | 0bebf8f004962fcb803955a26f614732c529ced2d8a3c9dc8406a1b72d646bdf |

`python3 scripts/exports.py .build/feetrace.wasm` passed. Function exports
were __constructor, policy, bind, schedule, cancel, execute and the SDK 22.0.6
metadata linker _ (soroban-sdk/src/lib.rs, __link_sections). No generic dispatch,
upgrade, transfer or manager/configuration setter. The vault itself retains
its original API. Its upgrade guard is separate from manager authorization.

No network transactions, deployment, audit, live yield or resource-cost proof.

## P1 regression result

`FT_TARGET=/tmp/ft-wasm FT_NATIVE=/tmp/ft-target bash scripts/p1.sh`
passed. Both upstream lock checks OK. The script builds with
`cargo +1.85.1 build --locked --release --target wasm32v1-none` per manifest,
then runs `cargo +1.85.1 test -p defindex-vault --lib --locked test::`
in the disposable workspace. 10 passed, 0 failed. See covenant/fixture.rs.
An exploratory unmodified full upstream test build lacked its external test
artifacts. Only the focused P1 suite is claimed.

- Native vault and all-WASM checkpoint runs used covenant and upstream fixed
  APR WASM in the SDK host. Deposit 315360000 base units, 315359000 shares
  credited after minimum liquidity. Funded synthetic harvest gained 3600.
  A test-only maximum locked fee caused old-rate locking to fail after report.
  Report, rate and pending ID remained intact. After removing the fault, retry
  locked 360 at 1000 bps and changed to 1800. The next harvest added 648
  locked units before changing to zero. Protocol parameter remained 2500.
- Exact SDK MockAuth entries for individual external actors and the nested
  deposit transfer only. No manager authorization supplied to the covenant.
  Control manager changed 1000 to 2500 immediately. Operator, emergency,
  receiver, rebalance and admin direct fee, rotation and upgrade attempts
  failed on both vault configurations. No live signatures. Unlimited local
  test budget. Actual network resource fit is open.
- Covered invalid constructor cap/delay, unbound, wrong address, fee and
  manager mismatch, rebind, unauthorized actions, cap and zero, overwrite,
  stale IDs, cancellation, replay, both notice boundaries, timestamp and ID
  overflow, injected drift, instance renewal with a pending proposal and
  missing policy rejection. Live archival restoration remains untested.

## P2 PASS | Stellar Testnet | 2026-12-27

**Controlled synthetic yield.** Protocol 30. The [Testnet manifest](../evidence/testnet.json)
contains 25 confirmed transactions with full hashes, ledgers, UTC epoch seconds,
source aliases/public addresses, feeCharged in stroops, return values and event
XDR. The [execution metadata](../evidence/execute-meta.xdr) is base64 TransactionMeta
from getTransaction. See the [reproduction instructions](../scripts/p2/README.md).
Testnet data can reset. These observations do not establish current live state.

| Instance | Testnet contract ID | Deployment ledger |
| --- | --- | ---: |
| Policy | CDJN32IMWMGXGMXU6XZ7ASZOUWF6OKDRZIKZA2PUTQ32R4U2QSUPRV3U | 6469711 |
| Vault | CD55V6TUH63ASSJYXKBPM57M35LYDPO6DURYUHW4BGL3SBSRS34OUHV5 | 6469712 |
| Control | CBOS4IW6F6KJ2MDRVDPYVAABEI5PHKHUBOWSPBGPFW4OV2GI2UPIQNRM | 6469714 |
| Fixed APR | CDPMRVXLLMP4RGXRDEWWJITN5G4XDAUMLSADGNIBOOSSEE7A4QBAX7TF | 6469710 |
| FTUSD SAC | CCZNNRJ23MTU6KFV24BZNH2DJPEAD7XRJODS5BAEIOPKFMTI22NGZYBB | 6469696 |

Downloaded code bytes matched the three P1 SHA-256 values above before
binding and after execution. Both vaults use the same pinned DeFindex code with
Upgradable false. The protected manager is the covenant. Separate emergency,
rebalance, receiver and protocol identities are recorded under keys. For this
single-asset deployment the router slot is an account, disabling swaps.
Binding confirmed at 6469728. The control operator immediately changed the
control from 1000 to 2500 bps at 6469729. No control funds were invested.

### Confirmed timeline and receipt

| Event | Ledger | Observed result |
| --- | ---: | --- |
| [Deposit](https://stellar.expert/explorer/testnet/tx/564936b91a7ff0e24aa9cb709751fe85f330a27683a55e30a333bf1d611d7a86) | 6469741 | 400 FTUSD in, 399.9999000 shares to saver and 0.0001000 minimum shares to vault |
| Invest | 6469742 | 315.36 FTUSD transferred to the upstream strategy |
| [Schedule](https://stellar.expert/explorer/testnet/tx/de4a3dfb722106f6a20a837d6fac9a38ad806642da30f7b58281091b8fc1185b) | 6469759 | ID 1, 1000 to 1800 bps under a 2000 bps cap, 11:54:15 UTC |
| Notice deposit | 6469760 | 10 FTUSD in, 10 shares minted |
| [Notice withdrawal](https://stellar.expert/explorer/testnet/tx/508a946e922a5af3379b52bf65dfe05ca7256cd7fc9bb51dedb81408200b9bad) | 6469762 | 50 shares burned for 50 FTUSD at 11:54:30 UTC |
| Harvest | 6469797 | 11:57:25 UTC, eligible since 11:57:15 after the 180-second demo notice. Active fee still 1000 bps |
| [Execute](https://stellar.expert/explorer/testnet/tx/5eee047f6139e870b25e9a1c40e4ba8b7ace544beff4f048bae3f328ed6f0e74) | 6469799 | Saver executed at 11:57:35 UTC. Report locked 275 units and policy cleared ID 1. Readback at 6469803 returned (1800, 2500) |
| [Distribute](https://stellar.expert/explorer/testnet/tx/391c7d5015b4fdeff573a4bf798a04d60e05605bc3db318141807cf8a9767bbf) | 6469809 | Strategy returned 275 units. Receiver got 207, protocol got 68, outstanding lock returned to zero |
| [Post-change withdrawal](https://stellar.expert/explorer/testnet/tx/5e9a25ce7ba9cb2850c1d0aa6c14cc465cdb4a3a6c67f17bed3a5266ad3d260d) | 6469812 | 10 shares burned for 10.0000068 FTUSD |

FTUSD and shares have seven decimals. The strategy was prefunded with
100 synthetic FTUSD. The 1000 bps fixed APR calculation on 3,153,600,000
units over 275 seconds produced 2,750 units. Harvest increased the vault's
strategy position without moving tokens. The execution metadata shows a
single transition from 3,153,600,000 to 3,153,602,750 reported units and
0 to 275 locked. Applying the new rate would have locked 495. Only recognized
gains in this run are covered. Unharvested gains can cross a checkpoint.

The protocol took floor(275 x 2500 / 10000) = 68 from the performance fee.
Net vault assets before the second exit were 3,600,002,475 units against
3,600,000,000 share units. The proportional payout rounded down to 100,000,068.
Both exits used their exact simulated output as minimum, idle liquidity checks,
enforced re-simulation, expiry and matching transaction hashes. Both were partial.
The saver retained 349.9999000 shares. The vault retained 0.0001000 shares.

Final FTUSD across saver 650.0000068, vault 34.6399932, strategy 415.3599725,
receiver 0.0000207 and protocol 0.0000068 sums to 1100.0000000. The remaining
strategy position of 315.3602475 is included in the strategy balance.
Separate test XLM feeCharged totals were 32.5785011 across the run and
0.1113356 for the saver, including 0.0014870 per withdrawal.

### Failed simulations only

No negative case was submitted. At 6469729 the 2001 bps proposal returned
contract #5, direct fee and manager changes returned Auth InvalidAction, and
upgrade with the uploaded strategy hash returned #126. At 6469759 early
execution returned #7. At 6469806 replay returned #6. The additional authChecks
at 6469804-6469806 used explicit operator source-account authorization with
enforcement. The same fee and rotation invocations succeeded in control
simulations and failed on the protected vault. Upgrade failed on the immutable
flag. Testnet does not exercise archival restoration here.

Ran `node scripts/p2/run.cjs` in stages init, upload, create, inspect, bind,
fund, checkpoint and all. Friendbot funding became visible on a later read.
A local pre-schedule check initially rejected the strategy's extra harvest
timestamp field. The corrected check verifies that field against the investment
or harvest ledger time. No failed transaction was needed.


Verification passed with `node scripts/p2/check.cjs` and
`node scripts/p2/check.cjs --rpc` for all 25 confirmed records.
`node --check scripts/p2/run.cjs` passed. The RPC comparison recomputes envelope
hashes and checks sources, results, fees, event XDR, ledger numbers and times.
Repeated reads of execution metadata varied in ordering of independent ledger
keys and the diagnostic core_metrics/invoke_time_nsecs value. The comparison
sorts changes by key, preserves within-key order and omits only that timing
diagnostic. The saved XDR is the original observation. Failed simulations are
local records and have no transaction hash or network confirmation.

## P3 PASS | 27 Dec 2026

Static TypeScript MVP and [integration notes](integration.md). No new signing
or network writes during P3. The signed-out demo used the public P2 account.

- `npm.cmd run build` passed type-checking and Vite production compilation.
  The main chunk was 613.67 kB (130.16 kB gzip), above Vite's warning threshold.
- `npm.cmd test` passed 4/4 offline groups for exact amounts, stale or
  inconsistent evidence, unsupported identities and intent changes.
- `npm.cmd run live` verified the Testnet passport at 6472644 and reported
  no verified policy for Mainnet at 66219080. The Testnet withdrawal simulation
  of 10 FTV at 6472645 returned 100000068 FTUSD base units. Re-simulation
  reached the signer boundary and deliberately stopped. The retained P2
  notice exit matched the hash, invocation, account, return, burn and transfer
  at 6469762. Mainnet factory index 0 resolved to
  CCFWKCD52JNSQLN5OS4F7EG6BPDT4IRJV6KODIEIZLWPM35IKHOKT6S2.
- `npm.cmd run ui` passed against the local production preview in Chrome
  at 1366 and 390 px. Displayed 18% Testnet fee, 20% cap, three-minute notice
  and 20% Mainnet fee without a verified badge. Checked the dated receipt on
  RPC, exact quote, invalid input, wallet-unavailable response, navigation,
  Mainnet read-only mode and deliberate RPC failure. Blocked requests produced
  expected network errors. No installed Freighter signing session was tested.
  The pinned Freighter adapter emitted a deprecation warning on install.


## P4 PASS | Local release checks | 27 Dec 2026

[Manifest](../evidence/manifest.json) | [Preserved receipt](../evidence/p4-withdrawal.json) | [Threat model](threat-model.md) | [90-second walkthrough](walkthrough.md)

### Signed Testnet withdrawal

[eaab433b528647ed2bc070690ca047834f4e3245eef4b20ea214ba021e425c1c](https://stellar.expert/explorer/testnet/tx/eaab433b528647ed2bc070690ca047834f4e3245eef4b20ea214ba021e425c1c)
confirmed at Stellar Testnet ledger **6472753**, 16:03:45 UTC.
The preview at 6472749 showed a minimum of 1.0000006 FTUSD. Enforced simulation
at 6472750 preceded signing. The transaction burned 1 FTV, transferred
1.0000006 FTUSD and charged 0.001487 test XLM. It confirmed before the
16:03:55 preview deadline and 16:04:20 transaction expiry.

The earlier P4 run used headless Chrome at 390 px and an isolated Playwright
adapter to the local Stellar CLI keystore. The funded P2 saver signed one
transaction. The harness checked the invocation, authorization tree, signature,
fee ceiling and expiry. Wrong network, edited shares and a declined request
were exercised without broadcast. P4 did not exercise a browser extension. The adapter is excluded from the release.

After interruption, `node --experimental-strip-types tests/receipt.ts` read
the existing transaction via RPC and rejected a mismatched share amount.
No additional signature, deployment or withdrawal was requested. Receipt SHA-256
remains b00b6f4994c940257f512a8fe15232198351ffe18c7de527002a59e1575cb822.

### Regression and release record

- P4 rebuilt all three WASMs against the original P1 lock. The export check
  and `node scripts/hashes.mjs` matched P1. The interrupted native compile
  resumed using those artifacts in the disposable pinned upstream tree with
  only the test module overlaid. `CARGO_PROFILE_TEST_DEBUG=0 cargo +1.85.1 test -p defindex-vault --lib --locked test::`
  passed 10/10. Upstream lock SHA-256 matched before and after. The extended
  all-WASM case accrued beyond the reserve, checked rollback of the share burn,
  report, position and balances, then funded the shortfall and executed the
  identical exit successfully in the SDK host.
- `node scripts/p2/check.cjs --rpc` matched all 25 P2 receipts and archived
  execution changes. The clean offline check also matched 25/25. The old-rate
  lock was 275 of 2,750 synthetic units, split 207 and 68.
- `node tests/evidence.mjs` rejected missing results, wrong passphrase,
  missing and substituted instances, and stale health data. Negative response
  mutations were confined to the browser tests. SDK checks now compare inner
  instance identity with requested keys and validate account signatures.
- Clean source-only copy from non-ignored files, since Git had zero commits
  and all files were untracked. Both staged and unstaged tracked diffs were
  empty. `npm.cmd ci --ignore-scripts --prefer-offline --no-audit --no-fund`
  installed 64 packages at root and 40 under scripts/p2. An unused extraneous
  local metadata entry was removed from the P2 lock and its offline ci dry run
  passed. `npm.cmd test` passed 6/6. `npm.cmd run build` passed TypeScript,
  Vite and 45 runtime license notices. Main JS SHA-256 matched the tested build
  897eed125c429ee36a913200916b677ff85281389b513c61729545ddac41ba3c.
- `node tests/ui.mjs` against that clean preview passed at 1366 and 390 px.
  Testnet passport at 6473938 showed 18%, 20% cap and 3 minutes. The unsigned
  10 FTV quote returned 10.0000068 FTUSD. Mainnet showed 20%, read-only.
  The intentional network block produced two expected resource errors and
  cleared the badge. No blocking UX issue observed from the 614.20 kB main
  chunk (130.28 kB gzip). No performance benchmark or warning suppression.
- Axios and semver overrides resolved the initial npm audit findings. Both
  npm audits reported zero known vulnerabilities after patching. The pinned
  Freighter API deprecation warning remains. CI is configured in
  .github/workflows/check.yml. These P4 checks were local and predated public release. No upstream archive, compiled WASM, key material
  or installed dependency tree belongs in the source release. Retain GPL-3.0
  terms for upstream code. The ignored local Git checkout remains for builds.
- `node scripts/release-check.mjs` passed on 50 source files and dist, with zero commits available to inspect. No matching secret patterns or excluded archives were found. Manifest digests and the archived P4 burn and transfer matched. Pattern checks cannot rule out every secret.

## P5 release checks | 27 Dec 2026

- A clean local Git clone on Windows with Node 22.19.0 passed `npm ci --ignore-scripts --prefer-offline --no-audit --no-fund`, `npm run build` (642 modules, 45 runtime notices), `npm test` (6/6) and `node scripts/release-check.mjs` (50 files, production output and Git history). No pattern matches. The Freighter API deprecation and 614.20 kB chunk warning remain.
- After `npm ci --prefix scripts/p2 --ignore-scripts --prefer-offline --no-audit --no-fund`, `node scripts/p2/check.cjs` verified 25 archived transactions. A separate `node scripts/p2/check.cjs --rpc` matched the 25 against Testnet. `node --experimental-strip-types tests/receipt.ts` matched the later withdrawal at 6472753 and rejected altered shares. `node scripts/hashes.mjs` matched all three existing WASMs.
- Signed-out Chrome ran `node tests/ui.mjs` against the clone's Vite preview on 127.0.0.1:4175 via `FEETRACE_UI_ORIGIN`. Desktop 1366×940 showed 18% / 20% / 180 seconds at ledger 6474195, matched the dated notice receipt and simulated 10 FTV for 10.0000068 FTUSD. Mobile 390×844 passed navigation and width checks. Mainnet stayed read-only. Blocking Testnet RPC caused two expected request errors, cleared verification and disabled simulation. The dated proof still matched 10 transaction hashes and ledgers and five contract links.
- Stellar Expert returned HTTP 200 HTML for 26 transaction, five contract, one account and one ledger URLs. This checks reachability only. The record comparisons above use Stellar RPC.
- Varial initially opened locked, then offered a Main Net connection. It was canceled without connecting or requesting a signature. Unsigned Testnet vault reads at ledger 6474236 returned total_supply 3,490,000,000 base units, balance(saver) 3,489,999,000 and balance(vault) 1,000. This leaves zero units for other accounts. No extension account was queried. This 27 December check preceded the funded Varial test and the hosted demo. See [validation](validation.md), [submission copy](submission.md) and [script](walkthrough.md).
- A second clean clone with LF checkout and an offline npm cache rebuilt all eight dist files byte-for-byte. Chrome repeated the signed-out checks at ledger 6474240 with four expected network errors during the simulated outage.

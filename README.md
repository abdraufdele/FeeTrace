# FeeTrace

![FeeTrace — Know the fee. Keep the promise.](docs/assets/feetrace-banner.svg)

**Enforceable performance-fee caps and advance notice for Stellar DeFindex savings vaults, with a verifiable fee passport and an actionable withdrawal preview.**

[![Stellar Testnet](https://img.shields.io/badge/Stellar-Testnet-245af4)](https://www.stellar.org/) [![CI](https://github.com/abdraufdele/FeeTrace/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/abdraufdele/FeeTrace/actions/workflows/check.yml) [![MIT](https://img.shields.io/badge/license-MIT-097969)](LICENSE)

**[Open the live demo](https://feetrace-stellar.netlify.app/)** · [Dated Testnet proof](https://feetrace-stellar.netlify.app/#proof) · [Varial withdrawal](https://stellar.expert/explorer/testnet/tx/bc5823bb10f455557dbef6481e1e3779a0d42fe3f15fb0eda52f34be41cf1402)

[Judge walkthrough](#90-second-judge-walkthrough) · [The problem](#1-the-problem) · [Architecture](#4-architecture) · [On-chain evidence](#6-on-chain-evidence) · [Run locally](#8-setup-and-verification) · [SDK](#7-developer-integration) · [Limitations](#10-known-limitations)

## One launcher, three verified Testnet passports

In the local P10 build, open [Verify vault](http://127.0.0.1:4173/#verify). Paste a Stellar Testnet contract address or select **Original**, **Second** or **Recovered**. A fresh check shows the performance fee, cap, notice and explorer links. Unknown or stale results hide the terms. The verifier needs no wallet. The original **Passport** tab keeps its own preview, signing and history. [Design decisions](docs/p10-design-decisions.md)

A provider sets a performance fee, cap, notice period, strategy and roles in a [launch file](examples/p8.json). The [launcher](docs/launch.md) checks the pinned WASM, predicts the vault address and installs the immutable covenant as the non-upgradeable vault’s sole manager. The operator binds it once. A wallet can then call `await passport('testnet', address)` to discover the manager and [verify the policy](docs/integration.md#testnet-passport-by-address).

| Protected vault | Fee observed 28 Dec 2026 | Cap | Notice | Evidence |
| --- | ---: | ---: | ---: | --- |
| [Original demo](https://feetrace-stellar.netlify.app/#proof) | 18% | 20% | 180 s | 50 FTUSD exit during notice and a later Varial withdrawal |
| [Second vault](docs/evidence.md#address-discovery-on-launch-verify--stellar-testnet--28-dec-2026) | 10% | 15% | 300 s | Binding and discovery only. No funded strategy test |
| [Recovered launch](docs/evidence.md#p8-recovered-launch-and-notice-withdrawal--stellar-testnet--28-dec-2026) | 11% | 12.5% | 120 s | 200 FTUSD deposit, 10 FTUSD exit during notice and an 8% checkpoint |

**Try it without signing.** After setup, run these read-only commands for current passports. The first checks the original and second vaults plus an unprotected control. The second checks the recovered vault.

```sh
node --experimental-strip-types scripts/launch-verify.mjs --check examples/launch.json
node --experimental-strip-types scripts/launch-verify.mjs --check examples/p8.json
```

The [hosted demo](https://feetrace-stellar.netlify.app/) and browser withdrawal path stay on the original vault. The launcher runs locally with disposable Testnet CLI accounts. All three deployments share a narrow FTUSD and synthetic fixed-APR profile. The [signed-out proof](https://feetrace-stellar.netlify.app/#proof) is dated history.

## Judge summary

**What if the savings fee you agreed to could change tomorrow without warning?** FeeTrace makes the fee terms a contract-enforced commitment instead of just a number in an interface.

| What FeeTrace demonstrates | Status |
| --- | --- |
| Actual DeFindex vault + immutable FeeTrace manager policy | Deployed on Stellar Testnet |
| Fee above the configured ceiling / premature execution | Rejected in recorded simulations |
| Real saver withdrawal during the notice period | [Confirmed, 50 FTUSD](https://stellar.expert/explorer/testnet/tx/508a946e922a5af3379b52bf65dfe05ca7256cd7fc9bb51dedb81408200b9bad) |
| Permitted 10% → 18% fee change after notice | [Confirmed execution](https://stellar.expert/explorer/testnet/tx/5eee047f6139e870b25e9a1c40e4ba8b7ace544beff4f048bae3f328ed6f0e74), rate readback in [evidence](docs/evidence.md) |
| Old-rate recognition checkpoint + fee split | Reconciled against controlled synthetic Testnet gains |
| User-approved withdrawal through Varial in Chrome | [1 FTV burned for 1.0000006 FTUSD at ledger 6483927](https://stellar.expert/explorer/testnet/tx/bc5823bb10f455557dbef6481e1e3779a0d42fe3f15fb0eda52f34be41cf1402) |
| Signed-out web demo and typed SDK | [Netlify](https://feetrace-stellar.netlify.app/) checked at 1366 px and 390 px |
| Release checks | [10 Rust regressions, 16 Node tests and archived Testnet receipts](docs/evidence.md) |

**Read the [90-second demo script](docs/walkthrough.md), inspect [transaction evidence](docs/evidence.md), or [run the application](#8-setup-and-verification).** The separate Mainnet view is read-only. The Testnet strategy uses controlled synthetic yield. Independent market validation and a production audit remain open.

## 1. The problem

Imagine you put your money into a savings app. You earn **$10**. The provider originally charges 10% of your earnings, so you keep **$9**.

If the operator changes that performance fee to 25%, you would keep **$7.50** on the same illustrative $10 of earnings. In a conventional mutable-fee vault, the operator may have the authority to change the rate without an enforced waiting period.

The challenge is not that charging fees is wrong. Wallets need a sustainable business model. The challenge is making the fee terms inspectable, enforceable and predictable.

```mermaid
flowchart LR
    A["Saver earns $10"] --> B["Original fee: 10%"]
    B --> C["Saver keeps $9"]
    A --> D["Fee becomes 25%"]
    D --> E["Saver keeps $7.50"]
    E --> F["Illustrative surprise without notice"]
```

These dollar amounts are an illustration, not a claim about a particular savings app or market return. Performance fees are charged on recognized gains in the supported vault, not as an extra charge on principal.

## 2. The solution

FeeTrace adds three connected capabilities to a **participating DeFindex vault**:

| Capability | What it means to a saver |
| --- | --- |
| **Fee passport** | Check the current fee, maximum fee, notice period, evidence freshness and whether the policy is actually verified. |
| **On-chain fee covenant** | A dedicated Soroban contract controls the vault's fee changes. A proposed rate above the fixed cap is rejected; valid changes must wait. |
| **Exit preview and receipt** | See the exact simulated withdrawal under current conditions and inspect a confirmed Testnet receipt. Liquidity is not reserved or guaranteed. |

A wallet operator chooses the cap and notice period at deployment. The operator schedules or cancels proposals; the covenant, not the operator's ordinary wallet, holds the protected vault's manager role. The covenant cannot arbitrarily forward calls or upgrade itself. After the notice period, anyone may execute the exact pending proposal.

**Who benefits?** Savers can make more informed choices; Earn product teams can offer credible fee disclosures; developers can read policy and simulate withdrawals with a typed integration rather than duplicate the evidence logic.

## 3. Why this matters on Stellar

[DeFindex](https://www.defindex.io/) provides yield infrastructure for wallets and fintechs. Stellar's [composability case study](https://stellar.org/blog/developers/composability-on-stellar-from-concept-to-reality) describes wallets using it to offer savings experiences. [Beans Earn terms](https://www.beansapp.com/earn-balances-terms-and-conditions) disclose a fee retained from vault yield. These are real integration opportunities, not evidence that those companies use FeeTrace.

The underlying DeFindex manager can change performance fees via `lock_fees`. FeeTrace uses that existing interface and constrains the manager itself rather than inventing a new savings protocol.

### The design contribution

| Prior approach | FeeTrace's scope |
| --- | --- |
| Fee dashboards such as [WhaleHub](https://whalehub.io/blog/defindex-vaults-compared) | A fee observation is paired with a verified, enforceable DeFindex policy and an exit preview. |
| General-purpose Stellar [timelocks](https://docs.openzeppelin.com/stellar-contracts/governance/timelock-controller) | Fixed target binding, immutable cap and delay, exact proposal identity, and a recognized-gain checkpoint specialized to DeFindex. No arbitrary call forwarding. |
| [Templar's Stellar vault governance](https://docs.templarfi.org/guide/curator-guide.html) and [Morpho Vault V2](https://docs.morpho.org/learn/concepts/vault-v2/) | Delayed administrative changes already exist. FeeTrace focuses on a participating DeFindex deployment and evidence that its consumer interface can verify. |

No claim is made that timelocks or fee caps are globally novel. FeeTrace does not automatically protect existing vaults or establish product-market fit. The [validation plan](docs/validation.md) records the remaining market evidence.

## 4. Architecture

```mermaid
flowchart LR
    S["Saver"]
    W["Wallet / Earn app"]
    UI["FeeTrace UI + typed SDK"]
    RPC["Stellar RPC"]
    O["Vault operator"]
    P["FeeTrace covenant"]
    V["DeFindex vault"]
    Y["Upstream yield strategy"]
    E["On-chain records"]

    S --> W
    W --> UI
    UI -->|"Read passport / simulate exit"| RPC
    RPC --> P
    RPC --> V
    O -->|"Schedule or cancel"| P
    P -->|"Exclusive manager fee authority"| V
    V --> Y
    V -->|"Shares / token transfers"| S
    P --> E
    V --> E
    E --> UI
```

The vault retains the assets and issues shares. The covenant holds manager authority over fee changes, not custody of saver funds. The UI verifies the allowlisted deployment against fresh executable hashes, binding, roles, policy and vault state. See [deployment design](docs/deployment.md) and [threat model](docs/threat-model.md).

### Proposal lifecycle

```mermaid
stateDiagram-v2
    [*] --> Unbound
    Unbound --> Active : bind once
    Active --> Pending : operator schedules valid fee
    Pending --> Active : operator cancels
    Pending --> Eligible : ledger time reaches earliest
    Eligible --> Active : execute exact proposal
    Eligible --> Active : operator cancels
    Active --> Active : old proposals rejected
```

Eligibility is not activation. The current rate remains unchanged until successful execution. The same state machine applies to both increases and decreases in this MVP.

## 5. Core mechanism

All financial amounts are integer base units, and fee rates use basis points (100 bps = 1%). The original demo uses a **2,000 bps maximum** and a **180-second notice**. The short Testnet delays make the policy observable within a demo.

```mermaid
sequenceDiagram
    actor O as Operator
    participant C as FeeTrace covenant
    participant V as DeFindex vault
    actor S as Saver
    O->>C: schedule(id, newRate)
    C->>V: Verify manager and old rate
    C-->>O: Pending proposal and earliest time
    S->>V: Withdraw during notice if liquidity permits
    S->>C: execute(id) after earliest time
    C->>V: report()
    C->>V: lock_fees(None): old rate
    C->>V: lock_fees(Some(newRate))
    C->>V: Verify new fee readback
    C-->>S: Execution event
```

The execution is atomic. If a checkpoint or fee write fails, the policy cannot record a misleading successful change. Only the gains recognized by the strategy at the checkpoint are covered; unharvested yield may cross the boundary.

In the controlled P2 run, the strategy recognized **2,750 base units** of synthetic gains. The old 10% rate locked **275** units rather than the **495** units that applying 18% would have locked. Of the 275, **207** went to the fee receiver and **68** to the protocol. The protocol cut is part of the performance fee, not an extra charge. See the exact [accounting and execution metadata](docs/evidence.md).

## 6. On-chain evidence

### Recovering a launch and changing the fee

The launcher stopped after RPC accepted strategy creation. On restart it looked up the saved hash and continued with the confirmed contract. The saver deposited 200 FTUSD. The operator scheduled an increase from 8% to 11%. A [10-share withdrawal](https://stellar.expert/explorer/testnet/tx/b5738796a7fde86e5100df7461e6ce213e7ef5cc90650efb38d067e527111e9e) paid 10 FTUSD with 110 seconds left. [Execution at ledger 6487413](https://stellar.expert/explorer/testnet/tx/e197b3ff82cd6ebebe369babbf45c2624751d01f69e148982591e9aa4190aca8) locked 54 of 675 synthetic gain units at 8% and activated 11% atomically. The test ended before distribution. [Inspect all eleven receipts and the rejection simulations](docs/evidence.md#p8-recovered-launch-and-notice-withdrawal--stellar-testnet--28-dec-2026).

### The original demo

The public Testnet deployment from **27 December 2026** shows the difference between an ordinary vault and a protected one.

```mermaid
flowchart TD
    A["Ordinary vault: 10% fee"] -->|"Manager sets 25%"| B["25% immediately"]
    C["Protected vault: 10% fee"] -->|"Propose 18% at 11:54:15 UTC"| D["Notice: fee remains 10%"]
    D -->|"11:54:30 UTC"| E["Saver withdraws 50 FTUSD"]
    D -->|"11:57:15 UTC"| F["Proposal eligible"]
    F -->|"11:57:35 UTC: execute"| G["Old-rate checkpoint; 18% now active"]
```

| Event | Ledger | Verify independently |
| --- | ---: | --- |
| Ordinary control vault: 10% → 25% immediately | 6469729 | [Control transaction](https://stellar.expert/explorer/testnet/tx/aa863de1ec3574e428f3f6cfffaa389e01b4f572ec2f53236165c8ad4a28c1ff) |
| Deposit 400 FTUSD into protected vault | 6469741 | [Deposit transaction](https://stellar.expert/explorer/testnet/tx/564936b91a7ff0e24aa9cb709751fe85f330a27683a55e30a333bf1d611d7a86) |
| Proposal 1: 10% → 18%, 20% ceiling | 6469759 | [Schedule transaction](https://stellar.expert/explorer/testnet/tx/de4a3dfb722106f6a20a837d6fac9a38ad806642da30f7b58281091b8fc1185b) |
| Notice exit: 50 shares burned, 50 FTUSD transferred | 6469762 | [Withdrawal transaction](https://stellar.expert/explorer/testnet/tx/508a946e922a5af3379b52bf65dfe05ca7256cd7fc9bb51dedb81408200b9bad) |
| Execute after eligibility; lock old-rate gain | 6469799 | [Execution transaction](https://stellar.expert/explorer/testnet/tx/5eee047f6139e870b25e9a1c40e4ba8b7ace544beff4f048bae3f328ed6f0e74) |
| Distribute 275 locked units | 6469809 | [Distribution transaction](https://stellar.expert/explorer/testnet/tx/391c7d5015b4fdeff573a4bf798a04d60e05605bc3db318141807cf8a9767bbf) |
| Post-change withdrawal | 6469812 | [10 shares for 10.0000068 FTUSD](https://stellar.expert/explorer/testnet/tx/5e9a25ce7ba9cb2850c1d0aa6c14cc465cdb4a3a6c67f17bed3a5266ad3d260d) |
| Separate browser-driven, CLI-signed withdrawal | 6472753 | [1 FTV for 1.0000006 FTUSD](https://stellar.expert/explorer/testnet/tx/eaab433b528647ed2bc070690ca047834f4e3245eef4b20ea214ba021e425c1c) |
| User-approved Varial Chrome extension withdrawal | 6483927 | [1 FTV for 1.0000006 FTUSD](https://stellar.expert/explorer/testnet/tx/bc5823bb10f455557dbef6481e1e3779a0d42fe3f15fb0eda52f34be41cf1402) |

On **28 December**, the user approved the [on-chain withdrawal](evidence/varial-withdrawal.json) in Varial through the earlier `@stellar/freighter-api` adapter. The receipt records the signature, burn and transfer at Testnet ledger 6483927. The [27 December test](evidence/p4-withdrawal.json) used an isolated Stellar CLI adapter. Each withdrawal cost **0.001487 test XLM**.

**Varial SDK 7.0.0 signing** passed a separate [Testnet check](docs/evidence.md#varial-sdk-700-signing) on 28 December. The user approved a Bump Sequence to 0 in Chrome through the production wallet adapter. FeeTrace verified the exact transaction and signature locally. Nothing was submitted, so this check produced no withdrawal, fee or ledger entry.

The earlier 50 FTUSD exit demonstrates withdrawal during notice. The later one-share tests demonstrate signing after execution. The rejected policy calls were simulations only.

### Deployed contract addresses

| Contract | Stellar Testnet |
| --- | --- |
| FeeTrace policy | [CDJN32IM…SUPRV3U](https://stellar.expert/explorer/testnet/contract/CDJN32IMWMGXGMXU6XZ7ASZOUWF6OKDRZIKZA2PUTQ32R4U2QSUPRV3U) |
| Protected DeFindex vault | [CD55V6TU…4OUHV5](https://stellar.expert/explorer/testnet/contract/CD55V6TUH63ASSJYXKBPM57M35LYDPO6DURYUHW4BGL3SBSRS34OUHV5) |
| Control vault | [CBOS4IW6…IQNRM](https://stellar.expert/explorer/testnet/contract/CBOS4IW6F6KJ2MDRVDPYVAABEI5PHKHUBOWSPBGPFW4OV2GI2UPIQNRM) |
| Fixed APR strategy (synthetic) | [CDPMRVXL…BAX7TF](https://stellar.expert/explorer/testnet/contract/CDPMRVXLLMP4RGXRDEWWJITN5G4XDAUMLSADGNIBOOSSEE7A4QBAX7TF) |
| FTUSD test asset | [CCZNNRJ2…ZYBB](https://stellar.expert/explorer/testnet/contract/CCZNNRJ23MTU6KFV24BZNH2DJPEAD7XRJODS5BAEIOPKFMTI22NGZYBB) |

Full IDs, code hashes, proposal details, ledgers and raw event data are retained in the [evidence manifest](evidence/manifest.json), [25 transaction records](evidence/testnet.json), [execution metadata](evidence/execute-meta.xdr), [CLI receipt](evidence/p4-withdrawal.json) and [Varial receipt](evidence/varial-withdrawal.json). The archive is dated proof, not current state. [Stellar RPC transaction history](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getTransaction) may expire.

## 90-second judge walkthrough

1. Open the original passport and show the cap and notice.
2. Compare the control vault’s immediate increase with the dated 50 FTUSD exit. Show the signed-out preview and the separate Varial receipt.
3. Switch to the [launcher configuration](examples/p8.json) and [recovery evidence](docs/evidence.md#p8-recovered-launch-and-notice-withdrawal--stellar-testnet--28-dec-2026). Follow the second funded exit through the old-rate checkpoint.

Open the [live demo](https://feetrace-stellar.netlify.app/), [full walkthrough](docs/walkthrough.md) and [submission summary](docs/submission.md). The signed-out proof page replays 27 December. Open the [Varial transaction](https://stellar.expert/explorer/testnet/tx/bc5823bb10f455557dbef6481e1e3779a0d42fe3f15fb0eda52f34be41cf1402) separately.

## 7. Developer integration

The frontend is **TypeScript + Vite**, plain HTML/CSS (not a traditional backend or React framework). Contract logic is **Rust + Soroban**; the integration uses Stellar JS SDK, RPC and the lazily loaded `@stellar/varial-sdk` 7.0.0.

A wallet can reuse the [Earn example](examples/earn.ts) and [typed SDK](src/sdk.ts):

```ts
import { passport, preview, units, vault } from './src/sdk.ts'

export async function earnExit(account: string, shares: string) {
  const state = await passport('testnet', vault)
  if (state.status !== 'verified') throw Error('Policy unavailable')
  const quote = await preview({
    network: 'testnet', vault, account, shares: units(shares),
  })
  return { state, quote }
}
```

Quotes are account-, asset-, share-, vault- and network-specific. Before signing, the adapter checks selection, recent ledger evidence, fee ceiling, exact simulation and signed transaction envelope. A failed or unavailable result is not treated as approved. See [integration guide](docs/integration.md) for `withdraw`, `receipt`, intent invalidation and the single-asset/idle-liquidity scope.

## 8. Setup and verification

Use Node **22.19.0** with the committed lockfile. No credentials, wallet or funds are required for the standard judge walkthrough.

```bash
git clone https://github.com/abdraufdele/FeeTrace.git
cd FeeTrace
npm ci --ignore-scripts
npm run build
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

Open [http://127.0.0.1:4173/](http://127.0.0.1:4173/) or the [proof section](http://127.0.0.1:4173/#proof). Use `npm.cmd` on Windows if PowerShell blocks `npm.ps1`. Production output is `dist/`. Live checks need Stellar RPC; recorded proof remains available without it. Netlify settings are committed in [netlify.toml](netlify.toml).

### Verify without making transactions

| Command | Purpose |
| --- | --- |
| `npm test` | Offline SDK and deployment checks for policy, exact amounts, freshness and intent rejection |
| `npm ci --prefix scripts/p2 --ignore-scripts` then `node scripts/p2/check.cjs` | Check 25 archived P2 receipts, accounting and execution metadata offline |
| `node scripts/p2/check.cjs --rpc` | Compare archives with retained Testnet history |
| `node --experimental-strip-types tests/receipt.ts` | Verify P4 burn, transfer and changed-share rejection |
| `node --experimental-strip-types scripts/launch-verify.mjs --rpc examples/launch.json` | Verify four second-vault receipts while retained |
| `node --experimental-strip-types scripts/p8.mjs --verify` | Verify 11 recovered-launch receipts and current passport while retained |
| `npm run live` | Live reads and unsigned exact Testnet simulation |
| `npm run ui` and `node tests/evidence.mjs` | Desktop/mobile and intentional RPC-failure checks with Chrome and preview running |
| `node tests/verify.mjs` | Check all three examples, address validation, keyboard and mobile layout, expiry, offline recovery, late responses and original demo isolation with Chrome and preview running. |
| `bash scripts/p1.sh` then `node scripts/hashes.mjs` | Build all three pinned WASMs and run ten contract regressions using Linux/WSL, Rust 1.85.1 |
| `node scripts/release-check.mjs` | After building, check source, output and history for secrets, verify artifact digests, both receipts’ events and the Varial account signature |

See [CI workflow](.github/workflows/check.yml), [reproduction scripts](scripts/p2/README.md) and [detailed checks](docs/evidence.md). The separate deployment and signing scripts make Testnet writes; do not run them as part of ordinary read-only verification.

## 9. Security and code quality

The focus is a small policy contract with a narrow authority surface, reproducible artifacts and explicit failure handling.

- Constructor configuration is fixed; binding is one-time and checks vault manager and rate.
- Direct manager calls, rotation, above-cap proposals, early execution, unauthorized scheduling, stale IDs, cancellation, replay, drift and overflow are covered by focused regressions and/or simulations.
- A failed checkpoint and liquidity-shortfall rollback are exercised against the pinned real DeFindex implementation in the SDK host.
- The protected vault is non-upgradeable. Other roles and strategy risk remain separate trust boundaries.
- The verified badge fails closed on missing or substituted identity/state, stale RPC evidence or wrong network. The supported public Mainnet example is read-only and cannot show a FeeTrace verified badge.
- The release scan checks tracked sources, Git history and production assets for common secret patterns. It cannot establish the absence of every secret.

| Reviewer resource | Location |
| --- | --- |
| Policy source and focused fixture | [covenant](covenant/) |
| Client and interface | [src](src/) |
| Public transaction data | [evidence](evidence/) |
| Testnet reproduction | [scripts/p2](scripts/p2/) |
| Security assumptions | [threat model](docs/threat-model.md) |
| Rubric evidence and open gaps | [validation](docs/validation.md) |

## 10. Known limitations

- These Testnet vaults use the pinned DeFindex code with upgrades disabled. Synthetic gains came from prefunded reward reserves in the two funded runs. The launcher does not provision rewards or trustlines.
- No independent saver or operator trial, partner integration, or adoption is claimed. The distribution hypothesis is through existing Earn providers.
- No production security audit, archival restoration drill, guaranteed principal, guaranteed liquidity or guarantee of returns. The checkpoint covers recognized gains only.
- Connecting a wallet does not fund it. The supported exit needs the actual Testnet shares, trustline and test XLM. The Varial test covered one Chrome account on the local production preview. Wallet signing on the Netlify origin and other wallet configurations remain untested.
- One single-asset, idle-liquidity withdrawal path; no generic cross-vault protection or Mainnet signing. Fee protection requires appropriate operator cooperation and deployment configuration.

## 11. Future roadmap

FeeTrace aims to become reusable fee-commitment infrastructure for Stellar savings products. The following milestones are planned, not yet shipped.

| Priority | Planned improvement | Success criteria |
| --- | --- | --- |
| 1 | Operator and saver pilot | Independent integration and documented saver decisions. |
| 2 | Fee-change alerts | Notify savers of proposed changes, deadlines and fresh exit previews using verified ledger events. |
| 3 | Developer onboarding | Versioned SDK, guided vault configuration, deployment recovery and portable verification badges. |
| 4 | Expanded vault compatibility | Support additional verified DeFindex strategy profiles and assets, with accounting and withdrawal regression tests. |
| 5 | Production readiness | Independent security review, archival recovery, liquidity stress tests and realistic notice periods before a funded Mainnet pilot. |

Our first priority is validating demand with real Stellar savings providers and users. We will not enable Mainnet signing or claim production readiness until the relevant security, accounting and operational requirements are met.

## 12. Team and license

Built by **[abdraufdele](https://github.com/abdraufdele)** for Stellar Hacks: Full Orbit 2026.

Independently authored FeeTrace covenant, SDK and app: [MIT License](LICENSE). The upstream vault and fixed APR strategy are from [DeFindex stellar-contracts at 3b1938e](https://github.com/defindex-io/stellar-contracts/tree/3b1938ecef02b18bf20166fabbbbc451029ec24d), whose workspace declares GPL-3.0. The reproducible fixture overlays tests only; no third-party code is relicensed. The release excludes upstream archives and WASMs and generates `dist/THIRD-PARTY.txt` for dependency licenses.

**FeeTrace: Know the fee. Keep the promise.**

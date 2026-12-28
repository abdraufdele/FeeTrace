# What the demo establishes

| Criterion | Inspect | Remaining gap |
| --- | --- | --- |
| Working product | [Live demo](https://feetrace-stellar.netlify.app/), [Testnet records](evidence.md) and [Varial receipt](../evidence/varial-withdrawal.json) | Varial signing covered one funded account in the local production preview. The hosted site was tested signed out. |
| Innovation | [Manager policy](../covenant/src/lib.rs), [DeFindex integration](deployment.md) and [old-rate accounting](../scripts/p2/check.cjs) | Applies to the bound deployment and gains recognized at execution. No claim of uniqueness or protection for other vaults. |
| Market fit | [Earn integration example](../examples/earn.ts) shows a distribution path through wallets | No independent saver trials, operator trials, integrations or adoption measured. |
| Code quality | [Regression fixture](../covenant/fixture.rs), [CI configuration](../.github/workflows/check.yml), [manifest](../evidence/manifest.json) and [threat model](threat-model.md) | Automated checks cover specific cases. Independent review and production readiness remain open. |

## Wallet verification

| Date (UTC) | Browser signer | Testnet proof |
| --- | --- | --- |
| 27 Dec 2026 | Isolated Playwright adapter to the disposable Stellar CLI saver | [6472753](https://stellar.expert/explorer/testnet/tx/eaab433b528647ed2bc070690ca047834f4e3245eef4b20ea214ba021e425c1c) · [CLI receipt](../evidence/p4-withdrawal.json) |
| 28 Dec 2026 | User approval in the Varial Chrome extension through the Freighter API | [6483927](https://stellar.expert/explorer/testnet/tx/bc5823bb10f455557dbef6481e1e3779a0d42fe3f15fb0eda52f34be41cf1402) · [Varial receipt](../evidence/varial-withdrawal.json) |

Both calls burned 1 FTV for 1.0000006 FTUSD and cost 0.001487 test XLM each. The first Varial preview expired before submission. A fresh preview led to one confirmed withdrawal. The signature identifies the source account. Wallet attribution comes from the observed browser flow and user confirmation.

On 28 Dec, signed-out Chrome loaded the [hosted passport](https://feetrace-stellar.netlify.app/) and [dated proof](https://feetrace-stellar.netlify.app/#proof) at 1366×940 and 390×844. The live passport showed 18%. Both views fit the viewport without horizontal scrolling.

## Reading the replay

The [27 December 2026 archive](../evidence/testnet.json) shows proposal 1 at 11:54:15 UTC, withdrawal at 11:54:30 and execution at 11:57:35. Eligibility began at 11:57:15. Only confirmed execution changed the fee. The failed simulations have no transaction IDs. The [offline verification steps](../README.md#verify-without-making-transactions) remain usable after Testnet history expires.

## Validation still needed

Ask three independent savers to identify the current and proposed fees, decide whether to exit and explain when the new rate starts. Ask one wallet operator to integrate the passport and explain a failed verification. Record consent, task completion, misunderstandings and resulting changes before reporting any outcomes. A controlled Testnet account cannot establish user demand.

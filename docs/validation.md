# What the demo establishes

| Criterion | Inspect | Remaining gap |
| --- | --- | --- |
| Working product | [Testnet records](evidence.md), [signed-out checks](../tests/ui.mjs) and [receipt](../evidence/p4-withdrawal.json) | Local static demo. The Chrome signing test used the Stellar CLI. A funded extension path remains unverified. |
| Innovation | [Manager policy](../covenant/src/lib.rs), [DeFindex integration](deployment.md) and [old-rate accounting](../scripts/p2/check.cjs) | Applies to the bound deployment and gains recognized at execution. No claim of uniqueness or protection for other vaults. |
| Market fit | [Earn integration example](../examples/earn.ts) shows a distribution path through wallets | No independent saver trials, operator trials, integrations or adoption measured. |
| Code quality | [Regression fixture](../covenant/fixture.rs), [CI configuration](../.github/workflows/check.yml), [manifest](../evidence/manifest.json) and [threat model](threat-model.md) | Automated checks cover specific cases. Independent review and production readiness remain open. |

## Reading the replay

The [27 December 2026 archive](../evidence/testnet.json) shows proposal 1 at 11:54:15 UTC, withdrawal at 11:54:30 and execution at 11:57:35. Eligibility began at 11:57:15. Only confirmed execution changed the fee. The failed simulations have no transaction IDs. The [offline verification steps](../README.md#verify-without-making-transactions) remain usable after Testnet history expires.

## Validation still needed

Ask three independent savers to identify the current and proposed fees, decide whether to exit and explain when the new rate starts. Ask one wallet operator to integrate the passport and explain a failed verification. Record consent, task completion, misunderstandings and resulting changes before reporting any outcomes. A controlled Testnet account cannot establish user demand.

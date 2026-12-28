# FeeTrace in 90 seconds

Open the [demo](https://feetrace-stellar.netlify.app/#passport), [dated proof](https://feetrace-stellar.netlify.app/#proof), [Varial receipt](https://stellar.expert/explorer/testnet/tx/bc5823bb10f455557dbef6481e1e3779a0d42fe3f15fb0eda52f34be41cf1402), [launch file](../examples/p8.json) and [recovery evidence](evidence.md#p8-recovered-launch-and-notice-withdrawal--stellar-testnet--28-dec-2026) in advance. Stay signed out. If RPC is unavailable, show the dated records and skip the live preview.

| Time | Show | Say |
| --- | --- | --- |
| 0–12 s | Control transaction in the proof | “You agree to share ten percent of your gains. Could that become twenty-five percent overnight? This DeFindex control vault did it in one transaction.” |
| 12–26 s | Original Testnet passport | “FeeTrace puts an immutable contract in charge of fee changes. Here the ceiling is twenty percent. Any change requires three minutes of notice and a separate execution.” |
| 26–41 s | 27 December timeline, then Preview withdrawal | “When the operator proposed eighteen percent, the saver withdrew fifty FTUSD at the old rate. Today’s signed-out preview checks liquidity for a demo account. It reserves nothing.” |
| 41–53 s | Varial receipt at ledger 6483927 | “Separately, a user approved one share in Varial on our local build. The receipt shows the burn and the exact payment. The earlier browser test used a CLI signer.” |
| 53–68 s | Launch file and three passports in the [README](../README.md#one-launcher-three-verified-testnet-passports) | “Providers choose fee terms and roles. Wallets verify the manager and binding by vault address. We verified three Testnet vaults. This launch even recovered after an interruption using the saved transaction hash.” |
| 68–84 s | Exit at 6487388 and execution at 6487413 | “Here the saver withdrew ten FTUSD during notice. Execution locked fifty-four of six hundred seventy-five synthetic gain units at eight percent. Eleven percent took effect in that same transaction.” |
| 84–90 s | Scope under the passport table | “This is Testnet. Mainnet is read-only. Liquidity and returns are never guaranteed.” |

The hosted demo covers the original vault. The recovered launch used the local CLI. The rejection evidence shows failed simulations with no submission.

# 90-second judge walkthrough

Open the local production preview signed out. Keep [the evidence record](evidence.md) and [the later withdrawal](https://stellar.expert/explorer/testnet/tx/eaab433b528647ed2bc070690ca047834f4e3245eef4b20ea214ba021e425c1c) ready. Use the dated proof if RPC is unavailable and say so.

| Time | Show | Say |
| --- | --- | --- |
| 0–12 s | Passport | “When I deposit, what stops my provider from changing its share of my earnings tomorrow? FeeTrace makes that promise enforceable for this DeFindex vault.” |
| 12–25 s | Current rate, cap, notice and ledger | “This Testnet vault has a 20% ceiling and three minutes of demo notice. The manager is an immutable Stellar contract. The badge depends on fresh checks of its identity and permissions.” |
| 25–40 s | Fee timeline | “The operator proposed 10% to 18%. During notice the old rate still applied. A saver burned 50 shares and received 50 FTUSD. The new rate required a separate execution.” |
| 40–55 s | Preview 10 FTV, then choose Check receipt on Testnet | “This runs a fresh unsigned withdrawal simulation for a funded demo account. Here are the minimum, expiry and fee limit. The dated receipt separately verifies the actual burn and transfer.” |
| 55–73 s | On-chain proof | “The control jumped to 25%. Here the above-cap and early attempts failed in simulation. Of 2,750 synthetic gain units, the old rate locked 275. The protocol received 68 out of that fee.” |
| 73–85 s | Open transaction 6472753 | “In a separate browser test, the local Stellar CLI wallet signed a one-share withdrawal. The confirmed payout was 1.0000006 FTUSD. We haven't verified an extension signature.” |
| 85–90 s | Developers | “Wallet teams can use the typed passport and preview calls. Liquidity and returns remain uncertain.” |

Never narrate a historical transaction as a live signature. No transaction needs to be repeated.

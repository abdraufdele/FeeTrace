# FeeTrace | Advance notice for DeFindex savers

[Live demo](https://feetrace-stellar.netlify.app/) · [Source and run instructions](https://github.com/abdraufdele/FeeTrace#8-setup-and-verification) · [Varial transaction](https://stellar.expert/explorer/testnet/tx/bc5823bb10f455557dbef6481e1e3779a0d42fe3f15fb0eda52f34be41cf1402)

**A saver should know how much of their gains a provider can take and have time to act before that share changes.**

On Stellar Testnet, the manager of our control vault raised its performance fee from 10% to 25% in one transaction. In our second DeFindex vault, an immutable Soroban contract holds the manager role. It caps the fee at 20% and requires three minutes of demo notice for either direction of change.

When the operator proposed 18%, the saver withdrew 50 FTUSD while the 10% rate still applied. Execution later locked 275 of 2,750 recognized synthetic gain units at the old rate. The protocol's 68 units came out of that fee.

On 28 December, we verified a separate, user-approved withdrawal through the Varial Chrome extension on the local production build. [Ledger 6483927](https://stellar.expert/explorer/testnet/tx/bc5823bb10f455557dbef6481e1e3779a0d42fe3f15fb0eda52f34be41cf1402) confirms a 1 FTV burn and a 1.0000006 FTUSD payout for a network fee of 0.001487 test XLM. The [earlier browser test at 6472753](https://stellar.expert/explorer/testnet/tx/eaab433b528647ed2bc070690ca047834f4e3245eef4b20ea214ba021e425c1c) used a Stellar CLI adapter.

Wallet teams can embed the [typed integration](../examples/earn.ts) to show a verified policy, a pending proposal and an unsigned exit preview. Liquidity can change. This is a controlled Testnet demonstration with no market yield, independent adoption or audit claimed.

## Inspect the run

- Open the [dated Testnet proof](https://feetrace-stellar.netlify.app/#proof) without a wallet. [90-second script](walkthrough.md).
- [Control](https://stellar.expert/explorer/testnet/contract/CBOS4IW6F6KJ2MDRVDPYVAABEI5PHKHUBOWSPBGPFW4OV2GI2UPIQNRM) · [Protected vault](https://stellar.expert/explorer/testnet/contract/CD55V6TUH63ASSJYXKBPM57M35LYDPO6DURYUHW4BGL3SBSRS34OUHV5) · [Covenant](https://stellar.expert/explorer/testnet/contract/CDJN32IMWMGXGMXU6XZ7ASZOUWF6OKDRZIKZA2PUTQ32R4U2QSUPRV3U) · [Strategy](https://stellar.expert/explorer/testnet/contract/CDPMRVXLLMP4RGXRDEWWJITN5G4XDAUMLSADGNIBOOSSEE7A4QBAX7TF)
- [Proposal](https://stellar.expert/explorer/testnet/tx/de4a3dfb722106f6a20a837d6fac9a38ad806642da30f7b58281091b8fc1185b) · [Exit during notice](https://stellar.expert/explorer/testnet/tx/508a946e922a5af3379b52bf65dfe05ca7256cd7fc9bb51dedb81408200b9bad) · [Execution](https://stellar.expert/explorer/testnet/tx/5eee047f6139e870b25e9a1c40e4ba8b7ace544beff4f048bae3f328ed6f0e74)

The above-cap and early rejections were simulations. The two browser withdrawals used the same vault after the new rate took effect. [Evidence and limitations](validation.md).

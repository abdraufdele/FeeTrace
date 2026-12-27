# FeeTrace | Advance notice for DeFindex savers

**A saver should know how much of their gains a provider can take and have time to act before that share changes.**

On Stellar Testnet, the manager of our control vault raised its performance fee from 10% to 25% in one transaction. In our second DeFindex vault, an immutable Soroban contract holds the manager role. It caps the fee at 20% and requires three minutes of demo notice for either direction of change.

When the operator proposed 18%, the saver withdrew 50 FTUSD while the 10% rate still applied. Execution later locked 275 of 2,750 recognized synthetic gain units at the old rate. The protocol's 68 units came out of that fee.

Wallet teams can embed the [typed integration](../examples/earn.ts) to show a verified policy, a pending proposal and an unsigned exit preview. Liquidity can change. This is a controlled Testnet demonstration with no market yield, independent adoption or audit claimed.

## Inspect the run

- [Run locally](../README.md#try-it-signed-out) and open [On-chain proof](http://127.0.0.1:4173/#proof) without a wallet. [90-second script](walkthrough.md).
- [Control](https://stellar.expert/explorer/testnet/contract/CBOS4IW6F6KJ2MDRVDPYVAABEI5PHKHUBOWSPBGPFW4OV2GI2UPIQNRM) · [Protected vault](https://stellar.expert/explorer/testnet/contract/CD55V6TUH63ASSJYXKBPM57M35LYDPO6DURYUHW4BGL3SBSRS34OUHV5) · [Covenant](https://stellar.expert/explorer/testnet/contract/CDJN32IMWMGXGMXU6XZ7ASZOUWF6OKDRZIKZA2PUTQ32R4U2QSUPRV3U) · [Strategy](https://stellar.expert/explorer/testnet/contract/CDPMRVXLLMP4RGXRDEWWJITN5G4XDAUMLSADGNIBOOSSEE7A4QBAX7TF)
- [Proposal](https://stellar.expert/explorer/testnet/tx/de4a3dfb722106f6a20a837d6fac9a38ad806642da30f7b58281091b8fc1185b) · [Exit during notice](https://stellar.expert/explorer/testnet/tx/508a946e922a5af3379b52bf65dfe05ca7256cd7fc9bb51dedb81408200b9bad) · [Execution](https://stellar.expert/explorer/testnet/tx/5eee047f6139e870b25e9a1c40e4ba8b7ace544beff4f048bae3f328ed6f0e74)

The above-cap and early rejections were simulations. The separate browser withdrawal used a local Stellar CLI signer. Extension signing remains unverified. [Evidence and limitations](validation.md).

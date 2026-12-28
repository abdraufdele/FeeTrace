# FeeTrace | Know the fee before it changes

[Signed-out demo](https://feetrace-stellar.netlify.app/#passport) · [Dated proof](https://feetrace-stellar.netlify.app/#proof) · [Launcher](launch.md) · [Receipts](evidence.md) · [90-second demo](walkthrough.md)

A saver agreed to give up 10% of their gains. Could the provider take 25% tomorrow? In our Stellar Testnet control vault, the manager made that change in one transaction.

FeeTrace gives a provider a way to commit to a ceiling and a notice period. Our reusable launcher deploys a non-upgradeable DeFindex vault with an immutable Soroban covenant as manager. A wallet can verify the terms from the vault address. We checked **three protected Testnet vaults** with different terms.

In the [original demo](https://feetrace-stellar.netlify.app/#proof), the saver withdrew 50 FTUSD while an increase to 18% was pending. In a separate [Varial Chrome test](https://stellar.expert/explorer/testnet/tx/bc5823bb10f455557dbef6481e1e3779a0d42fe3f15fb0eda52f34be41cf1402), a user approved a 1 FTV withdrawal on the local production build and received 1.0000006 FTUSD. The [earlier browser test](../evidence/p4-withdrawal.json) used a CLI signer.

We also [interrupted a launch](../evidence/p8-interruption.json) after RPC accepted a transaction and resumed from its hash. In that vault, a saver deposited 200 FTUSD and [withdrew 10 FTUSD](https://stellar.expert/explorer/testnet/tx/b5738796a7fde86e5100df7461e6ce213e7ef5cc90650efb38d067e527111e9e) with 110 seconds left. [Execution](https://stellar.expert/explorer/testnet/tx/e197b3ff82cd6ebebe369babbf45c2624751d01f69e148982591e9aa4190aca8) locked 54 of 675 recognized synthetic gain units at 8% and activated 11%.

The hosted app covers the original vault. The launcher and recovered flow used disposable Testnet CLI accounts. Above-cap and early attempts failed in unsigned simulations. Mainnet is read-only. Synthetic rewards demonstrate accounting. Liquidity can change, and production security and independent adoption remain unproven.

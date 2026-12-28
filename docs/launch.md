# Launch a protected vault on Stellar Testnet

Use Node 22.19+ and `npm ci` from the repo root. [The example](../examples/launch.json) reproduces [P6](../evidence/launch-verify.json). These commands require no signing keys.

```sh
node --experimental-strip-types scripts/launch-verify.mjs --plan examples/launch.json
node --experimental-strip-types scripts/launch-verify.mjs --preflight examples/launch.json
node --experimental-strip-types scripts/launch-verify.mjs --rpc examples/launch.json
```

`--plan` derives addresses offline and matches signed calls in any existing journal. `--preflight` checks Testnet, account existence, fresh WASM bytes and any existing strategy. `--rpc` compares receipts and checks live passports. After RPC history expires, use `--check` for local signatures and current state.

## Configure a separate launch

Copy the example to `launch.json`. Keep `network` at `testnet`. Choose a unique `launchId` of 1–48 lowercase letters, digits or hyphens starting with a letter or digit. P6's ID is reserved.

- Set integer basis points with `0 <= initialFeeBps <= capBps <= 9000`. Set `noticeSeconds` to a positive safe integer. Both increases and decreases wait. The protocol receives 25% of performance fees.
- Use distinct Testnet G accounts for deployer, operator, emergency, rebalance, vault fee receiver and protocol receiver. The last five must differ from the FTUSD issuer in the disabled router slot. Ensure recipients can accept FTUSD. Account existence does not prove key control or trustlines.
- Use `new-fixed-apr` for a separate synthetic strategy, or supply a deployed strategy C address. Reuse skips its creation and requires the pinned fixed-APR WASM, P6 FTUSD and APR 1000. No rewards, trustlines or deposits are provisioned.

## Sign only a reviewed new launch

[Reproduce the three WASMs](deployment.md#reproducing-the-deployed-bytes) in `.build/` and run `node scripts/hashes.mjs`. The pinned code must already be live on Testnet. Run the plan and preflight above with `launch.json`. Review addresses, fees and roles. Set `FT_DEPLOYER_ALIAS` and `FT_OPERATOR_ALIAS` to local Stellar CLI keystore names for funded disposable accounts. Windows uses WSL and `./.build/stellar`. Never put private keys in JSON or environment variables.

```sh
node --experimental-strip-types scripts/launch-verify.mjs --deploy launch.json
```

The deployer creates the covenant for the predicted vault, then the non-upgradeable vault with that covenant as sole manager. After an unbound check the operator binds once. Require the final verified passport. These are separate transactions. Preserve `evidence/launches/testnet-<launchId>.json` and resume with identical inputs. Pending hashes are looked up without resubmitting. If a hash is missing or failed, investigate before proceeding.

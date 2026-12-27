# FeeTrace fee covenant — reproducible proof of concept

## Verified result (2026-12-27)

Both focused Rust tests passed against the **native implementation of the actual DeFindex vault**, registered in the Soroban SDK test environment. The vault implementation was not modified. The isolated fixture uses a valid test asset and no investment strategies; it proves fee authorization and timing, not real earnings or Testnet deployment. No funds or deployed contracts were touched.

Upstream repository: https://github.com/defindex-io/stellar-contracts
Commit: 3b1938ecef02b18bf20166fabbbbc451029ec24d
Compiler: Rust 1.85.1 (the original locked ethnum version did not compile with Rust 1.101.0).
SDK: 22.0.6, upstream Cargo.lock unchanged.

## Reproduce in a disposable checkout

```bash
git clone https://github.com/defindex-io/stellar-contracts.git defindex-feetrace-poc
cd defindex-feetrace-poc
git checkout 3b1938ecef02b18bf20166fabbbbc451029ec24d
rustup toolchain install 1.85.1 --profile minimal
# Save the original test harness before replacing it in this disposable checkout.
cp vault/src/test.rs vault/src/test.rs.upstream
cp /path/to/fee_covenant_tests.rs vault/src/test.rs
cargo +1.85.1 test -p defindex-vault --lib --locked test:: -- --nocapture
```

Expected: 2 passed, 0 failed. See test-results.txt.

## What was verified

- Control: an ordinary vault manager immediately changes the vault fee from 1000 bps to 2500 bps.
- The covenant is the manager of the protected vault; its operator is a separate account.
- The operator cannot directly authorize lock_fees, set_manager or upgrade on the vault, even with an explicitly supplied operator authorization.
- A valid uploaded WASM hash is used for the failed direct upgrade attempt.
- Unauthorized schedule calls fail; the 2000 bps cap rejects a 2500 bps proposal.
- A permitted 1800 bps change fails before the 3600-second notice period, including one second before its boundary.
- At the boundary the covenant calls report, locks accrued gains at the old rate, then applies the new rate to the actual vault. The fee readback is 1800 bps; replay fails and manager remains the covenant.
- No blanket mock-all-auths is used. The test harness mocks only specific account authorization entries; the covenant authorizes its own direct contract calls through Soroban.

## Next implementation priorities

1. Separate covenant into its own contract crate, add typed errors, immutable constructor cap/notice, pending change events, a cancellation path, TTL management and safe operational permissions. Never expose arbitrary manager dispatch, manager rotation or upgrade. For the protected deployment use a non-upgradable vault and pinned known code.
2. Use a real strategy on Testnet; test a funded deposit, fee change, earned-gain checkpoint under old rate, exit preview and withdrawal receipt. Validate that no other authorized role changes the protected vault fee. Separately audit operational and emergency-role risks.
3. Build the demo: compare an unprotected and a protected vault; show the failed increase, countdown, exit preview, permitted change, on-chain evidence and a receipt. Disclose that legacy vaults require their manager's cooperation to adopt a covenant.
4. Verify a real wallet or vault operator has demand. Fee cap does not cover network fees, independent strategy costs, slippage, liquidity or investment losses.

This is not a production security audit, mainnet attestation, or claim of a complete accounting/withdrawal proof. The gate passes for the narrow fee-rate authorization/timing mechanism only.

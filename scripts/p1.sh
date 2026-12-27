#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
rev=3b1938ecef02b18bf20166fabbbbc451029ec24d
if [[ ! -d .upstream/.git ]]; then
  git clone https://github.com/defindex-io/stellar-contracts.git .upstream
fi
mkdir -p .build
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
git -C .upstream archive "$rev" | tar -x -C "$work"
lock=abb49bc56e73e2008909200e4fe63060502f5191693db9a42732de0c3dd53e49
echo "$lock  $work/Cargo.lock" | sha256sum -c -
export CARGO_TARGET_DIR="${FT_TARGET:-$PWD/.build/target}"
flags=(--locked --release --target wasm32v1-none)
# SDK panic locations include absolute registry paths in the deployed covenant.
# Map the build input path only. Never edit the WASM or the pinned digest.
registry="${CARGO_HOME:-$HOME/.cargo}/registry/src"
CARGO_ENCODED_RUSTFLAGS="--remap-path-prefix=$registry=/home/abdraufdele/.cargo/registry/src" \
  cargo +1.85.1 build "${flags[@]}" --manifest-path covenant/Cargo.toml
cargo +1.85.1 build "${flags[@]}" --manifest-path "$work/Cargo.toml" -p fixed_apr_strategy -p defindex-vault
for name in feetrace fixed_apr_strategy defindex_vault; do
  cp "$CARGO_TARGET_DIR/wasm32v1-none/release/$name.wasm" .build/
  sha256sum ".build/$name.wasm"
done
python3 scripts/exports.py .build/feetrace.wasm
cp .build/{feetrace,fixed_apr_strategy,defindex_vault}.wasm "$work/vault/"
cp covenant/fixture.rs "$work/vault/src/test.rs"
export CARGO_TARGET_DIR="${FT_NATIVE:-$CARGO_TARGET_DIR}"
cargo +1.85.1 test --manifest-path "$work/Cargo.toml" -p defindex-vault --lib --locked test::
echo "$lock  $work/Cargo.lock" | sha256sum -c -

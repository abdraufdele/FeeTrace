"""Read the WASM export section and enforce the covenant function allowlist."""
import sys

def uint(stream):
    value = 0
    for shift in range(0, 35, 7):
        b = stream.read(1)[0]
        value |= (b & 127) << shift
        if b < 128:
            return value
    raise ValueError("invalid u32")

with open(sys.argv[1], "rb") as f:
    if f.read(8) != b"\0asm\1\0\0\0":
        sys.exit("invalid WASM")
    functions = []
    while section := f.read(1):
        size = uint(f)
        if section != b"\x07":
            f.seek(size, 1)
            continue
        for _ in range(uint(f)):
            name = f.read(uint(f)).decode()
            kind = f.read(1)
            uint(f)
            if kind == b"\0":
                functions.append(name)
    print("Exported functions", functions)
    # SDK emits a reserved empty function to retain metadata.
    if set(functions) - {"_"} != {"__constructor", "policy", "bind", "schedule", "cancel", "execute"}:
        sys.exit("unexpected public surface")

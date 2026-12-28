# Reads Edith's word table (token_embd) into memory once, so she does not fetch it from the card word by word. The memory stays available to others.
# Usage: warm.py <startup part of the model>
import struct, sys, time
f = open(sys.argv[1], "rb"); rd = lambda s: struct.unpack("<" + s, f.read(struct.calcsize("<" + s)))
st = lambda: f.read(rd("Q")[0]).decode("utf8", "replace")
SIZE = {0: 1, 1: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 7: 1, 10: 8, 11: 8, 12: 8}
def skip(t):
    if t == 8: f.seek(rd("Q")[0], 1)
    elif t == 9:
        e, n = rd("IQ")
        if e in SIZE: f.seek(SIZE[e] * n, 1)
        else: [skip(e) for _ in range(n)]
    else: f.seek(SIZE[t], 1)
f.read(8); nt, nk = rd("QQ"); align = 32
for _ in range(nk):
    k = st(); t = rd("I")[0]
    if k == "general.alignment": align = rd("I")[0]
    else: skip(t)
parts = []
for _ in range(nt): n = st(); d = rd("I")[0]; f.seek(8 * d, 1); ty, off = rd("IQ"); parts.append((off, n))
parts.sort(); base = (f.tell() + align - 1) // align * align; i = [n for _, n in parts].index("token_embd.weight")
start = base + parts[i][0]; f.seek(0, 2); left = size = (base + parts[i + 1][0] if i + 1 < len(parts) else f.tell()) - start; f.seek(start); t = time.time()
while left > 0:
    b = f.read(min(left, 4 << 20)); left -= len(b)
    if not b: break
print("word table: %.0f MB in memory after %.1f s" % (size / 2**20, time.time() - t))
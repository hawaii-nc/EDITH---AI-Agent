# The engineering cut: keep only the chosen experts of every layer. Every kept expert is copied exactly as it is.
# Usage: cut.py <in.gguf> <out.gguf> <list.json>   list: {"0": [expert numbers], "1": [...], ...}, the same count for every layer
import json, os, re, struct, sys, time
src, dst, lst = sys.argv[1:4]
def find(o): # the lists may sit inside another part of the file
    if isinstance(o, dict):
        if o and all(k.isdigit() and isinstance(v, list) for k, v in o.items()): return o
        for v in o.values():
            r = find(v)
            if r: return r
K = {int(k): sorted(v) for k, v in find(json.load(open(lst))).items()}; keep = len(next(iter(K.values())))
assert all(len(v) == len(set(v)) == keep and min(v) >= 0 for v in K.values()), "every layer needs the same number of different experts"
f = open(src, "rb"); rd = lambda s: struct.unpack("<" + s, f.read(struct.calcsize("<" + s))); SIZE = {0: 1, 1: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 7: 1, 10: 8, 11: 8, 12: 8}
def st(): return f.read(rd("Q")[0]).decode("utf8", "replace")
def skip(t):
    if t == 8: f.seek(rd("Q")[0], 1)
    elif t == 9:
        e, n = rd("IQ")
        if e in SIZE: f.seek(SIZE[e] * n, 1)
        else: [skip(e) for _ in range(n)]
    else: f.seek(SIZE[t], 1)
assert f.read(4) == b"GGUF"; ver = rd("I")[0]; nt, nk = rd("QQ"); align = 32; at = None; kv0 = f.tell(); had = 0
for _ in range(nk):
    k = st(); t = rd("I")[0]; p = f.tell()
    if k.endswith(".expert_count") and "attention" not in k: at = p; assert t in (4, 5); had = rd("I")[0]
    elif k == "general.alignment": align = rd("I")[0]
    else: skip(t)
assert at and max(max(v) for v in K.values()) < had
kv1 = f.tell(); T = []
for _ in range(nt): n = st(); d = rd("I")[0]; dims = list(rd("Q" * d)); T.append([n, dims, *rd("IQ")])
base = (f.tell() + align - 1) // align * align; f.seek(0, 2); end = f.tell() - base; order = sorted(range(nt), key=lambda i: T[i][3]); room = {a: (T[b][3] if b is not None else end) - T[a][3] for a, b in zip(order, order[1:] + [None])}
# type number -> values per block, bytes per block
Q = {0: (1, 4), 1: (1, 2), 2: (32, 18), 3: (32, 20), 6: (32, 22), 7: (32, 24), 8: (32, 34), 10: (256, 84), 11: (256, 110), 12: (256, 144), 13: (256, 176), 14: (256, 210), 16: (256, 66), 17: (256, 74), 18: (256, 98), 19: (256, 50), 20: (32, 18), 21: (256, 110), 22: (256, 82), 23: (256, 136), 24: (1, 1), 26: (1, 4), 29: (256, 56), 30: (1, 2)}
out = []; pos = 0; cut = set()
for i in order:
    n, dims, ty, off = T[i]; m = re.match(r"blk\.(\d+)\.", n); parts = None
    if had in dims and re.search(r"_exps\.|ffn_gate_inp\.|exp_probs_b", n):
        assert dims[-1] == had, (n, dims); L = K[int(m[1])]; per, by = Q[ty]; vals = 1
        for x in dims[:-1]: vals *= x
        one = vals // per * by if len(dims) > 1 else by; assert vals % per == 0 or len(dims) == 1; assert one * had <= room[i] < one * had + 4 * align, (n, ty, one * had, room[i])
        parts = [(base + off + e * one, one) for e in L]; dims = dims[:-1] + [keep]; cut.add(int(m[1]))
    else:
        size = room[i]
        if ty in Q:
            per, by = Q[ty]; v = 1
            for x in dims: v *= x
            size = v // per * by; assert size <= room[i], n
        parts = [(base + off, size)]
    out.append((n, dims, ty, pos, parts)); pos = (pos + sum(p[1] for p in parts) + align - 1) // align * align
assert cut == set(K), "layers in the list and in the model differ: %s" % (cut ^ set(K))
f.seek(kv0); kv = bytearray(f.read(kv1 - kv0)); kv[at - kv0:at - kv0 + 4] = struct.pack("<I", keep); t0 = time.time()
with open(dst, "wb", buffering=1 << 22) as g:
    g.write(b"GGUF" + struct.pack("<IQQ", ver, nt, nk) + kv)
    for n, dims, ty, p, _ in out: b = n.encode(); g.write(struct.pack("<Q", len(b)) + b + struct.pack("<I%dQ" % len(dims), len(dims), *dims) + struct.pack("<IQ", ty, p))
    g.write(b"\0" * (-g.tell() % align)); start = g.tell()
    for n, dims, ty, p, parts in out:
        g.write(b"\0" * (start + p - g.tell()))
        for a, left in parts:
            f.seek(a)
            while left: b = f.read(min(left, 1 << 24)); assert b; g.write(b); left -= len(b)
print("%d layers, %d of %d experts kept: %.1f GB became %.1f GB in %.0f s" % (len(cut), keep, had, os.path.getsize(src) / 1e9, os.path.getsize(dst) / 1e9, time.time() - t0))
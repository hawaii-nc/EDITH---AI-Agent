# Several words in one go must give exactly what the stock engine gives for each word alone, for every kind of table in Edith's file.
# oneword.py <gg.py> 1 all <stock dll> <new dll>
import sys, os
here = os.path.dirname(os.path.abspath(__file__)); s = open(here + r'\many.py', encoding='utf-8').read(); exec(s[:s.index("N_EXP=64")].replace("p=os.path.expandvars(","p=os.environ['FILE'] if 'FILE' in os.environ else os.path.expandvars("))
rng = np.random.default_rng(3); tot = bad = 0; kinds = {}
for n, a in M.items():
    if len(a[1]) < 2 or 'embd' in n or 'conv1d' in n: continue
    kinds.setdefault((a[2], len(a[1]) == 3, a[1][0]), n)
for (ty, ex, w), n in kinds.items():
    d = list(M[n][1]); d[1] = min(d[1], 700); E_ = 12
    if ex: d[2] = E_
    size = rs(ty, d[0]) * d[1] * (E_ if ex else 1); c = init(P(size + (96 << 20), None, False)); T = new(c, ty, len(d), dims(d))
    f.seek(base + M[n][3]); f.readinto((C.c_char * size).from_address(data(T)))
    for N in (2, 3, 4, 5, 6, 7, 8, 9, 13, 16, 17, 24):
        x = new(c, 0, 3, dims((w, 8 if ex and w == 512 else 1, N))) if ex else new(c, 0, 2, dims((w, N))); fill(x); u = 8 if ex and w == 512 else 1
        if ex:
            ids = new(c, 26, 2, dims((8, N))); I = np.ctypeslib.as_array((C.c_int32 * (8 * N)).from_address(data(ids))).reshape(N, 8)
            for j in range(N): I[j] = rng.permutation(E_)[:8]
        def graph(x, ids): g = ng(c, 8, False); o = mmid(c, T, x, ids) if ex else mm(c, T, x); bf(g, o); return g, o
        def part(j): return graph(v4(c, x, w, u, 1, 1, w * 4, w * 4 * u, w * 4 * u, j * w * 4 * u) if ex else v4(c, x, w, 1, 1, 1, w * 4, w * 4, w * 4, j * w * 4), v4(c, ids, 8, 1, 1, 1, 32, 32, 32, 32 * j) if ex else None)
        whole = graph(x, ids if ex else None); ones = [part(j) for j in range(N)]
        for th in (12, 3):
            want = b''
            for g, o in ones: E[0][1](c, g, th); want += C.string_at(data(o), nb(o))
            E[1][1](c, whole[0], th); tot += 1
            if C.string_at(data(whole[1]), nb(whole[1])) != want: bad += 1; print('DIFF', tn(ty).decode(), n, 'words', N, 'cores', th)
    free(c)
print(f'{len(kinds)} kinds of tables, {tot} situations against one word at a time: {bad} different')

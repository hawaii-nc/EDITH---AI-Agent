# Attention check: several new words in one go must give exactly what the stock engine gives for each word on its own.
# attn.py <gg.py> <seconds> all <stock dll> <new dll>
import sys, os
here = os.path.dirname(os.path.abspath(__file__))
s = open(here + r'\many.py', encoding='utf-8').read()
exec(s[:s.index("N_EXP=64")])
rng = np.random.default_rng(7); bad = tot = 0; T = {}
for KV in (512, 1024, 2048, 6144):
    for kind in ('none', 'causal', 'picked'):
        for N in (1, 2, 3, 4, 5, 7):
            c = init(P((KV * 512 * 2 * 2) + N * 16 * 256 * 4 * 6 + N * KV * 4 + (8 << 20), None, False))
            K = new(c, 1, 3, dims((256, 2, KV))); V = new(c, 1, 3, dims((256, 2, KV))); Q = new(c, 0, 3, dims((256, 16, N)))
            for t in (K, V): a = np.ctypeslib.as_array((C.c_uint16 * (512 * KV)).from_address(data(t))); a[:] = (rng.standard_normal(512 * KV) * .7).astype(np.float16).view(np.uint16)
            np.ctypeslib.as_array((C.c_float * (4096 * N)).from_address(data(Q)))[:] = rng.standard_normal(4096 * N) * 1.3
            M = None
            if kind != 'none':
                M = new(c, 1, 2, dims((KV, N))); m = np.zeros((N, KV), np.float16)
                for n in range(N):
                    m[n, KV - 40 + n:] = -np.inf
                    if kind == 'picked': m[n, rng.random(KV) < .6] = -np.inf
                np.ctypeslib.as_array((C.c_uint16 * (N * KV)).from_address(data(M)))[:] = m.view(np.uint16).ravel()
            k = perm(c, K, 0, 2, 1, 3); v = perm(c, V, 0, 2, 1, 3)
            def graph(q, mask):
                g = ng(c, 16, False); o = fa(c, perm(c, q, 0, 2, 1, 3), k, v, mask, 1 / 16, 0.0, 0.0); bf(g, o); return g, o
            whole = graph(Q, M); ones = [graph(v4(c, Q, 256, 16, 1, 1, 1024, 16384, 16384, 16384 * n), v4(c, M, KV, 1, 1, 1, KV * 2, KV * 2, KV * 2, KV * 2 * n) if M else None) for n in range(N)]
            for th in (12, 5):
                want = b''
                for g, o in ones: E[0][1](c, g, th); want += C.string_at(data(o), nb(o))
                E[1][1](c, whole[0], th); got = C.string_at(data(whole[1]), nb(whole[1])); tot += 1
                if got != want:
                    bad += 1; x = np.frombuffer(got, np.float32); y = np.frombuffer(want, np.float32); print('DIFF', KV, kind, N, th, 'largest', float(np.abs(x - y).max()), 'of', float(np.abs(y).max()))
            if kind == 'causal' and N in (1, 4):
                for i in range(2):
                    r = []
                    for _ in range(15): t0 = time.perf_counter(); E[i][1](c, whole[0], 12); r.append(time.perf_counter() - t0)
                    T[KV, N, i] = sorted(r)[7] * 1000
            free(c)
print(f'attention: {tot} situations, {bad} different')
for KV in (512, 1024, 2048, 6144): print(f'{KV} older words, all 10 layers: ' + ', '.join(f'{N} new: {T[KV, N, 0] * 10:.1f} -> {T[KV, N, 1] * 10:.1f} ms' for N in (1, 4)))

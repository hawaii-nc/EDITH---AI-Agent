# Puts the "several words at once" code into the engine source, always starting from the version before it. apply.py
import os
lab = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); c = lab + r'\src\ggml\src\ggml-cpu'; keep = lab + r'\before-few'
rd = lambda p: open(p, encoding='utf-8').read().replace('\r\n', '\n')
def one(t, old, new):
    n = t.count(old)
    if n != 1: raise SystemExit(f'{n} matches for: {old[:70]!r}')
    return t.replace(old, new)
k = rd(keep + r'\arch\x86\edith-kernels.h').rstrip(); assert k.endswith('#endif'); k = k[:-6] + rd(lab + r'\few\kernels.txt')
g = rd(keep + r'\ggml-cpu.c')
g = one(g, '#define EDITH_LEAST (EDITH_KB * 1024)\n', '''#define EDITH_LEAST (EDITH_KB * 1024)
#include "edith-words.h"
#ifndef EDITH_FEW
#define EDITH_FEW 24     /* most words in one go for the routines below; for long reads the stock tiled code is faster */
#endif
#define EDITH_TURN 16    /* words per turn: they stay in the second cache while some rows of weights pass by */
#ifndef EDITH_TURN_KB
#define EDITH_TURN_KB 32 /* weights per turn: they stay in the first cache */
#endif
// Several words for a plain table of weights: which routine to use, or NULL.
static edith_words_t edith_pick(const struct ggml_compute_params * params, const struct ggml_tensor * dst) {
    const struct ggml_tensor * a = dst->src[0], * b = dst->src[1];
    if (dst->ne[1] < 2 || dst->ne[1] > EDITH_FEW || dst->ne[2] * dst->ne[3] != 1 || a->ne[2] * a->ne[3] != 1 || dst->ne[0] < params->nth || params->use_ref || ggml_is_numa() ||
        dst->type != GGML_TYPE_F32 || b->type != GGML_TYPE_F32 || a->nb[1] != ggml_row_size(a->type, a->ne[0])) { return NULL; }
    return edith_words(a->type);
}
// Small tables of plain decimals (F32, F16, BF16): a few words go one by one, so that they get the same result as on their own.
static bool edith_single(const struct ggml_compute_params * params, const struct ggml_tensor * dst) {
    const struct ggml_tensor * a = dst->src[0], * b = dst->src[1];
    return dst->ne[1] > 1 && dst->ne[1] <= EDITH_FEW && dst->ne[2] * dst->ne[3] == 1 && a->ne[2] * a->ne[3] == 1 && !params->use_ref && !ggml_is_numa() && ggml_is_contiguous(b) &&
        dst->type == GGML_TYPE_F32 && b->type == GGML_TYPE_F32 && !ggml_is_transposed(a) && (a->type == GGML_TYPE_F32 || a->type == GGML_TYPE_F16 || a->type == GGML_TYPE_BF16);
}
// Rows r0..r1 of one table times n words. y: the packed words, out: where the results of each word start.
static void edith_rows(edith_words_t fn, int len, const char * table, size_t row, int64_t r0, int64_t r1, int n, const void * const * y, float * const * out) {
    const int64_t step = MAX(1, EDITH_TURN_KB * 1024 / (int64_t) row); float s[EDITH_TURN];
    for (int64_t b = r0; b < r1; b += step) {
        const int64_t e = MIN(b + step, r1);
        for (int j0 = 0; j0 < n; j0 += EDITH_TURN) {
            const int m = MIN(EDITH_TURN, n - j0);
            for (int64_t r = b; r < e; ++r) { fn(m, len, table + r * row, y + j0, s); for (int j = 0; j < m; ++j) { out[j0 + j][r] = s[j]; } }
        }
    }
}
''')
g = one(g, '    if (ggml_compute_forward_mul_mat_tiled(params, dst)) {', '    edith_words_t const edith_fn = edith_pick(params, dst); const bool edith_one = edith_single(params, dst);\n    if (!edith_fn && !edith_one && ggml_compute_forward_mul_mat_tiled(params, dst)) {')
g = one(g, '    if (!params->use_ref && src1_cont) {', '    if (!params->use_ref && src1_cont && !edith_fn && !edith_one) {')
g = one(g, '    if (!params->use_ref && src1->type != vec_dot_type) {', '    if (!params->use_ref && src1->type != vec_dot_type && !edith_fn && !edith_one) {')
g = one(g, 'edith_guided ? 0 : nth, memory_order_relaxed);', 'edith_guided || edith_fn || edith_one ? 0 : nth, memory_order_relaxed);')
g = one(g, '''    // Now select a reasonable chunk size.
    int chunk_size = 16;
''', '''    if (edith_one) {
        for (int64_t r0, r1; edith_take(&params->threadpool->current_chunk, nr0, nth, MAX(1, EDITH_LEAST / (int64_t) nb01), &r0, &r1); ) {
            ggml_compute_forward_mul_mat_one_chunk(params, dst, src0->type, 1, r0, r1, 0, nr1);
        }
        ggml_compute_forward_mul_mat_scale(params, dst);
        return;
    }
    if (edith_fn) {
        const size_t rsz = ggml_row_size(vec_dot_type, ne10); const int64_t least = MAX(1, EDITH_LEAST / (int64_t) nb01);
        for (int64_t r0, r1; edith_take(&params->threadpool->current_chunk, nr0, nth, least, &r0, &r1); ) {
            for (int64_t w = 0; w < ne1; w += 256) {
                const int m = (int) MIN(256, ne1 - w); const void * y[256]; float * out[256];
                for (int j = 0; j < m; ++j) { y[j] = (const char *) params->wdata + (w + j) * rsz; out[j] = (float *) ((char *) dst->data + (w + j) * nb1); }
                edith_rows(edith_fn, (int) ne00, (const char *) src0->data, nb01, r0, r1, m, y, out);
            }
        }
        ggml_compute_forward_mul_mat_scale(params, dst);
        return;
    }
    // Now select a reasonable chunk size.
    int chunk_size = 16;
''')
g = one(g, '(ids->ne[1] == 1 && n_ids <= 16 && !ggml_is_numa()) ? 0', 'edith_line ? 0')
g = one(g, '''    // reset current_chunk
    for (int cur_a = ith;''', '''    edith_words_t const edith_fn = ids->ne[1] > 1 && ids->ne[1] <= EDITH_FEW && !params->use_ref && dst->type == GGML_TYPE_F32 && src1->type == GGML_TYPE_F32 && nb01 == ggml_row_size(type, ne00) ? edith_words(type) : NULL;
    const bool edith_line = (edith_fn || ids->ne[1] <= 7) && n_ids * ids->ne[1] * ne01 < INT_MAX && n_as <= 1024 && !ggml_is_numa();
    // reset current_chunk
    for (int cur_a = ith;''')
a = g.index('    // edith: one word at a time: the rows of all chosen experts form one line'); b = g.index('    for (int cur_a = 0; cur_a < n_as; ++cur_a) {\n        const int64_t cne1', a)
g = g[:a] + '''    // edith: the rows of all chosen experts form one line that free cores take shares from; a row counts once per word that needs it
    if (edith_line) {
        const void * wdata = (src1->type == vec_dot_type) ? src1->data : params->wdata;
        const size_t row_size = ggml_row_size(vec_dot_type, ne10);
        int64_t total = 0; for (int a = 0; a < n_as; ++a) { total += matrix_row_counts[a] * ne01; }
        const int64_t least = MAX(MAX(16, EDITH_LEAST / (int64_t) nb01), total / (nth * 128));
        for (int64_t u0, u1; edith_take((atomic_int *) atomic_current_chunk, total, nth, least, &u0, &u1); ) {
            int64_t at = 0;   // where this expert starts in the line
            for (int a = 0; a < n_as && at < u1; ++a) {
                const int64_t cnt = matrix_row_counts[a], end = at + cnt * ne01;
                if (cnt == 0 || end <= u0) { at = end; continue; }
                const int64_t r0 = u0 <= at ? 0 : (u0 - at + cnt - 1) / cnt, r1 = u1 >= end ? ne01 : (u1 - at + cnt - 1) / cnt; at = end;
                if (r0 >= r1) { continue; }
                const char * table = (const char *) src0->data + a * nb02;
                if (!edith_fn || cnt == 1) {
                    ggml_compute_forward_mul_mat_id_one_chunk(dst, src0, src1, ids, a, r0, r1, 0, cnt, table, matrix_rows, row_size, src1_cont, wdata);
                    continue;
                }
                for (int64_t w = 0; w < cnt; w += 256) {
                    const int m = (int) MIN(256, cnt - w); const void * y[256]; float * out[256];
                    for (int j = 0; j < m; ++j) {
                        const struct mmid_row_mapping x = MMID_MATRIX_ROW(a, w + j);
                        y[j] = (const char *) wdata + (x.i1 % ne11 + x.i2 * ne11) * row_size; out[j] = (float *) ((char *) dst->data + x.i1 * nb1 + x.i2 * nb2);
                    }
                    edith_rows(edith_fn, (int) ne00, table, nb01, r0, r1, m, y, out);
                }
            }
        }
        ggml_compute_forward_mul_mat_id_scale(params, dst);
        return;
    }

''' + g[b:]
g = one(g, '                        cur += MAX(prefill, decode);', '''                        const int64_t neq1 = node->src[0]->ne[1];
                        if (neq1 <= 32) { decode += sizeof(float)*n_tasks*(neq1*neq2*(DV + 2) + 8*(DK + DV) + DV + 80); }   // edith_attention
                        cur += MAX(prefill, decode);''')
head = 'static void ggml_compute_forward_flash_attn_ext_f16(\n        const ggml_compute_params * params,\n        ggml_tensor * dst) {\n'
o = one(rd(keep + r'\ops.cpp'), head, rd(lab + r'\few\attention.txt') + head + '    if (edith_attention(params, dst)) { return; }\n')
for n, t in ((r'\edith-words.h', rd(lab + r'\few\words.txt')), (r'\arch\x86\edith-kernels.h', k), (r'\ggml-cpu.c', g), (r'\ops.cpp', o)): open(c + n, 'w', encoding='utf-8', newline='\n').write(t)
print('applied')

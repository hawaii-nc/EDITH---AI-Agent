# Adds a per-pass time log to the engine source (only active with -DEDITH_PROF -DEDITH_TRACE). trace.py <ggml-cpu.c>
import sys
p = sys.argv[1]; s = open(p, encoding='utf-8').read().replace('\r\n', '\n')
if 'EDITH_TRACE' not in s:
    head = 'static thread_ret_t ggml_graph_compute_thread(void * data) {\n'
    s = s.replace(head, '''#ifdef EDITH_TRACE
static double tr_ms[10][GGML_OP_COUNT + 2][2], tr_in[10], tr_gap[10], tr_end; static int tr_n[10], tr_all;
static void edith_trace(const struct ggml_cgraph * g, double t0, double t1) {
    // kind 0: helper takes in the new words, 8: helper guesses, 1-8: Edith's own pass with that many new words, 9: more
    int kind = 0; for (int i = 0; i < g->n_nodes; ++i) { if (g->nodes[i]->op == GGML_OP_MUL_MAT_ID) { const int64_t w = g->nodes[i]->ne[2]; kind = w > 8 ? 9 : (int) w; break; } } static int tr_skip; if (tr_skip < 14) { tr_skip++; tr_end = t1; for (int i = 0; i < GGML_OP_COUNT; ++i) { edith_ms[i][0] = edith_ms[i][1] = 0; } return; } if (kind == 0) { for (int i = 0; i < g->n_nodes; ++i) { if (g->nodes[i]->op == GGML_OP_ARGSORT || g->nodes[i]->op == GGML_OP_TOP_K) { kind = 8; } } }
    for (int i = 0; i < GGML_OP_COUNT; ++i) { for (int k = 0; k < 2; ++k) { tr_ms[kind][i][k] += edith_ms[i][k]; edith_ms[i][k] = 0; } }
    tr_in[kind] += t1 - t0; if (tr_end) { tr_gap[kind] += t0 - tr_end; } tr_end = t1; tr_n[kind]++;
    if (++tr_all % 20 == 0) {
        FILE * f = fopen(getenv("EDITH_TRACE") ? getenv("EDITH_TRACE") : "trace.txt", "w"); if (!f) { return; }
        const double q = 1.0 / 2688000.0 * 0.945;
        for (int k = 0; k < 10; ++k) { if (!tr_n[k]) { continue; }
            fprintf(f, "%d words: %d passes, %.1f ms inside, %.1f ms before it starts |", k, tr_n[k], tr_in[k] * q / tr_n[k], tr_gap[k] * q / tr_n[k]);
            for (int i = 0; i < GGML_OP_COUNT; ++i) { const double a = tr_ms[k][i][0] * q / tr_n[k], b = tr_ms[k][i][1] * q / tr_n[k]; if (a + b > 0.4) { fprintf(f, " %s %.1f+%.1f", ggml_op_name((enum ggml_op) i), a, b); } }
            fprintf(f, "\\n"); }
        fclose(f);
    }
}
#endif
''' + head, 1)
    a = s.index(head); b = s.index('    for (int node_n = 0; node_n < cgraph->n_nodes &&', a)
    s = s[:b] + '#ifdef EDITH_TRACE\n    const double tr_t0 = edith_now();\n#endif\n' + s[b:]
    e = s.index('    ggml_barrier(state->threadpool);\n\n#ifdef GGML_USE_CPU_RISCV64_SPACEMIT\n    ggml_backend_cpu_riscv64_spacemit_clear', b); l = len('    ggml_barrier(state->threadpool);\n')
    s = s[:e + l] + '#ifdef EDITH_TRACE\n    if (state->ith == 0) { edith_trace(cgraph, tr_t0, edith_now()); }\n#endif\n' + s[e + l:]
    open(p, 'w', encoding='utf-8', newline='\n').write(s); print('trace added')

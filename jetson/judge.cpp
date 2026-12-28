// How well Edith predicts real code and technical text, and how often her first choice is the same as the original's. More exact than an exam.
// Usage: judge <reference file> <"8 7 6 5" numbers of experts> <text files, comma separated> <the usual settings>. The first run writes the reference.
#include "arg.h"
#include "common.h"
#include "log.h"
#include "llama.h"
#include <algorithm>
#include <chrono>
#include <cmath>
#include <fstream>
#include <sstream>
int main(int argc, char ** argv) {
    const std::string ref = argv[1]; std::istringstream ks(argv[2]); std::string names = argv[3]; argv[3] = argv[0]; argc -= 3; argv += 3;
    common_params params; common_init(); if (!common_params_parse(argc, argv, params, LLAMA_EXAMPLE_COMMON)) return 1;
    llama_backend_init(); params.warmup = false; auto init = common_init_from_params(params); auto * ctx = init->context(); if (!ctx) { printf("could not load\n"); return 1; } const int nv = llama_vocab_n_tokens(llama_model_get_vocab(init->model()));
    std::vector<std::vector<llama_token>> texts; std::stringstream ns(names); for (std::string n; std::getline(ns, n, ',');) { std::ifstream f(n); std::string s((std::istreambuf_iterator<char>(f)), {}); auto t = common_tokenize(ctx, s.substr(std::min<size_t>(s.size() / 4, 9000), 8000), false, false); if (t.size() > 1024) t.resize(1024); texts.push_back(t); }
    std::vector<int> want; { std::ifstream f(ref); for (int x; f >> x;) want.push_back(x); } const char * file = getenv("EDITH_EXPERTS");
    for (std::string k; ks >> k;) {
        if (file) { std::ofstream(file) << k << "\n"; } std::vector<int> got; double loss = 0; long n = 0, same = 0; auto t0 = std::chrono::steady_clock::now(); std::string each;
        for (auto & t : texts) { llama_memory_clear(llama_get_memory(ctx), true); double l0 = loss; long n0 = n;
            for (size_t at = 0; at < t.size(); at += 128) { common_batch b(ctx); const size_t m = std::min<size_t>(128, t.size() - at); for (size_t i = 0; i < m; ++i) b.add(t[at + i], at + i, 0, true); if (llama_process(ctx, LLAMA_PROCESS_TYPE_DECODE, b.get())) { printf("failed\n"); return 1; }
                for (size_t i = 0; i < m && at + i + 1 < t.size(); ++i) { const float * l = llama_get_logits_ith(ctx, i); const float top = *std::max_element(l, l + nv); double s = 0; for (int v = 0; v < nv; ++v) s += std::exp(l[v] - top); loss += std::log(s) + top - l[t[at + i + 1]]; const int c = std::max_element(l, l + nv) - l; got.push_back(c); if ((size_t) n < want.size()) same += want[n] == c; ++n; } }
            char x[32]; snprintf(x, 32, " %.3f", (loss - l0) / (n - n0)); each += x; }
        printf("%s experts: loss %.4f (each text%s), same first choice as the original %.1f%%, %ld words, %.0f s\n", k.c_str(), loss / n, each.c_str(), want.empty() ? 100.0 : 100.0 * same / n, n, std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count()); fflush(stdout);
        if (want.empty()) { want = got; std::ofstream f(ref); for (int x : got) f << x << "\n"; } }
    for (int n : {1, 2, 3, 4}) { // time for n words at once, as when she checks guesses
        std::vector<double> ms; for (int i = 0; i < 24; ++i) { common_batch b(ctx); const llama_pos at = llama_memory_seq_pos_max(llama_get_memory(ctx), 0) + 1; for (int k = 0; k < n; ++k) b.add(texts[0][(at + k) % texts[0].size()], at + k, 0, true); auto s = std::chrono::steady_clock::now(); if (llama_process(ctx, LLAMA_PROCESS_TYPE_DECODE, b.get())) { printf("failed\n"); break; } llama_synchronize(ctx); (void) llama_get_logits_ith(ctx, 0); if (i > 2) ms.push_back(std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - s).count()); }
        if (!ms.empty()) { std::sort(ms.begin(), ms.end()); printf("%d at once: %.1f ms\n", n, ms[ms.size() / 2]); } }
    { std::ifstream f("/proc/meminfo"); for (std::string l; std::getline(f, l);) if (l.rfind("MemAvailable", 0) == 0) printf("%s\n", l.c_str()); }
    fflush(stdout); _Exit(0);
}
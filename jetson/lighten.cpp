// Makes a lighter copy of Edith's startup part: chosen parts are stored in a smaller format, everything else is copied byte for byte.
// KEEP_FIRST=128 keeps only the first 128 experts of every layer (for speed tests: they are not chosen by what they know).
// Usage: lighten <in.gguf> <out.gguf> <changed|rest|experts|all> <split number> <split count> [part=TYPE ...]     part: the end of a name, like attn_qkv_gate.weight
#include "ggml.h"
#include "gguf.h"
#include <atomic>
#include <cstdio>
#include <cstring>
#include <map>
#include <string>
#include <thread>
#include <vector>
static bool ends(const std::string & s, const std::string & e) { return s.size() >= e.size() && s.compare(s.size() - e.size(), e.size(), e) == 0 && (s.size() == e.size() || s[s.size() - e.size() - 1] == '.'); }
int main(int argc, char ** argv) {
    if (argc < 6) { printf("see the top of lighten.cpp\n"); return 1; }
    const std::string which = argv[3]; std::map<std::string, ggml_type> rules; std::map<std::string, int> hit;
    for (int i = 6; i < argc; ++i) { std::string r = argv[i]; size_t e = r.find('='); bool ok = false; for (int t = 0; t < GGML_TYPE_COUNT; ++t) { const char * n = ggml_type_name((ggml_type) t); if (n && e != std::string::npos && !strcasecmp(n, r.substr(e + 1).c_str())) { rules[r.substr(0, e)] = (ggml_type) t; ok = true; } } if (!ok) { printf("unknown: %s\n", argv[i]); return 1; } }
    ggml_context * meta = nullptr; gguf_context * in = gguf_init_from_file(argv[1], { true, &meta }); if (!in) return 1;
    FILE * f = fopen(argv[1], "rb"); const size_t base = gguf_get_data_offset(in); gguf_context * out = gguf_init_empty(); gguf_set_kv(out, in);
    gguf_set_val_u16(out, "split.no", (uint16_t) atoi(argv[4])); gguf_set_val_u16(out, "split.count", (uint16_t) atoi(argv[5]));
    if (which == "experts" || which == "changed") for (int64_t i = gguf_get_n_kv(out) - 1; i >= 0; --i) { std::string k = gguf_get_key(out, i); if (k.rfind("tokenizer.", 0) == 0) gguf_remove_key(out, k.c_str()); } // the words are in the first part already
    ggml_context * nc = ggml_init({ ggml_tensor_overhead() * 2000, nullptr, true }); struct job { ggml_tensor * from, * to; size_t off; }; std::vector<job> jobs;
    for (int64_t i = 0; i < gguf_get_n_tensors(in); ++i) {
        ggml_tensor * t = ggml_get_tensor(meta, gguf_get_tensor_name(in, i)); const std::string n = t->name; if (const char * k = getenv("KEEP_FIRST")) { if (n.find("_exps.") != std::string::npos) t->ne[2] = atoi(k); else if (ends(n, "ffn_gate_inp.weight")) t->ne[1] = atoi(k); } const bool ex = n.find("_exps.") != std::string::npos; if ((which == "rest" && ex) || (which == "experts" && !ex)) continue;
        ggml_type ty = t->type; bool named = false; for (auto & r : rules) if (ends(n, r.first)) { ty = r.second; hit[r.first]++; named = true; } if (which == "changed" && !named) continue;
        if (ggml_blck_size(ty) > 1 && t->ne[0] % ggml_blck_size(ty)) { printf("%s does not fit the format, kept\n", n.c_str()); ty = t->type; }
        ggml_tensor * o = ggml_new_tensor(nc, ty, ggml_n_dims(t), t->ne); ggml_set_name(o, t->name); gguf_add_tensor(out, o); jobs.push_back({ t, o, base + gguf_get_tensor_offset(in, i) }); }
    for (auto & r : rules) if (!hit[r.first]) { printf("no part is called %s\n", r.first.c_str()); return 1; }
    if (!gguf_write_to_file(out, argv[2], true)) return 1;
    FILE * g = fopen(argv[2], "ab"); const size_t al = gguf_get_alignment(out); size_t before = 0, after = 0; std::vector<uint8_t> a, b; std::vector<char> pad(al, 0);
    for (auto & j : jobs) {
        a.resize(ggml_nbytes(j.from)); if (fseeko(f, (off_t) j.off, SEEK_SET) || fread(a.data(), 1, a.size(), f) != a.size()) { printf("cannot read %s\n", j.from->name); return 1; }
        const std::vector<uint8_t> * w = &a;
        if (j.to->type != j.from->type) {
            b.resize(ggml_nbytes(j.to)); const int64_t nr = ggml_nrows(j.from), n = j.from->ne[0]; const size_t rf = ggml_row_size(j.from->type, n), rt = ggml_row_size(j.to->type, n); ggml_quantize_init(j.to->type); std::atomic<int64_t> next{0}; std::vector<std::thread> th;
            for (int k = 0; k < 7; ++k) th.emplace_back([&] { std::vector<float> x(n); for (int64_t r; (r = next++) < nr;) { if (j.from->type == GGML_TYPE_F32) memcpy(x.data(), a.data() + r * rf, rf); else ggml_get_type_traits(j.from->type)->to_float(a.data() + r * rf, x.data(), n); if (j.to->type == GGML_TYPE_F32) memcpy(b.data() + r * rt, x.data(), rt); else ggml_quantize_chunk(j.to->type, x.data(), b.data() + r * rt, 0, 1, n, nullptr); } });
            for (auto & t : th) t.join(); w = &b; }
        before += a.size(); after += w->size(); const size_t p = (al - w->size() % al) % al; if (fwrite(w->data(), 1, w->size(), g) != w->size() || fwrite(pad.data(), 1, p, g) != p) { printf("cannot write\n"); return 1; } }
    if (fflush(g) || fclose(g)) { printf("cannot write\n"); return 1; } printf("%zu parts, %.0f MB became %.0f MB\n", jobs.size(), before / 1048576.0, after / 1048576.0); return 0;
}
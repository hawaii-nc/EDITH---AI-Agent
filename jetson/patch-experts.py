# Lets the number of experts Edith asks for every word be lowered without loading her again: EDITH_EXPERTS=/path/of/a/file holding one number.
# Without EDITH_EXPERTS nothing changes. Run once on the engine's source, then build again.
import os, shutil
src = os.path.expanduser("~/edith/llama.cpp/src/")
def edit(name, pairs):
    p = src + name; t = open(p).read()
    if "edith_experts" in t: print(name, "already done"); return
    for a, b in pairs:
        assert t.count(a) == 1, (name, t.count(a), a)
        t = t.replace(a, b)
    keep = os.path.expanduser("~/edith/" + name + ".before")
    if not os.path.exists(keep): shutil.copy(p, keep)
    open(p, "w").write(t); print("changed", name)
edit("llama-hparams.cpp", [("uint32_t llama_hparams::n_expert_used(uint32_t il) const {", "std::atomic<uint32_t> edith_experts{0}; // 0: as the model says\n\nuint32_t llama_hparams::n_expert_used(uint32_t il) const {"),
    ("        return n_expert_used_arr[il];", "        const uint32_t few = edith_experts.load(std::memory_order_relaxed);\n        return few ? std::min(few, n_expert_used_arr[il]) : n_expert_used_arr[il];"),
    ('#include "llama-hparams.h"', '#include "llama-hparams.h"\n\n#include <algorithm>\n#include <atomic>')])
edit("llama-graph.cpp", [("    n_expert_used    (hparams.n_expert_used()),", "    n_expert_used    ((edith_experts_read(), hparams.n_expert_used())),"),
    ("llm_graph_context::llm_graph_context(const llm_graph_params & params) :", """extern std::atomic<uint32_t> edith_experts;
static void edith_experts_read() { // looked at whenever the steps for a new piece of text are laid out
    static const char * path = std::getenv("EDITH_EXPERTS");
    if (!path) { return; }
    unsigned n = 0;
    if (FILE * f = std::fopen(path, "r")) { if (std::fscanf(f, "%u", &n) != 1 || n > 64) { n = 0; } std::fclose(f); }
    edith_experts.store(n, std::memory_order_relaxed);
}

llm_graph_context::llm_graph_context(const llm_graph_params & params) :"""),
    ('#include "llama-graph.h"', '#include "llama-graph.h"\n\n#include <atomic>\n#include <cstdio>\n#include <cstdlib>')])
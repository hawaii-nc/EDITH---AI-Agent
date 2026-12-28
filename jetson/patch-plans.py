# Keeps one finished work plan (graph) for each small number of words, 1 to 4, instead of building it again whenever that number changes. The plans share one working memory.
# Only on when EDITH_PLANS names a file holding 1 (looked at with every new piece of text to read). Without EDITH_PLANS nothing changes.
import os, shutil
src = os.path.expanduser("~/edith/llama.cpp/src/")
def edit(name, pairs):
    p = src + name; t = open(p).read()
    if "edith_lane" in t: print(name, "already done"); return
    for a, b in pairs:
        assert t.count(a) == 1, (name, t.count(a), a)
        t = t.replace(a, b)
    keep = os.path.expanduser("~/edith/" + name + ".before")
    if not os.path.exists(keep): shutil.copy(p, keep)
    open(p, "w").write(t); print("changed", name)
edit("llama-context.h", [("    llm_graph_result_ptr gf_res_reserve;\n", """    llm_graph_result_ptr gf_res_reserve;

    // one kept plan for each small number of words; while one is in use it sits in sched and gf_res_prev[1]
    struct edith_lane { ggml_backend_sched_ptr sched; llm_graph_result_ptr res; bool ready = false; };
    std::array<edith_lane, 5> edith_lanes;
    int  edith_lane_on = 0;
    llm_graph_result * edith_main_active = nullptr;
    void edith_lane_enter(int n);
    void edith_lane_leave(); // back to the usual plan
    void edith_lane_drop();  // and forget the kept ones
""")])
edit("llama-context.cpp", [
 ("llm_graph_result * llama_context::process_ubatch(const llama_ubatch & ubatch, llm_graph_type gtype, llama_memory_context_i * mctx, ggml_status & ret) {\n", """void llama_context::edith_lane_enter(int n) {
    auto & l = edith_lanes[n];
    if (!l.sched) {
        int64_t room = sched_params_cur.max_nodes;
        if (auto * gr = gf_res_reserve ? gf_res_reserve->get_gf() : nullptr) { if (ggml_graph_n_nodes(gr) > 0) { room = std::min<int64_t>(room, std::max<int64_t>(4096, 2*(int64_t) ggml_graph_n_nodes(gr))); } }
        LLAMA_LOG_WARN("%s: keeping a plan for %d words, room %d of %d\\n", __func__, n, (int) room, (int) sched_params_cur.max_nodes);
        l.sched.reset(ggml_backend_sched_new_child(sched.get(), backend_ptrs.data(), backend_buft.data(), backend_ptrs.size(), room, sched_params_cur.parallel, sched_params_cur.op_offload));
        ggml_backend_sched_set_copy_callback(l.sched.get(), sched_copy_experts, this);
        ggml_backend_sched_set_realloc_callback(l.sched.get(), sched_graph_realloc, this);
        l.res = std::make_unique<llm_graph_result>(room);
        l.ready = false;
    }
    edith_main_active = gf_res_prev_active;
    std::swap(sched, l.sched);
    std::swap(gf_res_prev[1], l.res);
    gf_res_prev_active = l.ready ? gf_res_prev[1].get() : nullptr;
    edith_lane_on = n;
}

void llama_context::edith_lane_leave() {
    if (!edith_lane_on) { return; }
    auto & l = edith_lanes[edith_lane_on];
    l.ready = gf_res_prev_active != nullptr && gf_res_prev_active == gf_res_prev[1].get();
    std::swap(sched, l.sched);
    std::swap(gf_res_prev[1], l.res);
    gf_res_prev_active = edith_main_active;
    edith_lane_on = 0;
}

void llama_context::edith_lane_drop() {
    edith_lane_leave();
    for (auto & l : edith_lanes) { l.ready = false; if (l.res) { l.res->reset(); } }
}

llm_graph_result * llama_context::process_ubatch(const llama_ubatch & ubatch, llm_graph_type gtype, llama_memory_context_i * mctx, ggml_status & ret) {
    edith_lane_leave();
"""),
 ("    auto * res = get_gf_res_prev();\n    auto * gf  = res->get_gf();\n", """    static const char * edith_plans = std::getenv("EDITH_PLANS");
    if (edith_plans && !sched_child && !moe_cache && !cparams.training && !graph_reuse_disable) {
        static bool on = false;
        if (ubatch.n_tokens > 4) {
            on = false;
            if (FILE * f = std::fopen(edith_plans, "r")) { on = std::fgetc(f) == '1'; std::fclose(f); }
        } else if (on && ubatch.n_tokens > 0 && n_outputs > 0) {
            edith_lane_enter((int) ubatch.n_tokens);
        }
    }

    auto * res = get_gf_res_prev();
    auto * gf  = res->get_gf();
"""),
 ("    gf_res_prev_active = nullptr;\n\n    gf_res_reserve->set_max_nodes(max_nodes);", "    edith_lane_drop();\n    for (auto & l : edith_lanes) { l.res.reset(); l.sched.reset(); }\n    gf_res_prev_active = nullptr;\n\n    gf_res_reserve->set_max_nodes(max_nodes);"),
 ("        // TODO: make mctx->apply() report if a graph reserve is needed, then reset graph results only if the memory module reset the scheduler\n", "        // TODO: make mctx->apply() report if a graph reserve is needed, then reset graph results only if the memory module reset the scheduler\n        edith_lane_drop();\n"),
 ("    ggml_backend_sched_reset(sched.get());\n\n    // when the scheduler is reset, we cannot reuse old graphs", "    edith_lane_drop();\n    ggml_backend_sched_reset(sched.get());\n\n    // when the scheduler is reset, we cannot reuse old graphs"),
])
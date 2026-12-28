# Lets an extra file replace chosen parts of Edith when EDITH_LIGHTER is set. The original files stay as they are. Without EDITH_LIGHTER nothing changes.
import os, shutil
p = os.path.expanduser("~/edith/llama.cpp/src/llama-model-loader.cpp"); t = open(p).read(); a = "allow_override_tensor = is_ple_only(ctx_gguf.get());"
if "EDITH_LIGHTER" in t: print("already done")
else:
    assert t.count(a) == 1, t.count(a); shutil.copy(p, os.path.expanduser("~/edith/llama-model-loader.cpp.before-lighter"))
    open(p, "w").write(t.replace(a, 'allow_override_tensor = std::getenv("EDITH_LIGHTER") != nullptr || is_ple_only(ctx_gguf.get());')); print("changed llama-model-loader.cpp")
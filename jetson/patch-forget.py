# Our change to the engine: as soon as a part of Edith is on the graphics chip, forget the copy of its file in memory.
# The chip can only take truly empty memory on the Jetson. Only active when EDITH_NO_PREFETCH is set (edith-gpu.sh sets it).
import os, re, shutil
f = os.path.expanduser("~/edith/llama.cpp/src/llama-model-loader.cpp"); keep = os.path.expanduser("~/edith/llama-model-loader.cpp.before"); s = open(f).read()
if "edith_forget" in s: raise SystemExit("already changed")
a = s.index("bool llama_model_loader::load_all_data("); body = s[a:]; hits = [m.start() for m in re.finditer(r"ggml_backend_tensor_set\(cur, data, 0, n_size\);", body)]
assert len(hits) == 2 and "if (from_mapping) {" in body[:hits[0]] and "if (upload_backend) {" in body[hits[0]:hits[1]] # the first one uploads from the mapped file
j = hits[0]; ind = re.search(r"[ \t]*$", body[:j]).group(0); call = "ggml_backend_tensor_set(cur, data, 0, n_size);"
body = body[:j] + call + "\n" + ind + "edith_forget(files.at(weight->idx)->file_id(), data, weight->offs, n_size);" + body[j + len(call):]
helper = """// Edith on a 16 GB Jetson: drop the file copy of a part that is on the graphics chip now, which can only take truly empty memory
static void edith_forget(int fd, const void * data, size_t offs, size_t size) {
#ifdef __linux__
    static const bool on = std::getenv("EDITH_NO_PREFETCH") != nullptr;
    if (!on) {
        return;
    }
    const size_t page  = (size_t) sysconf(_SC_PAGESIZE);
    const size_t first = (offs + page - 1) & ~(page - 1);
    const size_t last  = (offs + size) & ~(page - 1);
    if (last > first) {
        madvise((char *) const_cast<void *>(data) + (first - offs), last - first, MADV_DONTNEED);
        posix_fadvise(fd, (off_t) first, (off_t) (last - first), POSIX_FADV_DONTNEED);
    }
#else
    GGML_UNUSED(fd); GGML_UNUSED(data); GGML_UNUSED(offs); GGML_UNUSED(size);
#endif
}

"""
s = s[:a] + helper + body; first = s.index("#include"); s = s[:first] + "#ifdef __linux__\n#include <fcntl.h>\n#include <sys/mman.h>\n#include <unistd.h>\n#endif\n#include <cstdlib>\n" + s[first:]
shutil.copy(f, keep); open(f, "w").write(s); k = s.index("edith_forget(files"); print("changed:\n" + s[k - 420:k + 120])

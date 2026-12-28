# Our change to the engine: wide plain-number products, and wide products with 1-bit experts, are done in slices by the engine's own MMVF code, so NVIDIA's cuBLAS library
# never starts. That library takes 262 MB on the Jetson. Set EDITH_USE_CUBLAS=1 to go back to the original way without rebuilding.
import os, shutil
f = os.path.expanduser("~/edith/llama.cpp/ggml/src/ggml-cuda/mm.cu"); keep = os.path.expanduser("~/edith/mm.cu.before"); s = open(keep if os.path.exists(keep) else f).read() # always starts from the original
if "EDITH_USE_CUBLAS" in s: raise SystemExit("already changed")
end = """            return weight_scale != nullptr;
        }
    }
    return ggml_cuda_mul_mat_cublas(ctx, src0, src1, dst);
}"""
assert s.count(end) == 1, s.count(end)
new = """            return weight_scale != nullptr;
        }
    }
    // Edith on a 16 GB Jetson: slices of up to MMVF_MAX_BATCH_SIZE columns instead of cuBLAS, which would take 262 MB
    static const bool edith_use_cublas = getenv("EDITH_USE_CUBLAS") != nullptr;
    const bool edith_quant = ggml_is_quantized(src0->type); // e.g. 1-bit experts, which MMQ does not support
    if (!edith_use_cublas && (!edith_quant || (ne2 == 1 && ne3 == 1 && src1->type == GGML_TYPE_F32 && dst->type == GGML_TYPE_F32))) {
        const auto widest = [&](int64_t left) -> int64_t {
            for (int64_t n = left < MMVF_MAX_BATCH_SIZE ? left : MMVF_MAX_BATCH_SIZE; n > 0; n--) {
                if (edith_quant ? ggml_cuda_should_use_mmvq(src0->type, cc, n) : ggml_cuda_should_use_mmvf(src0, src1->type, dst->type, cc, warp_size, n, /*mul_mat_id =*/ false, ne12*ne13)) {
                    return n;
                }
            }
            return 0;
        };
        if (widest(ne11) > 0 && widest(1) == 1) {
            for (int64_t i = 0, n = 0; i < ne11; i += n) {
                n = widest(ne11 - i);
                ggml_tensor src1_slice = *src1;
                ggml_tensor dst_slice  = *dst;
                src1_slice.ne[1] = n;
                dst_slice.ne[1]  = n;
                src1_slice.data  = (char *) src1->data + i*src1->nb[1];
                dst_slice.data   = (char *) dst->data  + i*dst->nb[1];
                if (edith_quant) {
                    ggml_cuda_mul_mat_vec_q(ctx, src0, &src1_slice, nullptr, &dst_slice, nullptr);
                } else {
                    ggml_cuda_mul_mat_vec_f(ctx, src0, &src1_slice, nullptr, &dst_slice);
                }
            }
            return false;
        }
        static bool told = false;
        if (!told) {
            told = true;
            GGML_LOG_WARN("EDITH: cuBLAS starts for %s (%s x %s)\\n", dst->name, ggml_type_name(src0->type), ggml_type_name(src1->type));
        }
    }
    return ggml_cuda_mul_mat_cublas(ctx, src0, src1, dst);
}"""
if not os.path.exists(keep): shutil.copy(f, keep)
open(f, "w").write(s.replace(end, new)); print("changed")

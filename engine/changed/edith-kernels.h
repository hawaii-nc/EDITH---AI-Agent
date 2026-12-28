// Edith: leaner dot products for processors with AVX2 + AVX-VNNI + GFNI (Alder Lake and newer laptops).
// Same whole-number sums in the same lanes as the stock code, so the results are bit for bit the same.
#pragma once
#if defined(__AVX2__) && defined(__AVXVNNI__) && defined(__GFNI__)
#define EDITH_KERNELS 1
#include <immintrin.h>

// bit i of the result comes from bit s[i] of the input (-1: zero); matrix for gf2p8affineqb
#define EB(i,s) ((s) < 0 ? 0ull : (1ull << (s)) << (8*(7-(i))))
#define EMAT(a,b,c,d,e,f,g,h) (long long)(EB(0,a)|EB(1,b)|EB(2,c)|EB(3,d)|EB(4,e)|EB(5,f)|EB(6,g)|EB(7,h))
#define EAFF(x,m) _mm256_gf2p8affine_epi64_epi8(x, _mm256_set1_epi64x(m), 0)

// Lookup tables with room on both sides, so an entry can be read straight into its place in a wide register.
static uint64_t e_xxs[256+8], e_xs[512+8], e_s2[1024+8]; static uint32_t e_s3[512+16];
__attribute__((constructor)) static void edith_tables(void) {
    memcpy(e_xxs+4, iq2xxs_grid, sizeof(iq2xxs_grid)); memcpy(e_xs+4, iq2xs_grid, sizeof(iq2xs_grid));
    memcpy(e_s2+4, iq2s_grid, sizeof(iq2s_grid)); memcpy(e_s3+8, iq3s_grid, sizeof(iq3s_grid));
}
#ifndef EDITH_AHEAD
#define EDITH_AHEAD 1024   /* how many bytes ahead to fetch; 512 and 2048 were a little slower */
#endif
#if EDITH_AHEAD
#define EFETCH(x) _mm_prefetch((const char *)(x) + EDITH_AHEAD, _MM_HINT_T0); _mm_prefetch((const char *)(x) + EDITH_AHEAD + 64, _MM_HINT_T0);
#else
#define EFETCH(x)
#endif
#define E128(p) _mm_loadu_si128((const __m128i *)(p))
#define E256(p) _mm256_loadu_si256((const __m256i *)(p))
#ifdef EDITH_WIDE
static inline __m256i e_get4(const uint64_t * t, unsigned a, unsigned b, unsigned c, unsigned d) {
    __m256i v = E256(t+a); v = _mm256_blend_epi32(v, E256(t+b-1), 0x0c); v = _mm256_blend_epi32(v, E256(t+c-2), 0x30); return _mm256_blend_epi32(v, E256(t+d-3), 0xc0);
}
#else
static inline __m256i e_get4(const uint64_t * t, unsigned a, unsigned b, unsigned c, unsigned d) {
    const __m128i l = _mm_blend_epi32(E128(t+a), E128(t+b-1), 0x0c), h = _mm_blend_epi32(E128(t+c), E128(t+d-1), 0x0c);
    return _mm256_inserti128_si256(_mm256_castsi128_si256(l), h, 1);
}
#endif
static inline __m128i e_get4s(const uint32_t * t, const uint16_t * i) {
    __m128i v = E128(t+i[0]); v = _mm_blend_epi32(v, E128(t+i[1]-1), 2); v = _mm_blend_epi32(v, E128(t+i[2]-2), 4); return _mm_blend_epi32(v, E128(t+i[3]-3), 8);
}
// one sign bit per number, taken from the lowest byte of each 64-bit part of A; result is negative or positive, never 0
#define E_X8  _mm256_set1_epi64x((long long)0x8040201008040201ull)   /* 8 stored signs */
#define E_X7  _mm256_set1_epi64x((long long)0x7f40201008040201ull)   /* 7 stored signs, the 8th makes the count even */
#define E_X7H _mm256_set1_epi64x((long long)0xfe80402010080402ull)   /* the same, one bit higher */
#define ESIGN(y,X,A) _mm256_sign_epi8(y, _mm256_gf2p8affine_epi64_epi8(X, A, 1))
#define EPICK(k) _mm256_set1_epi16((short)(((2*(k)+1)<<8)|(2*(k))))
#define EDP(sum,sc,v) _mm256_dpwssd_avx_epi32(sum, sc, v)

static inline float e_dot_iq2_xxs(int nb, const block_iq2_xxs * x, const block_q8_K * y) {
    static const uint8_t at[8] = {0,1,4,5,2,3,6,7};
    const __m256i sh = _mm256_set_epi64x(53,46,39,32), X = E_X7, one = _mm256_set1_epi32(1); const uint64_t * T = e_xxs+4;
    __m256 acc = _mm256_setzero_ps(); uint32_t sc[8] __attribute__((aligned(32)));
    for (int i = 0; i < nb; ++i) {
        EFETCH(x+i)
        const float d = GGML_CPU_FP16_TO_FP32(x[i].d) * y[i].d; const uint8_t * p = (const uint8_t *) x[i].qs; const int8_t * q8 = y[i].qs;
        __m256i w = _mm256_castps_si256(_mm256_shuffle_ps(_mm256_castsi256_ps(E256(p)), _mm256_castsi256_ps(E256(p+32)), 0xdd));
        w = _mm256_or_si256(_mm256_srli_epi32(w, 27), one); _mm256_store_si256((__m256i *) sc, _mm256_or_si256(w, _mm256_slli_epi32(w, 16)));
        __m256i sum = _mm256_setzero_si256();
        for (int g = 0; g < 8; ++g, p += 8, q8 += 32) {
            const __m256i A = _mm256_srlv_epi64(_mm256_set1_epi64x(*(const long long *) p), sh);
            sum = EDP(sum, _mm256_maddubs_epi16(e_get4(T, p[0], p[1], p[2], p[3]), ESIGN(E256(q8), X, A)), _mm256_set1_epi32(sc[at[g]]));
        }
        acc = _mm256_fmadd_ps(_mm256_set1_ps(d), _mm256_cvtepi32_ps(sum), acc);
    }
    return 0.125f * hsum_float_8(acc);
}
// 8 bytes with two scales each -> low half: scale of numbers 0-15, high half: of 16-31, for each group of 32
static inline __m256i e_scales8(const uint8_t * s) {
    const __m128i m4 = _mm_set1_epi8(15), v = _mm_loadl_epi64((const __m128i *) s);
    const __m128i n = _mm_unpacklo_epi64(_mm_and_si128(v, m4), _mm_and_si128(_mm_srli_epi16(v, 4), m4));
    return _mm256_cvtepu8_epi16(_mm_or_si128(_mm_add_epi8(n, n), _mm_set1_epi8(1)));
}
static inline float e_dot_iq2_xs(int nb, const block_iq2_xs * x, const block_q8_K * y) {
    const __m256i X = E_X7H, m511 = _mm256_set1_epi16(511); const uint64_t * T = e_xs+4;
    __m256 acc = _mm256_setzero_ps(); uint16_t ix[32] __attribute__((aligned(32)));
    for (int i = 0; i < nb; ++i) {
        EFETCH(x+i)
        const float d = GGML_CPU_FP16_TO_FP32(x[i].d) * y[i].d; const uint16_t * p = x[i].qs; const int8_t * q8 = y[i].qs;
        const __m256i sc = e_scales8(x[i].scales);
        _mm256_store_si256((__m256i *) ix, _mm256_and_si256(E256(p), m511)); _mm256_store_si256((__m256i *)(ix+16), _mm256_and_si256(E256(p+16), m511));
        __m256i sum = _mm256_setzero_si256();
#define G(k) { const __m256i A = _mm256_cvtepu16_epi64(_mm_loadl_epi64((const __m128i *)((const uint8_t *)(p+4*k)+1))); \
            sum = EDP(sum, _mm256_maddubs_epi16(e_get4(T, ix[4*k], ix[4*k+1], ix[4*k+2], ix[4*k+3]), ESIGN(E256(q8+32*k), X, A)), _mm256_shuffle_epi8(sc, EPICK(k))); }
        G(0) G(1) G(2) G(3) G(4) G(5) G(6) G(7)
#undef G
        acc = _mm256_fmadd_ps(_mm256_set1_ps(d), _mm256_cvtepi32_ps(sum), acc);
    }
    return 0.125f * hsum_float_8(acc);
}
static inline float e_dot_iq2_s(int nb, const block_iq2_s * x, const block_q8_K * y) {
    const __m256i X = E_X8, m3 = _mm256_set1_epi16(0x300), mul = _mm256_set1_epi64x(0x0004001000400100ll); const uint64_t * T = e_s2+4;
    const __m256i sp = _mm256_setr_epi8(0,-1,0,-1,0,-1,0,-1,1,-1,1,-1,1,-1,1,-1,2,-1,2,-1,2,-1,2,-1,3,-1,3,-1,3,-1,3,-1);
    __m256 acc = _mm256_setzero_ps(); uint16_t ix[32] __attribute__((aligned(32)));
    for (int i = 0; i < nb; ++i) {
        EFETCH(x+i)
        const float d = GGML_CPU_FP16_TO_FP32(x[i].d) * y[i].d; const uint8_t * p = x[i].qs, * sg = x[i].qs + 32; const int8_t * q8 = y[i].qs;
        const __m256i sc = e_scales8(x[i].scales);
        for (int h = 0; h < 2; ++h) {
            const __m256i hi = _mm256_and_si256(_mm256_mullo_epi16(_mm256_shuffle_epi8(_mm256_set1_epi32(*(const int *)(x[i].qh+4*h)), sp), mul), m3);
            _mm256_store_si256((__m256i *)(ix+16*h), _mm256_or_si256(_mm256_cvtepu8_epi16(E128(p+16*h)), hi));
        }
        __m256i sum = _mm256_setzero_si256();
#define G(k) { const __m256i A = _mm256_cvtepu8_epi64(_mm_cvtsi32_si128(*(const int *)(sg+4*k))); \
            sum = EDP(sum, _mm256_maddubs_epi16(e_get4(T, ix[4*k], ix[4*k+1], ix[4*k+2], ix[4*k+3]), ESIGN(E256(q8+32*k), X, A)), _mm256_shuffle_epi8(sc, EPICK(k))); }
        G(0) G(1) G(2) G(3) G(4) G(5) G(6) G(7)
#undef G
        acc = _mm256_fmadd_ps(_mm256_set1_ps(d), _mm256_cvtepi32_ps(sum), acc);
    }
    return 0.125f * hsum_float_8(acc);
}
static inline float e_dot_iq3_s(int nb, const block_iq3_s * x, const block_q8_K * y) {
    const __m256i X = E_X8, m1 = _mm256_set1_epi16(256), mul = _mm256_setr_epi16(256,128,64,32,16,8,4,2,256,128,64,32,16,8,4,2); const uint32_t * T = e_s3+8;
    const __m256i sp = _mm256_setr_epi8(0,-1,0,-1,0,-1,0,-1,0,-1,0,-1,0,-1,0,-1,1,-1,1,-1,1,-1,1,-1,1,-1,1,-1,1,-1,1,-1);
    __m256 acc = _mm256_setzero_ps(); uint16_t ix[64] __attribute__((aligned(32))); uint32_t sc[8] __attribute__((aligned(32)));
    for (int i = 0; i < nb; ++i) {
        EFETCH(x+i)
        const float d = GGML_CPU_FP16_TO_FP32(x[i].d) * y[i].d; const uint8_t * sg = x[i].signs; const int8_t * q8 = y[i].qs;
        for (int h = 0; h < 4; ++h) {
            const __m256i hi = _mm256_and_si256(_mm256_mullo_epi16(_mm256_shuffle_epi8(_mm256_set1_epi16(*(const short *)(x[i].qh+2*h)), sp), mul), m1);
            _mm256_store_si256((__m256i *)(ix+16*h), _mm256_or_si256(_mm256_cvtepu8_epi16(E128(x[i].qs+16*h)), hi));
        }
        const __m128i v = _mm_cvtsi32_si128(*(const int *) x[i].scales), m4 = _mm_set1_epi8(15);
        __m256i w = _mm256_cvtepu8_epi32(_mm_unpacklo_epi8(_mm_and_si128(v, m4), _mm_and_si128(_mm_srli_epi16(v, 4), m4)));
        w = _mm256_or_si256(_mm256_add_epi32(w, w), _mm256_set1_epi32(1)); _mm256_store_si256((__m256i *) sc, _mm256_or_si256(w, _mm256_slli_epi32(w, 16)));
        __m256i sum = _mm256_setzero_si256();
        for (int k = 0; k < 8; ++k) {
            const __m256i A = _mm256_cvtepu8_epi64(_mm_cvtsi32_si128(*(const int *)(sg+4*k)));
            const __m256i g = _mm256_inserti128_si256(_mm256_castsi128_si256(e_get4s(T, ix+8*k)), e_get4s(T, ix+8*k+4), 1);
            sum = EDP(sum, _mm256_maddubs_epi16(g, ESIGN(E256(q8+32*k), X, A)), _mm256_set1_epi32(sc[k]));
        }
        acc = _mm256_fmadd_ps(_mm256_set1_ps(d), _mm256_cvtepi32_ps(sum), acc);
    }
    return hsum_float_8(acc);
}
static inline float e_dot_q6_K(int nb, const block_q6_K * x, const block_q8_K * y) {
    const __m256i m15 = _mm256_set1_epi8(15), m48 = _mm256_set1_epi8(48); const __m128i eo = _mm_setr_epi8(0,2,4,6,8,10,12,14,1,3,5,7,9,11,13,15);
    const long long NH = EMAT(4,5,6,7,-1,-1,-1,-1), H0 = EMAT(-1,-1,-1,-1,0,1,-1,-1), H1 = EMAT(-1,-1,-1,-1,2,3,-1,-1), H3 = EMAT(-1,-1,-1,-1,6,7,-1,-1);
    __m256 acc = _mm256_setzero_ps();
    for (int i = 0; i < nb; ++i) {
        EFETCH(x+i)
        const float d = y[i].d * GGML_CPU_FP16_TO_FP32(x[i].d); const int8_t * q8 = y[i].qs; const __m128i s8 = E128(x[i].scales);
        const __m256i sub = _mm256_slli_epi32(_mm256_madd_epi16(E256(y[i].bsums), _mm256_cvtepi8_epi16(s8)), 5), sc = _mm256_cvtepi8_epi16(_mm_shuffle_epi8(s8, eo));
        __m256i sum = _mm256_setzero_si256();
#define G(j) { const __m256i a = E256(x[i].ql+64*j), b = E256(x[i].ql+64*j+32), h = E256(x[i].qh+32*j); \
            sum = EDP(sum, _mm256_maddubs_epi16(_mm256_or_si256(_mm256_and_si256(a, m15), EAFF(h, H0)), E256(q8+128*j   )), _mm256_shuffle_epi8(sc, EPICK(4*j+0))); \
            sum = EDP(sum, _mm256_maddubs_epi16(_mm256_or_si256(_mm256_and_si256(b, m15), EAFF(h, H1)), E256(q8+128*j+32)), _mm256_shuffle_epi8(sc, EPICK(4*j+1))); \
            sum = EDP(sum, _mm256_maddubs_epi16(_mm256_or_si256(EAFF(a, NH), _mm256_and_si256(h, m48)), E256(q8+128*j+64)), _mm256_shuffle_epi8(sc, EPICK(4*j+2))); \
            sum = EDP(sum, _mm256_maddubs_epi16(_mm256_or_si256(EAFF(b, NH), EAFF(h, H3)), E256(q8+128*j+96)), _mm256_shuffle_epi8(sc, EPICK(4*j+3))); }
        G(0) G(1)
#undef G
        acc = _mm256_fmadd_ps(_mm256_set1_ps(d), _mm256_cvtepi32_ps(_mm256_sub_epi32(sum, sub)), acc);
    }
    return hsum_float_8(acc);
}
// ---- Several words at once: unpack each row of weights one time, then use it for 1 to 4 words.
// The whole-number and decimal steps are the same as for one word, so every word gets the very same result.
#define EAI static inline __attribute__((always_inline))
#define EJ for (int j = 0; j < n; ++j)
#define EBEGIN __m256 acc[4]; EJ acc[j] = _mm256_setzero_ps(); for (int i = 0; i < nb; ++i) { EFETCH(x+i) const float xd = GGML_CPU_FP16_TO_FP32(x[i].d); __m256i sum[4]; EJ sum[j] = _mm256_setzero_si256();
#define EUSE(w,off,sc) { const __m256i w_ = (w), s_ = (sc); EJ sum[j] = EDP(sum[j], _mm256_maddubs_epi16(w_, E256(y[j][i].qs+(off))), s_); }
#define ESUSE(w,A,X,off,sc) { const __m256i w_ = (w), s_ = (sc), g_ = _mm256_gf2p8affine_epi64_epi8(X, A, 1); EJ sum[j] = EDP(sum[j], _mm256_maddubs_epi16(w_, _mm256_sign_epi8(E256(y[j][i].qs+(off)), g_)), s_); }
#define EADD(d) EJ acc[j] = _mm256_fmadd_ps(_mm256_set1_ps(d), _mm256_cvtepi32_ps(sum[j]), acc[j]); }

EAI void e_n_q6_K(const int n, int nb, const block_q6_K * x, const block_q8_K * const * y, float * s) {
    const __m256i m15 = _mm256_set1_epi8(15), m48 = _mm256_set1_epi8(48); const __m128i eo = _mm_setr_epi8(0,2,4,6,8,10,12,14,1,3,5,7,9,11,13,15);
    const long long NH = EMAT(4,5,6,7,-1,-1,-1,-1), H0 = EMAT(-1,-1,-1,-1,0,1,-1,-1), H1 = EMAT(-1,-1,-1,-1,2,3,-1,-1), H3 = EMAT(-1,-1,-1,-1,6,7,-1,-1);
    EBEGIN
        const __m128i s8 = E128(x[i].scales); const __m256i s16 = _mm256_cvtepi8_epi16(s8), sc = _mm256_cvtepi8_epi16(_mm_shuffle_epi8(s8, eo));
#define G(k) { const __m256i a = E256(x[i].ql+64*k), b = E256(x[i].ql+64*k+32), h = E256(x[i].qh+32*k); \
            EUSE(_mm256_or_si256(_mm256_and_si256(a, m15), EAFF(h, H0)), 128*k   , _mm256_shuffle_epi8(sc, EPICK(4*k+0))) \
            EUSE(_mm256_or_si256(_mm256_and_si256(b, m15), EAFF(h, H1)), 128*k+32, _mm256_shuffle_epi8(sc, EPICK(4*k+1))) \
            EUSE(_mm256_or_si256(EAFF(a, NH), _mm256_and_si256(h, m48)), 128*k+64, _mm256_shuffle_epi8(sc, EPICK(4*k+2))) \
            EUSE(_mm256_or_si256(EAFF(b, NH), EAFF(h, H3)), 128*k+96, _mm256_shuffle_epi8(sc, EPICK(4*k+3))) }
        G(0) G(1)
#undef G
        EJ sum[j] = _mm256_sub_epi32(sum[j], _mm256_slli_epi32(_mm256_madd_epi16(E256(y[j][i].bsums), s16), 5));
    EADD(y[j][i].d * xd)
    EJ s[j] = hsum_float_8(acc[j]);
}
EAI void e_n_q5_K(const int n, int nb, const block_q5_K * x, const block_q8_K * const * y, float * s) {
    const __m256i m15 = _mm256_set1_epi8(15), m16 = _mm256_set1_epi8(16); const long long NH = EMAT(4,5,6,7,-1,-1,-1,-1);
    const __m128i zero = _mm_setzero_si128(); float extra[4]; EJ extra[j] = 0.f;
    EBEGIN
        uint32_t t[4]; memcpy(t, x[i].scales, 12); t[3] = ((t[2] >> 4) & 0x0f0f0f0f) | (((t[1] >> 6) & 0x03030303) << 4);
        const uint32_t aux = t[1] & 0x3f3f3f3f; t[1] = (t[2] & 0x0f0f0f0f) | (((t[0] >> 6) & 0x03030303) << 4); t[2] = aux; t[0] &= 0x3f3f3f3f;
        const __m256i ms = _mm256_cvtepu8_epi16(_mm_loadu_si128((const __m128i *) t)); const __m128i mins = _mm256_extracti128_si256(ms, 1);
        const __m256i sc = _mm256_permute4x64_epi64(ms, 0x44), h = E256(x[i].qh); const float xm = GGML_CPU_FP16_TO_FP32(x[i].dmin);
        EJ { const __m256i b = E256(y[j][i].bsums); const __m128i q = _mm_madd_epi16(mins, _mm_hadd_epi16(_mm256_extracti128_si256(b, 0), _mm256_extracti128_si256(b, 1)));
             const float dmin = -y[j][i].d * xm; extra[j] += dmin * _mm_extract_epi32(_mm_hadd_epi32(_mm_hadd_epi32(q, zero), zero), 0); }
        // bit b of the high part becomes 16
#define EH(b) _mm256_and_si256((b) <= 4 ? _mm256_slli_epi16(h, (b) <= 4 ? 4-(b) : 0) : _mm256_srli_epi16(h, (b) > 4 ? (b)-4 : 0), m16)
#define G(k) { const __m256i a = E256(x[i].qs+32*k); \
            EUSE(_mm256_or_si256(_mm256_and_si256(a, m15), EH(2*k  )), 64*k   , _mm256_shuffle_epi8(sc, EPICK(2*k))) \
            EUSE(_mm256_or_si256(EAFF(a, NH)             , EH(2*k+1)), 64*k+32, _mm256_shuffle_epi8(sc, EPICK(2*k+1))) }
        G(0) G(1) G(2) G(3)
#undef G
#undef EH
    EADD(y[j][i].d * xd)
    EJ s[j] = hsum_float_8(acc[j]) + extra[j];
}
EAI void e_n_iq2_xxs(const int n, int nb, const block_iq2_xxs * x, const block_q8_K * const * y, float * s) {
    static const uint8_t at[8] = {0,1,4,5,2,3,6,7}; uint32_t sc[8] __attribute__((aligned(32)));
    const __m256i sh = _mm256_set_epi64x(53,46,39,32), X = E_X7, one = _mm256_set1_epi32(1); const uint64_t * T = e_xxs+4;
    EBEGIN
        const uint8_t * p = (const uint8_t *) x[i].qs;
        __m256i w = _mm256_castps_si256(_mm256_shuffle_ps(_mm256_castsi256_ps(E256(p)), _mm256_castsi256_ps(E256(p+32)), 0xdd));
        w = _mm256_or_si256(_mm256_srli_epi32(w, 27), one); _mm256_store_si256((__m256i *) sc, _mm256_or_si256(w, _mm256_slli_epi32(w, 16)));
        for (int g = 0; g < 8; ++g, p += 8) {
            ESUSE(e_get4(T, p[0], p[1], p[2], p[3]), _mm256_srlv_epi64(_mm256_set1_epi64x(*(const long long *) p), sh), X, 32*g, _mm256_set1_epi32(sc[at[g]]))
        }
    EADD(xd * y[j][i].d)
    EJ s[j] = 0.125f * hsum_float_8(acc[j]);
}
EAI void e_n_iq2_xs(const int n, int nb, const block_iq2_xs * x, const block_q8_K * const * y, float * s) {
    const __m256i X = E_X7H, m511 = _mm256_set1_epi16(511); const uint64_t * T = e_xs+4; uint16_t ix[32] __attribute__((aligned(32)));
    EBEGIN
        const uint16_t * p = x[i].qs; const __m256i sc = e_scales8(x[i].scales);
        _mm256_store_si256((__m256i *) ix, _mm256_and_si256(E256(p), m511)); _mm256_store_si256((__m256i *)(ix+16), _mm256_and_si256(E256(p+16), m511));
#define G(k) ESUSE(e_get4(T, ix[4*k], ix[4*k+1], ix[4*k+2], ix[4*k+3]), _mm256_cvtepu16_epi64(_mm_loadl_epi64((const __m128i *)((const uint8_t *)(p+4*k)+1))), X, 32*k, _mm256_shuffle_epi8(sc, EPICK(k)))
        G(0) G(1) G(2) G(3) G(4) G(5) G(6) G(7)
#undef G
    EADD(xd * y[j][i].d)
    EJ s[j] = 0.125f * hsum_float_8(acc[j]);
}
EAI void e_n_iq2_s(const int n, int nb, const block_iq2_s * x, const block_q8_K * const * y, float * s) {
    const __m256i X = E_X8, m3 = _mm256_set1_epi16(0x300), mul = _mm256_set1_epi64x(0x0004001000400100ll); const uint64_t * T = e_s2+4; uint16_t ix[32] __attribute__((aligned(32)));
    const __m256i sp = _mm256_setr_epi8(0,-1,0,-1,0,-1,0,-1,1,-1,1,-1,1,-1,1,-1,2,-1,2,-1,2,-1,2,-1,3,-1,3,-1,3,-1,3,-1);
    EBEGIN
        const uint8_t * p = x[i].qs, * sg = x[i].qs + 32; const __m256i sc = e_scales8(x[i].scales);
        for (int h = 0; h < 2; ++h) {
            const __m256i hi = _mm256_and_si256(_mm256_mullo_epi16(_mm256_shuffle_epi8(_mm256_set1_epi32(*(const int *)(x[i].qh+4*h)), sp), mul), m3);
            _mm256_store_si256((__m256i *)(ix+16*h), _mm256_or_si256(_mm256_cvtepu8_epi16(E128(p+16*h)), hi));
        }
#define G(k) ESUSE(e_get4(T, ix[4*k], ix[4*k+1], ix[4*k+2], ix[4*k+3]), _mm256_cvtepu8_epi64(_mm_cvtsi32_si128(*(const int *)(sg+4*k))), X, 32*k, _mm256_shuffle_epi8(sc, EPICK(k)))
        G(0) G(1) G(2) G(3) G(4) G(5) G(6) G(7)
#undef G
    EADD(xd * y[j][i].d)
    EJ s[j] = 0.125f * hsum_float_8(acc[j]);
}
EAI void e_n_iq3_s(const int n, int nb, const block_iq3_s * x, const block_q8_K * const * y, float * s) {
    const __m256i X = E_X8, m1 = _mm256_set1_epi16(256), mul = _mm256_setr_epi16(256,128,64,32,16,8,4,2,256,128,64,32,16,8,4,2); const uint32_t * T = e_s3+8;
    const __m256i sp = _mm256_setr_epi8(0,-1,0,-1,0,-1,0,-1,0,-1,0,-1,0,-1,0,-1,1,-1,1,-1,1,-1,1,-1,1,-1,1,-1,1,-1,1,-1);
    uint16_t ix[64] __attribute__((aligned(32))); uint32_t sc[8] __attribute__((aligned(32)));
    EBEGIN
        const uint8_t * sg = x[i].signs;
        for (int h = 0; h < 4; ++h) {
            const __m256i hi = _mm256_and_si256(_mm256_mullo_epi16(_mm256_shuffle_epi8(_mm256_set1_epi16(*(const short *)(x[i].qh+2*h)), sp), mul), m1);
            _mm256_store_si256((__m256i *)(ix+16*h), _mm256_or_si256(_mm256_cvtepu8_epi16(E128(x[i].qs+16*h)), hi));
        }
        const __m128i v = _mm_cvtsi32_si128(*(const int *) x[i].scales), m4 = _mm_set1_epi8(15);
        __m256i w = _mm256_cvtepu8_epi32(_mm_unpacklo_epi8(_mm_and_si128(v, m4), _mm_and_si128(_mm_srli_epi16(v, 4), m4)));
        w = _mm256_or_si256(_mm256_add_epi32(w, w), _mm256_set1_epi32(1)); _mm256_store_si256((__m256i *) sc, _mm256_or_si256(w, _mm256_slli_epi32(w, 16)));
        for (int k = 0; k < 8; ++k) {
            ESUSE(_mm256_inserti128_si256(_mm256_castsi128_si256(e_get4s(T, ix+8*k)), e_get4s(T, ix+8*k+4), 1), _mm256_cvtepu8_epi64(_mm_cvtsi32_si128(*(const int *)(sg+4*k))), X, 32*k, _mm256_set1_epi32(sc[k]))
        }
    EADD(xd * y[j][i].d)
    EJ s[j] = hsum_float_8(acc[j]);
}
EAI void e_n_q8_0(const int n, int nb, const block_q8_0 * x, const block_q8_0 * const * y, float * s) {
    __m256 acc[4]; EJ acc[j] = _mm256_setzero_ps();
    for (int i = 0; i < nb; ++i) {
        EFETCH(x+i)
        const float xd = GGML_CPU_FP16_TO_FP32(x[i].d); const __m256i a = E256(x[i].qs), ab = _mm256_sign_epi8(a, a);
        EJ acc[j] = _mm256_fmadd_ps(_mm256_set1_ps(xd * GGML_CPU_FP16_TO_FP32(y[j][i].d)), _mm256_cvtepi32_ps(_mm256_dpbusd_avx_epi32(_mm256_setzero_si256(), ab, _mm256_sign_epi8(E256(y[j][i].qs), a))), acc[j]);
    }
    EJ s[j] = hsum_float_8(acc[j]);
}
#define EWORDS(k,B,Y,W) static void e_w_##k(int n, int len, const void * x, const void * const * y, float * s) { const int nb = len / W; \
    while (n > 0) { const int m = n == 5 ? 3 : n > 4 ? 4 : n; const Y * const * v = (const Y * const *) y; \
        switch (m) { case 1: e_n_##k(1, nb, (const B *) x, v, s); break; case 2: e_n_##k(2, nb, (const B *) x, v, s); break; case 3: e_n_##k(3, nb, (const B *) x, v, s); break; default: e_n_##k(4, nb, (const B *) x, v, s); } \
        n -= m; y += m; s += m; } }
EWORDS(q6_K, block_q6_K, block_q8_K, 256) EWORDS(q5_K, block_q5_K, block_q8_K, 256) EWORDS(q8_0, block_q8_0, block_q8_0, 32)
EWORDS(iq2_xxs, block_iq2_xxs, block_q8_K, 256) EWORDS(iq2_xs, block_iq2_xs, block_q8_K, 256) EWORDS(iq2_s, block_iq2_s, block_q8_K, 256) EWORDS(iq3_s, block_iq3_s, block_q8_K, 256)
#endif
#include "edith-words.h"
edith_words_t edith_words(enum ggml_type t) {
#ifdef EDITH_KERNELS
    switch (t) {
        case GGML_TYPE_Q6_K: return e_w_q6_K; case GGML_TYPE_Q5_K: return e_w_q5_K; case GGML_TYPE_Q8_0: return e_w_q8_0;
        case GGML_TYPE_IQ2_XXS: return e_w_iq2_xxs; case GGML_TYPE_IQ2_XS: return e_w_iq2_xs; case GGML_TYPE_IQ2_S: return e_w_iq2_s; case GGML_TYPE_IQ3_S: return e_w_iq3_s;
        default: break;
    }
#endif
    return 0;
}

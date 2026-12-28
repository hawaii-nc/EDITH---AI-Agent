// Edith: one row of weights times several words. y: one packed word each, s: one result each. Empty for kinds without such a routine.
#pragma once
#include "ggml.h"
#ifdef __cplusplus
extern "C" {
#endif
typedef void (*edith_words_t)(int n_words, int len, const void * x, const void * const * y, float * s);
edith_words_t edith_words(enum ggml_type t);
#ifdef __cplusplus
}
#endif

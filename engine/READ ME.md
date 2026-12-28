# Edith's faster engine file

Optional, and not included: the finished `edith-engine.dll` has to be built. Without it Edith works the same, only slower on some processors.

## Does it fit this computer?

Only if Ollama is exactly 0.40.26 and uses `ggml-cpu-alderlake.dll` here, which it picks on processors with AVX2 and AVX-VNNI but no AVX-512. The file also needs GFNI. `..\speed.ps1 -Engine new` checks the first two before it changes anything. If the whole model fits on a graphics card, it makes no difference.

## Build it

1. Download the llama.cpp source, version b13665: https://github.com/ggml-org/llama.cpp/archive/refs/tags/b13665.zip
2. Download the compiler, llvm-mingw 20261215: https://github.com/mstorsjo/llvm-mingw/releases/download/20261215/llvm-mingw-20261215-ucrt-x86_64.zip (191 MB, SHA-256 `3a8a99a53ba23f48e8f9c41214e3170a97aeb1b0b7d9dd2eb4e2c514669a2797`)
3. Unpack both. Do not put the source in a folder with "original" in its name, because `make.ps1` then builds without the faster math.
4. Copy the files from `changed` over the source: `edith-words.h`, `ggml-cpu.c`, `ops.cpp` and `ops.h` into `ggml\src\ggml-cpu`; `edith-kernels.h` and `quants.c` into `ggml\src\ggml-cpu\arch\x86`.
5. In this folder: `.\make.ps1 <source folder> "$PWD\edith-engine.dll" -Llvm <llvm-mingw folder>`
6. Put it in with `..\speed.ps1 -Engine new`, and take it out with `..\speed.ps1 -Engine original`.

These steps were tried on the first laptop up to step 5: it builds. The notes below are from that laptop.

## What it is

`edith-engine.dll` does the same job as `ggml-cpu-alderlake.dll` in Ollama 0.40.26, only faster. It gives the same answers as the original does one word at a time.
It is built from llama.cpp b13665 (the version inside Ollama 0.40.26). After an Ollama update it must be built again from the matching version. It only runs on processors like that laptop's (Intel Core Ultra 7 165U).

What was changed (`changed` against the original files of b13665):
- `edith-kernels.h`, `quants.c`: leaner math for IQ2_XXS, IQ2_XS, IQ2_S, IQ3_S and Q6_K, and expert data is fetched earlier
- `ggml-cpu.c`: free cores take the next share of the work (big shares first), one core does strings of tiny steps, layer memories are updated in place
- `ops.cpp`, `ops.h`: the layer memory is worked through once instead of four times

How it was built: llvm-mingw 20261215 (clang 23.1.8) with `make.ps1`.
Tests, none of which start Edith (python with numpy): `real.py gg.py 20 all <dll>` times a copy of one written word, `same.py gg.py 1 all <dll>` checks the answers.

Put it in: `swap.ps1 new`. Put Ollama's own file back: `swap.ps1 original`. Both restart Ollama.
Real Edith on 2026-12-25: about 8.8 before, 10.2 words a second after, same text.

## Second version (2026-12-25): several words at once, and guessing

- `edith-kernels.h`, `edith-words.h`, `ggml-cpu.c`: 2 to 24 words share one unpacking of each table row
- `ops.cpp`: attention goes over up to 24 new words and 8 older words together
- `pieces\apply.py` puts these changes onto the first version; the first version is not included

Guessing: `guessing.ps1 on` or `guessing.ps1 off` (restarts Ollama). It writes `%APPDATA%\llama\config.ini`, so run it in an ordinary terminal.
When the last 12 words were already in the text, she guesses the next 3 to 6 and checks them all in one go. Wrong guesses are thrown away.
Keep it at 6: from 8 words at once, tables in IQ1_S, IQ1_M and IQ3_XXS use the stock math, which rounds differently, and with 8 guesses a text came out different.

Real Edith through Ollama, same text (`tests\real-edith.py`): changing a file 11.98 -> 15.52 words/s, new code 11.70 -> 12.02 (one run each).
Not used: the DFlash helper file. It only helped where text repeats and made one new-code question about 17% slower.
Tests: `attn.py`, `oneword.py`, `same.py` (math), `try.ps1` (private server, speed and text).

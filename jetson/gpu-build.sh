#!/bin/bash
# Builds Edith's engine for the Jetson's graphics chip, in ~/edith/build. No administrator rights; can be run again to carry on.
cd "$HOME/edith" || exit 1
exec > build.log 2>&1 < /dev/null; echo $$ > build.pid; rm -f build.done
export PATH="$HOME/edith/cmake/bin:/usr/local/cuda-11.4/bin:$PATH" CC=gcc-10 CXX=g++-10 CPLUS_INCLUDE_PATH="$HOME/edith/include"; date
if [ -f server.pid ] && kill "$(cat server.pid)" 2>/dev/null; then echo "Edith was closed to make room for the build."; sleep 3; fi
cmake -S llama.cpp -B build -DCMAKE_BUILD_TYPE=Release -DGGML_CUDA=ON -DCMAKE_CUDA_COMPILER=/usr/local/cuda-11.4/bin/nvcc -DCMAKE_CUDA_HOST_COMPILER=/usr/bin/g++-10 \
  -DCMAKE_CUDA_ARCHITECTURES=72 -DGGML_CUDA_NO_VMM=ON -DGGML_CUDA_NO_PEER_COPY=ON -DGGML_NATIVE=ON -DLLAMA_BUILD_TESTS=OFF -DLLAMA_BUILD_EXAMPLES=OFF -DLLAMA_OPENSSL=OFF -DLLAMA_BUILD_UI=OFF -DLLAMA_USE_PREBUILT_UI=OFF \
  || { echo "FAILED: configure"; echo failed > build.done; exit 1; }
nice -n 5 cmake --build build --config Release -j "$(nproc)" --target llama-server -- -k || { echo "FAILED: build"; echo failed > build.done; exit 1; }
date; ls -l build/bin/llama-server; echo BUILT; echo ok > build.done

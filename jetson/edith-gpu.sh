#!/bin/bash
# Starts Edith on the Jetson's graphics chip. Only programs on the Jetson itself can reach her (127.0.0.1:8099).
#   CPU_LAYERS=n  keeps the experts of the first n layers on the regular processor, which needs less memory on the chip (default 0); those are read from disk when needed
#   CTX=n         how much chat she can hold at once (default 8192)
#   HELPER=0      leaves out the small helper that guesses up to 3 words ahead; Edith checks every guess herself
# The slower version for the regular processor is edith-start.sh.
cd "$HOME/edith" || exit 1
card="${EDITH_CARD:?Set EDITH_CARD to the full path of edith-00001-of-00002.gguf, for example on the micro SD card}"; low=450 # only read while starting; the lookup table she needs for every word is on the faster internal storage
free_mb() { awk '/MemAvailable/ {print int($2 / 1024)}' /proc/meminfo; }
if [ ! -r "$card" ]; then echo "The micro SD card with Edith's startup part is not there. Log in on the Jetson's desktop so it gets mounted."; exit 1; fi
if [ ! -x build/bin/llama-server ]; then echo "The engine for the graphics chip is not built yet."; exit 1; fi
[ -f model/edith-00002-of-00002.gguf ] || { echo "Edith's lookup table is missing from the internal storage."; exit 1; }
[ -e model/edith-00001-of-00002.gguf ] || ln -sfn "$card" model/edith-00001-of-00002.gguf
if [ -f server.pid ] && kill -0 "$(cat server.pid)" 2>/dev/null; then echo "Edith is already running."; exit 0; fi
export LD_LIBRARY_PATH="$HOME/edith/build/bin:/usr/local/cuda-11.4/lib"
# The chip hands memory back a few seconds after a program closes, so wait until it stops rising.
was=0; calm=0; for _ in $(seq 1 20); do now=$(free_mb); if [ $((now - was)) -lt 40 ]; then calm=$((calm + 1)); else calm=0; fi; [ $calm -ge 3 ] && break; was=$now; sleep 1; done
python3 makeroom.py; echo "Memory free before: $(free_mb) MB"
helper=(); if [ "${HELPER:-1}" = 1 ] && [ -r model/edith-helper.gguf ]; then helper=(-md model/edith-helper.gguf --spec-type draft-dflash2 --spec-draft-n-max 3 --spec-draft-p-min 0.4 --spec-draft-n-ubatch 32 --spec-draft-ngl 999); fi
export MALLOC_ARENA_MAX=2 MALLOC_MMAP_THRESHOLD_=131072 MALLOC_TRIM_THRESHOLD_=131072 # hand unused memory back at once
export EDITH_NO_PREFETCH=1 # our own switch in llama-model.cpp: do not fill the memory with the file before the chip has its share
# keep the finished plans for 1 to 4 words (about 5% faster); the chip's own recordings of them would use up the memory, so those are off
echo 1 > plans-on.txt; export EDITH_PLANS="${EDITH_PLANS:-$PWD/plans-on.txt}" GGML_CUDA_DISABLE_GRAPHS=1
nohup build/bin/llama-server --model model/edith-00001-of-00002.gguf --host 127.0.0.1 --port 8099 --offline \
  -ngl 999 -ncmoe "${CPU_LAYERS:-0}" -fit off --load-mode mmap --lazy-mode on -c "${CTX:-8192}" -np 1 -t 6 -b 512 -ub 128 --cache-ram 0 --ctx-checkpoints 2 --jinja "${helper[@]}" "$@" > server.log 2>&1 < /dev/null &
pid=$!; echo $pid > server.pid
python3 keepawake.py "$card" $pid 5 > /dev/null 2>&1 < /dev/null & awake=$! # the card too, but only while she loads from it
trap 'kill $awake 2>/dev/null' EXIT
# Storage falls asleep between words and is slow to answer after that. This keeps it awake until she closes.
nohup setsid python3 keepawake.py model/edith-00002-of-00002.gguf $pid "${AWAKE:-10}" > /dev/null 2>&1 < /dev/null &
# The guard: closes Edith, and only Edith, if the Jetson is about to run out of memory.
nohup setsid bash -c "while kill -0 $pid 2>/dev/null; do m=\$(awk '/MemAvailable/ {print int(\$2 / 1024)}' /proc/meminfo); if [ \$m -lt $low ]; then echo \"GUARD: closed Edith, only \$m MB of memory was left\" >> server.log; kill -9 $pid; fi; sleep 0.3; done" > /dev/null 2>&1 < /dev/null &
for _ in $(seq 1 240); do
  kill -0 $pid 2>/dev/null || { echo "Edith stopped while starting:"; grep -E 'GUARD|error|failed|unable' server.log | tail -6; tail -3 server.log; exit 1; }
  python3 -c 'import urllib.request as u; u.urlopen("http://127.0.0.1:8099/health", timeout=2)' 2>/dev/null && { python3 warm.py "$card"; echo "Edith is ready after ${SECONDS} s. Memory free now: $(free_mb) MB"; exit 0; }
  sleep 1
done
echo "Edith was not ready after 4 minutes."; exit 1

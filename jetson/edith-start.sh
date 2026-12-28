#!/bin/bash
# Starts Edith on the Jetson. Only programs on the Jetson itself can reach her (127.0.0.1:8099).
# The startup part is on the micro SD card; the lookup table is on the faster internal storage and is read a little at a time.
cd "$HOME/edith" || exit 1
card="${EDITH_CARD:?Set EDITH_CARD to the full path of edith-00001-of-00002.gguf, for example on the micro SD card}"
if [ ! -r "$card" ]; then echo "The micro SD card with Edith's startup part is not there. Log in on the Jetson's desktop so it gets mounted."; exit 1; fi
[ -e model/edith-00001-of-00002.gguf ] || ln -sfn "$card" model/edith-00001-of-00002.gguf
if [ -f server.pid ] && kill -0 "$(cat server.pid)" 2>/dev/null; then echo "Edith is already running."; exit 0; fi
export LD_LIBRARY_PATH="$HOME/edith/engine/lib/ollama"
nohup nice -n 5 "$LD_LIBRARY_PATH/llama-server" --model model/edith-00001-of-00002.gguf --host 127.0.0.1 --port 8099 --no-webui --offline \
  -c "${CTX:-8192}" -np 1 -t "$(nproc)" -b 512 -ub 512 --cache-ram 0 --jinja "$@" > server.log 2>&1 < /dev/null &
echo $! > server.pid
for _ in $(seq 1 240); do
  kill -0 "$(cat server.pid)" 2>/dev/null || { echo "Edith stopped while starting:"; tail -5 server.log; exit 1; }
  python3 -c 'import urllib.request as u; u.urlopen("http://127.0.0.1:8099/health", timeout=2)' 2>/dev/null && { echo "Edith is ready after ${SECONDS} s."; exit 0; }
  sleep 1
done
echo "Edith was not ready after 4 minutes."; exit 1

#!/bin/bash
# Runs on the Jetson as administrator, once. Sets the clock and 8 cores, then installs what is needed to build for the graphics chip.
# Everything comes from Ubuntu's and NVIDIA's own package lists, through the laptop's internet (port 1081). Nothing is removed.
now=$1; want="cuda-nvcc-11-4 cuda-cudart-dev-11-4 libcublas-dev-11-4 g++-10"
stop() { echo; echo "STOPPED: $1"; exit 1; }
[ "$(id -u)" = 0 ] || stop "this needs administrator rights"
echo "$now" | grep -qE '^[0-9]{10}$' && date -s "@$now" > /dev/null && { hwclock -w 2>/dev/null; echo "Clock: $(date)"; }
nvpmodel -m 3 > /dev/null 2>&1 < /dev/null; echo "Processor cores: $(nproc --all) in all, $(cat /sys/devices/system/cpu/online) in use"
free=$(df --output=avail -m / | tail -1); [ "$free" -gt 4000 ] || stop "less than 4 GB free on the built-in storage"
net="-o Acquire::http::Proxy=socks5h://127.0.0.1:1081 -o Acquire::https::Proxy=socks5h://127.0.0.1:1081 -o Acquire::Retries=5 -o Acquire::http::Timeout=30"
echo; echo "Reading the package lists..."; apt-get $net -q update || stop "the package lists did not load"
plan=$(apt-get -s --no-install-recommends install $want 2>&1) || { echo "$plan" | tail -15; stop "the packages do not fit together"; }
echo "$plan" | grep -q '^Remv' && { echo "$plan" | grep '^Remv'; stop "this would remove something, so nothing was installed"; }
echo; echo "Installing $(echo "$plan" | grep -c '^Inst') packages..."
DEBIAN_FRONTEND=noninteractive apt-get $net -y --no-install-recommends install $want || stop "the install did not finish"
apt-get clean
echo; /usr/local/cuda-11.4/bin/nvcc --version | tail -2; g++-10 --version | head -1; df -h / | tail -1; echo "SETUP DONE"

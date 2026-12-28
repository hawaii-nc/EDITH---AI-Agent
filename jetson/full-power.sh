#!/bin/bash
# Runs on the Jetson as administrator. "on": full power mode, all speeds held at their highest. "off": back to the 30 W mode.
# Never restarts the Jetson. The mode stays after a restart; holding the speeds does not, so run "on" again then.
[ "$(id -u)" = 0 ] || { echo "STOPPED: this needs administrator rights"; exit 1; }
g=/sys/class/devfreq/17000000.gv11b; c=/sys/devices/system/cpu/cpu0/cpufreq; keep=/root/edith-clocks-before.conf
if [ "$1" = off ]; then
  [ -f $keep ] && jetson_clocks --restore $keep; nvpmodel -m 3 < /dev/null; want=0003
else
  [ -f $keep ] || jetson_clocks --store $keep; nvpmodel -m 0 < /dev/null; sleep 1; jetson_clocks; want=0000
fi
sleep 1; echo
echo "Mode: $(cat /var/lib/nvpmodel/status)"
echo "Processor: up to $(($(cat $c/scaling_max_freq) / 1000)) MHz on cores $(cat /sys/devices/system/cpu/online)"
echo "Graphics chip: $(($(cat $g/cur_freq) / 1000000)) MHz now, up to $(($(cat $g/max_freq) / 1000000)) MHz"
echo "Temperature: $(($(cat /sys/devices/virtual/thermal/thermal_zone0/temp) / 1000)) C"
grep -q "$want" /var/lib/nvpmodel/status && echo "POWER SET" || { echo "The mode did not change."; exit 1; }

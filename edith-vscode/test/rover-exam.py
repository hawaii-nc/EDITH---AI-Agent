# The harder engineering exam: several steps per question, and code that is really run. The right answers are worked out here, not typed in.
# Usage: python rover-exam.py [address]   http://127.0.0.1:11434 is the laptop (Ollama), http://127.0.0.1:8099 the Jetson.
import json, math, os, re, subprocess, sys, tempfile, time, urllib.request
BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:11434"
def ask(q, n):
    b = {"model": "edith", "messages": [{"role": "user", "content": q}], "max_tokens": n, "temperature": 0, "chat_template_kwargs": {"enable_thinking": False}, "reasoning_effort": "none"}
    d = json.load(urllib.request.urlopen(urllib.request.Request(BASE + "/v1/chat/completions", json.dumps(b).encode(), {"Content-Type": "application/json"}), timeout=170)); c = d["choices"][0]; return c["message"]["content"], c["finish_reason"], d["usage"]["completion_tokens"]
END = " Work briefly, no headings. Last line: ANSWER: followed by only the number(s) in the units asked."
g = 9.81; rad = math.radians
force = 50 * g * (math.sin(rad(30)) + 0.1 * math.cos(rad(30)))
E = [("battery sag", "A 6S pack (3.7 V and 3 milliohm per cell) feeds 60 A through 0.5 m of 10 AWG out and 0.5 m back (3.28 milliohm per metre). Voltage at the motor controller in V?", [22.2 - 60 * (0.018 + 0.00328)]),
 ("motor current", "A 50 kg six-wheel rover climbs a 30 degree slope at constant speed, rolling resistance coefficient 0.1, wheel radius 0.15 m, load shared equally. Each wheel has a 50:1 gearbox at 75 percent efficiency and a motor with 0.03 N m per A. Current per motor in A?", [force * 0.15 / 6 / (50 * 0.75) / 0.03]),
 ("arm torque", "A rover arm is held straight out horizontally. Link 1: 0.4 m, 1.2 kg. Link 2: 0.35 m, 0.8 kg. Both uniform. Payload 2 kg at the tip. Holding torque at the shoulder in N m?", [g * (1.2 * 0.2 + 0.8 * 0.575 + 2 * 0.75)]),
 ("CAN load", "Six motor controllers on a 1 Mbit/s CAN bus each send status at 200 Hz, and each is sent a command at 100 Hz. Count 130 bits per frame. Bus load in percent?", [6 * 300 * 130 / 1e6 * 100]),
 ("ADC filter", "A divider brings 25.2 V down to 3.0 V. The lower resistor is 10 kiloohm. A 100 nF capacitor sits across the lower resistor. Upper resistor in kiloohm, and the filter's cutoff frequency in Hz?", [74, 1 / (2 * math.pi * (74e3 * 10e3 / 84e3) * 100e-9)]),
 ("radio link", "2.4 GHz link over 1 km in free space: transmitter 27 dBm, antennas 5 dBi and 14 dBi, no other losses. Received power in dBm?", [27 + 19 - (20 * math.log10(1000) + 20 * math.log10(2.4e9) - 147.55)]),
 ("tube stress", "A square tube, 25 mm outside and 2 mm wall, spans 600 mm on simple supports with 300 N in the middle. Highest bending stress in MPa?", [45000 * 12.5 / ((25 ** 4 - 21 ** 4) / 12)]),
 ("regulator heat", "A linear regulator goes from 12 V to 5 V at 0.8 A in 45 C air. The junction may reach 125 C. Highest allowed junction-to-ambient thermal resistance in C/W?", [80 / 5.6]),
 ("steering", "Ackermann steering: wheelbase 1.0 m, track 0.8 m, turning radius 2.0 m to the middle of the rear axle. Steering angle of the inner and the outer front wheel in degrees?", [math.degrees(math.atan(1 / 1.6)), math.degrees(math.atan(1 / 2.4))])]
P = [("waypoint", "Write only a Python function waypoint(lat1, lon1, lat2, lon2) that returns (distance in metres, initial bearing in degrees from 0 up to 360) on a sphere of radius 6371000 m. Inputs in degrees. Code only.",
  "import math\nd,b=waypoint(38.4,-110.79,38.41,-110.79); assert abs(d-1111.95)<1 and min(b,360-b)<.01,(d,b)\nd,b=waypoint(0,0,0,-1); assert abs(d-111194.9)<5 and abs(b-270)<.01,(d,b)\nassert waypoint(1,1,1,1)[0]==0"),
 ("CAN decode", "Write only a Python function decode(data: bytes) -> dict for an 8-byte motor status frame, little-endian: bytes 0-1 signed speed in 0.1 rpm, bytes 2-3 unsigned voltage in 0.01 V, bytes 4-5 signed current in 0.01 A, byte 6 signed temperature in C, byte 7 fault bits. Keys: rpm, volts, amps, temp, faults (list of the bit numbers that are set, lowest first). Raise ValueError if the length is not 8. Code only.",
  "import struct\nr=decode(struct.pack('<hHhbB',-1234,2415,-350,-5,0b10000101)); assert abs(r['rpm']+123.4)<1e-9 and abs(r['volts']-24.15)<1e-9 and abs(r['amps']+3.5)<1e-9 and r['temp']==-5 and list(r['faults'])==[0,2,7], r\ntry: decode(b'123'); assert False\nexcept ValueError: pass"),
 ("find the bug", "This drive watchdog should give the last command, but (0, 0) once no command has come for more than timeout seconds, and also before the first one. A stale command must stay stopped until a new one comes. It has bugs. Write only the corrected class, same names. Code only.\n\nclass Watchdog:\n    def __init__(self, timeout=0.5):\n        self.timeout = timeout\n        self.last = 0\n        self.cmd = (0, 0)\n    def command(self, left, right, now):\n        self.cmd = (left, right)\n    def output(self, now):\n        if now - self.last > self.timeout:\n            self.last = now\n            return (0, 0)\n        return self.cmd",
  "w=Watchdog(.5); assert tuple(w.output(0))==(0,0)\nw.command(1,2,10.0); assert tuple(w.output(10.2))==(1,2); assert tuple(w.output(10.4))==(1,2)\nassert tuple(w.output(10.6))==(0,0); assert tuple(w.output(10.7))==(0,0); assert tuple(w.output(11))==(0,0)\nw.command(3,4,12.0); assert tuple(w.output(12.1))==(3,4)"),
 ("path planning", "Write only a Python function plan(grid, start, goal) that returns the shortest path as a list of (row, col) from start to goal, both included, moving in 4 directions, or None if there is none. grid is a list of lists, 1 is a rock, 0 is free. Code only.",
  "g=[[0,0,0,0],[1,1,1,0],[0,0,0,0],[0,1,1,1],[0,0,0,0]]\np=plan(g,(0,0),(4,3)); assert len(p)==14 and tuple(p[0])==(0,0) and tuple(p[-1])==(4,3), p\nassert all(abs(a[0]-b[0])+abs(a[1]-b[1])==1 and g[b[0]][b[1]]==0 for a,b in zip(p,p[1:]))\nassert plan([[0,1],[1,0]],(0,0),(1,1)) is None\nassert [tuple(x) for x in plan(g,(0,0),(0,0))]==[(0,0)]")]
right = 0; t0 = time.time(); written = 0
for name, q, want in E:
    a, fin, n = ask(q + END, 500); written += n; m = a.replace("−", "-").rsplit("ANSWER:", 1); got = [float(x) for x in re.findall(r"-?\d+(?:\.\d+)?", m[1].replace(",", " "))] if len(m) == 2 else []
    ok = len(got) >= len(want) and all(abs(x - w) <= 0.02 * abs(w) for x, w in zip(got, want)); right += ok
    print("%s  %s  right %s, she said %s%s" % ("ok   " if ok else "WRONG", name, [round(w, 2) for w in want], got, "" if fin == "stop" else " (cut off)"), flush=True)
for name, q, test in P:
    a, fin, n = ask(q, 800); written += n; m = re.search(r"```(?:python)?\n(.*?)```", a, re.S); code = m.group(1) if m else a
    with tempfile.TemporaryDirectory() as d:
        f = os.path.join(d, "t.py"); open(f, "w", encoding="utf8").write(code + "\n" + test + "\n")
        try: r = subprocess.run([sys.executable, "-I", f], capture_output=True, text=True, timeout=10, cwd=d); ok = r.returncode == 0; why = (r.stderr.strip().split("\n") or [""])[-1][:140]
        except subprocess.TimeoutExpired: ok = False; why = "never ended"
    right += ok; print("%s  code: %s %s" % ("ok   " if ok else "WRONG", name, why), flush=True)
s = time.time() - t0; print("%d of %d right in %.0f s, %d tokens written" % (right, len(E) + len(P), s, written))

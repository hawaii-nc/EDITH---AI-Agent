# Asks the private server fixed questions. ask.py <tokens> <questions, e.g. rover,edit> <name>[:key=value,...] ...
import sys, json, time, urllib.request, os
U = 'http://127.0.0.1:18431'; here = os.path.dirname(os.path.abspath(__file__))
CODE = '''#include <Arduino.h>
struct Motor { int pwm; int dir; int enc; float speed; };
Motor motors[6] = { {2,22,18,0}, {3,23,19,0}, {4,24,20,0}, {5,25,21,0}, {6,26,14,0}, {7,27,15,0} };
void setup() {
  Serial.begin(115200);
  for (int i = 0; i < 6; i++) { pinMode(motors[i].pwm, OUTPUT); pinMode(motors[i].dir, OUTPUT); }
}
void drive(int i, float s) {
  motors[i].speed = s;
  digitalWrite(motors[i].dir, s >= 0 ? HIGH : LOW);
  analogWrite(motors[i].pwm, (int)(fabs(s) * 255));
}
void loop() {
  if (Serial.available()) {
    float left = Serial.parseFloat(); float right = Serial.parseFloat();
    for (int i = 0; i < 3; i++) drive(i, left);
    for (int i = 3; i < 6; i++) drive(i, right);
  }
}'''
Q = {'rover': 'Write a Python function that computes the wheel speeds of a six-wheel skid-steer rover from forward speed and turn rate, with speed limits. Then explain it briefly.',
     'edit': 'Add an emergency stop on pin 40 and stop the motors when no command arrived for 500 ms. Give back the whole file.\n```cpp\n' + CODE + '\n```',
     'talk': 'Explain how to choose the gear ratio for the wheel motors of a 50 kg Mars rover that must climb a 30 degree slope. Show the numbers.',
     'node': 'Write a ROS 2 Python node that reads a GPS topic and a target waypoint and publishes velocity commands to drive the rover there.'}
def post(p, b): return json.load(urllib.request.urlopen(urllib.request.Request(U + p, json.dumps(b).encode(), {'Content-Type': 'application/json'}), timeout=540))
for _ in range(1200):
    try: urllib.request.urlopen(U + '/health', timeout=2); break
    except Exception: time.sleep(.25)
keep = here + r'\texts.json'; seen = json.load(open(keep, encoding='utf-8')) if os.path.exists(keep) else {}
REAL = os.environ.get('REAL')  # '1': Edith's own writing settings (some randomness, fixed seed)
for a in sys.argv[3:]:
    name, _, opt = a.partition(':'); o = dict(temperature=0.6, top_k=20, top_p=0.95, seed=int(REAL)) if REAL else {}
    o |= {k: json.loads(v) for k, v in (x.split('=') for x in opt.split(',') if x)}
    for q in sys.argv[2].split(','):
        r = post('/v1/chat/completions', dict(messages=[dict(role='user', content=Q[q])], max_tokens=int(sys.argv[1]), chat_template_kwargs={'enable_thinking': False}, **{'temperature': 0, 'seed': 1, **o}))
        t = r['timings']; x = r['choices'][0]['message']['content']; k = q + sys.argv[1] + ('real' + REAL if REAL else ''); first = seen.setdefault(k, x); same = 'same text' if x == first else f'text differs from letter {next((i for i, (c, d) in enumerate(zip(x, first)) if c != d), min(len(x), len(first)))} of {len(first)}'
        d = t.get('draft_n', 0) or 0; ac = t.get('draft_n_accepted', 0) or 0
        print(f"{name:22s} {q:6s} {t['predicted_per_second']:6.2f} words/s  ({t['predicted_n']} words, {t['predicted_ms'] / t['predicted_n']:.0f} ms each; read {t['prompt_n']} in {t['prompt_ms'] / 1000:.1f} s)  guesses {ac}/{d}  {same}", flush=True)
json.dump(seen, open(keep, 'w', encoding='utf-8'))

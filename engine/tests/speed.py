# Speed of the real Edith (through Ollama, her normal settings) on engineering tasks. Usage: speed.py <rounds> <words per answer>
import sys, json, os, urllib.request
here = os.path.dirname(os.path.abspath(__file__)); src = open(here + '/ask.py', encoding='utf-8').read()
ns = {}; exec(src[src.index("CODE = '''"):src.index('def post')], ns); Q = ns['Q']; N = int(sys.argv[2])
def ask(msgs, seed, n):
    b = dict(model='edith', stream=False, think=False, messages=msgs, options=dict(seed=seed, num_predict=n, num_thread=12, use_mmap=True))
    r = json.load(urllib.request.urlopen(urllib.request.Request('http://127.0.0.1:11434/api/chat', json.dumps(b).encode(), {'Content-Type': 'application/json'}), timeout=540))
    return r, r['eval_count'], r['eval_duration'] / 1e9
NAMES = dict(rover='new Python function', node='new ROS 2 node', talk='engineering explanation', edit='change a file', more='second change to it')
tot = {}
for k in range(int(sys.argv[1])):
    for q in ('rover', 'node', 'talk', 'edit', 'more'):
        if q == 'more': m = [dict(role='user', content=Q['edit']), dict(role='assistant', content=last), dict(role='user', content='Now also blink the LED on pin 13 while the emergency stop is active. Give back the whole file.')]
        else: m = [dict(role='user', content=Q[q])]
        r, n, s = ask(m, 11 + k, 450 if q == 'edit' else N)
        if q == 'edit': last = r['message']['content']
        a = tot.setdefault(q, [0, 0]); a[0] += n; a[1] += s
        print(f"round {k + 1}  {NAMES[q]:24s} {n / s:5.1f} words/s  ({n} words in {s:.0f} s, start {r['load_duration'] / 1e9:.1f} s, read {r['prompt_eval_count']} in {r['prompt_eval_duration'] / 1e9:.1f} s)", flush=True)
print('--- both rounds together'); 
for q, (n, s) in tot.items(): print(f"{NAMES[q]:24s} {n / s:5.1f} words/s")
print(f"{'everything':24s} {sum(a for a, _ in tot.values()) / sum(b for _, b in tot.values()):5.1f} words/s")
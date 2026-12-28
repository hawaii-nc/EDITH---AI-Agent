# Asks the real Edith (through Ollama) to change a file and to write a new one. Usage: real-edith.py <name>; compares the text with the first run
import sys, json, os, re, urllib.request
here = os.path.dirname(os.path.abspath(__file__)); src = open(here + '/ask.py', encoding='utf-8').read()
ns = {}; exec(src[src.index("CODE = '''"):src.index('def post')], ns); Q = ns['Q']
keep = here + '/real-edith.json'; seen = json.load(open(keep, encoding='utf-8')) if os.path.exists(keep) else {}
for q, n in (('edit', 250), ('node', 120)):
    b = dict(model='edith', stream=False, think=False, messages=[dict(role='user', content=Q[q])], options=dict(seed=3, num_predict=n, num_thread=12, use_mmap=True))
    r = json.load(urllib.request.urlopen(urllib.request.Request('http://127.0.0.1:11434/api/chat', json.dumps(b).encode(), {'Content-Type': 'application/json'}), timeout=540))
    x = r['message']['content']; first = seen.setdefault(q, x)
    print(f"{sys.argv[1]:10s} {q}: {r['eval_count'] / (r['eval_duration'] / 1e9):.2f} words/s ({r['eval_count']} words, start {r['load_duration'] / 1e9:.1f} s, reading {r['prompt_eval_count']} in {r['prompt_eval_duration'] / 1e9:.1f} s)  {'same text' if x == first else 'TEXT DIFFERS'}", flush=True)
json.dump(seen, open(keep, 'w', encoding='utf-8'))
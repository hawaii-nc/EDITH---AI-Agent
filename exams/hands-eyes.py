# Can this version still read a picture and pick the right tool with the right values? Usage: hands-eyes.py <address> drawing.png
import sys, json, base64, re, urllib.request
U = sys.argv[1]
def ask(content, n, **k):
    b = dict(messages=[dict(role='user', content=content)], max_tokens=n, temperature=0, chat_template_kwargs={'enable_thinking': False}, **k)
    r = json.load(urllib.request.urlopen(urllib.request.Request(U + '/v1/chat/completions', json.dumps(b).encode(), {'Content-Type': 'application/json'}), timeout=280)); return r['choices'][0]['message'], r['timings']
def tool(tool_, about, **p): return dict(type='function', function=dict(name=tool_, description=about, parameters=dict(type='object', properties={k: dict(type=v) for k, v in p.items()}, required=list(p))))
TOOLS = [tool('read_file', 'Read a file', path='string'), tool('edit_file', 'Replace text in a file', path='string', old='string', new='string'), tool('run_command', 'Run a shell command', command='string'),
         tool('find_files', 'Find files by name', name='string'), tool('web_search', 'Search the web', query='string'), tool('press_button', 'Press a button on the screen', app='string', button='string')]
JOBS = [('Open src/drive.py and tell me what it does.', 'read_file', lambda a: a['path'].endswith('src/drive.py')),
        ('In config.yaml change "max_speed: 1.5" to "max_speed: 0.8".', ('edit_file', 'read_file'), lambda a: a['path'].endswith('config.yaml') and ('new' not in a or '0.8' in a['new'] and '1.5' in a['old'])),
        ('Where on my laptop is the file rover_arm.step?', 'find_files', lambda a: 'rover_arm' in a['name']),
        ('Press the Upload button in the Arduino IDE.', 'press_button', lambda a: 'upload' in a['button'].lower() and 'arduino' in a['app'].lower()),
        ('Run the tests with pytest.', 'run_command', lambda a: 'pytest' in a['command']),
        ('What is 12 V times 3 A?', None, None)]
good = 0
for q, want, right in JOBS:
    m, t = ask(q, 160, tools=TOOLS); c = (m.get('tool_calls') or [None])[0]
    try: ok = (c is None and '36' in (m.get('content') or '')) if want is None else c is not None and c['function']['name'] in (want if isinstance(want, tuple) else (want,)) and right(json.loads(c['function']['arguments']))
    except Exception: ok = False
    good += ok; print('ok   ' if ok else 'WRONG', 'tool:', q, '->', f"{c['function']['name']} {c['function']['arguments']}" if c else (m.get('content') or '')[:80])
pic = 'data:image/png;base64,' + base64.b64encode(open(sys.argv[2], 'rb').read()).decode()
m, t = ask([dict(type='image_url', image_url=dict(url=pic)), dict(type='text', text='Read this drawing. Give the battery voltage, both resistor values, the fuse rating and the error text, each on its own line.')], 160)
x = m['content']; hits = [bool(re.search(p, x, re.I)) for p in (r'22[.,]2', r'74\s*k', r'10\s*k', r'40\s*A', r'0x1F')]
print('ok   ' if all(hits) else 'WRONG', f'picture: {sum(hits)} of 5 facts read, in {t["prompt_ms"]/1000:.0f} s:', x.replace('\n', ' | ')[:260]); print(f'tools {good} of {len(JOBS)}')

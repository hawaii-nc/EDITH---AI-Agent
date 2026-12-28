// Checks ready parts and short edits without the model, in a throwaway home folder. A small stand-in plays Ollama. Usage: parts-test.js
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { execFileSync } = require('child_process');

const REAL = process.env.LOCALAPPDATA;
const HOME = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'edith-parts-')));
process.env.USERPROFILE = HOME;
for (const d of ['Desktop', 'Documents', 'Downloads', 'Edith', '.edith']) fs.mkdirSync(path.join(HOME, d), { recursive: true });
process.env.EDITH_OLLAMA_PORT = '18436';
const parts = require('../parts');
const library = require('../library');
const { runTool, toolsFor } = require('../tools');
const { Session } = require('../session');
const { Store } = require('../store');

const ROOT = path.join(HOME, 'Edith');
const store = new Store(ROOT, path.join(HOME, '.edith'));
const cards = [];
const host = (more = {}) => ({ root: ROOT, proof: [], work: {}, wrote: new Set(), pages: new Map(), trusted: () => true, isDirty: () => false, made() {}, approve: async r => { cards.push(r); return true; }, save: (f, b, a) => store.save(f, b, a, 'x'), ...more });
const live = new AbortController().signal;
const run = (name, args, h = host()) => runTool(name, args, h, live);
const at = n => path.join(ROOT, n);
const read = n => fs.readFileSync(at(n), 'utf8');
const names = text => parts.fits(text).map(p => p.name);

const seen = []; const script = [];
const server = http.createServer((req, res) => {
  let body = ''; req.on('data', c => { body += c; }); req.on('end', () => {
    if (req.url !== '/api/chat') return res.end(req.url === '/api/ps' ? '{"models":[]}' : '{}');
    const m = JSON.parse(body); if (m.options && m.options.num_predict === 1) return res.end(`${JSON.stringify({ message: { role: 'assistant', content: '' }, done: true })}\n`);
    seen.push(m); res.end(`${JSON.stringify({ message: { role: 'assistant', content: '', ...(script.shift() || { content: 'ok' }) }, done: true, done_reason: 'stop', eval_count: 50 })}\n`);
  });
});

const CODE = 'def a():\n    x = 1\n    y = 2\n    return x\n\ndef b():\n    x = 1\n    return x\n';
const tests = {
  'the right parts are offered, and none for other things': () => {
    for (const [text, want] of [
      ['Make a PID speed controller for my rover motors', 'pid'], ['write a path planner that avoids obstacles on a grid', 'grid_path'], ['build me an autonomous navigation script with GPS waypoints', 'gps_math'],
      ['create a project for a robot arm with inverse kinematics', 'arm_ik'], ['write code for a skid steer rover drive with a joystick', 'skid_steer'], ['make a calculator for voltage drop and wire gauge', 'power_budget'],
      ['write a script that sizes a motor for a 30 degree slope, motor sizing', 'drive_sizing'], ['make a program for beam deflection of a bracket', 'beam'], ['write a serial protocol with a crc checksum for telemetry', 'serial_link'],
      ['add an emergency stop with a timeout to my drive code', 'watchdog'], ['make a program that logs telemetry to csv', 'telemetry_log'], ['I need a script for my gps waypoints', 'gps_math'], ['write code to smooth a noisy imu with a low pass filter', 'filters']]) assert(names(text).includes(want), `${text} -> ${names(text)}`);
    for (const text of ['What is a PID controller?', 'How do I write a PID controller?', 'Check my path planning code', 'Fix the pid in my code', 'Make a presentation about our rover drive and GPS', 'Create a folder in Google Drive', 'write an essay about noise', 'Build a website for my club', 'add this to my load list', 'make my resume mention path planning', 'create a script that renames my photos', 'hello']) assert.deepStrictEqual(names(text), [], text);
    assert(names('build a rover project: skid steer drive, pid, ramp, gps waypoint, path planning, watchdog, telemetry log, serial').length <= 4);
  },
  'every part says what it is and how to use it, and the note is short': () => {
    const all = parts.all(); assert.strictEqual(all.length, 13);
    for (const p of all) assert(p.what && p.use && p.words.length > 3 && !/^Words:/m.test(p.code), p.name);
    const longest = all.map(p => parts.offer(`make ${p.words.join(' ')}`, {}).text.length); assert(Math.max(...longest) < 2000, longest.join());
  },
  'parts are copied, work there, count as hers, and can be undone': async () => {
    const h = host(); const out = await run('use_parts', { folder: 'rover', parts: ['pid', 'grid_path.py', 'nothing'] }, h);
    assert.match(out, /^Copied to Edith\/rover:\n- pid\.py: .* Use: pid = PID[\s\S]*no part called nothing/); assert.strictEqual(cards.length, 0);
    assert(h.wrote.size === 2 && h.work.ready > 3000);
    const base = path.join(REAL, 'Programs', 'Python'); const python = fs.readdirSync(base).filter(n => /^Python3\d+$/.test(n)).map(n => path.join(base, n, 'python.exe')).find(fs.existsSync);
    assert.strictEqual(execFileSync(python, ['-B', '-c', 'from pid import PID; from grid_path import plan; print(PID(1).update(0.5,0,0.1), plan([[0,1],[0,0]],(0,0),(1,1)))'], { cwd: at('rover'), encoding: 'utf8' }).trim(), '0.5 [(0, 0), (1, 0), (1, 1)]');
    store.undo(ROOT); assert(!fs.existsSync(at('rover/pid.py')));
  },
  'a file that is there is never replaced': async () => {
    fs.mkdirSync(at('keep'), { recursive: true }); fs.writeFileSync(at('keep/pid.py'), 'mine');
    assert.match(await run('use_parts', { folder: 'keep', parts: ['pid', 'ramp'] }), /Not replaced.*pid\.py/); assert.strictEqual(read('keep/pid.py'), 'mine'); assert(fs.existsSync(at('keep/ramp.py')));
  },
  'the fail-safes hold': async () => {
    assert.match(await run('use_parts', { folder: 'x', parts: ['pid'] }, host({ trusted: () => false })), /^Blocked/);
    await assert.rejects(run('use_parts', { folder: 'C:\\Windows', parts: ['pid'] }));
    assert.match(await run('use_parts', { folder: 'x', parts: ['../../.ssh/id', '..\\brain'] }), /^Nothing copied/);
    assert.match(await run('use_parts', { folder: 'x', parts: [] }), /^Ready parts:/); assert(!fs.existsSync(at('x')));
  },
  'your own parts work, but cannot take the place of a checked one': async () => {
    fs.mkdirSync(parts.OWN, { recursive: true }); fs.writeFileSync(path.join(parts.OWN, 'winch.py'), '"""Winch speed table.\n\nUse: speed(turns)\nWords: winch\n"""\nX = 1\n'); fs.writeFileSync(path.join(parts.OWN, 'pid.py'), '"""Fake."""\n');
    assert.deepStrictEqual(names('write a winch script'), ['winch']); assert(!/Fake/.test(parts.all().map(p => p.what).join()));
    assert.match(await run('use_parts', { folder: 'w', parts: ['winch'] }), /user's own/); assert(!(await library.find('winch speed table turns')).length);
  },
  'a long edit needs only its first and last line, and the card shows all of it': async () => {
    fs.writeFileSync(at('a.py'), CODE); cards.length = 0;
    assert.strictEqual(await run('edit_file', { path: 'a.py', old_text: 'def a():\n...\n    y = 2', new_text: 'def a():\n    x = 3' }), 'Edited.');
    assert.strictEqual(read('a.py'), 'def a():\n    x = 3\n    return x\n\ndef b():\n    x = 1\n    return x\n'); assert.strictEqual(cards[0].before, 'def a():\n    x = 1\n    y = 2');
    fs.writeFileSync(at('w.py'), `${CODE.replace(/\n/g, '\r\n')}z = 1\n`); // Windows line ends, and one that is not
    assert.strictEqual(await run('edit_file', { path: 'w.py', old_text: 'def b():\n...\n    return x', new_text: 'b = 1\nc = 2' }), 'Edited.');
    assert.strictEqual(read('w.py'), 'def a():\r\n    x = 1\r\n    y = 2\r\n    return x\r\n\r\nb = 1\r\nc = 2\r\nz = 1\n');
  },
  'a short edit that could mean two things changes nothing': async () => {
    fs.writeFileSync(at('a.py'), CODE);
    for (const [old, why] of [['    x = 1\n...\n    y = 2', /first line was found 2/], ['def a():\n...\n    return x', /last line was found 2/], ['def a():\n...\nnope', /last line was found 0/], ['ef a():\n...\n    y = 2', /first line was found 0/], ['...\n    y = 2', /give the first line/], ['nope', /found 0 times/]]) assert.match(await run('edit_file', { path: 'a.py', old_text: old, new_text: 'q' }), why);
    assert.strictEqual(read('a.py'), CODE);
    fs.writeFileSync(at('e.py'), 'def f():\n    ...\n\ndef g():\n    pass\n'); // a real ... in Python
    assert.strictEqual(await run('edit_file', { path: 'e.py', old_text: 'def f():\n    ...\n', new_text: 'def f():\n    return 1\n' }), 'Edited.'); assert.match(read('e.py'), /return 1\n\ndef g/);
  },
  'a whole chat: offered once, copied, and the speed is written down': async () => {
    const said = []; let ready;
    const s = new Session({ post: m => { said.push(m); if (m.type === 'state' && m.state !== 'waking' && ready) ready(); }, root: () => null, desktop: true, trusted: () => true, forget() {}, isDirty: () => false, problems: () => '', onScreen: async () => '', openFile: async () => {}, openUrl() {} });
    const wait = () => new Promise(r => { ready = () => { ready = null; r(); }; });
    let w = wait(); s.receive({ type: 'ready' }); await w; clearTimeout(s.later); seen.length = 0;
    script.push({ tool_calls: [{ function: { name: 'use_parts', arguments: { folder: 'planner', parts: ['grid_path'] } } }, { function: { name: 'create_file', arguments: { path: 'planner/main.py', content: 'from grid_path import plan\n' } } }] }, { content: 'Done.' });
    w = wait(); s.receive({ type: 'send', text: 'Write a path planning project for the rover' }); await w;
    const last = seen[0].messages.slice(-1)[0]; assert(last.role === 'tool' && /use_parts[\s\S]*grid_path\.py/.test(last.content), last.content); assert(!/def plan/.test(last.content));
    assert(fs.existsSync(at('planner/grid_path.py')) && fs.existsSync(at('planner/main.py'))); assert(!said.some(m => m.type === 'ask'));
    assert.match(said.filter(m => m.type === 'state').pop().text, /tokens a second with ready parts/);
    const log = fs.readdirSync(path.join(HOME, '.edith')).filter(n => n.endsWith('.log')).map(n => fs.readFileSync(path.join(HOME, '.edith', n), 'utf8')).join(); assert.match(log, /SPEED .*she wrote 100 tokens, ready parts added \d{3,}/);
    seen.length = 0; w = wait(); s.receive({ type: 'send', text: 'now write another path planning script' }); await w; assert.notStrictEqual(seen[0].messages.slice(-1)[0].role, 'tool');
    s.stop(); s.screen.stop(); s.live.close();
  },
  'what is packed is all there': () => {
    const d = path.join(__dirname, '..'); for (const f of ['pack.ps1', 'install.ps1']) { const t = fs.readFileSync(path.join(d, f), 'utf8'); assert(/'parts\.js'/.test(t) && /\\parts/.test(t), f); }
    const mine = toolsFor().find(t => t.function.name === 'use_parts'); console.log(`      tools: ${JSON.stringify(toolsFor()).length} characters, use_parts ${JSON.stringify(mine).length}`);
  }
};
server.listen(18436, '127.0.0.1', async () => {
  let failed = 0;
  for (const [name, test] of Object.entries(tests)) { try { await test(); console.log(`ok    ${name}`); } catch (error) { failed++; console.log(`FAIL  ${name}: ${String(error.message).slice(0, 600)}`); } }
  try { fs.rmSync(HOME, { recursive: true, force: true, maxRetries: 3 }); } catch { /* still in use */ }
  console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
});

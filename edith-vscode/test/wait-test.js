// Checks the progress bar's numbers without the model. Usage: wait-test.js
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { EventEmitter } = require('events');
const HOME = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'edith-wait-')));
process.env.USERPROFILE = HOME;
process.env.LOCALAPPDATA = path.join(HOME, 'local');
for (const d of ['Edith', '.edith/cache', 'local/Ollama']) fs.mkdirSync(path.join(HOME, d), { recursive: true });
const LOG = path.join(HOME, 'local', 'Ollama', 'server.log');
fs.writeFileSync(LOG, 'old: new prompt, x, task.n_tokens = 99\n');
const { Wait, follow, pace, learn } = require('../wait');
const { Edith } = require('../brain');
const { Store } = require('../store');
const { Session } = require('../session');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = t => fs.appendFileSync(LOG, t + '\n');

const tests = {
  'the bar goes forward, never claims to be done, and says when it is late': () => {
    let t = 0; const got = []; const w = new Wait(m => got.push(m), () => t);
    w.plan([false, { id: 'a', label: 'A', seconds: 10 }, { id: 'b', label: 'B', seconds: 10 }]);
    assert.strictEqual(got[0].at, 0); assert.strictEqual(got[0].left, 20);
    t = 5000; w.tick(); assert(Math.abs(got.at(-1).at - 0.25) < 0.001 && got.at(-1).left === 15 && !got.at(-1).sure);
    w.step('b'); t = 9000; w.tick(); w.step('a'); assert.strictEqual(got.at(-1).label, 'B', 'never back');
    let before = 0;
    for (; t < 90000; t += 1000) { w.tick(); assert(got.at(-1).at >= before && got.at(-1).at <= 0.98); before = got.at(-1).at; }
    assert(got.at(-1).late); w.end(); assert.deepStrictEqual(got.at(-1), { type: 'progress', on: false });
    const n = got.length; w.end(); w.tick(); assert.strictEqual(got.length, n);
  },
  'measured reading sets the time left, also when it is far more than planned': () => {
    let t = 0; const got = []; const w = new Wait(m => got.push(m), () => t);
    w.plan([{ id: 'load', label: 'L', seconds: 8 }, { id: 'read', label: 'R', seconds: 2 }]);
    t = 8000; w.step('read'); assert(got.at(-1).at >= 0.79);
    w.left('read', 120); assert(got.at(-1).at < 0.1 && got.at(-1).left === 120 && got.at(-1).sure);
    t = 38000; w.left('read', 60); assert(got.at(-1).left === 60 && got.at(-1).at > 0.3 && got.at(-1).at < 0.5); w.end();
  },
  'the log is followed from now on, also when Ollama begins a new one': async () => {
    const got = []; const stop = follow(m => got.push(m));
    log('msg="llama-server started in 5.00 seconds"'); log('slot | new prompt, n_ctx_slot = 32768, n_keep = 4, task.n_tokens = 5203');
    fs.appendFileSync(LOG, 'slot | cached n_tokens = 4787, memory_'); await sleep(500);
    assert.deepStrictEqual(got, [{ loaded: true }]);
    log('seq_rm [4787, end)'); log('spec begin: ngram_mod occupancy = 1/2'); await sleep(500);
    assert.deepStrictEqual(got.slice(1), [{ total: 5203, first: 4787, done: 4787 }, { read: true, total: 5203, first: 4787 }]);
    fs.writeFileSync(LOG, 'slot | new prompt, a, task.n_tokens = 10\nslot | cached n_tokens = 0, memory_seq_rm [0, end)\n');
    stop(); assert.strictEqual(got.at(-1).total, 10);
    follow(() => { throw new Error('no'); }, path.join(HOME, 'nothing.log'))();
  },
  'it learns, but not from nonsense': () => {
    learn('load', 11); assert.strictEqual(pace().load, 9); learn('load', NaN); learn('other', 3); assert.strictEqual(pace().load, 9);
    learn('load', 1e9); assert(pace().load < 60);
    fs.writeFileSync(path.join(HOME, '.edith', 'pace.json'), '{"load":"x","read":-4}'); assert.strictEqual(pace().load, 8); assert.strictEqual(pace().read, 5);
    fs.rmSync(path.join(HOME, '.edith', 'pace.json'));
  },
  'waking up and a message, from start to end': async () => {
    const real = http.request; let up = false; let reply = {}; const order = [];
    http.request = (options, onResponse) => {
      const req = new EventEmitter(); req.destroy = () => {};
      req.end = async body => {
        const chat = options.path === '/api/chat';
        const res = new EventEmitter(); res.setEncoding = () => {}; res.resume = () => {};
        onResponse(res);
        if (chat) {
          order.push(JSON.parse(body).messages.at(-1).content.slice(0, 12));
          if (!up) { await sleep(500); log('msg="llama-server started in 5.00 seconds"'); up = true; }
          log('slot | new prompt, a, task.n_tokens = 5000\nslot | cached n_tokens = 4000, memory_seq_rm [4000, end)'); await sleep(600);
          log('spec begin: ngram_mod occupancy = 1/2'); await sleep(reply.quiet || 0);
          for (const c of reply.parts || ['ok']) { res.emit('data', JSON.stringify({ message: { content: c } }) + '\n'); await sleep(reply.gap || 0); }
        } else await sleep(1);
        res.emit('data', JSON.stringify(chat ? { message: { content: '' }, done: true, done_reason: 'stop', load_duration: 5e9, prompt_eval_duration: 25e9 } : { models: up ? [{ name: 'edith:latest' }] : [] }) + '\n');
        res.emit('end');
      };
      return req;
    };
    try {
      const posts = [];
      const place = { post: m => posts.push(m), root: () => null, desktop: true, trusted: () => true, forget() {}, isDirty: () => false, problems: () => '', onScreen: async () => '', openFile() {}, openUrl() {} };
      const s = new Session(place); s.receive({ type: 'ready' });
      const bars = () => posts.filter(p => p.type === 'progress');
      reply = { quiet: 700, parts: ['Hel', 'lo'], gap: 2800 };
      await s.send('hello', false);
      const labels = [...new Set(bars().filter(b => b.on).map(b => b.label))];
      const expected = ['Waking up', 'Reading new instructions, just once', 'Saving that for next time', 'Catching up on you and your files', 'Reading your message', 'Thinking', 'Writing the next step'];
      assert.deepStrictEqual(labels, expected.filter(x => labels.includes(x)), `order: ${labels.join(' | ')}`);
      for (const must of ['Waking up', 'Catching up on you and your files', 'Reading your message', 'Thinking', 'Writing the next step']) assert(labels.includes(must), `${must} is missing: ${labels.join(' | ')}`);
      assert(bars().some(b => b.sure && b.left > 20), 'the time comes from the log');
      assert.strictEqual(bars().at(-1).on, false, 'gone at the end');
      assert(order.at(-2) === 'Hi' && order.at(-1).startsWith('[Today is'), `the message waits for waking up: ${order.join(',')}`);
      assert(pace().load < 8 && pace().read > 32, JSON.stringify(pace()));
      reply = { quiet: 5000 }; posts.length = 0;
      const stopped = s.send('again', false); await sleep(900); assert(bars().at(-1).on); s.stop(); await stopped;
      assert.strictEqual(bars().at(-1).on, false, 'gone after Stop');
      const n = bars().length; await sleep(1200); assert.strictEqual(bars().length, n, 'and it stays gone');
      s.stop();
    } finally { http.request = real; }
  },
  'the copy on disk is known to fit, or not': () => {
    const root = path.join(HOME, 'Edith'); const e = new Edith({ root, whole: true }, new Store(root).load());
    const kept = path.join(HOME, '.edith', 'kept.json'); const copy = path.join(HOME, '.edith', 'cache', 'a.cache');
    fs.rmSync(kept, { force: true }); assert(!e.isKept() && !e.isOpeningKept());
    fs.writeFileSync(copy, 'x'); const id = e.fixedId(); fs.writeFileSync(kept, JSON.stringify({ id, file: 'a.cache', places: { [root]: e.openingId(id) } }));
    assert(e.isKept() && e.isOpeningKept());
    const { fixed } = e; e.fixed += ' new rule'; assert(!e.isKept(), 'after an update it does not fit'); e.fixed = fixed;
    fs.rmSync(copy); assert(!e.isKept(), 'nor when the file is gone');
  },
  'thinking hard has its own copy, and the background steps never flip the switch': async () => {
    const real = http.request; const sent = []; const cache = path.join(HOME, '.edith', 'cache'); const kept = path.join(HOME, '.edith', 'kept.json'); let long = null;
    http.request = (options, onResponse) => {
      const req = new EventEmitter(); req.destroy = () => {};
      req.end = body => {
        const chat = options.path === '/api/chat';
        if (chat) { const b = JSON.parse(body); const kind = b.messages[0].content === 'Count.' ? 'clear' : b.messages[0].content === 'Say ok.' ? 'filler' : b.think ? 'hard' : 'normal'; sent.push(kind); if (kind === 'filler' && long) fs.writeFileSync(path.join(cache, `${long}.cache`), 'xx'); if (/hard|normal/.test(kind)) long = kind; }
        const res = new EventEmitter(); res.setEncoding = () => {}; setImmediate(() => { onResponse(res); res.emit('data', JSON.stringify(chat ? { message: { content: 'ok' }, done: true, done_reason: 'stop' } : { models: [{ name: 'edith:latest' }] }) + '\n'); res.emit('end'); });
      };
      return req;
    };
    try {
      const root = path.join(HOME, 'Edith'); const signal = new AbortController().signal;
      const e = new Edith({ root, whole: true, onText() {}, onThought() {}, onTool() {}, onResult() {} }, new Store(root).load());
      fs.rmSync(kept, { force: true }); assert.strictEqual(await e.keepHard(signal), false, 'the normal copy first'); assert.strictEqual(sent.length, 0);
      fs.writeFileSync(path.join(cache, 'n.cache'), 'x'); fs.writeFileSync(kept, JSON.stringify({ id: e.fixedId(), file: 'n.cache', places: { a: 1 } }));
      assert.strictEqual(await e.keepHard(signal), true); assert.deepStrictEqual(sent.splice(0), ['hard', 'filler', 'clear']);
      const now = JSON.parse(fs.readFileSync(kept)); assert(now.hard.file === 'hard.cache' && now.file === 'n.cache' && now.places.a === 1 && e.isHardKept());
      assert.strictEqual(await e.keepHard(signal), false, 'once is enough');
      await e.say('q', { think: true, signal }); await e.study(signal); await e.warmUp(signal); assert(!sent.includes('normal') && sent.filter(x => x === 'hard').length === 3, sent.join(' ')); sent.length = 0;
      await e.say('q', { signal }); await e.study(signal); assert(!sent.includes('hard'), sent.join(' '));
      e.fixed += '!'; assert(!e.isHardKept(), 'out of date after an update');
    } finally { http.request = real; }
  }
};

(async () => {
  let bad = 0;
  for (const [name, test] of Object.entries(tests)) {
    try { await test(); console.log(`ok   ${name}`); } catch (error) { bad++; console.log(`FAIL ${name}\n     ${error.message.slice(0, 700)}\n${String(error.stack).split('\n').filter(x => /wait-test|brain|session/.test(x)).slice(0, 3).join('\n')}`); }
  }
  fs.rmSync(HOME, { recursive: true, force: true });
  process.exit(bad ? 1 : 0);
})();

// How far along a wait is, for the bar in the window. Reading is measured: Ollama's log says how much text there is and how
// much of it she has read. Loading and thinking are estimates, learned from how long they took before on this laptop.
const fs = require('fs');
const path = require('path');
const { HOME } = require('./safety');

const FILE = path.join(HOME, '.edith', 'pace.json');
// Until she has learned better: seconds to load, tokens read in a second, and seconds before the first word (normal, thinking hard, between steps).
const START = { load: 8, read: 32, quiet: 6, think: 60, write: 20 };
const RANGE = { load: [2, 120], read: [5, 400], quiet: [1, 120], think: [5, 600], write: [3, 300] };

function pace() {
  let kept = {};
  try { kept = JSON.parse(fs.readFileSync(FILE, 'utf8')) || {}; } catch { /* nothing learned yet */ }
  return Object.fromEntries(Object.entries(START).map(([k, v]) => [k, Number.isFinite(kept[k]) ? Math.min(RANGE[k][1], Math.max(RANGE[k][0], kept[k])) : v]));
}
// Moves a third of the way to what was just measured, so one odd time does not spoil it.
function learn(what, value) {
  if (!RANGE[what] || !Number.isFinite(value)) return;
  const now = pace();
  now[what] = Math.round((now[what] + (Math.min(RANGE[what][1], Math.max(RANGE[what][0], value)) - now[what]) / 3) * 10) / 10;
  try { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE, JSON.stringify(now)); } catch { /* only a worse guess next time */ }
}

class Wait {
  constructor(show, now = Date.now) { this.show = show; this.now = now; this.steps = []; this.i = 0; this.on = false; }

  // steps: { id, label, seconds, sure }. sure: measured, not a guess.
  plan(steps) {
    if (!this.show) return;
    this.steps = steps.filter(Boolean).map(s => ({ ...s, seconds: Math.max(0.3, s.seconds) }));
    this.i = 0;
    this.at = 0;
    this.began = this.now();
    this.on = this.steps.length > 0;
    clearInterval(this.timer);
    if (!this.on) return;
    this.timer = setInterval(() => this.tick(), 500);
    if (this.timer.unref) this.timer.unref();
    this.tick();
  }

  // Goes to a step. Never back to an earlier one.
  step(id) {
    const i = this.steps.findIndex(s => s.id === id);
    if (!this.on || i <= this.i) return;
    this.i = i;
    this.began = this.now();
    this.tick();
  }
  is(id) { return this.on && this.steps[this.i].id === id; }
  elapsed() { return (this.now() - this.began) / 1000; }

  // What is left of a step is now known. It can be far more than planned, and then the bar goes back: that is the truth.
  left(id, seconds) {
    this.step(id);
    if (!this.is(id)) return;
    const s = this.steps[this.i];
    const was = s.seconds;
    s.seconds = Math.max(0.3, this.elapsed() + seconds);
    s.sure = true;
    if (s.seconds > was * 1.5 && s.seconds - was > 5) this.at = 0;
    this.tick();
  }

  tick() {
    if (!this.on) return;
    const s = this.steps[this.i];
    const spent = this.elapsed();
    const x = spent / s.seconds;
    // Past four fifths of the estimate it slows down, so it never claims to be done before she is.
    const part = x < 0.8 ? x : 1 - 0.2 * Math.exp(-(x - 0.8) / 0.2);
    const sum = list => list.reduce((n, v) => n + v.seconds, 0);
    const later = sum(this.steps.slice(this.i + 1));
    const at = (sum(this.steps.slice(0, this.i)) + part * s.seconds) / sum(this.steps);
    this.at = Math.max(this.at, Math.min(0.98, at));
    const late = spent > s.seconds * 1.1 + 1;
    this.show({ type: 'progress', on: true, label: s.label, at: Math.round(this.at * 1000) / 1000, left: late && later < 1 ? 0 : Math.max(1, Math.round(Math.max(0, s.seconds - spent) + later)), late, sure: !!s.sure });
  }

  end() {
    clearInterval(this.timer);
    if (!this.on) return;
    this.on = false;
    this.show({ type: 'progress', on: false });
  }
}

// Reads what Ollama adds to its log while a request runs. on({ loaded }), on({ total, done, first }), on({ read }).
function follow(on, file = process.env.EDITH_OLLAMA_LOG || path.join(process.env.LOCALAPPDATA || path.join(HOME, 'AppData', 'Local'), 'Ollama', 'server.log')) {
  let at;
  try { at = fs.statSync(file).size; } catch { return () => {}; }
  let rest = '';
  let seen = null;
  const take = line => {
    let m;
    if (/llama-server started in/.test(line)) on({ loaded: true });
    else if ((m = line.match(/new prompt, .*task\.n_tokens = (\d+)/))) seen = { total: Number(m[1]), first: null };
    else if (seen && (m = line.match(/cached n_tokens = (\d+), memory_seq_rm/))) { const done = Number(m[1]); if (seen.first === null) seen.first = done; on({ total: seen.total, first: seen.first, done }); }
    else if (seen && /ngram_mod occupancy|prompt eval time/.test(line)) { on({ read: true, total: seen.total, first: seen.first || 0 }); seen = null; }
  };
  const look = () => {
    let handle;
    try {
      const { size } = fs.statSync(file);
      if (size < at) { at = 0; rest = ''; } // Ollama began a new log
      if (size === at) return;
      const from = Math.max(at, size - 1e6);
      const bytes = Buffer.alloc(size - from);
      handle = fs.openSync(file, 'r');
      const n = fs.readSync(handle, bytes, 0, bytes.length, from);
      at = from + n;
      const lines = (rest + bytes.toString('latin1', 0, n)).split('\n');
      rest = lines.pop();
      lines.forEach(take);
    } catch { /* another time */ } finally { if (handle !== undefined) fs.closeSync(handle); }
  };
  const timer = setInterval(look, 400);
  if (timer.unref) timer.unref();
  return () => { clearInterval(timer); look(); };
}

module.exports = { Wait, follow, pace, learn };

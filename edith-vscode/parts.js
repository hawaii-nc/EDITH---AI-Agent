// Ready-made, tested code that Edith copies into a project instead of writing it. Writing is the slowest thing she does (7 to 9 tokens
// a second on this laptop, a limit of the processor), and copying takes no time. Plain code picks what fits, so the model never searches.
// Every part in parts/ has a check in test/parts_test.py. The user's own parts go in Documents/Edith Library/Parts, in the same form.
const fs = require('fs');
const path = require('path');
const { reach, short, HOME } = require('./safety');
const { tool, str } = require('./common');

const READY = path.join(__dirname, 'parts');
const OWN = path.join(HOME, 'Documents', 'Edith Library', 'Parts');
const PART_TOOLS = [tool('use_parts', 'Copy ready code into a project folder, so you do not write it. Always use this for parts you are told about. In the same reply, create the main program that imports them. parts: names, or "list" to see all.', { folder: str, parts: { type: 'array', items: str } })];

function read(dir, own) {
  let names = [];
  try { names = fs.readdirSync(dir).filter(n => /^\w+\.py$/.test(n)); } catch { return []; }
  return names.slice(0, 200).flatMap(file => {
    try {
      const code = fs.readFileSync(path.join(dir, file), 'utf8').replace(/\r\n/g, '\n');
      if (code.length > 60000) return [];
      const head = (code.match(/^"""([\s\S]*?)"""/) || [])[1] || '';
      const row = name => head.split('\n').filter(l => l.startsWith(`${name}: `)).map(l => l.slice(name.length + 2).trim());
      return [{ name: file.slice(0, -3), what: head.split('\n')[0].trim().slice(0, 200), use: row('Use').join('; ').slice(0, 500), words: row('Words').join(', ').toLowerCase().split(/\s*,\s*/).filter(Boolean), code: code.replace(/^Words: .*\n/m, ''), own }];
    } catch { return []; }
  });
}
const all = () => { const ready = read(READY, false); return [...ready, ...read(OWN, true).filter(o => !ready.some(r => r.name === o.name))]; };
const line = p => `- ${p.name}.py${p.own ? ' (the user\'s own)' : ''}: ${p.what}${p.use ? ` Use: ${p.use}` : ''}`;

// Words that also mean something else, so one of them alone is not enough.
const WEAK = new Set('drive arm log record load strength structure noise noisy smooth safety navigation sensor radio timeout packet protocol message format slope hill climb tube bracket maze elbow filter spike comms arduino heading'.split(' '));
// Only when something is to be made. A question about a controller, or a look at code that exists, needs none of this.
const MAKING = /\b(make|build|create|write|simulate|implement|develop|generate|design|add|put together)\b|\b(code|program) (me|up|a|an|the)\b|\b(need|want|start)\b.*\b(script|program|project|code|calculator)\b/i;
const ASKING = /^\s*(what|why|who|when|where|which|explain|how (does|do|is|are|much|many))\b/i;
const PAPER = /\b(docx|pptx|xlsx|pdf|resume|cover letter|essay|slides?|presentation|spreadsheet|report|email)\b/i;
// What fits a request to make something, at most four.
function fits(text, had = new Set()) {
  if (!MAKING.test(text) || ASKING.test(text) || PAPER.test(text)) return [];
  const low = ` ${text.toLowerCase().replace(/[^a-z0-9*+-]+/g, ' ')} `;
  return all().filter(p => !had.has(p.name)).map(p => {
    const hit = p.words.filter(w => low.includes(` ${w} `) || low.includes(` ${w}s `));
    return { p, score: hit.reduce((n, w) => n + (WEAK.has(w) ? 1 : 2 + w.split(' ').length), 0) };
  }).filter(x => x.score >= 2).sort((a, b) => b.score - a.score).slice(0, 4).map(x => x.p);
}
function offer(text, host) {
  host.offered = host.offered || new Set();
  const list = fits(text, host.offered);
  list.forEach(p => host.offered.add(p.name));
  return list.length ? { names: list.map(p => p.name), text: `Ready code that may fit. Take what the task needs with use_parts and do not write it yourself; write only the main program that imports it.\n${list.map(line).join('\n')}` } : null;
}

async function useParts(base, args, host, signal) {
  const have = all();
  const asked = [...new Set([].concat(args.parts || []).flatMap(p => String(p).split(/[\s,]+/)).map(p => p.replace(/\.py$/i, '').toLowerCase()).filter(Boolean))];
  if (!asked.length || asked.includes('list')) return `Ready parts:\n${have.map(p => `- ${p.name}: ${p.what}`).join('\n')}`;
  const parts = asked.map(n => have.find(p => p.name.toLowerCase() === n)).filter(Boolean);
  const missing = asked.filter(n => !parts.some(p => p.name.toLowerCase() === n));
  const none = missing.length ? ` There is no part called ${missing.join(', ')}; there are: ${have.map(p => p.name).join(', ')}.` : '';
  if (!parts.length) return `Nothing copied.${none}`;
  const folder = String(args.folder || '.');
  const files = parts.map(p => ({ p, ...reach(base, path.join(folder, `${p.name}.py`)) }));
  // A file that is there already stays as it is.
  const fresh = files.filter(f => !fs.existsSync(f.full));
  const kept = files.filter(f => fs.existsSync(f.full));
  if (fresh.some(f => !f.free) && !await host.approve({ kind: 'create', title: `Copy ${fresh.length} ready parts`, after: fresh.map(f => short(f.full)).join('\n') })) return 'The user said no to these files.';
  if (signal && signal.aborted) return 'Stopped by the user.';
  for (const f of fresh) {
    host.save(f.full, null, f.p.code);
    if (host.wrote) host.wrote.add(f.full);
    if (host.work) host.work.ready = (host.work.ready || 0) + f.p.code.length;
  }
  if (fresh.length && host.made) host.made(path.dirname(fresh[0].full));
  const differ = kept.filter(f => { try { return fs.readFileSync(f.full, 'utf8').replace(/\r\n/g, '\n') !== f.p.code; } catch { return true; } });
  return `${fresh.length ? `Copied to ${short(path.dirname(fresh[0].full))}:` : 'Already there:'}\n${files.map(f => line(f.p)).join('\n')}${differ.length ? `\nNot replaced, because the file there is different: ${differ.map(f => path.basename(f.full)).join(', ')}. Read it before you use it.` : ''}${none}`;
}

module.exports = { PART_TOOLS, OWN, all, fits, offer, useParts };
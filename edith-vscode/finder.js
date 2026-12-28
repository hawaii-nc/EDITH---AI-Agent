// Finds a project from what it does or prints, and photos by day or name.
const fs = require('fs');
const path = require('path');
const { tool, str, cap, powershell, SKIP } = require('./common');
const { HOME, short, reach, isSecret } = require('./safety');

const FIND_TOOLS = [
  tool('find_project', 'Find the folder of a script or project on this computer from what the user remembers. about: what it does or what it is for. output: words it prints or shows. Also sees scripts running now.', { about: str, output: str }, []),
  tool('open_code', 'Open a folder in VS Code, with one of its files at a line.', { folder: str, file: str, line: { type: 'integer' } }, ['folder']),
  tool('find_photos', 'Find photos and pictures and show them to the user as small pictures. Dates as 2026-12-25.', { name: str, from: str, to: str, folder: str }, [])
];

const CODE = /\.(py|ipynb|ino|c|cc|cpp|h|hpp|js|mjs|ts|tsx|jsx|java|rs|go|cs|rb|sh|ps1|bat|cmd|lua|m|launch|html)$/i;
const NOTES = /(^|[\\/])(readme[^\\/]*|package\.json|package\.xml|platformio\.ini|pyproject\.toml|cargo\.toml)$/i;
const MARKS = /^(\.git|readme(\.\w+)?|package\.json|package\.xml|platformio\.ini|pyproject\.toml|setup\.py|requirements\.txt|cargo\.toml|cmakelists\.txt|makefile|.+\.(sln|csproj|kicad_pro|code-workspace))$/i;
const PLAIN = new Set('the a an and or of to in on for from with that this it is my me i script code file folder project program thing one prints print printed shows show says say output running run runs where which when what does about like some was at by as its into out up'.split(' '));
const hidden = name => name.startsWith('.') || SKIP.has(name) || isSecret(name) || /^(appdata|site-packages|env|target|.+_files)$/i.test(name);
const words = text => [...new Set((String(text || '').toLowerCase().match(/[a-z0-9]{2,}/g) || []).filter(w => !PLAIN.has(w)))];
const stem = w => w.length > 5 ? w.replace(/(ings?|ers?|ed|es|s)$/, '') : w.length > 3 ? w.replace(/s$/, '') : w;

function files(until) {
  const found = [];
  const queue = [[HOME, 0]];
  while (queue.length && found.length < 30000 && Date.now() < until) {
    const [dir, depth] = queue.shift();
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      if (hidden(e.name)) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory() && depth < 9) queue.push([full, depth + 1]);
      else if (e.isFile()) found.push(full);
    }
  }
  return found;
}
// The project a file belongs to: the nearest folder above it that looks like the top of one.
function top(file, known) {
  const dir = path.dirname(file);
  if (known.has(dir)) return known.get(dir);
  let best = dir;
  for (let d = dir; d.length > HOME.length && path.dirname(d) !== d; d = path.dirname(d)) {
    if (['Desktop', 'Documents', 'Downloads', 'Edith', 'OneDrive'].some(n => d === path.join(HOME, n))) break;
    let names = [];
    try { names = fs.readdirSync(d); } catch { /* unreadable */ }
    if (names.includes('.git')) { best = d; break; }
    if (names.some(n => MARKS.test(n))) best = d;
  }
  known.set(dir, best);
  return best;
}

async function running() {
  const text = await powershell("Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^(python\\w*|py|node|ros2|java|dotnet|cargo|bash|arduino\\S*)\\.exe$' -and $_.CommandLine } | ForEach-Object { $_.CommandLine }; exit 0", { seconds: 12 });
  return text.split('\n').map(l => l.trim()).filter(l => l && l !== '(no output)' && CODE.test((l.match(/[^\s"']+\.(py|js|mjs|ts|sh|jar)\b/i) || [''])[0]) && !/[\\/]\.edith[\\/]|desktop\.js/i.test(l)).slice(0, 20);
}

async function findProject(args) {
  const output = String(args.output || '').trim();
  const about = words(args.about);
  const said = words(output);
  if (!about.length && !said.length) return 'Say what the project is about or what it prints.';
  const until = Date.now() + 15000;
  const [live, all] = await Promise.all([running(), Promise.resolve().then(() => files(until - 6000))]);
  const want = [...new Set([...about, ...said].map(stem))];
  const rows = [];
  const spread = new Map(want.map(w => [w, 0]));
  let looked = 0;
  for (const file of all.filter(f => CODE.test(f) || NOTES.test(f)).sort((a, b) => (CODE.test(b) ? 1 : 0) - (CODE.test(a) ? 1 : 0))) {
    if (Date.now() > until) break;
    let text;
    try { if (fs.statSync(file).size > 600000) continue; text = fs.readFileSync(file, 'utf8'); } catch { continue; }
    looked++;
    const low = text.toLowerCase();
    const where = path.relative(HOME, file).toLowerCase();
    const inText = want.filter(w => low.includes(w));
    const inName = want.filter(w => where.includes(w));
    if (!inText.length && !inName.length) continue;
    for (const w of new Set([...inText, ...inName])) spread.set(w, spread.get(w) + 1);
    // The line that prints what the user saw: numbers in it are filled in while it runs, so words are compared.
    let line = 0; let best = 0;
    if (said.length) low.split('\n').forEach((l, i) => { if (!/["'\`]/.test(l) || l.length > 400) return; const n = said.filter(w => l.includes(stem(w))).length / said.length + (/print|log|echo|cout|write|show|title|label/.test(l) ? 0.1 : 0); if (n > best) { best = n; line = i + 1; } });
    rows.push({ file, text, inText, inName, line, best, exact: output.length > 5 && low.includes(output.toLowerCase()) });
  }
  const worth = w => 1 / Math.sqrt(1 + (spread.get(w) || 0));
  const known = new Map();
  const groups = new Map();
  for (const r of rows) {
    const root = top(r.file, known);
    const isLive = live.some(l => l.toLowerCase().includes(path.basename(r.file).toLowerCase()));
    const score = r.inText.reduce((n, w) => n + worth(w), 0) + r.inName.reduce((n, w) => n + 2 * worth(w), 0) + (r.exact ? 6 : 0) + (r.best >= 0.5 ? r.best * 4 : 0) + (isLive ? 1.5 : 0);
    const g = groups.get(root) || { root, score: 0, files: [], has: new Set() };
    g.files.push({ ...r, score, isLive });
    [...r.inText, ...r.inName].forEach(w => g.has.add(w));
    groups.set(root, g);
  }
  const ranked = [...groups.values()].map(g => { g.files.sort((a, b) => b.score - a.score); g.score = g.files[0].score + (g.files[1] ? g.files[1].score * 0.3 : 0) + [...g.has].reduce((n, w) => n + worth(w) * 2, 0); return g; }).sort((a, b) => b.score - a.score).slice(0, 4);
  const zips = all.filter(f => /\.(zip|7z|rar)$/i.test(f) && want.some(w => w.length > 3 && path.basename(f).toLowerCase().includes(w))).slice(0, 4);
  const extra = [live.length ? `Running now: ${live.slice(0, 5).map(l => l.slice(0, 160)).join(' | ')}` : '', zips.length ? `Still zipped, so not searched inside: ${zips.map(short).join(', ')}` : '', Date.now() > until ? 'The search ran out of time, so there may be more.' : ''].filter(Boolean);
  if (!ranked.length) return [`Nothing on this computer matches, after looking in ${looked} code files.`, ...extra].join('\n');
  const show = (g, i) => { const f = g.files[0]; const l = f.line && f.best >= 0.4 ? `\n   ${path.relative(g.root, f.file).replace(/\\/g, '/')}:${f.line}: ${f.text.split('\n')[f.line - 1].trim().slice(0, 140)}` : `\n   best file: ${path.relative(g.root, f.file).replace(/\\/g, '/')}`; return `${i + 1}. ${short(g.root)} (matches: ${[...g.has].slice(0, 8).join(', ')})${f.isLive ? ' RUNNING NOW' : ''}${l}`; };
  const weak = ranked[0].has.size / want.length < 0.6 || (said.length && !about.length && ranked[0].files[0].best < 0.5);
  const sure = ranked.length === 1 || ranked[0].score > ranked[1].score * 1.35;
  return cap([ranked.map(show).join('\n'), weak ? 'None of these is a strong match. Do not open one as if it were right: tell the user the closest, and ask for one more detail.' : sure ? 'The first one is clearly the best match: open it with open_code and say why you think it is the one.' : 'These are close. Open the first with open_code, and name the runner-up so the user can correct you.', ...extra].join('\n'), 3500);
}

async function openCode(base, args, host) {
  const { full } = reach(base, args.folder);
  if (!fs.existsSync(full)) return `There is no folder ${short(full)}.`;
  const folder = fs.statSync(full).isDirectory() ? full : path.dirname(full);
  if (folder === HOME) return 'That is the whole home folder. Give the project\'s own folder.';
  let file = fs.statSync(full).isDirectory() ? '' : full;
  if (args.file) {
    const tries = [path.resolve(folder, String(args.file))];
    try { tries.push(reach(base, args.file).full); } catch { /* only the first */ }
    file = tries.find(f => { try { reach(base, f); return fs.statSync(f).isFile(); } catch { return false; } }) || '';
    if (!file) return `${short(folder)} has no file ${args.file}.`;
  }
  return host.openCode(folder, file, Math.max(1, Number(args.line) || 1));
}

const IMAGE = /\.(jpe?g|png|heic|heif|webp|gif|bmp|tiff?)$/i;
const day = text => { const m = String(text || '').match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/); return m ? new Date(Number(m[1]), m[2] - 1, Number(m[3])).getTime() : null; };
async function findPhotos(base, args, host) {
  const from = day(args.from);
  const to = day(args.to);
  if ((args.from && from === null) || (args.to && to === null)) return 'Give dates as 2026-12-25.';
  const start = args.folder ? reach(base, args.folder).full : null;
  const name = words(args.name);
  const all = files(Date.now() + 9000).filter(f => IMAGE.test(f) && (!start || f.toLowerCase().startsWith(start.toLowerCase() + path.sep)));
  let found = all.flatMap(f => { try { const s = fs.statSync(f); return s.size > 12000 ? [{ file: f, at: Math.min(s.mtimeMs, s.birthtimeMs) }] : []; } catch { return []; } });
  if (name.length) { const hit = p => name.filter(w => path.relative(HOME, p.file).toLowerCase().includes(stem(w))).length; found = found.map(p => ({ ...p, hits: hit(p) })).filter(p => p.hits).sort((a, b) => b.hits - a.hits || b.at - a.at); }
  // The day a photo was taken is written inside it. The file's own date is often just when it was downloaded.
  if ((from || to) && found.length) {
    const taken = await host.screen.call({ do: 'pictures', files: found.slice(0, 600).map(p => p.file), max: 0 }, 40);
    if (Array.isArray(taken)) taken.forEach((t, i) => { const at = Date.parse(t.taken); if (at) { found[i].at = at; found[i].real = true; } });
    found = found.filter(p => (!from || p.at >= from) && (!to || p.at < to + 86400000));
  }
  if (!name.length || from || to) found.sort((a, b) => b.at - a.at);
  if (!found.length) return `No photos match, out of ${all.length} pictures. ${name.length ? 'This looks at file and folder names, not at what is in the picture. Try dates, or no name.' : ''}`;
  const shown = found.slice(0, 24);
  const small = await host.screen.call({ do: 'pictures', files: shown.map(p => p.file), max: 220 }, 40);
  host.gallery(shown.map((p, i) => ({ file: p.file, data: Array.isArray(small) ? small[i].data : '' })));
  const folders = new Map();
  for (const p of found) { const d = short(path.dirname(p.file)); folders.set(d, (folders.get(d) || 0) + 1); }
  return cap(`Found ${found.length}. The user now sees ${shown.length} of them as small pictures they can open, so do not list them all.\nBy folder: ${[...folders].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([d, n]) => `${d} ${n}`).join(', ')}\n${shown.slice(0, 12).map(p => `${short(p.file)} (${new Date(p.at).toLocaleDateString('sv')}${p.real ? ', taken' : ''})`).join('\n')}\nYou matched names and dates only. To know what a picture shows, use look_at_picture on it.`, 3000);
}

module.exports = { FIND_TOOLS, findProject, openCode, findPhotos, IMAGE };

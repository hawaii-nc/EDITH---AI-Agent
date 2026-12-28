// Finding, making, moving and throwing away files anywhere in the user's own folders.
const fs = require('fs');
const path = require('path');
const { reach, isAnchor, isSecret, short, HOME } = require('./safety');
const { tool, str, cap, powershell, SKIP } = require('./common');
const { checkSection } = require('./figures');
const { writeDocument, readDocument, WRITES, READS } = require('./office');

const FILE_TOOLS = [
  tool('find_files', 'Find files or folders by name anywhere in the user\'s folders, newest first. Use * for any text.', { name: str, folder: str }, ['name']),
  tool('list_folder', 'What is in a folder.', { folder: str }),
  tool('read_file', 'Read a file, 120 lines at a time. Also reads Word, Excel, PowerPoint and PDF.', { path: str, start_line: { type: 'integer' } }, ['path']),
  tool('create_file', 'Create a finished file; its folders are made too. For .docx, .pdf and .pptx write Markdown (in .pptx each # heading starts a slide). For .xlsx write CSV, with formulas like =SUM(B2:B9). For anything else write the exact text. Never type sample data here: create a short script that makes it.', { path: str, content: str }),
  tool('edit_file', 'Replace old_text (must appear exactly once) with new_text in a text file. Writing is slow: for a piece longer than 4 lines, give old_text as only its first line, a line with just ..., and its last line.', { path: str, old_text: str, new_text: str }),
  tool('make_folders', 'Create folders.', { paths: { type: 'array', items: str } }),
  tool('move_files', 'Move or rename files. from may use *, such as Downloads/*.pdf. End to with / to move into a folder. Give all moves in one call; the user approves them once.', { moves: { type: 'string', description: 'One per line: Downloads/*.pdf -> Documents/PDFs/' } }),
  tool('trash', 'Send files or folders to the Recycle Bin. The user must approve.', { paths: { type: 'array', items: str } })
];

const size = n => n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.ceil(n / 1000)} KB`;
const day = ms => new Date(ms).toLocaleDateString('sv');
const pattern = name => new RegExp(`^${name.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'i');
const hidden = name => name.startsWith('.') || SKIP.has(name) || isSecret(name);
const place = host => host.root || path.join(HOME, 'Edith');

// Nearest folders first, so the likely answers come before the time runs out.
function find(base, args) {
  const name = String(args.name || '').trim();
  if (!name) return 'Give a name to look for.';
  const start = args.folder ? reach(base, args.folder).full : HOME;
  const match = pattern(name.includes('*') ? name : `*${name}*`);
  const words = name.toLowerCase().split(/[\s*_-]+/).filter(w => w.length > 1);
  const queue = start === HOME ? [base, ...['Desktop', 'Documents', 'Downloads'].map(n => path.join(HOME, n)), HOME] : [start];
  const seen = new Set();
  const hits = [];
  const close = [];
  const until = Date.now() + 6000;
  while (queue.length && Date.now() < until && hits.length < 400) {
    const dir = queue.shift();
    if (seen.has(dir.toLowerCase())) continue;
    seen.add(dir.toLowerCase());
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      if (hidden(entry.name) || (dir === HOME && /^(appdata|ntuser)/i.test(entry.name))) continue;
      const full = path.join(dir, entry.name);
      if (match.test(entry.name)) hits.push(full);
      else if (words.length > 1 && words.every(w => entry.name.toLowerCase().includes(w))) close.push(full);
      if (entry.isDirectory()) queue.push(full);
    }
  }
  const rows = [...new Set(hits.length ? hits : close)].flatMap(full => { try { const s = fs.statSync(full); return [{ full, at: s.mtimeMs, text: `${short(full)}${s.isDirectory() ? '/' : ` (${size(s.size)}, ${day(s.mtimeMs)})`}` }]; } catch { return []; } }).sort((a, b) => b.at - a.at);
  if (!rows.length) return `Nothing named like "${name}" in ${start === HOME ? 'your folders' : short(start)}. It does not exist there, so do not look again; create it or ask.`;
  return rows.slice(0, 25).map(r => r.text).join('\n') + (rows.length > 25 ? `\n...and ${rows.length - 25} more` : '');
}

function list(base, folder) {
  const { full } = reach(base, folder || '.');
  if (!fs.existsSync(full) || !fs.statSync(full).isDirectory()) return `There is no folder ${short(full)}.`;
  const entries = fs.readdirSync(full, { withFileTypes: true }).filter(e => !hidden(e.name) && !/^(desktop|thumbs)\.(ini|db)$/i.test(e.name) && !(full === HOME && /^(appdata|ntuser)/i.test(e.name)));
  const folders = entries.filter(e => e.isDirectory()).map(e => `${e.name}/`);
  const files = entries.filter(e => e.isFile()).flatMap(e => { try { const s = fs.statSync(path.join(full, e.name)); return [{ name: e.name, size: s.size, at: s.mtimeMs }]; } catch { return []; } }).sort((a, b) => b.at - a.at);
  if (!entries.length) return `${short(full)} is empty.`;
  const kinds = new Map();
  for (const f of files) { const ext = path.extname(f.name).toLowerCase() || '(no type)'; kinds.set(ext, (kinds.get(ext) || 0) + 1); }
  const many = files.length > 40;
  return cap([`${short(full)}: ${folders.length} folders, ${files.length} files`, ...folders.slice(0, 40),
    ...(many ? [`By type: ${[...kinds].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')}`, 'Newest:'] : []),
    ...files.slice(0, many ? 30 : 40).map(f => `${f.name} (${size(f.size)}, ${day(f.at)})`)].join('\n'), 4000);
}

async function read(base, args) {
  const { full } = reach(base, args.path);
  if (!fs.existsSync(full)) return `There is no file ${short(full)}. Use find_files with part of its name.`;
  if (fs.statSync(full).isDirectory()) return list(base, args.path);
  if (fs.statSync(full).size > 40e6) return 'That file is too big to read.';
  const text = READS.test(full) ? await readDocument(full) : fs.readFileSync(full, 'utf8');
  if (!READS.test(full) && text.includes('\0')) return 'That is not a text file. Use open to show it to the user.';
  const lines = text.split('\n');
  const start = Math.max(1, Number(args.start_line) || 1);
  return cap(`(${short(full)}, lines ${start}-${Math.min(lines.length, start + 119)} of ${lines.length})\n${lines.slice(start - 1, start + 119).join('\n')}`, 6000);
}

async function create(base, args, host, signal) {
  const { full, free } = reach(base, args.path);
  let content = String(args.content ?? '');
  // Only for write-ups made after looking things up online.
  const check = host.online && /\.(docx|pdf|md)$/i.test(full) ? checkSection(content, host.facts || '') : null;
  if (check) content += check.text;
  const warn = check ? ` ${check.count} figures in it were not in anything you read, so a list of them was added at the end of the document. The report is finished: do not edit or rewrite it for this. Just tell the user plainly that those need checking; do not call them verified.` : '';
  const exists = fs.existsSync(full);
  if (/\.(kicad_\w+|fcstd)$/i.test(full)) return 'That is a CAD file, not text. Use the kicad or freecad tools.';
  if (/\.(doc|xls|ppt|png|jpe?g|gif|zip|mp[34])$/i.test(full)) return 'You cannot write that kind of file. Use .docx, .xlsx, .pptx, .pdf or a text file.';
  if (exists && fs.statSync(full).isDirectory()) return 'That is a folder.';
  if (exists && host.isDirty(full)) return 'Not changed: that file has unsaved changes. Ask the user to save it first.';
  if (exists && !WRITES.test(full) && /[\0\uFFFD]/.test(fs.readFileSync(full, 'utf8'))) return 'Not changed: the file there now is not plain text. Use another name.';
  if ((exists || !free) && !await host.approve({ kind: exists ? 'edit' : 'create', title: `${exists ? 'Replace' : 'Create'} ${short(full)}`, before: '', after: cap(content, 6000) })) return 'The user said no to this file.';
  if (signal.aborted) return 'Stopped by the user.';
  if (WRITES.test(full)) {
    const { data, note } = await writeDocument(full, content, signal);
    if (signal.aborted) return 'Stopped by the user.';
    host.saveBinary(full, data);
    host.made(full);
    return `${exists ? 'Replaced' : 'Created'} ${short(full)}${note ? ` (${note})` : ''}. The user sees a button to open it.${warn}`;
  }
  host.save(full, exists ? fs.readFileSync(full, 'utf8') : null, content);
  if (host.wrote) host.wrote.add(full);
  host.made(full);
  return `${exists ? 'Replaced' : 'Created'} ${short(full)}.${warn}`;
}

// Old text given as its first line, "..." and its last line: finds the whole piece. Only if there is exactly one it can be.
function whole(text, old) {
  const rows = old.split('\n');
  const at = rows.findIndex(r => r.trim() === '...');
  if (at < 0 || rows.filter(r => r.trim() === '...').length !== 1) return null;
  const trim = part => part.join('\n').replace(/^\n+|\n+$/g, '');
  const [head, tail] = [trim(rows.slice(0, at)), trim(rows.slice(at + 1))];
  if (head.trim().length < 3 || !tail.trim()) return 'Not edited: give the first line, then ..., then the last line of the piece.';
  // Whole lines only, so "x = 1" is not found inside "max = 10".
  const lines = text.split('\n');
  const found = (part, from) => { const p = part.split('\n'); const hits = []; for (let i = from; i + p.length <= lines.length; i++) if (p.every((l, k) => lines[i + k].trimEnd() === l.trimEnd())) hits.push(i); return hits; };
  const starts = found(head, 0);
  if (starts.length !== 1) return `Not edited: the first line was found ${starts.length} times. Copy it exactly with its spaces, or give two lines before the ...`;
  const ends = found(tail, starts[0] + head.split('\n').length);
  if (ends.length !== 1) return `Not edited: the last line was found ${ends.length} times after the first. Copy it exactly with its spaces, or give two lines after the ...`;
  const last = ends[0] + tail.split('\n').length;
  if (last - starts[0] > 150) return 'Not edited: that is more than 150 lines. Change a smaller piece.';
  return { before: lines.slice(0, starts[0]).join('\n') + (starts[0] ? '\n' : ''), old: lines.slice(starts[0], last).join('\n'), after: (lines[last - 1].endsWith('\r') ? '\r' : '') + (last < lines.length ? '\n' : '') + lines.slice(last).join('\n') };
}

async function edit(base, args, host, signal) {
  const { full } = reach(base, args.path);
  if (!fs.existsSync(full)) return `There is no file ${short(full)}.`;
  if (READS.test(full)) return 'That is a document, not plain text. Read it, then use create_file with the whole new version.';
  if (/\.(kicad_\w+|fcstd)$/i.test(full)) return 'That is a CAD file, not text. Use the kicad or freecad tools.';
  if (host.isDirty(full)) return 'Not edited: that file has unsaved changes. Ask the user to save it first.';
  const before = fs.readFileSync(full, 'utf8');
  if (before.includes('\uFFFD') || before.includes('\0')) return 'Not edited: that is not a plain text file.';
  const eol = before.includes('\r\n') ? '\r\n' : '\n';
  const fix = text => String(text ?? '').replace(/\r?\n/g, eol);
  let parts = before.split(fix(args.old_text));
  let old = String(args.old_text ?? '');
  if (old && parts.length === 1) {
    const piece = whole(before, old.replace(/\r\n/g, '\n'));
    if (typeof piece === 'string') return piece;
    // The card shows the user everything that goes, not the short form.
    if (piece) { parts = [piece.before, piece.after]; old = piece.old; }
  }
  if (!args.old_text || parts.length !== 2) return `Not edited: old_text was found ${args.old_text ? parts.length - 1 : 0} times. Read the file and use an exact, unique piece.`;
  if (!await host.approve({ kind: 'edit', title: `Change ${short(full)}`, before: old.replace(/\r/g, ''), after: String(args.new_text ?? '') })) return 'The user said no to this edit.';
  if (signal.aborted) return 'Stopped by the user.';
  if (fs.readFileSync(full, 'utf8') !== before || host.isDirty(full)) return 'Not edited: the file changed while waiting. Read it again.';
  host.save(full, before, parts.join(fix(args.new_text)));
  if (host.wrote) host.wrote.add(full);
  return 'Edited.';
}

async function folders(base, args, host) {
  const wanted = [].concat(args.paths || []).slice(0, 40).map(p => reach(base, p));
  if (!wanted.length) return 'Give at least one folder.';
  const ask = wanted.filter(w => !w.free && !fs.existsSync(w.full));
  if (ask.length && !await host.approve({ kind: 'create', title: 'Make folders', after: ask.map(w => short(w.full)).join('\n') })) return 'The user said no.';
  wanted.forEach(w => host.makeFolder(w.full));
  host.made(wanted[0].full);
  return `Made ${wanted.map(w => short(w.full)).join(', ')}.`;
}

// Turns names with * into the files they mean. Each one is checked on its own.
function expand(base, given) {
  const text = String(given || '');
  const name = path.basename(text);
  if (!/[*?]/.test(name)) return [reach(base, text).full];
  const dir = reach(base, path.dirname(text)).full;
  const match = pattern(name);
  return fs.readdirSync(dir, { withFileTypes: true }).filter(e => e.isFile() && match.test(e.name) && !hidden(e.name) && !/^(desktop|thumbs)\.(ini|db)$/i.test(e.name)).map(e => reach(base, path.join(dir, e.name)).full);
}

const readMoves = given => typeof given === 'string' ? given.split('\n').map(l => l.replace(/^\s*[-*]\s+/, '').split(/\s*(?:->|→|=>)\s*/)).filter(p => p.length === 2 && p[0].trim() && p[1].trim()).map(([from, to]) => ({ from: from.trim(), to: to.trim() })) : [].concat(given || []);
async function move(base, args, host, signal) {
  const plan = [];
  const problems = [];
  for (const m of readMoves(args.moves).slice(0, 100)) {
    const into = /[\\/]$/.test(String(m.to)) || /[*?]/.test(path.basename(String(m.from)));
    const target = reach(base, String(m.to).replace(/[\\/]+$/, '') || '.').full;
    for (const from of expand(base, m.from)) {
      const to = into || (fs.existsSync(target) && fs.statSync(target).isDirectory()) ? path.join(target, path.basename(from)) : target;
      if (from.toLowerCase() === to.toLowerCase() && from === to) continue;
      if (!fs.existsSync(from)) problems.push(`${short(from)} does not exist`);
      else if (isAnchor(base, from)) problems.push(`${short(from)} is a main folder and stays where it is`);
      else if ((fs.existsSync(to) && from.toLowerCase() !== to.toLowerCase()) || plan.some(p => p.to.toLowerCase() === to.toLowerCase())) problems.push(`${short(to)} already exists, so ${path.basename(from)} stays`);
      else plan.push({ from, to });
    }
  }
  if (!plan.length) return `Nothing to move. ${problems.slice(0, 8).join('; ')}`;
  if (plan.length > 500) return 'That is more than 500 files. Do it in smaller parts.';
  const groups = new Map();
  for (const p of plan) { const key = `${short(path.dirname(p.from))} -> ${short(path.dirname(p.to))}`; groups.set(key, [...(groups.get(key) || []), path.basename(p.from) === path.basename(p.to) ? path.basename(p.from) : `${path.basename(p.from)} becomes ${path.basename(p.to)}`]); }
  if (!await host.approve({ kind: 'move', title: `Move ${plan.length} ${plan.length === 1 ? 'item' : 'items'}`, after: [...groups].map(([k, names]) => `${k}\n${names.map(n => `  ${n}`).join('\n')}`).join('\n\n') })) return 'The user said no to these moves.';
  if (signal.aborted) return 'Stopped by the user.';
  let done = 0;
  for (const p of plan) {
    try { if (fs.existsSync(p.to) && p.from.toLowerCase() !== p.to.toLowerCase()) throw new Error('already exists'); host.move(p.from, p.to); done++; } catch (error) { problems.push(`${path.basename(p.from)} stayed (${error.code === 'EBUSY' || error.code === 'EPERM' ? 'it is open in another program' : error.message})`); }
  }
  host.made(path.dirname(plan[0].to));
  return `Moved ${done} of ${plan.length}. Undo puts them back.${problems.length ? ` Not moved: ${problems.slice(0, 8).join('; ')}.` : ''}`;
}

const BIN = `Add-Type -AssemblyName Microsoft.VisualBasic
foreach ($p in ($env:EDITH_PATHS -split '\\|')) { try {
  if (Test-Path -LiteralPath $p -PathType Container) { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($p,'OnlyErrorDialogs','SendToRecycleBin') } else { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($p,'OnlyErrorDialogs','SendToRecycleBin') } } catch { "Could not remove $p" } }`;
async function trash(base, args, host, signal) {
  const all = [...new Set([].concat(args.paths || []).flatMap(p => expand(base, p)))].filter(p => fs.existsSync(p));
  if (!all.length) return 'None of those exist.';
  if (all.length > 100) return 'That is more than 100 files. Do it in smaller parts.';
  if (all.some(p => isAnchor(base, p))) return 'Blocked by a fail-safe: that is a main folder.';
  const row = p => { const s = fs.statSync(p); if (!s.isDirectory()) return `${short(p)} (${size(s.size)})`; let n = 0; try { n = fs.readdirSync(p, { recursive: true }).length; } catch { /* unreadable */ } return `${short(p)}/ with ${n} things inside`; };
  if (!await host.approve({ kind: 'delete', title: `Send ${all.length} ${all.length === 1 ? 'item' : 'items'} to the Recycle Bin`, after: all.map(row).join('\n') })) return 'The user said no.';
  if (signal.aborted) return 'Stopped by the user.';
  await powershell(BIN, { signal, env: { EDITH_PATHS: all.join('|') }, seconds: 60 });
  const left = all.filter(p => fs.existsSync(p));
  return `${all.length - left.length} of ${all.length} are in the Recycle Bin, where the user can restore them.${left.length ? ` Still there: ${left.map(short).join(', ')}.` : ''}`;
}

const JOBS = {
  find_files: (b, a) => find(b, a), list_folder: (b, a) => list(b, a.folder), read_file: read, create_file: create, edit_file: edit, make_folders: folders, move_files: move, trash
};
module.exports = { FILE_TOOLS, JOBS, place, readMoves };

// KiCad and FreeCAD. The measuring is done by those programs' own checkers, so Edith only has to explain the result.
const fs = require('fs');
const os = require('os');
const path = require('path');
const safety = require('./safety');
const { run, walk, cap, tool, str } = require('./common');
const { notePlaces } = require('./web');
const { NEW_TOOLS, findPart, design, draw, readParts, readNets } = require('./kicad-new');

const newest = (folders, file) => folders
  .flatMap(f => { try { return fs.readdirSync(f.in).filter(n => f.match.test(n)).map(n => path.join(f.in, n)); } catch { return []; } })
  .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
  .map(d => path.join(d, 'bin', file)).find(f => fs.existsSync(f));
const programs = [process.env.ProgramFiles || 'C:\\Program Files', path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Programs')];
const kicad = (file = 'kicad-cli.exe') => newest(programs.map(p => ({ in: path.join(p, 'KiCad'), match: /^\d+\.\d+$/ })), file);
const freecad = (file = 'python.exe') => newest(programs.map(p => ({ in: p, match: /^FreeCAD/i })), file);

const KICAD_TOOLS = [
  tool('kicad_check', 'Run KiCad\'s own checks (ERC on the schematic, DRC on the board) and summarise every problem. Changes nothing. Use this FIRST when asked if a board or schematic is right. folder: only if the project is not the current one.', { folder: str }, []),
  tool('kicad_circuit', 'Look up the circuit: with find, one part (R5, U1), value or net and everything it connects to. Without find, the list of parts and nets.', { find: str }, []),
  tool('kicad_set_value', 'Change one part\'s value in the schematic, such as R5 to 10k. Finds the part itself, so no search is needed first. The user approves it.', { ref: str, value: str }),
  tool('kicad_export', 'Make files from the KiCad project in a new exports folder.', { what: { type: 'string', enum: ['gerbers', 'schematic_pdf', 'step', 'bom'] } }),
  ...NEW_TOOLS
];
const FREECAD_TOOLS = [
  tool('freecad_model', 'Read a FreeCAD file: size, weight, errors and every dimension that can be changed.', { file: str }),
  tool('freecad_change', 'Change one dimension of a FreeCAD file and save the result as a new file. Get the names from freecad_model first.', { file: str, object: str, property: str, value: { type: 'string', description: 'With its unit, such as 12 mm' } }),
  tool('freecad_make', 'Build a new 3D part in FreeCAD. Millimetres. Code is Python with no imports and no saving, using only: box(name, length, width, height, x, y, z) from its corner; cylinder(name, radius, height, x, y, z, axis) from the centre of its base along axis "x", "y" or "z"; cut(name, base, tool, ...); join(name, part, ...); round_edges(name, part, radius, axis). Each returns the part. Make cutting tools stick out 1 mm past both faces.', { name: str, code: str })
];

// The same list in every chat, so Ollama can reuse what it has already read.
const cadTools = () => [...(kicad() ? KICAD_TOOLS : []), ...(freecad() ? FREECAD_TOOLS : [])];

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'edith-cad-'));
const clean = dir => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* still in use: Windows clears it later */ } };

// ---------- KiCad ----------

function project(root) {
  const found = walk(root).filter(f => /\.kicad_pro$/i.test(f)).sort((a, b) => a.split('/').length - b.split('/').length);
  if (!found.length) throw new Error('There is no KiCad project in this folder. If the user has one, use find_files with *.kicad_pro once and pass its folder. If they want a new circuit, use kicad_new.');
  const base = path.join(root, found[0].replace(/\.kicad_pro$/i, ''));
  const has = ext => fs.existsSync(base + ext) ? base + ext : null;
  return { name: path.basename(base), base, sch: has('.kicad_sch'), pcb: has('.kicad_pcb'), others: found.slice(1) };
}

function summarise(title, list) {
  const groups = new Map();
  for (const v of list) {
    if (v.excluded) continue;
    const key = `${v.severity} ${v.type}`;
    if (!groups.has(key)) groups.set(key, { ...v, count: 0, examples: [] });
    const g = groups.get(key);
    g.count++;
    if (g.examples.length < 3) g.examples.push((v.items || []).slice(0, 2).map(i => `${i.description}${i.pos ? ` at (${Math.round(i.pos.x * 10) / 10}, ${Math.round(i.pos.y * 10) / 10})` : ''}`).join(' <-> '));
  }
  const rows = [...groups.values()].sort((a, b) => (a.severity === 'error' ? 0 : 1) - (b.severity === 'error' ? 0 : 1) || b.count - a.count);
  const total = kind => rows.filter(r => r.severity === kind).reduce((n, r) => n + r.count, 0);
  if (!rows.length) return `${title}: no problems found.`;
  return `${title}: ${total('error')} errors, ${total('warning')} warnings.\n${rows.map(r => `- ${r.severity} x${r.count}: ${r.description}\n    ${r.examples.join('\n    ')}`).join('\n')}`;
}

async function check(root, signal) {
  const p = project(root);
  const dir = temp();
  const report = async (args, file) => {
    const out = path.join(dir, file);
    const result = await run(kicad(), [...args, '--format', 'json', '--severity-error', '--severity-warning', '-o', out], { signal, seconds: 90 });
    try { return JSON.parse(fs.readFileSync(out, 'utf8')); } catch { throw new Error(`KiCad could not check it: ${result.text}`); }
  };
  try {
    const [erc, drc] = await Promise.all([
      p.sch ? report(['sch', 'erc', p.sch], 'erc.json') : null,
      p.pcb ? report(['pcb', 'drc', p.pcb, '--schematic-parity'], 'drc.json') : null
    ]);
    // Until KiCad has been opened once, it warns about every part's library. That says nothing about the design.
    let unset = 0;
    const real = list => (list || []).filter(v => { const setup = /configuration does not include the (footprint|symbol) library/i.test(v.description); if (setup) unset++; return !setup; });
    const parts = [`KiCad project ${p.name}, as last saved. KiCad measured this. Explain it; do not redo it or invent results. Positions are in mm.`];
    parts.push(erc ? summarise('Schematic (ERC)', real(erc.sheets.flatMap(s => s.violations))) : 'There is no schematic yet.');
    if (drc) {
      const text = fs.readFileSync(p.pcb, 'utf8');
      const count = word => (text.match(new RegExp(`^\\s*\\(${word}\\b`, 'gm')) || []).length;
      const placed = count('footprint');
      parts.push(placed ? `Board: ${placed} parts, ${count('segment')} track pieces, ${count('via')} vias.` : 'The board file is empty: layout has not started.');
      if (placed) {
        parts.push(summarise('Board (DRC)', real(drc.violations)), summarise('Not routed yet', drc.unconnected_items || []));
        parts.push(summarise('Board does not match schematic', drc.schematic_parity || []));
      }
    } else parts.push('There is no board layout yet.');
    const errors = list => real(list).filter(v => v.severity === 'error' && !v.excluded).length;
    const open = drc ? (drc.unconnected_items || []).filter(v => !v.excluded).length : 0;
    const wrong = [[erc ? errors(erc.sheets.flatMap(s => s.violations)) : 0, 'schematic errors'], [drc ? errors(drc.violations) : 0, 'board errors'], [open, 'missing connections'], [drc ? errors(drc.schematic_parity) : 0, 'mismatches with the schematic']].filter(([n]) => n);
    const laidOut = drc && !/has not started/.test(parts.join());
    parts.splice(1, 0, wrong.length ? `VERDICT: not ready to order. ${wrong.map(([n, what]) => `${n} ${what}`).join(', ')}. Say this plainly first.`
      : `VERDICT: KiCad finds no errors${laidOut ? ' and no missing connections' : ', but there is no finished board yet'}. KiCad cannot judge whether the design itself is right.`);
    if (unset) parts.push('KiCad\'s part libraries are not set up on this computer yet, which is harmless here. Opening KiCad once fixes it.');
    if (p.others.length) parts.push(`Other KiCad projects here, not checked: ${p.others.join(', ')}`);
    return cap(parts.join('\n\n'), 4500);
  } finally { clean(dir); }
}

const plain = text => String(text ?? '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const attr = (text, name) => plain((text.match(new RegExp(`\\b${name}="([^"]*)"`)) || [])[1]);

async function netlist(sch, signal) {
  const dir = temp();
  const out = path.join(dir, 'net.xml');
  try {
    const result = await run(kicad(), ['sch', 'export', 'netlist', '--format', 'kicadxml', '-o', out, sch], { signal, seconds: 60 });
    if (!fs.existsSync(out)) throw new Error(`KiCad could not read the schematic: ${result.text}`);
    const xml = fs.readFileSync(out, 'utf8');
    const parts = [...xml.matchAll(/<comp ([^>]*)>([\s\S]*?)<\/comp>/g)].map(m => ({
      ref: attr(m[1], 'ref'), value: plain((m[2].match(/<value>([^<]*)/) || [])[1]), footprint: plain((m[2].match(/<footprint>([^<]*)/) || [])[1])
    }));
    const nets = [...xml.matchAll(/<net ([^>]*)>([\s\S]*?)<\/net>/g)].map(m => ({
      name: attr(m[1], 'name'), pins: [...m[2].matchAll(/<node ([^>]*?)\/?>/g)].map(n => ({ ref: attr(n[1], 'ref'), pin: attr(n[1], 'pin'), does: attr(n[1], 'pinfunction') }))
    }));
    return { parts, nets };
  } finally { clean(dir); }
}

async function circuit(root, find, signal) {
  const p = project(root);
  if (!p.sch) return 'There is no schematic yet.';
  const { parts, nets } = await netlist(p.sch, signal);
  const value = new Map(parts.map(c => [c.ref, c.value]));
  const pin = n => `${n.ref}.${n.pin}${n.does && n.does !== n.pin ? ` ${n.does}` : ''} (${value.get(n.ref) || '?'})`;
  const list = (pins, max) => pins.slice(0, max).map(pin).join(', ') + (pins.length > max ? ` and ${pins.length - max} more` : '');
  const key = String(find || '').trim().toLowerCase();
  if (!key) {
    const groups = new Map();
    for (const c of parts) groups.set(c.value, [...(groups.get(c.value) || []), c.ref]);
    const named = nets.filter(n => n.pins.length > 1 && !/^(Net-|unconnected-)/.test(n.name)).sort((a, b) => b.pins.length - a.pins.length);
    return cap(`${p.name}: ${parts.length} parts\n${[...groups].map(([v, refs]) => `- ${v}: ${refs.join(', ')}`).join('\n')}\n\nNamed nets (pins): ${named.map(n => `${n.name} (${n.pins.length})`).join(', ') || 'none'}`, 4500);
  }
  const exact = parts.filter(c => c.ref.toLowerCase() === key);
  const hits = exact.length ? exact : parts.filter(c => c.value.toLowerCase().includes(key)).slice(0, 4);
  const lines = hits.map(c => `${c.ref} = ${c.value}${c.footprint ? `, ${c.footprint}` : ', no footprint'}\n${nets.flatMap(n => n.pins.filter(x => x.ref === c.ref).map(x => {
    const rest = n.pins.filter(y => y !== x);
    return `  pin ${x.pin}${x.does && x.does !== x.pin ? ` ${x.does}` : ''}: ${rest.length ? `net ${n.name} -> ${list(rest, 6)}` : 'not connected'}`;
  })).join('\n')}`);
  if (!exact.length) {
    const byName = nets.filter(n => n.name.toLowerCase().replace(/^\//, '') === key);
    for (const n of (byName.length ? byName : nets.filter(x => x.name.toLowerCase().includes(key))).slice(0, 4)) lines.push(`Net ${n.name}: ${list(n.pins, 25)}`);
  }
  if (lines.length) lines.push('Pins shown without a name: KiCad does not say what they do, so do not guess; the datasheet does.');
  return cap(lines.join('\n') || `Nothing in the schematic matches "${find}".`, 4500);
}

async function setValue(root, args, host, signal) {
  const p = project(root);
  const ref = String(args.ref || '').trim();
  const value = String(args.value || '').trim();
  if (!/^[A-Za-z]+\d+$/.test(ref)) return 'Give one part, such as R5.';
  if (!/^[^"\\\r\n()]{1,60}$/.test(value)) return 'That is not a plain value.';
  const found = [];
  for (const file of walk(path.dirname(p.base)).filter(f => /\.kicad_sch$/i.test(f)).map(f => path.join(path.dirname(p.base), f))) {
    const text = fs.readFileSync(file, 'utf8');
    for (const m of text.matchAll(new RegExp(`\\(property "Reference" "${ref}"[\\s\\S]*?\\(property "Value" "((?:[^"\\\\]|\\\\.)*)"`, 'g'))) found.push({ file, text, at: m.index + m[0].length - m[1].length - 1, old: m[1] });
  }
  if (found.length !== 1) return `Not changed: ${ref} was found ${found.length} times in the schematic. It has to be changed in KiCad.`;
  const { file, text, at, old } = found[0];
  const locked = () => fs.existsSync(path.join(path.dirname(file), `~${path.basename(file)}.lck`));
  if (locked()) return 'Not changed: that schematic is open in KiCad, which would overwrite the change. Ask the user to close it, or to change the value there.';
  if (!await host.approve({ kind: 'edit', title: `Change ${ref} in ${path.basename(file)}`, before: `${ref} = ${old}`, after: `${ref} = ${value}` })) return 'The user said no to this change.';
  if (signal.aborted) return 'Stopped by the user.';
  if (locked() || fs.readFileSync(file, 'utf8') !== text) return 'Not changed: the schematic changed or was opened while waiting.';
  host.save(file, text, text.slice(0, at) + value + text.slice(at + old.length));
  // KiCad reads it back. If it does not see the new value, the old file goes back.
  let now;
  try { now = (await netlist(p.sch, new AbortController().signal)).parts.find(c => c.ref === ref); } catch { /* unreadable */ }
  if (!now || now.value !== value) { fs.writeFileSync(file, text); return 'Not changed: KiCad could not read the result, so the old schematic was put back.'; }
  return `${ref} was ${old}, now ${value}. KiCad reads it correctly.${p.pcb ? ' The board still has the old value until the user runs "Update PCB from Schematic" in KiCad.' : ''}`;
}

async function exportFiles(root, what, host, signal) {
  const p = project(root);
  const source = what === 'gerbers' || what === 'step' ? p.pcb : p.sch;
  if (!['gerbers', 'schematic_pdf', 'step', 'bom'].includes(what)) return 'Choose gerbers, schematic_pdf, step or bom.';
  if (!source) return 'The project does not have that part yet.';
  const stamp = new Date().toLocaleString('sv').replace(/:/g, '').replace(' ', '-');
  const out = safety.inside(root, path.join(path.relative(root, path.dirname(p.base)), 'exports', `${p.name}-${what}-${stamp}`));
  const place = path.relative(root, out).replace(/\\/g, '/');
  if (!await host.approve({ kind: 'command', title: `Export ${what.replace('_', ' ')} for ${p.name}`, after: `Into a new folder: ${place}` })) return 'The user said no.';
  if (signal.aborted) return 'Stopped by the user.';
  fs.mkdirSync(out, { recursive: true });
  const jobs = {
    gerbers: [['pcb', 'export', 'gerbers', '-o', `${out}/`, source], ['pcb', 'export', 'drill', '-o', `${out}/`, source]],
    schematic_pdf: [['sch', 'export', 'pdf', '-o', path.join(out, `${p.name}.pdf`), source]],
    step: [['pcb', 'export', 'step', '--subst-models', '-o', path.join(out, `${p.name}.step`), source]],
    bom: [['sch', 'export', 'bom', '-o', path.join(out, `${p.name}-bom.csv`), source]]
  }[what];
  for (const job of jobs) {
    const result = await run(kicad(), job, { signal, seconds: 180 });
    if (result.code !== 0) return `The export failed: ${result.text}`;
  }
  const made = fs.readdirSync(out);
  if (what === 'gerbers' && !made.some(f => /\.drl$/i.test(f))) return `The export to ${place} has no drill file, so it is not ready to order.`;
  return `Exported ${made.length} files to ${place}: ${what === 'gerbers' ? 'the copper, mask and silkscreen layers and the drill file' : made.join(', ')}.${what === 'gerbers' ? ' Exporting does not check the board. Say so unless kicad_check came back clean in this chat.' : ''}`;
}

// ---------- FreeCAD ----------

async function job(work, signal, seconds = 120) {
  const dir = temp();
  try {
    fs.writeFileSync(path.join(dir, 'job.json'), JSON.stringify(work));
    const result = await run(freecad(), ['-I', path.join(__dirname, 'cad.py'), path.join(dir, 'job.json'), path.join(dir, 'answer.json')], { signal, seconds });
    if (!fs.existsSync(path.join(dir, 'answer.json'))) return { error: `FreeCAD stopped: ${result.text}` };
    return JSON.parse(fs.readFileSync(path.join(dir, 'answer.json'), 'utf8'));
  } finally { clean(dir); }
}

function part(root, name) {
  const file = safety.reach(root, name).full;
  if (!/\.fcstd$/i.test(file) || !fs.existsSync(file)) throw new Error('That is not a FreeCAD file in this project.');
  return file;
}
const relative = (root, file) => path.relative(root, file).replace(/\\/g, '/');

async function change(root, args, host, signal) {
  const file = part(root, args.file);
  const [object, property, value] = [args.object, args.property, args.value].map(x => String(x ?? '').trim());
  if (!object || !property || !/^-?[\d.]+\s*(mm|cm|m|in|deg|°)?$/i.test(value)) return 'Give the object, the property and a number with its unit, such as 12 mm.';
  if (!await host.approve({ kind: 'command', title: `Change ${path.basename(file)}`, after: `${object}.${property} = ${value}\nThe result is saved as a new file. The original stays as it is.` })) return 'The user said no to this change.';
  if (signal.aborted) return 'Stopped by the user.';
  const answer = await job({ do: 'change', file, object, property, value }, signal);
  return answer.error ? `Not changed: ${answer.error}` : `Saved as ${relative(root, answer.saved)}. The original is untouched.\n${cap(answer.text, 3500)}`;
}

async function make(root, args, host, signal) {
  const name = String(args.name || '').replace(/\.fcstd$/i, '').trim();
  const code = String(args.code || '').trim();
  if (!/^[\w][\w -]{0,39}$/.test(name) || !code || code.length > 6000) return 'Give a short plain name and the code.';
  const checked = await job({ do: 'check', code }, signal, 60);
  if (checked.error) return `Not built: ${checked.error}. Fix the code and try once more.`;
  if (!await host.approve({ kind: 'command', title: `Build the part ${name} in FreeCAD`, after: code })) return 'The user said no to this part.';
  if (signal.aborted) return 'Stopped by the user.';
  const answer = await job({ do: 'make', folder: root, name, code }, signal);
  if (!answer.error) host.made(answer.saved);
  return answer.error ? `Not built: ${answer.error}` : `Built and saved as ${relative(root, answer.saved)}, with a STEP copy. In two or three sentences: compare these measured sizes with what the user asked for, then offer to open it. Add no figures or standards that are not listed here or in the request.\n${cap(answer.text, 3500)}`;
}

async function newProject(base, args, host, signal) {
  const name = String(args.name || '').trim().replace(/\s+/g, '-');
  if (!/^[A-Za-z0-9][\w-]{0,39}$/.test(name)) return 'Give a short plain name, such as buck-5v.';
  // A correction only needs what changed; the rest comes from the last try.
  const last = host.draft && host.draft.name === name ? host.draft : { parts: [], nets: [] };
  const given = { parts: readParts(args.parts), nets: readNets(args.nets) };
  const id = x => String(x || '').trim().toLowerCase();
  const draft = host.draft = { name, folder: args.folder || last.folder,
    parts: [...last.parts.filter(p => !given.parts.some(g => id(g.ref) === id(p.ref))), ...given.parts],
    nets: [...given.nets, ...last.nets.filter(n => !given.nets.some(g => id(g.name) === id(n.name))).map(n => ({ ...n, old: true }))].filter(n => [].concat(n.pins || []).length) };
  const { parts, nets, problems, notes } = design(kicad(), draft);
  draft.nets = [...nets].map(([n, pins]) => ({ name: n, pins: pins.map(p => `${p.part.ref}.${p.pin.number}`) })).concat(problems.length ? draft.nets.filter(n => !nets.has(String(n.name).trim())) : []);
  if (problems.length) return `Nothing was made yet. Everything you sent is remembered. Call kicad_new again with the same name and ONLY the parts and nets that need fixing:\n- ${problems.slice(0, 14).join('\n- ')}`;
  const { full, free } = safety.reach(base, path.join(draft.folder ? String(draft.folder) : '.', name));
  if (fs.existsSync(full) && fs.readdirSync(full).length) return `${safety.short(full)} already has files in it. Pick another name.`;
  if (!free && !await host.approve({ kind: 'create', title: `Make the KiCad project ${name}`, after: safety.short(full) })) return 'The user said no.';
  if (signal.aborted) return 'Stopped by the user.';
  const file = path.join(full, `${name}.kicad_pro`);
  host.save(path.join(full, `${name}.kicad_sch`), null, draw(kicad(), name, { parts, nets }));
  host.save(file, null, JSON.stringify({ meta: { filename: `${name}.kicad_pro`, version: 3 } }, null, 2));
  host.board = full;
  host.draft = null;
  host.made(file);
  const read = [...host.pages.keys()].some(k => /\.pdf|datasheet|\/ds\/|\/lit\//.test(k));
  const source = host.reference ? 'Values that match the datasheet reference circuit you were given come from the datasheet. Say that any others are your estimate.' : read ? 'Say which values came from the datasheet you read and which are your own estimate.' : 'You have NOT read a datasheet in this chat, so say plainly that the part values are your estimate and must be checked before building.';
  const missing = [...parts.values()].filter(p => !p.footprint).map(p => p.ref);
  return `Made the project in ${safety.short(full)}: ${parts.size} parts, ${nets.size} nets. The user sees a button to open it. The circuit is finished: make no extra files or folders, just tell them. The board layout is still theirs to do.${notes.length ? ` Fixed for you: ${notes.join('; ')}.` : ''} ${source}${missing.length ? ` No footprint chosen yet: ${missing.join(', ')}.` : ''}\nKiCad has already checked it, below; do not check again. Connections as drawn (go through them once; if one is wrong, tell the user):\n${[...nets].map(([n, pins]) => `${n}: ${pins.map(p => `${p.part.ref}.${p.pin.name || p.pin.number}`).join(' ')}`).join('\n')}\n${await check(full, signal)}`;
}

async function runCad(name, args, host, signal) {
  const base = host.root || path.join(safety.HOME, 'Edith');
  if (args.folder && name !== 'kicad_new') host.board = safety.reach(base, args.folder).full;
  const root = name.startsWith('kicad_') && host.board ? host.board : base;
  if (name === 'kicad_find_part' && kicad()) { const found = findPart(kicad(), args.find); notePlaces(found, host); if (/datasheet reference circuit/.test(found)) host.reference = true; return found; }
  if (name === 'kicad_new' && kicad()) return newProject(base, args, host, signal);
  if (name.startsWith('kicad_') && !kicad()) return 'KiCad is not installed on this computer.';
  if (name.startsWith('freecad_') && !freecad()) return 'FreeCAD is not installed on this computer.';
  if (name === 'kicad_check') return check(root, signal);
  if (name === 'kicad_circuit') return circuit(root, args.find, signal);
  if (name === 'kicad_set_value') return setValue(root, args, host, signal);
  if (name === 'kicad_export') return exportFiles(root, args.what, host, signal);
  if (name === 'freecad_change') return change(root, args, host, signal);
  if (name === 'freecad_make') return make(root, args, host, signal);
  if (name === 'freecad_model') {
    const answer = await job({ do: 'model', file: part(root, args.file) }, signal);
    return answer.error ? `FreeCAD could not read it: ${answer.error}` : `As last saved.\n${cap(answer.text, 4000)}`;
  }
  return null;
}

module.exports = { cadTools, runCad, kicad, freecad };

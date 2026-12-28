// New KiCad projects from a list of parts and connections. Parts and pins come from KiCad's own library, never from memory.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { tool, str, cap } = require('./common');

const NEW_TOOLS = [
  tool('kicad_find_part', 'Search KiCad\'s part library. Gives the exact symbol name, pins and footprint. Use before kicad_new for every chip, connector or transistor.', { find: str }),
  tool('kicad_new', 'Make a new KiCad project with a complete schematic. symbol: exact, such as Device:R, Device:C, Device:C_Polarized, Device:L, Device:D_Schottky, Device:LED, Connector:Screw_Terminal_01x02 or one from kicad_find_part. Pins are REF.PIN, by pin name or number. Every pin must be in one net; put unused ones in a net called NC. These common symbols need no lookup. To correct a refused design, call it again with the same name and only the parts and nets that change.', {
    name: str, folder: { type: 'string', description: 'Where to put it, such as Documents' },
    parts: { type: 'string', description: 'One per line: C1 Device:C_Polarized 470uF 50V' },
    nets: { type: 'string', description: 'One per line: VIN: J1.1 U1.VIN C1.1' }
  }, ['name'])
];

// Sensible sizes for hand soldering. Anything else keeps the library's own footprint or is left for the user.
const FOOTPRINTS = { 'Device:R': 'Resistor_SMD:R_0805_2012Metric', 'Device:C': 'Capacitor_SMD:C_0805_2012Metric', 'Device:LED': 'LED_SMD:LED_0805_2012Metric' };
const share = cli => path.join(path.dirname(path.dirname(cli)), 'share', 'kicad');

// The text from an opening bracket to the one that closes it.
function block(text, at) {
  let depth = 0;
  for (let i = at; i < text.length; i++) {
    const c = text[i];
    if (c === '"') { for (i++; text[i] !== '"' && i < text.length; i++) if (text[i] === '\\') i++; }
    else if (c === '(') depth++;
    else if (c === ')' && !--depth) return text.slice(at, i + 1);
  }
  throw new Error('KiCad\'s library could not be read.');
}
const inner = (text, name) => { const out = []; const find = new RegExp(`\\n\\t*\\(${name}(?=[\\s)])`, 'g'); let m; while ((m = find.exec(text))) { const b = block(text, text.indexOf('(', m.index)); out.push(b); find.lastIndex = m.index + 1 + b.length; } return out; };
const prop = (text, name) => { const m = text.match(new RegExp(`\\(property "${name}" "((?:[^"\\\\]|\\\\.)*)"`)); return m ? m[1].replace(/\\(.)/g, '$1') : ''; };
const quote = s => `"${String(s).replace(/[\r\n]+/g, ' ').replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

const libraries = new Map();
function library(cli, name) {
  if (!/^[\w.+-]+$/.test(name)) return '';
  if (!libraries.has(name)) {
    const file = path.join(share(cli), 'symbols', `${name}.kicad_sym`);
    if (libraries.size > 12) libraries.clear();
    libraries.set(name, fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : '');
  }
  return libraries.get(name);
}
function raw(cli, lib, name) {
  const text = library(cli, lib);
  const at = text.indexOf(`\n\t(symbol ${quote(name)}\n`);
  return at < 0 ? '' : block(text, at + 2);
}

// A part ready to place. Variants borrow their drawing from the part they extend.
function symbol(cli, id) {
  const [lib, ...rest] = String(id).trim().split(':');
  const name = rest.join(':');
  const own = raw(cli, lib, name);
  if (!own) return null;
  const parent = (own.match(/\(extends "([^"]+)"\)/) || [])[1];
  const from = parent ? raw(cli, lib, parent) : own;
  let body = from;
  if (parent) {
    const mine = new Map(inner(own, 'property').map(p => [p.match(/"([^"]+)"/)[1], p]));
    for (const p of inner(from, 'property')) { const key = p.match(/"([^"]+)"/)[1]; if (mine.has(key)) { body = body.replace(p, () => mine.get(key)); mine.delete(key); } }
    body = body.split(`(symbol "${parent}`).join(`(symbol "${name}`);
  }
  body = body.replace(`(symbol "${name}"`, () => `(symbol "${lib}:${name}"`);
  const units = new Map();
  const pins = [];
  for (const u of inner(body, 'symbol')) {
    const [, unit, style] = u.match(/_(\d+)_(\d+)"/).map(Number);
    if (style > 1) continue;
    if (unit) units.set(unit, true);
    for (const p of inner(u, 'pin')) {
      const [, x, y, angle] = p.match(/\(at (-?[\d.]+) (-?[\d.]+)(?: (-?[\d.]+))?\)/).map(Number);
      pins.push({ unit, type: p.match(/^\(pin (\w+)/)[1], hidden: /\(hide yes\)/.test(p.split('(name')[0]), x, y, angle: angle || 0, name: (p.match(/\(name "((?:[^"\\]|\\.)*)"/) || [])[1] || '', number: p.match(/\(number "([^"]*)"/)[1] });
    }
  }
  return { id: `${lib}:${name}`, body, pins, units: units.size ? [...units.keys()].sort((a, b) => a - b) : [1], footprint: prop(own, 'Footprint'), about: prop(own, 'Description'), datasheet: prop(own, 'Datasheet'), power: /\(power(\s|\))/.test(body.slice(0, 400)) };
}
const pretty = name => name.replace(/~\{([^}]*)\}/g, '$1');

// One line per part in the whole library, kept on disk because reading it all takes a few seconds.
function index(cli) {
  const dir = path.join(share(cli), 'symbols');
  const file = path.join(os.homedir(), '.edith', 'kicad-parts.json');
  const stamp = `2 ${dir} ${fs.statSync(dir).mtimeMs}`;
  try { const saved = JSON.parse(fs.readFileSync(file, 'utf8')); if (saved.stamp === stamp) return saved.parts; } catch { /* not made yet */ }
  const parts = [];
  for (const f of fs.readdirSync(dir).filter(n => n.endsWith('.kicad_sym'))) {
    const lib = f.slice(0, -10);
    const text = fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r\n/g, '\n');
    for (const part of text.split('\n\t(symbol "').slice(1)) parts.push([`${lib}:${part.slice(0, part.indexOf('"'))}`, prop(part, 'Description'), prop(part, 'ki_keywords')]);
  }
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify({ stamp, parts })); } catch { /* works without it */ }
  return parts;
}
// Everyday words for what the library calls something else, and parts that are common, cheap and can be soldered by hand.
const ALSO = [[/terminal ?blocks?/g, 'screw terminal'], [/buck( converter| regulator)?/g, 'step-down regulator'], [/boost( converter| regulator)?/g, 'step-up regulator'], [/\bldo\b/g, 'low dropout'], [/\bmosfet\b/g, 'mosfet transistor']];
// Straight from the makers' datasheets, so the model does not have to dig for them or guess.
const REFERENCE = [[/^LM2596\w*-5/, 'TI datasheet reference circuit for 5 V 3 A: input capacitor 470uF 50V, output capacitor 220uF 25V, inductor 68uH rated above 3 A, diode 1N5825 (Schottky, 5 A 40 V; KiCad lacks it, so use Diode:MBR745, 7.5 A 45 V). Maximum input 40 V. No more lookups are needed for this chip.']];
const COMMON = /:(LM2596|LM2576|LM317|L78\d\d|AMS1117|AP2112|LM358|NE555|IRLZ44N|2N7000|1N5822|MBR745|1N4007|1N4148|ESP32|ATmega328P|Screw_Terminal_01x0[2-4]|Conn_01x0[2-9]_Pin)/;
const WIRING = [
  [/step-down|buck/i, 'Step-down wiring. Input net: VIN, input capacitor +, input connector. Switch net: OUT or SW pin, inductor pin 1, diode K (no diode if the chip is synchronous). Output net: inductor pin 2, output capacitor +, output connector, and FB directly on a fixed-voltage chip. On an adjustable chip FB gets one resistor to the output net and one to GND. GND: the diode A and every capacitor -. ON/OFF on LM25xx chips goes to GND to stay on.'],
  [/linear|low.dropout/i, 'Linear regulator wiring. Input net: IN and an input capacitor. Output net: OUT and an output capacitor. It turns (input volts - output volts) x amps into heat, so warn the user above 1 W.']
];
function findPart(cli, find) {
  let wanted = String(find || '').toLowerCase().replace(/terminalblock/g, 'terminal block');
  for (const [from, to] of ALSO) wanted = wanted.replace(from, to);
  const words = wanted.split(/[\s,]+/).filter(Boolean);
  if (!words.length) return 'Give a part number or a description.';
  const score = ([id, about, keys]) => {
    const name = id.toLowerCase().split(':')[1];
    let total = 0;
    for (const w of words) total += name === w ? 12 : name.startsWith(w) ? 7 : name.includes(w) ? 5 : id.toLowerCase().includes(w) ? 3 : `${about} ${keys}`.toLowerCase().includes(w) ? 2 : -3;
    return total <= 0 ? total : total + (COMMON.test(id) ? 3 : 0) + (/:LM2596/.test(id) ? 1 : 0) - (/module|bga/i.test(about) ? 3 : 0);
  };
  const best = index(cli).map(p => ({ id: p[0], about: p[1], score: score(p) })).filter(p => p.score > 0).sort((a, b) => b.score - a.score || a.id.length - b.id.length).slice(0, 9);
  if (!best.length) return `KiCad's library has nothing like "${find}". Try the plain part number or a broader description.`;
  const detail = p => { const s = symbol(cli, p.id); if (!s) return p.id; const pins = s.pins.filter(x => !x.hidden); return `${p.id}: ${p.about}\n  footprint: ${s.footprint || 'none set'}\n  pins: ${pins.slice(0, 40).map(x => `${x.number} ${pretty(x.name)}`).join(', ')}${pins.length > 40 ? '...' : ''}${/^https?:/.test(s.datasheet) ? `\n  datasheet: ${s.datasheet}` : ''}`; };
  const known = REFERENCE.find(([id]) => best.slice(0, 3).some(p => id.test(p.id.split(':')[1])));
  const hint = WIRING.find(([about]) => /^Regulator_/.test(best[0].id) && about.test(best[0].about));
  const top = best.filter(p => p.score === best[0].score).length > 1 && best[1] && !/^Regulator_/.test(best[0].id) ? 2 : 1;
  return cap(`${best.slice(0, top).map(detail).join('\n')}${hint ? `\n${hint[1]} ${known ? known[1] : 'Take capacitor and inductor values from the datasheet with read_page and find.'}` : ''}${best.length > top ? `\nAlso: ${best.slice(top, top + 6).map(p => `${p.id} (${p.about.slice(0, 48)})`).join('; ')}` : ''}`, 4000);
}

const G = 1.27;
const snap = n => Math.round(n / G) * G;
const num = n => String(Math.round(n * 1000) / 1000);
const at = (x, y, a = 0) => `(at ${num(x)} ${num(y)} ${a})`;

// Accepts small slips such as Connector_Screw_Terminal_01x02, but only when exactly one part can be meant.
function closest(cli, id) {
  const flat = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
  const same = index(cli).filter(p => flat(p[0]) === flat(id) || [flat(id), flat(String(id).split(':').pop())].includes(flat(p[0].split(':')[1])));
  return same.length === 1 ? symbol(cli, same[0][0]) : null;
}

// KiCad only checks that pins are joined up. These catch circuits that are joined up wrongly.
const RAIL = /(^|_)(\+?\d+(\.\d+)?v\d*|v(cc|dd|bus|out|in)|\+?batt?)(_|$)/i;
function electrical(parts, nets, notes) {
  const found = [];
  const of = (part, number) => part.net.get(number);
  const both = part => part.s.pins.length === 2 ? part.s.pins.map(p => of(part, p.number)) : null;
  const all = [...parts.values()];
  const kind = part => part.ref.replace(/\d+/, '');
  const ground = n => /^(\w?gnd\w*|vss|0v)$/i.test(n || '');
  const supplies = new Set([...nets.keys()].filter(n => RAIL.test(n) && !ground(n)));
  // A two-ended part drawn the wrong way round is simply turned.
  const turn = (part, why) => {
    const [a, b] = part.s.pins;
    const [na, nb] = [of(part, a.number), of(part, b.number)];
    part.net.set(a.number, nb); part.net.set(b.number, na);
    const pick = (net, pin) => nets.get(net).find(x => x.part === part && x.pin === pin);
    const [xa, xb] = [pick(na, a), pick(nb, b)];
    nets.set(na, nets.get(na).map(x => x === xa ? xb : x)); nets.set(nb, nets.get(nb).map(x => x === xb ? xa : x));
    notes.push(`${part.ref} was backwards and has been turned round: ${why}`);
  };
  for (const part of all) {
    const ends = both(part);
    if (ends && ends[0] && ends[0] === ends[1] && !/^NC$/i.test(ends[0])) found.push(`${part.ref} has both ends on ${ends[0]}, so it does nothing`);
    if (/^Device:(C_Polarized|CP)/.test(part.s.id) && ends && ground(ends[0]) && !ground(ends[1]) && !/^(-|vee|vneg)/i.test(ends[1])) turn(part, `its + is on ${ends[1]}`);
  }
  for (const [name, pins] of nets) if (RAIL.test(name) && pins.every(p => /^(R|C)$/.test(kind(p.part)))) found.push(`nothing feeds ${name}: it only touches ${[...new Set(pins.map(p => p.part.ref))].join(', ')}. Join it to a real supply or leave it out`);
  // Switching regulators: without feedback from the output, the voltage runs away and destroys whatever is connected.
  for (const chip of all.filter(p => /^Regulator_Switching:/.test(p.s.id))) {
    const nearChip = new Set(chip.s.pins.map(p => of(chip, p.number)));
    const coil = all.filter(p => kind(p) === 'L').map(both).find(e => e && e.some(n => nearChip.has(n) && !ground(n)));
    if (!coil) continue;
    const drives = chip.s.pins.filter(p => /^(OUT|SW|LX|PH|VSW)\d?$/i.test(pretty(p.name))).map(p => of(chip, p.number));
    const down = /step-down|buck/i.test(chip.s.about);
    const sw = coil.find(n => drives.includes(n));
    if (!down || !sw) continue;
    const out = coil.find(n => n !== sw);
    supplies.add(out);
    chip.s.pins.filter(p => /^V?IN$/i.test(pretty(p.name))).forEach(p => supplies.add(of(chip, p.number)));
    for (const d of all.filter(p => kind(p) === 'D' && [...p.net.values()].includes(sw))) {
      const k = d.s.pins.find(p => p.name === 'K');
      if (!k || of(d, k.number) === sw) continue;
      if (ground(of(d, k.number)) && both(d)) turn(d, `its K is on ${sw} and its A on GND`); else found.push(`${d.ref} is wrong: its K goes on ${sw} and its A on GND`);
    }
    if (/^LM25[79]\d/.test(chip.s.id.split(':')[1]) && !all.some(p => kind(p) === 'D' && [...p.net.values()].includes(sw))) found.push(`${chip.ref} needs a Schottky diode: K on ${sw}, A on GND`);
    // All of the load current flows through this diode for part of every cycle, so a smaller one overheats.
    const amps = text => Math.max(0, ...[...String(text).matchAll(/(\d+(?:\.\d+)?) ?A\b/g)].map(m => Number(m[1])));
    const need = amps(chip.s.about);
    for (const d of all.filter(p => kind(p) === 'D' && [...p.net.values()].includes(sw))) {
      const has = amps(d.s.about) || amps(d.value);
      if (need && has && has < need) found.push(`${d.ref} is too small: ${d.s.id} is rated ${has} A but ${chip.ref} switches up to ${need} A, so it would overheat. Use Diode:MBR745 (7.5 A 45 V)`);
    }
    for (const fb of chip.s.pins.filter(p => /^(V?FB|FEEDBACK|VSENSE)$/i.test(pretty(p.name)))) {
      const net = of(chip, fb.number);
      const through = test => all.some(p => kind(p) === 'R' && (both(p) || []).includes(net) && both(p).some(n => n !== net && test(n)));
      const adjustable = /adj/i.test(`${chip.s.id} ${chip.s.about}`);
      if (net === out && !adjustable) continue;
      if (adjustable && through(n => n === out) && through(ground)) continue;
      if (!adjustable && !/fixed|\d(\.\d)?V /i.test(`${chip.s.about} `) && through(n => n === out)) continue;
      found.push(`DANGEROUS: ${chip.ref}'s feedback pin ${pretty(fb.name)} is on ${net}, not on the output ${out}, so the output voltage would run away. ${adjustable ? `Give it one resistor to ${out} and one to GND` : `Put ${chip.ref}.${pretty(fb.name)} in ${out}, with no parts in between`}`);
    }
  }
  // Power that leaves the board needs its ground to leave with it.
  if ([...nets.keys()].some(ground)) for (const part of all.filter(p => /^(J|P|CN|X)$/.test(kind(p)) && p.s.pins.length > 1)) {
    const on = [...part.net.values()];
    const live = on.find(n => supplies.has(n));
    if (live && !on.some(ground)) found.push(`${part.ref} carries ${live} but none of its pins is on GND, so nothing plugged into it would work. Move its other pin to GND`);
  }
  return found;
}

// "C1 Device:C_Polarized 470uF 50V" and "VIN: J1.1 U1.VIN". Lists of objects are understood too.
const rows = given => typeof given === 'string' ? given.replace(/\\n/g, '\n').split(/[\n;]+/).map(l => l.replace(/^\s*[-*]\s+/, '').trim()).filter(Boolean) : [].concat(given || []);
const readParts = given => rows(given).map(r => { if (typeof r !== 'string') return r; const [ref, id, ...value] = r.split(/\s+/); return { ref: ref.replace(/[:,]$/, ''), symbol: (id || '').replace(/,$/, ''), value: value.join(' ') }; });
const readNets = given => rows(given).map(r => { if (typeof r !== 'string') return r; const [, name, pins] = r.match(/^([^:\s]+)\s*[:=]?\s*(.*)$/); return { name, pins: pins.split(/[\s,]+/).filter(Boolean) }; });

function design(cli, args) {
  const problems = [];
  const notes = [];
  const parts = new Map();
  for (const p of [].concat(args.parts || [])) {
    const ref = String(p.ref || '').trim().toUpperCase();
    if (!/^[A-Z]+\d+$/.test(ref) || parts.has(ref)) { problems.push(`${p.ref}: every part needs its own name, such as R1`); continue; }
    const s = symbol(cli, p.symbol) || closest(cli, p.symbol);
    if (!s) { problems.push(`${ref}: there is no symbol ${p.symbol}. Use kicad_find_part`); continue; }
    let footprint = String(p.footprint || '').trim() || s.footprint || FOOTPRINTS[s.id] || '';
    if (footprint && !/^[\w.+-]+:[^:"\\/]+$/.test(footprint)) footprint = s.footprint;
    if (footprint && !fs.existsSync(path.join(share(cli), 'footprints', `${footprint.split(':')[0]}.pretty`, `${footprint.split(':')[1]}.kicad_mod`))) footprint = s.footprint || FOOTPRINTS[s.id] || '';
    parts.set(ref, { ref, s, value: (String(p.value || '').replace(/^~$/, '') || s.id.split(':')[1]).slice(0, 60), footprint, net: new Map() });
  }
  const nets = new Map();
  for (const n of [].concat(args.nets || [])) {
    const name = String(n.name || '').trim().replace(/\s+/g, '_').slice(0, 40);
    if (!/^[\w+\-./~{}]+$/.test(name)) { problems.push(`"${n.name}" is not a usable net name`); continue; }
    for (const given of [].concat(n.pins || [])) {
      const [ref, ...rest] = String(given).trim().split('.');
      const want = rest.join('.').trim();
      const part = parts.get(ref.toUpperCase());
      if (!part) { if (!problems.some(x => x.startsWith(`${ref.toUpperCase()}:`))) problems.push(`${given}: there is no part ${ref}`); continue; }
      const same = x => pretty(x).toLowerCase() === pretty(want).toLowerCase();
      let hits = part.s.pins.filter(x => x.number === want);
      if (!hits.length) hits = part.s.pins.filter(x => same(x.name));
      // Two-ended parts are often described by their sides.
      const side = { '+': '1', '-': '2', plus: '1', minus: '2', anode: 'A', cathode: 'K' }[want.toLowerCase()];
      if (!hits.length && side && (/[AK]/.test(side) || /Polarized|Battery/.test(part.s.id))) hits = part.s.pins.filter(x => x.number === side || x.name === side);
      if (!hits.length) { problems.push(`${given}: ${ref} has pins ${part.s.pins.slice(0, 30).map(x => `${x.number} ${pretty(x.name)}`).join(', ')}`); continue; }
      for (const pin of hits) {
        const old = part.net.get(pin.number);
        if (old && old !== name && n.old) continue;
        if (old && old !== name) problems.push(`${ref} pin ${pin.number} is in both ${old} and ${name}`);
        part.net.set(pin.number, name);
      }
      nets.set(name, [...(nets.get(name) || []), ...hits.filter(pin => part.net.get(pin.number) === name && !(nets.get(name) || []).some(x => x.part === part && x.pin === pin)).map(pin => ({ part, pin }))]);
    }
  }
  const left = new Map();
  // Pins stacked on one spot, or hidden ones of the same name, belong together in the library's drawing.
  for (const part of parts.values()) for (const pin of part.s.pins) if (!part.net.has(pin.number)) {
    const twin = part.s.pins.find(x => part.net.has(x.number) && x.unit === pin.unit && x.x === pin.x && x.y === pin.y);
    if (twin) part.net.set(pin.number, part.net.get(twin.number));
    else if (pin.type === 'no_connect') part.net.set(pin.number, 'NC');
    // Big headers, such as a Raspberry Pi's, are rarely used in full.
    else if (/^(J|P|CN|X)\d/.test(part.ref) && part.s.pins.length > 8 && part.net.size && !/^(\w?GND\w*|VSS)$/i.test(pretty(pin.name))) { part.net.set(pin.number, 'NC'); nets.set('NC', [...(nets.get('NC') || []), { part, pin }]); left.set(part.ref, (left.get(part.ref) || 0) + 1); }
    else problems.push(`${part.ref} pin ${pin.number} ${pretty(pin.name)} is not in any net`);
  }
  for (const [ref, n] of left) notes.push(`${ref} has ${n} pins that nothing uses, marked as not connected`);
  for (const [name, pins] of [...nets]) if (!pins.length) nets.delete(name); // emptied by a correction
  for (const [name, pins] of nets) if (!/^NC$/i.test(name) && pins.length < 2) problems.push(`net ${name} has only one pin, so it goes nowhere`);
  if (!parts.size) problems.push('there are no parts');
  if (!problems.length) problems.push(...electrical(parts, nets, notes));
  return { parts, nets, problems, notes };
}

function draw(cli, project, { parts, nets }) {
  const id = () => crypto.randomUUID();
  const sheet = id();
  const used = new Map();
  const items = [];
  const font = '(effects (font (size 1.27 1.27))';
  const use = s => { if (!used.has(s.id)) used.set(s.id, s.body); };
  let hidden = 0;
  const place = (s, ref, value, footprint, unit, x, y, angle, boxes) => {
    use(s);
    const text = (name, v, px, py, hide, side = '') => `(property ${quote(name)} ${quote(v)} ${at(px, py)} ${font}${side ? ` (justify ${side})` : ''})${hide ? ' (hide yes)' : ''})`;
    items.push(`(symbol (lib_id ${quote(s.id)}) ${at(x, y, angle)} (unit ${unit}) (exclude_from_sim no) (in_bom ${s.power ? 'no' : 'yes'}) (on_board yes) (dnp no) (uuid "${id()}")
${text('Reference', ref, boxes.rx, boxes.ry, s.power, boxes.side)} ${text('Value', value, boxes.vx, boxes.vy, boxes.hideValue, boxes.side)} ${text('Footprint', footprint, x, y, true)} ${text('Datasheet', s.datasheet || '~', x, y, true)} ${text('Description', s.about, x, y, true)}
${s.pins.filter(p => !p.unit || p.unit === unit).map(p => `(pin ${quote(p.number)} (uuid "${id()}"))`).join(' ')}
(instances (project ${quote(project)} (path "/${sheet}" (reference ${quote(ref)}) (unit ${unit})))))`);
  };
  const wire = (x1, y1, x2, y2) => items.push(`(wire (pts (xy ${num(x1)} ${num(y1)}) (xy ${num(x2)} ${num(y2)})) (stroke (width 0) (type default)) (uuid "${id()}"))`);
  // Supplies get their usual symbols, everything else a name label at the pin.
  const rail = new Map([...nets.keys()].map(n => [n, /^(gnd\w*|[+-]?\d+v\d*|\+?\d+\.\d+v|vcc|vdd|vss|vbus|vin|\+?batt?|vee|[+-]\d+(\.\d+)?v\w?)$/i.test(n) ? symbol(cli, `power:${n}`) : null]));
  const name = (net, x, y, side) => {
    const s = rail.get(net);
    const down = /gnd|vss|vee|^-/i.test(net);
    if (s) {
      const turn = (down && side === 'up') || (!down && side === 'down') ? 180 : 0;
      const vy = (down !== (turn === 180)) ? y + 5.08 : y - 5.08;
      return place(s, `#PWR${String(++hidden).padStart(3, '0')}`, net, '', 1, x, y, turn, { rx: x, ry: y, vx: x, vy, hideValue: false, side: '' });
    }
    const a = { left: 180, right: 0, up: 90, down: 270 }[side];
    items.push(`(label ${quote(net)} ${at(x, y, a)} ${font} (justify ${side === 'left' || side === 'down' ? 'right' : 'left'} bottom)) (uuid "${id()}"))`);
  };

  // Each part gets a cell wide enough for its pins and their names. Chips first, then the parts around them.
  const cells = [];
  for (const p of [...parts.values()].sort((a, b) => b.s.pins.length - a.s.pins.length || a.ref.replace(/\d+/, '').localeCompare(b.ref.replace(/\d+/, '')) || a.ref.localeCompare(b.ref, undefined, { numeric: true }))) for (const unit of p.s.units) {
    const pins = p.s.pins.filter(x => !x.unit || x.unit === unit);
    const long = Math.max(4, ...pins.map(x => (p.net.get(x.number) || '').length)) * 1.15 + 4;
    const sides = pins.map(x => ((Math.round(x.angle) % 360) + 360) % 360);
    const [x1, x2, y1, y2] = [Math.min(0, ...pins.map(x => x.x)), Math.max(0, ...pins.map(x => x.x)), Math.min(0, ...pins.map(x => -x.y)), Math.max(0, ...pins.map(x => -x.y))];
    const wideText = Math.max(p.value.length, p.ref.length) * 1.1 + 3;
    cells.push({ p, unit, pins, left: x1 - (sides.includes(0) ? long : 3), right: Math.max(x2 + (sides.includes(180) ? long : 3), pins.length < 3 ? wideText + 2 : 0), top: y1 - (sides.includes(270) ? long : 6), bottom: y2 + (sides.includes(90) ? long : 5) });
  }
  const paper = cells.length > 26 ? ['A2', 594, 420] : cells.length > 12 ? ['A3', 420, 297] : ['A4', 297, 210];
  let [x, y, tall] = [20, 22, 0];
  let widest = 0;
  for (const c of cells) {
    const w = c.right - c.left + 10;
    const h = c.bottom - c.top + 14;
    if (x + w > paper[1] - 15) { x = 20; y += tall; tall = 0; }
    const [cx, cy] = [snap(x - c.left), snap(y - c.top)];
    const small = c.pins.length < 3;
    const upper = Math.min(...c.pins.map(q => -q.y));
    const free = !c.pins.some(q => Math.round(q.angle) === 270);
    const flat = small && c.pins.every(q => Math.round(q.angle) % 180 === 0);
    place(c.p.s, c.p.ref, c.p.value, c.p.footprint, c.unit, cx, cy, 0, flat
      ? { rx: cx, ry: cy - 5.6, vx: cx, vy: cy - 3.3, side: '' }
      : small
      ? { rx: cx + 3.2, ry: cy - 1.27, vx: cx + 3.2, vy: cy + 1.27, side: 'left' }
      : { rx: cx + (free ? 0 : 6), ry: cy + upper - (free ? 7.6 : 5), vx: cx + (free ? 0 : 6), vy: cy + upper - (free ? 5.1 : 2.5), side: free ? '' : 'left' });
    const done = new Set();
    for (const q of c.pins) {
      const [px, py] = [cx + q.x, cy - q.y];
      const spot = `${num(px)} ${num(py)}`;
      if (done.has(spot)) continue;
      done.add(spot);
      const net = c.p.net.get(q.number);
      if (/^NC$/i.test(net)) { items.push(`(no_connect (at ${spot}) (uuid "${id()}"))`); continue; }
      const side = { 0: 'left', 180: 'right', 270: 'up', 90: 'down' }[((Math.round(q.angle) % 360) + 360) % 360];
      const [dx, dy] = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[side];
      wire(px, py, px + dx * 2.54, py + dy * 2.54);
      name(net, px + dx * 2.54, py + dy * 2.54, side);
    }
    x += w; tall = Math.max(tall, h); widest = Math.max(widest, x);
  }
  // Tells KiCad which nets are fed from outside, so its check does not call them unpowered.
  const flag = symbol(cli, 'power:PWR_FLAG');
  const fed = [...nets].filter(([n, pins]) => !/^NC$/i.test(n) && (rail.get(n) || pins.some(q => q.pin.type === 'power_in')) && !pins.some(q => q.pin.type === 'power_out'));
  y += tall + 6; x = 24;
  for (const [n] of flag ? fed : []) {
    if (x > paper[1] - 40) { x = 24; y += 24; }
    const [fx, fy] = [snap(x), snap(y + 6)];
    place(flag, `#FLG${String(++hidden).padStart(3, '0')}`, 'PWR_FLAG', '', 1, fx, fy, 0, { rx: fx, ry: fy, vx: fx, vy: fy - 5.08, hideValue: false, side: '' });
    wire(fx, fy, fx, fy + 5.08);
    name(n, fx, fy + 5.08, 'down');
    x += Math.max(24, n.length * 1.3 + 12);
  }
  return `(kicad_sch (version 20250114) (generator "eeschema") (generator_version "9.0") (uuid "${sheet}") (paper "${paper[0]}")
(title_block (title ${quote(project)}) (comment 1 "Drafted by Edith. Check values against the datasheets before ordering."))
(lib_symbols
${[...used.values()].join('\n')}
)
${items.join('\n')}
(sheet_instances (path "/" (page "1"))) (embedded_fonts no))\n`;
}

module.exports = { NEW_TOOLS, findPart, design, draw, symbol, readParts, readNets };

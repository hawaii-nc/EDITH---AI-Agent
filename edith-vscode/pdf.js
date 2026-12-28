// Reads the words out of a PDF. It only decodes text: nothing inside the file is ever run or opened.
const zlib = require('zlib');

const GLYPHS = { space: ' ', hyphen: '-', period: '.', comma: ',', colon: ':', semicolon: ';', slash: '/', parenleft: '(', parenright: ')', at: '@', ampersand: '&', underscore: '_', quoteright: '’', quoteleft: '‘', quotedblleft: '“', quotedblright: '”', bullet: '•', endash: '–', emdash: '—', plus: '+', equal: '=', percent: '%', numbersign: '#', dollar: '$', asterisk: '*', exclam: '!', question: '?', quotesingle: "'", quotedbl: '"', bracketleft: '[', bracketright: ']', bar: '|', less: '<', greater: '>', degree: '°', plusminus: '±', mu: 'µ', multiply: '×', fi: 'fi', fl: 'fl', ff: 'ff', ffi: 'ffi', ffl: 'ffl', zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9' };
const WIN = { 0x80: '€', 0x85: '…', 0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—', 0x99: '™' };

function pdfText(data) {
  const raw = data.toString('latin1');
  if (!raw.startsWith('%PDF') && !raw.slice(0, 1024).includes('%PDF')) throw new Error('That is not a PDF.');
  if (/\/Encrypt\s+\d+\s+\d+\s+R/.test(raw)) throw new Error('That PDF is locked, so I cannot read it. Open it for the user instead.');
  const until = Date.now() + 8000;
  const objects = new Map();
  let total = 0;
  const inflate = part => { try { const out = zlib.inflateSync(part, { finishFlush: zlib.constants.Z_SYNC_FLUSH, maxOutputLength: 20e6 }); total += out.length; return total < 120e6 ? out : Buffer.alloc(0); } catch { return Buffer.alloc(0); } };
  const stream = o => {
    if (!o || o.at === undefined) return '';
    if (o.text !== undefined) return o.text;
    if (/\/(DCTDecode|JPXDecode|CCITTFaxDecode|JBIG2Decode)/.test(o.dict)) return (o.text = '');
    const length = o.dict.match(/\/Length\s+(\d+)(\s+\d+\s+R)?/);
    const size = !length ? 0 : length[2] ? Number((objects.get(length[1]) || {}).dict) : Number(length[1]);
    const end = size > 0 && /^\s*endstream/.test(raw.slice(o.at + size, o.at + size + 14)) ? o.at + size : raw.indexOf('endstream', o.at);
    const part = data.subarray(o.at, end);
    return (o.text = (/FlateDecode/.test(o.dict) ? inflate(part) : part).toString('latin1'));
  };
  const starts = /(\d+)\s+\d+\s+obj\b/g;
  let m;
  while ((m = starts.exec(raw))) {
    const from = m.index + m[0].length;
    const end = raw.indexOf('endobj', from);
    const body = raw.slice(from, end < 0 ? from + 20000 : end);
    const s = body.match(/>>\s*stream\r?\n/);
    objects.set(m[1], s ? { dict: body.slice(0, s.index + 2), at: from + s.index + s[0].length } : { dict: body });
    if (end > 0) starts.lastIndex = end;
  }
  for (const o of [...objects.values()].filter(x => /\/Type\s*\/ObjStm/.test(x.dict))) {
    const text = stream(o);
    const [n, first] = [o.dict.match(/\/N\s+(\d+)/), o.dict.match(/\/First\s+(\d+)/)].map(x => Number(x && x[1]));
    const heads = (text.slice(0, first).match(/\d+/g) || []).map(Number);
    for (let i = 0; i < n; i++) if (!objects.has(String(heads[i * 2]))) objects.set(String(heads[i * 2]), { dict: text.slice(first + heads[i * 2 + 1], i + 1 < n ? first + heads[i * 2 + 3] : undefined) });
  }
  // The value after a key: another object, a list or an inline dictionary.
  const value = (dict, key) => {
    const at = dict.search(new RegExp(`/${key}(?![A-Za-z])`));
    if (at < 0) return '';
    const rest = dict.slice(at + key.length + 1).trimStart();
    const ref = rest.match(/^(\d+)\s+\d+\s+R/);
    if (ref) return ref[0];
    const [open, close] = rest.startsWith('<<') ? ['<<', '>>'] : rest.startsWith('[') ? ['[', ']'] : [];
    if (!open) return (rest.match(/^\/?[^\s/>\]]+/) || [''])[0];
    let depth = 0;
    for (let i = 0; i < rest.length; i++) { if (rest.startsWith(open, i)) { depth++; i += open.length - 1; } else if (rest.startsWith(close, i)) { i += close.length - 1; if (!--depth) return rest.slice(0, i + 1); } }
    return rest;
  };
  const refs = text => [...text.matchAll(/(\d+)\s+\d+\s+R/g)].map(r => r[1]);
  const follow = text => { const ref = text.match(/^(\d+)\s+\d+\s+R/); return ref ? (objects.get(ref[1]) || { dict: '' }).dict : text; };

  const hex = h => { let out = ''; for (let i = 0; i + 3 < h.length; i += 4) out += String.fromCharCode(parseInt(h.slice(i, i + 4), 16)); return out; };
  const fonts = new Map();
  const font = id => {
    if (fonts.has(id)) return fonts.get(id);
    const { dict } = objects.get(id) || { dict: '' };
    const f = { map: new Map(), wide: /\/Type0/.test(dict) };
    const cmap = stream(objects.get(refs(value(dict, 'ToUnicode'))[0]));
    if (cmap) {
      const space = cmap.match(/begincodespacerange\s*<([0-9a-f]+)>/i);
      if (space) f.wide = space[1].length === 4;
      for (const part of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const c of part[1].matchAll(/<([0-9a-f]+)>\s*<([0-9a-f\s]+)>/gi)) f.map.set(parseInt(c[1], 16), hex(c[2].replace(/\s/g, '')));
      for (const part of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) for (const c of part[1].matchAll(/<([0-9a-f]+)>\s*<([0-9a-f]+)>\s*(?:<([0-9a-f]+)>|\[([^\]]*)\])/gi)) {
        const [a, b] = [parseInt(c[1], 16), Math.min(parseInt(c[2], 16), parseInt(c[1], 16) + 4000)];
        const each = c[4] ? [...c[4].matchAll(/<([0-9a-f]+)>/gi)].map(x => hex(x[1])) : null;
        for (let i = a; i <= b; i++) f.map.set(i, each ? each[i - a] || '' : hex(c[3].slice(0, -4)) + String.fromCharCode(parseInt(c[3].slice(-4), 16) + i - a));
      }
    } else {
      const list = value(follow(value(dict, 'Encoding')), 'Differences');
      let code = 0;
      for (const t of list.match(/\d+|\/[^\s/\]]+/g) || []) if (t[0] === '/') { const g = t.slice(1); const uni = g.match(/^uni([0-9A-F]{4})/); f.map.set(code++, GLYPHS[g] || (uni ? hex(uni[1]) : g.length === 1 ? g : '')); } else code = Number(t);
    }
    // How wide each letter is, so real gaps between words can be told from letters placed one by one.
    f.widths = new Map();
    const numbers = text => (text.match(/\[|\]|-?\d*\.?\d+/g) || []);
    if (/\/Type0/.test(dict)) {
      const child = (objects.get(refs(follow(value(dict, 'DescendantFonts')))[0]) || { dict: '' }).dict;
      f.normal = Number(value(child, 'DW')) || 1000;
      const w = numbers(follow(value(child, 'W'))).slice(1, -1);
      for (let i = 0; i < w.length;) {
        const c = Number(w[i]);
        if (w[i + 1] === '[') { i += 2; for (let k = c; i < w.length && w[i] !== ']'; i++, k++) f.widths.set(k, Number(w[i])); i++; }
        else { for (let k = c; k <= Math.min(Number(w[i + 1]), c + 4000); k++) f.widths.set(k, Number(w[i + 2])); i += 3; }
      }
    } else {
      const scale = /\/Type3/.test(dict) ? Math.abs(Number((numbers(follow(value(dict, 'FontMatrix')))[1]) || 0.001)) * 1000 : 1;
      const first = Number(value(dict, 'FirstChar')) || 0;
      numbers(follow(value(dict, 'Widths'))).slice(1, -1).forEach((w, i) => f.widths.set(first + i, Number(w) * scale));
    }
    fonts.set(id, f);
    return f;
  };
  const show = (bytes, f) => {
    let out = '';
    if (f && f.wide) { for (let i = 0; i + 1 < bytes.length; i += 2) out += f.map.get(bytes.charCodeAt(i) * 256 + bytes.charCodeAt(i + 1)) || ''; return out; }
    for (const c of bytes) { const n = c.charCodeAt(0); const known = f && f.map.get(n); out += known !== undefined ? known : WIN[n] || (n < 32 ? '' : c); }
    return out;
  };
  // How far the pen moves, in font sizes. Null when the font does not say.
  const advance = (bytes, f, letter, word) => {
    if (!f || !f.widths.size && !f.normal) return null;
    let sum = 0;
    for (let i = 0; i < bytes.length; i += f.wide ? 2 : 1) {
      const c = f.wide ? bytes.charCodeAt(i) * 256 + bytes.charCodeAt(i + 1) : bytes.charCodeAt(i);
      sum += (f.widths.get(c) ?? f.normal ?? 500) / 1000 + letter + (c === 32 && !f.wide ? word : 0);
    }
    return sum;
  };
  const string = s => s.replace(/\\(\r?\n|[0-7]{1,3}|.)/g, (_, e) => /^[0-7]/.test(e) ? String.fromCharCode(parseInt(e, 8) & 255) : /^\r?\n/.test(e) ? '' : { n: '\n', r: '\r', t: '\t', b: '', f: '' }[e] ?? e);

  function draw(code, resources, depth) {
    const names = new Map([...follow(value(resources, 'Font')).matchAll(/\/([^\s/<>[\]()]+)\s+(\d+)\s+\d+\s+R/g)].map(x => [x[1], x[2]]));
    const forms = new Map([...follow(value(resources, 'XObject')).matchAll(/\/([^\s/<>[\]()]+)\s+(\d+)\s+\d+\s+R/g)].map(x => [x[1], x[2]]));
    const token = /\((?:\\[\s\S]|[^\\()]|\((?:\\[\s\S]|[^\\()]|\((?:\\[\s\S]|[^\\()])*\))*\))*\)|<[0-9a-fA-F\s]*>|\[|\]|\/[^\s/<>[\]()]+|-?\d*\.?\d+|[A-Za-z'"*]+\d?/g;
    let out = '';
    let stack = [];
    let f = null;
    let y = 0;
    let lastY = null;
    let size = 1; // height scale
    let wide = 1; // width scale
    let left = 0; // where the text block starts
    let line = 0; // start of this line, and the pen, both within the block
    let pen = 0;
    let points = 1; // font size
    let letter = 0;
    let word = 0;
    let end = null; // where the last letter ended, if known
    let moved = false;
    let t;
    const put = bytes => {
      const text = show(bytes, f);
      const from = left + wide * pen;
      if (lastY !== null && Math.abs(y - lastY) > 1.5) { if (!/\n$/.test(out)) out += '\n'; }
      else if (out && !/\s$/.test(out) && (end === null ? moved : from - end > 0.16 * points * wide || end - from > 2 * points * wide)) out += ' ';
      lastY = y; out += text; moved = false;
      const step = advance(bytes, f, letter / (points || 1), word / (points || 1));
      if (step !== null) pen += step * points;
      end = step === null ? null : left + wide * pen;
    };
    while ((t = token.exec(code)) && Date.now() < until) {
      const v = t[0];
      if (/^[([</\-.\d]/.test(v) || v === ']') { stack.push(v); if (stack.length > 4000) stack = stack.slice(-50); continue; }
      const n = stack.filter(s => /^-?[\d.]+$/.test(s)).map(Number);
      const last = stack[stack.length - 1] || '';
      const bytes = s => s[0] === '(' ? string(s.slice(1, -1)) : Buffer.from(s.replace(/[<>\s]/g, ''), 'hex').toString('latin1');
      const newLine = () => { y -= 12; pen = line; moved = true; };
      if (v === 'Tf') { const name = stack.find(s => s[0] === '/'); f = name && names.has(name.slice(1)) ? font(names.get(name.slice(1))) : null; points = Math.abs(n[n.length - 1]) || 1; }
      else if (v === 'Tc') letter = n[0] || 0;
      else if (v === 'Tw') word = n[0] || 0;
      else if (v === 'BT') { left = line = pen = 0; size = wide = 1; y = 0; moved = true; }
      else if (v === 'Td' || v === 'TD') { y += (n[n.length - 1] || 0) * size; line += n[n.length - 2] || 0; pen = line; moved = true; }
      else if (v === 'Tm') { wide = Math.abs(n[0]) || 1; size = Math.abs(n[3]) || 1; left = n[4] || 0; y = n[5] || 0; line = pen = 0; moved = true; }
      else if (v === 'T*') newLine();
      else if (v === 'Tj') put(bytes(last));
      else if (v === "'" || v === '"') { newLine(); put(bytes(last)); }
      else if (v === 'TJ') for (const s of stack.slice(stack.lastIndexOf('[') + 1, -1)) { if (/^[(<]/.test(s)) put(bytes(s)); else { pen -= Number(s) / 1000 * points; if (end === null && Number(s) < -180) moved = true; } }
      else if (v === 'Do' && depth < 4 && forms.has(last.slice(1))) { const o = objects.get(forms.get(last.slice(1))); if (o && /\/Form/.test(o.dict)) out += `\n${draw(stream(o), follow(value(o.dict, 'Resources')) || resources, depth + 1)}`; }
      stack = [];
    }
    return out;
  }

  const pages = [];
  const visit = (id, resources, depth) => {
    const o = objects.get(id);
    if (!o || depth > 30 || pages.length > 400) return;
    const own = follow(value(o.dict, 'Resources')) || resources;
    const kids = value(o.dict, 'Kids');
    if (kids) refs(follow(kids)).forEach(k => visit(k, own, depth + 1)); else pages.push({ dict: o.dict, resources: own });
  };
  const root = [...objects.values()].filter(o => /\/Type\s*\/Catalog/.test(o.dict)).pop();
  if (root) visit(refs(value(root.dict, 'Pages'))[0], '', 0);
  if (!pages.length) for (const o of objects.values()) if (/\/Type\s*\/Page(?!s)/.test(o.dict)) pages.push({ dict: o.dict, resources: follow(value(o.dict, 'Resources')) });
  const text = [];
  for (const [i, p] of pages.entries()) {
    if (Date.now() > until) { text.push('(the rest was too long to read)'); break; }
    let contents = value(p.dict, 'Contents');
    if (!contents.startsWith('[') && !((objects.get(refs(contents)[0]) || {}).at !== undefined)) contents = follow(contents);
    const words = draw(refs(contents).map(id => stream(objects.get(id))).join('\n'), p.resources, 0).replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    text.push(pages.length > 1 ? `[page ${i + 1}]\n${words}` : words);
  }
  const all = text.join('\n\n').replace(/[\uFB00-\uFB06]/g, c => c.normalize('NFKC'));
  if (all.replace(/\[page \d+\]|\s/g, '').length < 20) throw new Error('That PDF has no readable text. It is probably a scan or pictures.');
  return all;
}

module.exports = { pdfText };

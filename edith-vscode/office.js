// Makes and reads real documents: Word, Excel, PowerPoint and PDF. Edith writes Markdown or CSV; this turns it into the file.
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { run, powershell } = require('./common');
const { pdfText } = require('./pdf');

const WRITES = /\.(docx|pdf|pptx|xlsx)$/i;
const READS = /\.(docx|pdf|pptx|xlsx)$/i;
const xml = text => String(text).replace(/[\0-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const plain = text => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n)).replace(/&amp;/g, '&');
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

// ---------- zip files, which is what Office documents are ----------

function zip(files) {
  const parts = [];
  const index = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text);
    const packed = zlib.deflateRawSync(data);
    const id = Buffer.from(name);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x800, 6); head.writeUInt16LE(8, 8); head.writeUInt16LE(0x21, 12);
    head.writeUInt32LE(zlib.crc32(data), 14); head.writeUInt32LE(packed.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(id.length, 26);
    const row = Buffer.alloc(46);
    row.writeUInt32LE(0x02014b50, 0); row.writeUInt16LE(20, 4); head.copy(row, 6, 4, 30); row.writeUInt32LE(at, 42);
    parts.push(head, id, packed); index.push(row, id);
    at += 30 + id.length + packed.length;
  }
  const list = Buffer.concat(index);
  const end = Buffer.alloc(22);
  const count = index.length / 2;
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(count, 8); end.writeUInt16LE(count, 10); end.writeUInt32LE(list.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, list, end]);
}

function unzip(data, want) {
  const files = new Map();
  let end = data.length - 22;
  while (end >= 0 && data.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error('That document is damaged or protected by a password.');
  let at = data.readUInt32LE(end + 16);
  let total = 0;
  for (let i = data.readUInt16LE(end + 10); i > 0; i--) {
    const [method, packed, full, n, extra, note, start] = [data.readUInt16LE(at + 10), data.readUInt32LE(at + 20), data.readUInt32LE(at + 24), data.readUInt16LE(at + 28), data.readUInt16LE(at + 30), data.readUInt16LE(at + 32), data.readUInt32LE(at + 42)];
    const name = data.toString('utf8', at + 46, at + 46 + n);
    if (want.test(name) && (total += full) < 60e6) {
      const from = start + 30 + data.readUInt16LE(start + 26) + data.readUInt16LE(start + 28);
      const body = data.subarray(from, from + packed);
      files.set(name, (method ? zlib.inflateRawSync(body, { maxOutputLength: 60e6 }) : body).toString('utf8'));
    }
    at += 46 + n + extra + note;
  }
  return files;
}

// ---------- Markdown ----------

const cells = line => line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'));
function blocks(markdown) {
  const out = [];
  const lines = String(markdown).replace(/\r/g, '').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let m;
    if (/^\s*```/.test(line)) { const code = []; while (++i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i]); out.push({ kind: 'code', text: code.join('\n') }); }
    else if ((m = line.match(/^(#{1,6})\s+(.*)/))) out.push({ kind: 'heading', level: Math.min(3, m[1].length), text: m[2].replace(/\s*#+$/, '') });
    else if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i + 1] || '')) { const rows = [cells(line)]; i++; while (/^\s*\|/.test(lines[i + 1] || '')) rows.push(cells(lines[++i])); out.push({ kind: 'table', rows }); }
    else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) out.push({ kind: 'rule' });
    else if ((m = line.match(/^(\s*)([-*+•]|\d+[.)])\s+(.*)/))) out.push({ kind: /\d/.test(m[2]) ? 'number' : 'bullet', level: Math.min(2, Math.floor(m[1].replace(/\t/g, '  ').length / 2)), text: m[3].replace(/^\[( |x)\]\s*/i, (_, x) => x === ' ' ? '☐ ' : '☑ ') });
    else if ((m = line.match(/^\s*>\s?(.*)/))) out.push({ kind: 'quote', text: m[1] });
    else if (line.trim()) {
      const last = out[out.length - 1];
      if (last && last.kind === 'text' && lines[i - 1].trim()) last.text += (/ {2}$/.test(lines[i - 1]) ? '\n' : ' ') + line.trim(); else out.push({ kind: 'text', text: line.trim() });
    }
  }
  return out;
}
// Splits a line into plain, bold, italic, code and link pieces.
function pieces(text) {
  const out = [];
  let rest = String(text);
  const next = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)|\*\*\*(.+?)\*\*\*|\*\*(.+?)\*\*|__(.+?)__|`([^`]+)`|(?<![\w*])\*([^*\s][^*]*?)\*(?!\w)|(?<![\w/:])(https?:\/\/[^\s<>)\]]+[^\s<>)\].,;:!?])/;
  let m;
  while ((m = next.exec(rest))) {
    if (m.index) out.push({ text: rest.slice(0, m.index) });
    if (m[1]) out.push({ text: m[1], link: m[2] });
    else if (m[3]) out.push({ text: m[3], bold: true, italic: true });
    else if (m[4] || m[5]) out.push({ text: m[4] || m[5], bold: true });
    else if (m[6]) out.push({ text: m[6], code: true });
    else if (m[7]) out.push({ text: m[7], italic: true });
    else out.push({ text: m[8], link: m[8] });
    rest = rest.slice(m.index + m[0].length);
  }
  if (rest) out.push({ text: rest });
  return out;
}
const bare = text => pieces(text).map(p => p.text).join('');

// ---------- Word ----------

function docx(markdown) {
  const links = [];
  const piece = p => {
    const style = `${p.link ? '<w:rStyle w:val="Hyperlink"/>' : ''}${p.code ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>' : ''}${p.bold ? '<w:b/>' : ''}${p.italic ? '<w:i/>' : ''}`;
    const text = xml(p.text).split('\n').map(t => `<w:t xml:space="preserve">${t}</w:t>`).join('<w:br/>');
    const made = `<w:r>${style ? `<w:rPr>${style}</w:rPr>` : ''}${text}</w:r>`;
    return p.link ? `<w:hyperlink r:id="link${links.push(p.link)}">${made}</w:hyperlink>` : made;
  };
  const para = (text, style = '', extra = '') => `<w:p>${style || extra ? `<w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${extra}</w:pPr>` : ''}${pieces(text).map(piece).join('')}</w:p>`;
  const list = blocks(markdown);
  // Each numbered list starts again at 1.
  let numbers = 0;
  const body = list.map((b, i) => {
    if (b.kind === 'heading') return para(b.text, i === 0 && b.level === 1 ? 'Title' : `Heading${b.level}`);
    if (b.kind === 'bullet') return para(b.text, 'ListParagraph', `<w:numPr><w:ilvl w:val="${b.level}"/><w:numId w:val="1"/></w:numPr>`);
    if (b.kind === 'number') { if (!list[i - 1] || !/number|bullet/.test(list[i - 1].kind)) numbers++; return para(b.text, 'ListParagraph', `<w:numPr><w:ilvl w:val="${b.level}"/><w:numId w:val="${numbers + 1}"/></w:numPr>`); }
    if (b.kind === 'quote') return para(b.text, 'Quote');
    if (b.kind === 'code') return b.text.split('\n').map(t => `<w:p><w:pPr><w:pStyle w:val="Code"/></w:pPr><w:r><w:t xml:space="preserve">${xml(t)}</w:t></w:r></w:p>`).join('');
    if (b.kind === 'rule') return '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="BFC5CC"/></w:pBdr></w:pPr></w:p>';
    if (b.kind === 'table') {
      const width = Math.max(...b.rows.map(r => r.length));
      const each = Math.floor(9360 / width);
      return `<w:tbl><w:tblPr><w:tblStyle w:val="Grid"/><w:tblW w:w="9360" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${each}"/>`.repeat(width)}</w:tblGrid>${b.rows.map((r, n) => `<w:tr>${n ? '' : '<w:trPr><w:tblHeader/></w:trPr>'}${Array.from({ length: width }, (_, c) => `<w:tc><w:tcPr><w:tcW w:w="${each}" w:type="dxa"/>${n ? '' : '<w:shd w:val="clear" w:color="auto" w:fill="E8EEF4"/>'}</w:tcPr>${para(n ? r[c] || '' : r[c] ? `**${bare(r[c])}**` : '', 'Cell')}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl><w:p><w:pPr><w:spacing w:after="60"/></w:pPr></w:p>`;
    }
    return para(b.text);
  }).join('');
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const style = (id, name, ppr, rpr, base = 'Normal') => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="${base}"/><w:qFormat/><w:pPr>${ppr}</w:pPr><w:rPr>${rpr}</w:rPr></w:style>`;
  const heading = (n, size, before) => style(`Heading${n}`, `heading ${n}`, `<w:keepNext/><w:spacing w:before="${before}" w:after="80"/><w:outlineLvl w:val="${n - 1}"/>`, `<w:b/><w:color w:val="1F3A54"/><w:sz w:val="${size}"/>`);
  const level = (n, format, text) => `<w:lvl w:ilvl="${n}"><w:start w:val="1"/><w:numFmt w:val="${format}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${(n + 1) * 360}" w:hanging="360"/></w:pPr></w:lvl>`;
  return zip({
    '[Content_Types].xml': `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/></Types>`,
    '_rels/.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/document.xml': `${HEAD}<w:document ${W}><w:body>${body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1296" w:right="1440" w:bottom="1296" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`,
    'word/_rels/document.xml.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="s" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="n" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>${links.map((l, i) => `<Relationship Id="link${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${xml(l)}" TargetMode="External"/>`).join('')}</Relationships>`,
    'word/styles.xml': `${HEAD}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${style('Title', 'Title', '<w:spacing w:after="160"/>', '<w:b/><w:color w:val="14283C"/><w:sz w:val="44"/>')}${heading(1, 32, 320)}${heading(2, 26, 240)}${heading(3, 23, 180)}${style('ListParagraph', 'List Paragraph', '<w:spacing w:after="60"/>', '')}${style('Quote', 'Quote', '<w:ind w:left="360" w:right="360"/>', '<w:i/><w:color w:val="4A5560"/>')}${style('Code', 'Code', '<w:shd w:val="clear" w:color="auto" w:fill="F3F5F7"/><w:spacing w:after="0" w:line="240" w:lineRule="auto"/>', '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="19"/>')}${style('Cell', 'Table Cell', '<w:spacing w:before="40" w:after="40" w:line="240" w:lineRule="auto"/>', '<w:sz w:val="20"/>')}<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="0B5CAD"/><w:u w:val="single"/></w:rPr></w:style><w:style w:type="table" w:styleId="Grid"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="BFC5CC"/>`).join('')}</w:tblBorders><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>`,
    'word/numbering.xml': `${HEAD}<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${level(0, 'bullet', '•')}${level(1, 'bullet', '–')}${level(2, 'bullet', '•')}</w:abstractNum>${Array.from({ length: numbers }, (_, n) => `<w:abstractNum w:abstractNumId="${n + 1}"><w:multiLevelType w:val="hybridMultilevel"/>${level(0, 'decimal', '%1.')}${level(1, 'lowerLetter', '%2.')}${level(2, 'lowerRoman', '%3.')}</w:abstractNum>`).join('')}${Array.from({ length: numbers + 1 }, (_, n) => `<w:num w:numId="${n + 1}"><w:abstractNumId w:val="${n}"/></w:num>`).join('')}</w:numbering>`
  });
}

// ---------- Excel ----------

function csv(text) {
  const rows = [[]];
  let cell = '';
  let quoted = false;
  const t = String(text).replace(/\r/g, '');
  const split = t.includes('\t') && !t.split('\n')[0].includes(',') ? '\t' : ',';
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) { if (c !== '"') cell += c; else if (t[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"' && !cell) quoted = true;
    else if (c === split) { rows[rows.length - 1].push(cell); cell = ''; }
    else if (c === '\n') { rows[rows.length - 1].push(cell); cell = ''; rows.push([]); }
    else cell += c;
  }
  rows[rows.length - 1].push(cell);
  return rows.map(r => r.map(c => c.trim())).filter(r => r.some(Boolean));
}
// Formulas can reach out to other files and websites, so only plain sums and lookups are let through.
const safeFormula = f => /^=[\w\s+\-*/().,:;$%<>=&"'!^]+$/.test(f) && !/\b(webservice|hyperlink|dde\w*|call|register\S*|rtd|indirect|filterxml|encodeurl|cmd|exec)\b/i.test(f);
const column = n => (n > 25 ? column(Math.floor(n / 26) - 1) : '') + String.fromCharCode(65 + n % 26);
function xlsx(text) {
  // "# Name" lines start another sheet. Without them there is one.
  const sheets = [];
  let clean = String(text).replace(/^\s*```\w*\s*$/gm, '');
  for (const part of clean.split(/^(?=#\s)/m)) {
    const title = part.match(/^#\s+(.+)/);
    const body = title ? part.slice(title[0].length) : part;
    if (!body.trim()) continue;
    const table = blocks(body).find(b => b.kind === 'table');
    sheets.push({ name: ((title ? title[1] : 'Sheet').replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 28) || 'Sheet') + (title ? '' : sheets.length + 1), rows: table ? table.rows.map(r => r.map(bare)) : csv(body.trim()) });
  }
  if (!sheets.length) throw new Error('There were no rows to write.');
  const cell = (value, r, c) => {
    const at = `${column(c)}${r + 1}`;
    const style = r === 0 ? ' s="1"' : /\d%$/.test(value) ? ' s="2"' : '';
    if (value === '') return '';
    if (value.startsWith('=') && safeFormula(value)) return `<c r="${at}"${style}><f>${xml(value.slice(1))}</f></c>`;
    if (r && /^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(value)) return `<c r="${at}"><v>${value}</v></c>`;
    if (r && /^-?\d+(\.\d+)?%$/.test(value)) return `<c r="${at}" s="2"><v>${parseFloat(value) / 100}</v></c>`;
    return `<c r="${at}"${r === 0 ? ' s="1"' : ' s="3"'} t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
  };
  const files = {
    '[Content_Types].xml': `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${HEAD}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${xml(s.name)}" sheetId="${i + 1}" r:id="r${i + 1}"/>`).join('')}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`,
    'xl/_rels/workbook.xml.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="r${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="s" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `${HEAD}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8EEF4"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="9" applyNumberFormat="1"/><xf applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs></styleSheet>`
  };
  sheets.forEach((s, i) => {
    const width = Math.max(...s.rows.map(r => r.length));
    const cols = Array.from({ length: width }, (_, c) => Math.min(55, Math.max(9, ...s.rows.map(r => (r[c] || '').startsWith('=') ? 0 : (r[c] || '').length + 3))));
    files[`xl/worksheets/sheet${i + 1}.xml`] = `${HEAD}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols.map((w, c) => `<col min="${c + 1}" max="${c + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${s.rows.map((r, n) => `<row r="${n + 1}">${r.map((v, c) => cell(v, n, c)).join('')}</row>`).join('')}</sheetData>${s.rows.length > 1 ? `<autoFilter ref="A1:${column(width - 1)}${s.rows.length}"/>` : ''}</worksheet>`;
  });
  return { data: zip(files), note: `${sheets.length > 1 ? `${sheets.length} sheets, ` : ''}${sheets.reduce((n, s) => n + s.rows.length - 1, 0)} rows` };
}

// ---------- PDF and PowerPoint ----------

const edge = () => [process.env['ProgramFiles(x86)'], process.env.ProgramFiles].map(p => path.join(p || '', 'Microsoft', 'Edge', 'Application', 'msedge.exe')).find(f => fs.existsSync(f));
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'edith-doc-'));
const clean = dir => { try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); } catch { /* still in use: Windows clears it later */ } };

function html(markdown) {
  const line = text => pieces(text).map(p => { let t = xml(p.text).replace(/\n/g, '<br>'); if (p.code) t = `<code>${t}</code>`; if (p.bold) t = `<b>${t}</b>`; if (p.italic) t = `<i>${t}</i>`; return p.link ? `<a href="${xml(p.link)}">${t}</a>` : t; }).join('');
  const list = blocks(markdown);
  let open = '';
  const body = list.map(b => {
    const want = b.kind === 'bullet' ? 'ul' : b.kind === 'number' ? 'ol' : '';
    let out = want === open ? '' : `${open ? `</${open}>` : ''}${want ? `<${want}>` : ''}`;
    open = want;
    if (want) return `${out}<li style="margin-left:${b.level * 18}px">${line(b.text)}</li>`;
    if (b.kind === 'heading') return `${out}<h${b.level}>${line(b.text)}</h${b.level}>`;
    if (b.kind === 'code') return `${out}<pre>${xml(b.text)}</pre>`;
    if (b.kind === 'quote') return `${out}<blockquote>${line(b.text)}</blockquote>`;
    if (b.kind === 'rule') return `${out}<hr>`;
    if (b.kind === 'table') return `${out}<table>${b.rows.map((r, n) => `<tr>${r.map(c => n ? `<td>${line(c)}</td>` : `<th>${line(c)}</th>`).join('')}</tr>`).join('')}</table>`;
    return `${out}<p>${line(b.text)}</p>`;
  }).join('') + (open ? `</${open}>` : '');
  return `<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><style>@page{size:Letter;margin:.85in 1in}body{font:11pt/1.45 Calibri,'Segoe UI',sans-serif;color:#1a1f24}h1{font-size:21pt;margin:0 0 10pt;color:#14283c}h2{font-size:14.5pt;margin:16pt 0 5pt;color:#1f3a54}h3{font-size:12pt;margin:12pt 0 4pt;color:#1f3a54}h1,h2,h3{break-after:avoid}p{margin:0 0 7pt}ul,ol{margin:0 0 8pt;padding-left:20pt}li{margin:2pt 0}table{border-collapse:collapse;width:100%;margin:6pt 0 10pt}th,td{border:1px solid #bfc5cc;padding:4pt 6pt;text-align:left;vertical-align:top}th{background:#e8eef4}tr{break-inside:avoid}pre{background:#f3f5f7;padding:7pt;font:9.5pt Consolas;white-space:pre-wrap}code{font-family:Consolas}blockquote{margin:6pt 14pt;color:#4a5560;font-style:italic}a{color:#0b5cad}hr{border:0;border-top:1px solid #bfc5cc}</style>${body}`;
}

async function pdf(markdown, signal) {
  if (!edge()) throw new Error('Making a PDF needs Microsoft Edge.');
  const dir = temp();
  try {
    fs.writeFileSync(path.join(dir, 'page.html'), html(markdown));
    const out = path.join(dir, 'out.pdf');
    await run(edge(), ['--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions', `--user-data-dir=${path.join(dir, 'profile')}`, '--no-pdf-header-footer', `--print-to-pdf=${out}`, `file:///${path.join(dir, 'page.html').replace(/\\/g, '/')}`], { signal, seconds: 60 });
    if (!fs.existsSync(out)) throw new Error('The PDF could not be made.');
    return fs.readFileSync(out);
  } finally { clean(dir); }
}

// PowerPoint itself builds the slides, so they use its normal layouts and are easy to edit.
const SLIDES = `$ErrorActionPreference='Stop'
$slides = [IO.File]::ReadAllText($env:EDITH_IN) | ConvertFrom-Json
$app = New-Object -ComObject PowerPoint.Application
$mine = $app.Presentations.Count -eq 0
$deck = $app.Presentations.Add(0)
try {
  $deck.PageSetup.SlideSize = 15; $deck.PageSetup.SlideWidth = 960; $deck.PageSetup.SlideHeight = 540
  $bar = $deck.SlideMaster.Shapes.AddShape(1, 0, 0, 14, 540); $bar.Fill.ForeColor.RGB = 0x7A4A1F; $bar.Line.Visible = 0
  $i = 0
  foreach ($s in $slides) {
    $i++
    $slide = $deck.Slides.Add($i, $(if ($s.first) { 1 } else { 2 }))
    $slide.Shapes.Item(1).TextFrame.TextRange.Text = $s.title
    $slide.Shapes.Item(1).TextFrame.TextRange.Font.Bold = -1
    $slide.Shapes.Item(1).TextFrame.TextRange.Font.Size = $(if ($s.first) { 48 } else { 36 })
    $slide.Shapes.Item(1).TextFrame.TextRange.Font.Color.RGB = 0x3C2814
    $box = $slide.Shapes.Item(2).TextFrame
    if ($s.lines.Count) {
      $box.TextRange.Text = (@($s.lines | ForEach-Object { $_.text }) -join "\`r")
      if (-not $s.first) { for ($n = 0; $n -lt $s.lines.Count; $n++) { $box.TextRange.Paragraphs($n + 1).IndentLevel = [int]$s.lines[$n].level + 1 }; $box.TextRange.Font.Size = $(if ($s.lines.Count -gt 9) { 18 } elseif ($s.lines.Count -gt 6) { 22 } else { 26 }); $slide.Shapes.Item(2).TextFrame2.AutoSize = 2 }
    } else { $slide.Shapes.Item(2).Delete() }
  }
  $deck.SaveAs($env:EDITH_OUT, 24)
  "MADE"
} finally { $deck.Close(); if ($mine -and $app.Presentations.Count -eq 0) { $app.Quit() } }`;
async function pptx(markdown, signal) {
  const slides = [];
  for (const b of blocks(markdown)) {
    if (b.kind === 'rule') continue;
    if (b.kind === 'heading' && (b.level < 3 || !slides.length)) { slides.push({ title: bare(b.text), lines: [], first: !slides.length }); continue; }
    if (!slides.length) slides.push({ title: bare(b.text), lines: [], first: true });
    else if (b.kind === 'table') b.rows.slice(1).forEach(r => slides[slides.length - 1].lines.push({ text: r.map(bare).join(' – '), level: 0 }));
    else slides[slides.length - 1].lines.push({ text: bare(b.text).replace(/\n/g, ' '), level: b.level && b.kind !== 'heading' ? b.level : 0 });
  }
  if (!slides.length) throw new Error('There were no slides to write.');
  const dir = temp();
  try {
    fs.writeFileSync(path.join(dir, 'in.json'), '\ufeff' + JSON.stringify(slides));
    const out = path.join(dir, 'out.pptx');
    const said = await powershell(SLIDES, { signal, env: { EDITH_IN: path.join(dir, 'in.json'), EDITH_OUT: out }, seconds: 90 });
    if (!fs.existsSync(out)) throw new Error(`PowerPoint could not make the slides: ${said.slice(0, 200)}`);
    return { data: fs.readFileSync(out), note: `${slides.length} slides` };
  } finally { clean(dir); }
}

async function writeDocument(file, content, signal) {
  if (!content.trim()) throw new Error('There was nothing to write.');
  const kind = path.extname(file).toLowerCase();
  if (kind === '.docx') return { data: docx(content) };
  if (kind === '.xlsx') return xlsx(content);
  if (kind === '.pptx') return pptx(content, signal);
  return { data: await pdf(content, signal) };
}

// ---------- Reading ----------

const byNumber = (a, b) => a[0].localeCompare(b[0], undefined, { numeric: true });
async function readDocument(file) {
  const data = fs.readFileSync(file);
  const kind = path.extname(file).toLowerCase();
  if (kind === '.pdf') return pdfText(data);
  if (kind === '.docx') {
    const doc = unzip(data, /^word\/document\.xml$/).get('word/document.xml') || '';
    return plain(doc.replace(/<w:tab\/>/g, '\t').replace(/<w:br[^>]*>/g, '\n').replace(/<\/w:tc>\s*(?=<w:tc[ >])/g, ' | ').replace(/<\/w:p>\s*(?= \| |<\/w:tc>)/g, '').replace(/<\/w:(p|tr)>/g, '\n').replace(/<[^>]+>/g, '')).replace(/\n{3,}/g, '\n\n').trim() || '(no text)';
  }
  if (kind === '.pptx') return [...unzip(data, /^ppt\/slides\/slide\d+\.xml$/)].sort(byNumber).map(([, t], i) => `Slide ${i + 1}\n${plain(t.replace(/<\/a:p>/g, '\n').replace(/<[^>]+>/g, '')).replace(/\n{2,}/g, '\n').trim()}`).join('\n\n');
  const files = unzip(data, /^xl\/(sharedStrings|workbook|worksheets\/sheet\d+)\.xml$/);
  const text = part => plain([...part.matchAll(/<t(?: [^>]*)?>([\s\S]*?)<\/t>/g)].map(m => m[1]).join(''));
  const shared = [...(files.get('xl/sharedStrings.xml') || '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => text(m[1]));
  const names = [...(files.get('xl/workbook.xml') || '').matchAll(/<sheet [^>]*name="([^"]*)"/g)].map(m => plain(m[1]));
  return [...files].filter(([n]) => n.includes('worksheets')).sort(byNumber).map(([, t], i) => `# ${names[i] || `Sheet ${i + 1}`}\n${[...t.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map(r => {
    const row = [];
    for (const c of r[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const at = [...c[1]].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1;
      const v = ((c[3] || '').match(/<v>([\s\S]*?)<\/v>/) || [])[1];
      const f = ((c[3] || '').match(/<f[^>]*>([\s\S]*?)<\/f>/) || [])[1];
      if (at < 200) row[at] = /t="s"/.test(c[2]) ? shared[v] : /t="inlineStr"/.test(c[2]) ? text(c[3] || '') : v !== undefined ? plain(v) : f ? `=${plain(f)}` : '';
    }
    return Array.from(row, v => /[,"\n]/.test(v || '') ? `"${v.replace(/"/g, '""')}"` : v || '').join(',');
  }).join('\n')}`).join('\n\n');
}

module.exports = { writeDocument, readDocument, WRITES, READS, edge, temp, clean, unzip };

// Splits a GGUF model in two, so each half can live on a different disk. The original is only read.
//   part 1: everything needed in memory        part 2: the lookup table (per_layer_token_embd)
// The parts follow llama.cpp's own split format: name-00001-of-00002.gguf, name-00002-of-00002.gguf
const fs = require('fs'); const path = require('path'); const [src, outDir, name = 'edith'] = process.argv.slice(2);
const f = fs.openSync(src, 'r'); const total = fs.fstatSync(f).size; const head = Buffer.alloc(64 << 20); fs.readSync(f, head, 0, head.length, 0);
let p = 0; const u32 = () => { p += 4; return head.readUInt32LE(p - 4); }; const u64 = () => { p += 8; return Number(head.readBigUInt64LE(p - 8)); }; const str = () => { const n = u64(); p += n; return head.toString('utf8', p - n, p); };
const size = { 0: 1, 1: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 7: 1, 10: 8, 11: 8, 12: 8 };
const skip = t => { if (t === 8) str(); else if (t === 9) { const e = u32(), n = u64(); if (e === 8 || e === 9) for (let i = 0; i < n; i++) skip(e); else p += n * size[e]; } else p += size[t]; };
if (head.toString('latin1', 0, 4) !== 'GGUF') throw new Error('not a GGUF file'); p = 4; const version = u32(), nt = u64(), nk = u64(); const kvStart = p; let align = 32;
for (let i = 0; i < nk; i++) { const k = str(), t = u32(); if (k.startsWith('split.')) throw new Error('already split'); if (k === 'general.alignment') align = head.readUInt32LE(p); skip(t); }
const kv = Buffer.from(head.subarray(kvStart, p)); const T = [];
for (let i = 0; i < nt; i++) { const n = str(), nd = u32(), d = []; for (let j = 0; j < nd; j++) d.push(u64()); T.push({ n, d, type: u32(), off: u64() }); }
if (p > head.length) throw new Error('header is larger than expected'); const up = x => Math.ceil(x / align) * align; const start = up(p);
[...T].sort((a, b) => a.off - b.off).forEach((t, i, s) => { t.bytes = (i + 1 < s.length ? s[i + 1].off : total - start) - t.off; });

const w32 = v => { const b = Buffer.alloc(4); b.writeUInt32LE(v); return b; }; const w64 = v => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(v)); return b; }; const ws = s => Buffer.concat([w64(Buffer.byteLength(s)), Buffer.from(s)]);
const u16kv = (k, v) => { const b = Buffer.alloc(2); b.writeUInt16LE(v); return Buffer.concat([ws(k), w32(2), b]); }; const i32kv = (k, v) => { const b = Buffer.alloc(4); b.writeInt32LE(v); return Buffer.concat([ws(k), w32(5), b]); };
const chunk = Buffer.alloc(16 << 20);
const write = (no, list, meta, count) => {
  const file = path.join(outDir, `${name}-0000${no + 1}-of-00002.gguf`); const o = fs.openSync(file, 'w'); let at = 0; const put = b => { fs.writeSync(o, b, 0, b.length); at += b.length; };
  let off = 0; for (const t of list) { t.to = off; off = up(off + t.bytes); }
  put(Buffer.concat([Buffer.from('GGUF'), w32(version), w64(list.length), w64(count + 3), meta, u16kv('split.no', no), u16kv('split.count', 2), i32kv('split.tensors.count', nt), ...list.map(t => Buffer.concat([ws(t.n), w32(t.d.length), ...t.d.map(w64), w32(t.type), w64(t.to)]))]));
  const pad = () => { const n = up(at) - at; if (n) put(Buffer.alloc(n)); }; pad();
  for (const t of list) { for (let done = 0; done < t.bytes;) { const n = fs.readSync(f, chunk, 0, Math.min(chunk.length, t.bytes - done), start + t.off + done); if (!n) throw new Error('the file ended early'); put(chunk.subarray(0, n)); done += n; } pad(); }
  fs.closeSync(o); console.log(`${path.basename(file)}: ${list.length} parts, ${(at / 1e9).toFixed(2)} GB`);
};
const table = t => t.n === 'per_layer_token_embd.weight'; if (T.filter(table).length !== 1) throw new Error('no lookup table in this model');
write(0, T.filter(t => !table(t)), kv, nk); write(1, T.filter(table), Buffer.alloc(0), 0);

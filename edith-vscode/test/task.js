// Gives the real model whole tasks in a pretend home folder. Every card is answered yes and printed.
// Usage: task.js <home folder> "message" ["message" ...]
const fs = require('fs');
const path = require('path');

const HOME = path.resolve(process.argv[2]);
if (!/scratchpad|temp/i.test(HOME)) throw new Error('Use a throwaway folder.');
const REAL = { ...process.env };
process.env.USERPROFILE = HOME;
for (const d of ['Desktop', 'Documents', 'Downloads', 'Edith']) fs.mkdirSync(path.join(HOME, d), { recursive: true });
const { Session } = require('../session');

const start = Date.now();
const time = () => `${String(Math.round((Date.now() - start) / 1000)).padStart(4)}s`;
let session;
let finish;
let lastText = false;
let shots = 0; // pictures of the live window, one for each step
const line = text => { process.stdout.write(`${lastText ? '\n' : ''}${time()}  ${text}\n`); lastText = false; };
const post = m => {
  if (m.type === 'text') { if (!lastText) process.stdout.write(`${time()}  EDITH: `); process.stdout.write(m.text); lastText = true; }
  else if (m.type === 'tool') { line(`[${m.text}]`); if (process.env.TASK_SHOTS) { const n = ++shots; setTimeout(() => session.live.send({ save: path.join(process.env.TASK_SHOTS, `live-${String(n).padStart(2, '0')}.png`) }), 1300); } }
  else if (m.type === 'note') line(`(note: ${m.text})`);
  else if (m.type === 'made') line(`<button: ${m.name} in ${m.where}>`);
  else if (m.type === 'gallery') line(`<${m.list.length} small pictures: ${m.list.map(p => `${p.name} ${p.data.length}`).join(', ')}>`);
  // Real apps are open on this computer, so only the pretend one may be used.
  else if (m.type === 'ask' && m.kind === 'control' && !(process.env.TASK_APP && `${m.title} ${m.after}`.includes(process.env.TASK_APP))) { line(`CARD control, answered NO: ${m.title}`); setImmediate(() => session.receive({ type: 'answer', id: m.id, ok: false })); }
  // Practice only: nothing is ever really sent.
  else if (m.type === 'ask' && m.kind === 'submit') { line(`CARD submit, answered NO: ${m.title}\n${String(m.after).replace(/^/gm, '        | ')}`); setImmediate(() => session.receive({ type: 'answer', id: m.id, ok: false })); }
  else if (m.type === 'ask' && process.env.TASK_ONLY && m.kind !== 'control') { line(`CARD ${m.kind}, answered NO: ${m.title}`); setImmediate(() => session.receive({ type: 'answer', id: m.id, ok: false })); }
  else if (m.type === 'ask') { line(`CARD ${m.kind}: ${m.title}\n${String(m.after).slice(0, 1200).replace(/^/gm, '        | ')}`); setImmediate(() => session.receive({ type: 'answer', id: m.id, ok: true })); }
  else if (m.type === 'state' && m.state !== 'waking') { line(`-- ${m.state} ${m.text}`); if (finish) finish(); }
};
session = new Session({ post, root: () => null, desktop: true, trusted: () => true, forget() {}, isDirty: () => false, problems: () => '', onScreen: async () => '', openFile: async () => {}, openUrl(u) { line(`<your browser would open ${u}>`); }, openCode: async (folder, file, at) => { line(`<VS Code would open ${folder} ${file ? `${file}:${at}` : ''}>`); return `Opened ${path.basename(folder)} in VS Code.`; } });
session.browser.env = REAL; // Edge does not open a window from a pretend home folder
// Results are shown shortened, so it is clear what she was told.
const until = state => new Promise(r => { finish = () => { finish = null; r(state); }; });
(async () => {
  const ready = until();
  session.receive({ type: 'ready' });
  await ready;
  const { edith } = session;
  line(`fixed prompt: ${edith.messages[0].content.length} characters, tools: ${JSON.stringify(edith.tools).length} characters`);
  for (const text of process.argv.slice(3)) {
    line(`YOU: ${text}`);
    const seen = edith.messages.length;
    const done = until();
    // "@picture.jpg question" sends the picture along.
    const pic = text.match(/^@(\S+)\s+([\s\S]*)/);
    session.receive(pic ? { type: 'send', text: pic[2], pictures: [{ data: fs.readFileSync(pic[1]).toString('base64'), small: 'AAAA' }] } : { type: 'send', text });
    await done;
    await new Promise(r => setTimeout(r, 50));
    if (session.studying) { line('-- writing down what was learned'); await session.studying; line('-- written down'); }
    if (process.env.TASK_RESULTS) for (const m of edith.messages.slice(seen)) if (m.role === 'tool') line(`   ${m.tool_name} -> ${m.content.slice(0, 600).replace(/\n/g, '\n            ')}`);
  }
  session.browser.close();
  session.screen.stop();
  session.live.close();
  process.exit(0);
})();

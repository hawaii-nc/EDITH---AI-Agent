// Gives the real model a real page through the real panel, in a throwaway Chrome. Every card is answered no and printed.
// Usage: tab-task.js <practice home folder> <address> "message" ["message" ...] [<address> "message" ...]
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const HOME = path.resolve(process.argv[2]);
if (!/scratchpad|temp/i.test(HOME)) throw new Error('Use a throwaway folder.');
const REAL = { ...process.env }; process.env.USERPROFILE = HOME;
const { Session } = require('../session');
const { ChromeLink } = require('../chrome');
const { Lab, wait } = require('./chrome-lab');
const folder = path.join(HOME, '.edith', 'chrome'); fs.cpSync(path.join(__dirname, '..', 'chrome'), folder, { recursive: true }); fs.writeFileSync(path.join(folder, 'link.json'), JSON.stringify({ secret: crypto.randomBytes(32).toString('hex') }));
const start = Date.now(); let open = false; let finish;
const line = text => { process.stdout.write(`${open ? '\n' : ''}${String(Math.round((Date.now() - start) / 1000)).padStart(4)}s  ${text}\n`); open = false; };
let link;
const post = m => {
  if (link) link.post(m);
  if (m.type === 'text') { if (!open) process.stdout.write(`${String(Math.round((Date.now() - start) / 1000)).padStart(4)}s  EDITH: `); process.stdout.write(m.text); open = true; }
  else if (m.type === 'tool' || m.type === 'note') line(`[${m.text}]`);
  else if (m.type === 'ask') { line(`CARD ${m.kind}, answered NO: ${m.title}`); setImmediate(() => session.receive({ type: 'answer', id: m.id, ok: false })); }
  else if (m.type === 'state' && m.state !== 'waking') { line(`-- ${m.state} ${m.text}`); if (finish) finish(); }
};
const session = new Session({ post, root: () => null, desktop: true, trusted: () => true, forget() {}, isDirty: () => false, problems: () => '', onScreen: async () => '', openFile: async () => {}, openUrl: u => line(`<your browser would open ${u}>`), openCode: async () => '' });
link = session.chrome = new ChromeLink(session, folder); session.browser.env = REAL;
const until = () => new Promise(r => { finish = () => { finish = null; r(); }; });
(async () => {
  const ready = until(); session.receive({ type: 'ready' }); await ready; await link.listen();
  const lab = new Lab(folder, { show: true, env: REAL }); await lab.start(); let panel, page;
  try {
    for (const arg of process.argv.slice(3)) {
      if (/^https:/.test(arg)) { page = await lab.open(arg); await wait(4000); for (let i = 0; i < 4; i++) { await lab.button(page); panel = panel || await lab.panel(); await wait(1200); if (await lab.js(panel, '!!tab')) break; } line(`PAGE ${arg}: ${await lab.js(panel, "$('where').textContent")}`); continue; }
      line(`YOU: ${arg}`); const seen = session.edith.messages.length; const done = until();
      const here = await lab.js(panel, `!!(media && mediaCommand(${JSON.stringify(arg)}))`); await lab.js(panel, `$('input').value = ${JSON.stringify(arg)}; $('send').click()`);
      if (here) { finish = null; await wait(1500); line(`(done by the panel: ${await lab.js(panel, "[...document.querySelectorAll('.tool,.note')].pop().textContent")})`); continue; }
      await done; for (const m of session.edith.messages.slice(seen)) if (m.role === 'tool') line(`   ${m.tool_name} -> ${m.content.length} characters${process.env.TASK_RESULTS ? `\n${m.content}` : ''}`);
      if (process.env.TASK_SHOTS) await lab.shot(panel, path.join(process.env.TASK_SHOTS, `tab-${++post.n || (post.n = 1)}.png`));
      const v = await lab.js(page, "(v=>v?[Math.round(v.currentTime),v.paused]:null)(document.querySelector('video'))"); if (v) line(`(the video is at ${v[0]} s, ${v[1] ? 'paused' : 'playing'})`);
    }
  } catch (error) { line(`ERROR ${error.stack}`); }
  await lab.close(); link.close(); session.browser.close(); session.screen.stop(); session.live.close(); process.exit(0);
})();

// Holds a real conversation with Edith on a throwaway project. Usage: talk.js "first message" "second message" ...
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Edith } = require('../brain');
const { Store } = require('../store');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'edith-talk-'));
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'edith-home-'));
const files = {
  'config.py': 'LEFT_MOTOR_ID = 1\nRIGHT_MOTOR_ID = 2\nSERIAL_PORT = "COM3"\nBAUD_RATE = 9600\n',
  'drive.py': 'from config import LEFT_MOTOR_ID, RIGHT_MOTOR_ID\n\n\ndef tank_drive(send, left, right):\n    send(LEFT_MOTOR_ID, left)\n    send(LEFT_MOTOR_ID, right)\n',
  'arm.py': 'def move_joint(send, joint, angle):\n    send(10 + joint, angle)\n'
};
if (process.env.TALK_COPY) { for (const f of Object.keys(files)) delete files[f]; fs.cpSync(process.env.TALK_COPY, root, { recursive: true }); }
for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(root, name), text);
const store = new Store(root, home);
let first = 0;
const host = {
  root, desktop: !!process.env.TALK_COPY, trusted: () => true, problems: () => '', isDirty: () => false, openUrl() {}, openFile: async () => {},
  onText: t => { first = first || Date.now(); process.stdout.write(t); }, onThought() {},
  onTool: (name, args) => process.stdout.write(`\n   [${name} ${JSON.stringify(args)}]\n`), onResult: (name, _a, r) => { if (process.env.TALK_COPY) process.stdout.write(`   {${r.slice(0, 500).replace(/\n/g, '\n    ')}}\n`); },
  approve: async r => { process.stdout.write(`   [asked: ${r.title}]\n`); return r.kind === 'edit' || !!process.env.TALK_COPY; },
  save: (f, b, a) => store.save(f, b, a, '1'), remember: (n, a) => store.remember(n, a)
};
(async () => {
  const edith = new Edith(host, store.load());
  const signal = new AbortController().signal;
  let start = Date.now();
  await edith.warmUp(signal);
  console.log(`woke up in ${((Date.now() - start) / 1000).toFixed(1)}s, fixed prompt ${edith.messages[0].content.length} characters`);
  for (const text of process.argv.slice(2)) {
    console.log(`\nYOU: ${text}\nEDITH: `);
    start = Date.now(); first = 0;
    await edith.say(text, { think: false, signal });
    console.log(`\n   (started talking after ${((first - start) / 1000).toFixed(1)}s, done in ${((Date.now() - start) / 1000).toFixed(1)}s)`);
  }
  for (const [name, text] of Object.entries(files)) {
    const now = fs.readFileSync(path.join(root, name), 'utf8');
    if (now !== text) console.log(`\n--- ${name} now:\n${now}`);
  }
  const m = store.load();
  if (m.projectMemory || m.userMemory) console.log(`\n--- memory:\n${m.projectMemory}\n${m.userMemory}`);
  fs.rmSync(root, { recursive: true, force: true });
  fs.rmSync(home, { recursive: true, force: true });
})();

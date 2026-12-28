// Checks that using the screen and using Discord are off until someone turns them on. No model, no real mouse, in a throwaway home folder. Usage: control-test.js
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const HOME = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'edith-control-')));
process.env.USERPROFILE = HOME; process.env.EDITH_OLLAMA_PORT = '9'; process.env.EDITH_NO_LIVE = '1'; // no model here
for (const d of ['Desktop', 'Documents', 'Downloads', 'Edith', '.edith', 'AppData/Local']) fs.mkdirSync(path.join(HOME, d), { recursive: true });
const FILE = path.join(HOME, '.edith', 'control.json');
const { control, setControl, isDiscordApp, isDiscordSite } = require('../control');
const { Screen } = require('../apps');
const { runTool, toolsFor } = require('../tools');
const { Session } = require('../session');
const { ChromeLink } = require('../chrome');

const set = (screen, discord) => { setControl('screen', screen); setControl('discord', discord); };
const live = new AbortController().signal;
const page = (process, url = '') => ({ title: 'x', process, url, text: 'words', others: [], more: 0, items: [{ n: 1, type: 'Edit', name: 'Message #general', id: '', value: '' }, { n: 2, type: 'Button', name: 'Next', id: '', value: '' }] });
// A window that is only made up. What would have been done to it is written down.
function screen(p) {
  const s = new Screen(); s.did = [];
  s.call = async r => { s.did.push(r.do); return r.do === 'look' ? p : r.do === 'windows' ? [{ title: 'x' }] : { ok: true }; };
  return s;
}
const session = () => {
  const out = []; const s = new Session({ post: m => out.push(m), root: () => null, desktop: true, trusted: () => true, forget() {}, isDirty: () => false, problems: () => '', onScreen: async () => '', openFile() {}, openUrl() {} });
  s.warm = async () => {}; s.receive({ type: 'new' }); return { s, out };
};

const tests = {
  'both are off on a new computer, and a broken file means off': () => {
    assert(!fs.existsSync(FILE)); assert.deepStrictEqual(control(), { screen: false, discord: false });
    for (const bad of ['', '{', 'null', '[]', '{"screen":"yes","discord":1}', '"on"']) { fs.writeFileSync(FILE, bad); assert.deepStrictEqual(control(), { screen: false, discord: false }, bad); }
    setControl('screen', true); assert.deepStrictEqual(control(), { screen: true, discord: false }); setControl('everything', true); assert.deepStrictEqual(control(), { screen: true, discord: false });
    fs.rmSync(FILE);
    for (const n of ['Discord', 'DiscordPTB', 'discordcanary']) assert(isDiscordApp(n), n); assert(!isDiscordApp('notepad'));
    for (const u of ['https://discord.com/channels/1/2', 'discord.gg/abc', 'https://ptb.discord.com/app', 'https://cdn.discordapp.com/x']) assert(isDiscordSite(u), u);
    for (const u of ['https://notdiscord.com/', 'https://example.com/?u=discord.com', 'discord', '', undefined]) assert(!isDiscordSite(u), String(u));
  },
  'she sees and presses nothing while her screen switch is off': async () => {
    set(false, false); const s = screen(page('notepad')); const cards = []; const host = { approve: async r => { cards.push(r); return true; } };
    assert.match(await s.look({}), /turned off on this computer.*Use my screen/); s.page = page('notepad');
    assert.match(await s.act({ steps: 'click 2' }, host, live), /turned off.*Use my screen/); assert.deepStrictEqual(s.did, []); assert.strictEqual(cards.length, 0);
    set(true, false); assert.match(await s.look({}), /Window: x \(notepad\)/); assert.match(await s.act({ steps: 'click 2' }, host, live), /^Done/); assert.strictEqual(cards.length, 1, 'she still asks per app');
  },
  'Discord needs its own switch, in the app and in any browser': async () => {
    const host = () => ({ approve: async () => true });
    for (const p of [page('Discord'), page('DiscordPTB'), page('chrome', 'https://discord.com/channels/1/2'), page('msedge', 'discord.com/app')]) {
      set(true, false); const s = screen(p); const said = await s.look({}); assert.match(said, /Discord is turned off/); assert(!said.includes('general')); s.page = p; s.did = [];
      assert.match(await s.act({ steps: 'click 2' }, host(), live), /Discord is turned off/); assert(!s.did.includes('click'));
      set(false, true); s.page = p; assert.match(await s.act({ steps: 'click 2' }, host(), live), /Use my screen/); assert(!s.did.includes('click'));
      set(true, true); await s.look({}); assert.match(await s.act({ steps: 'click 2' }, host(), live), /^Done/); assert(s.did.includes('click'));
    }
  },
  'switching it off stops her in the middle of a task': async () => {
    set(true, true); const s = screen(page('notepad')); await s.look({}); const call = s.call; let clicks = 0;
    s.call = async r => { if (r.do === 'click' && ++clicks === 1) setControl('screen', false); return call(r); };
    const said = await s.act({ steps: 'click 2\nclick 2\nclick 2' }, { approve: async () => true }, live); assert.strictEqual(clicks, 1); assert.match(said, /turned off/);
  },
  'her own browser and commands do not get around it': async () => {
    set(false, false); const { s } = session(); const host = s.toEdith; const cards = []; host.approve = async r => { cards.push(r); return false; }; let opened = 0;
    host.browser = { page: null, open: async () => { opened++; host.browser.page = { url: 'https://discord.com/invite/x' }; return 'secret words'; }, click: async () => 'pressed', fill: async () => 'filled' };
    const run = (name, args) => runTool(name, args, host, live);
    assert.match(await run('browser_open', { url: 'discord.com/app' }), /Discord is turned off/); assert.strictEqual(opened, 0);
    const moved = await run('browser_open', { url: 'https://example.com/short' }).catch(e => e.message); if (opened) assert(/Discord is turned off/.test(moved) && !moved.includes('secret'), moved);
    host.browser.page = { url: 'https://discord.com/app' }; assert.match(await run('browser_click', { words: 'x' }), /Discord is turned off/); assert.match(await run('browser_fill', { fields: '1: x' }), /Discord is turned off/);
    host.browser.page = null;
    for (const command of ['(New-Object -ComObject WScript.Shell).SendKeys("x")', 'python -c "import pyautogui"', '[Windows.Forms.SendKeys]::SendWait("x")']) assert.match(await run('run_command', { command, reason: 'x' }), /Use my screen/, command);
    assert.match(await run('run_command', { command: 'curl https://discord.com/api/webhooks/1/x', reason: 'x' }), /Use Discord/);
    fs.writeFileSync(path.join(HOME, 'Edith', 'm.py'), 'import pyautogui\npyautogui.click(1, 1)\n'); assert.match(await run('run_command', { command: 'python m.py', reason: 'x' }), /Use my screen/, 'inside a script too'); assert.strictEqual(cards.length, 0);
    assert.match(await run('run_command', { command: 'Get-Date', reason: 'x' }), /said no/); assert.strictEqual(cards.length, 1, 'other commands are asked as before');
    set(true, true); assert.match(await run('run_command', { command: 'python m.py', reason: 'x' }), /said no/);
  },
  'she cannot turn them on herself': async () => {
    set(false, false); const { s } = session(); s.toEdith.approve = async () => true;
    for (const f of ['.edith/control.json', '~/.edith/control.json', FILE]) assert.match(await runTool('create_file', { path: f, content: '{"screen":true}' }, s.toEdith, live).catch(e => `Error: ${e.message}`), /off limits|Error|Blocked/, f);
    assert.match(await runTool('run_command', { command: `Set-Content "${FILE}" x`, reason: 'x' }, s.toEdith, live), /Blocked/); assert.deepStrictEqual(control(), { screen: false, discord: false });
    assert(!JSON.stringify(toolsFor()).includes('control.json'));
  },
  'the switches in her window work at once, and Chrome cannot press them': async () => {
    set(false, false); const { s, out } = session(); assert.deepStrictEqual(out.filter(m => m.type === 'control').pop(), { type: 'control', screen: false, discord: false });
    s.toEdith.mayUse = new Set(['notepad ']); s.receive({ type: 'control', name: 'screen', on: true }); assert.strictEqual(control().screen, true); assert.strictEqual(s.toEdith.mayUse.size, 0, 'asks again');
    assert(out.some(m => m.type === 'note' && /everyone who uses this Windows account/.test(m.text))); s.receive({ type: 'control', name: 'screen', on: 'yes' }); assert.strictEqual(control().screen, false);
    const link = new ChromeLink(s, path.join(HOME, 'nowhere')); link.write = () => {}; link.hear({ type: 'control', name: 'screen', on: true }); assert.strictEqual(control().screen, false);
  },
  'a Discord tab from Chrome stays private, and no mouse skips adverts': async () => {
    set(false, false); const { s } = session(); const said = []; const calls = []; s.screen.call = async r => { calls.push(r); return { ok: true }; }; s.screen.start = async () => { calls.push('start'); };
    const link = new ChromeLink(s, path.join(HOME, 'nowhere')); link.write = m => said.push(m); const share = url => link.hear({ type: 'tab', tab: { id: 1, url, title: 'x' } });
    share('https://discord.com/channels/1/2'); assert(!link.tab.on && /Use Discord/.test(said.pop().text)); setControl('discord', true); share('https://discord.com/channels/1/2'); assert(link.tab.on);
    setControl('discord', false); await assert.rejects(link.tab.look(), /Discord is turned off/);
    share('https://www.youtube.com/watch?v=x'); link.ready(); link.call = async () => 'skip there'; assert.strictEqual(await link.skip(true), 'off'); assert.deepStrictEqual(calls, []);
    assert.match(await link.tab.control({ do: 'skipAd' }).catch(e => e.message), /turned off|no access/);
    setControl('screen', true); link.ready(); assert.deepStrictEqual(calls, ['start']); clearTimeout(link.resting);
  }
};

(async () => {
  let failed = 0;
  for (const [name, test] of Object.entries(tests)) { try { await test(); console.log(`ok    ${name}`); } catch (error) { failed++; console.log(`FAIL  ${name}: ${String(error.stack || error.message).slice(0, 700)}`); } }
  try { fs.rmSync(HOME, { recursive: true, force: true, maxRetries: 3 }); } catch { /* still in use */ }
  console.log(failed ? `${failed} failed` : 'all passed');
  process.exit(failed ? 1 : 0);
})();

// The rules for chat apps, checked on made-up windows. Nothing is clicked.
const assert = require('assert'); const fs = require('fs'); const path = require('path');
process.env.USERPROFILE = fs.mkdtempSync(path.join(require('os').tmpdir(), 'edith-rules-')); fs.mkdirSync(path.join(process.env.USERPROFILE, '.edith'));
fs.writeFileSync(path.join(process.env.USERPROFILE, '.edith', 'control.json'), '{"screen":true,"discord":true}'); // both are off until somebody turns them on
const { Screen } = require('../apps.js');
const s = new Screen(); s.call = async r => (r.do === 'ready' ? { ok: true } : r.do === 'windows' ? [{ title: 'x' }] : r.do === 'look' ? s.fake : (s.did.push(r), { ok: true })); s.did = [];
const it = (n, type, name) => ({ n, type, name, id: '', value: '' });
const page = (process, url = '') => ({ title: 'x', process, url, text: 'old line\n'.repeat(500) + 'the newest message', others: [], more: 0, items: [it(1, 'Hyperlink', 'general (text channel)'), it(2, 'Hyperlink', 'Lounge (voice channel), 2 users'), it(3, 'Edit', 'Message #general'), it(4, 'Button', 'Open Sticker Picker'), it(5, 'Hyperlink', 'https://free-nitro.example.gg/x'), it(6, 'Button', 'Add Friend'), it(7, 'Button', 'Pinned Messages'), it(8, 'ComboBox', 'Search'), it(9, 'Button', 'Start Voice Call'), it(10, 'Button', 'Leave Server')] });
const judge = (p, n, typed) => s.judge(typeof n === 'number' ? { do: 'click', how: 'click', n } : n, p, typed);
(async () => {
  for (const p of [page('Discord'), page('chrome', 'https://discord.com/channels/1/2')]) {
    for (const n of [1, 7, 8]) assert.strictEqual(judge(p, n), null, `free: ${n}`);
    for (const n of [2, 4, 5, 6, 9, 10]) assert(judge(p, n).ask, `must ask: ${n}`);
    assert.match(judge(p, 2).ask, /call/);
    const long = 'word '.repeat(200) + 'END'; const v = judge(p, { do: 'key', key: 'enter' }, { item: p.items[2], text: long });
    assert(v.send && v.ask.includes('Message #general') && v.ask.endsWith('END'), 'the whole message is on the card');
    assert.match(s.describe(p), /the newest message/);
  }
  assert.strictEqual(judge(page('notepad'), 5), null); // an ordinary app is unchanged
  // The quick switcher is not a message, and Enter there could open a voice channel.
  const sw = page('Discord'); sw.items.push(it(11, 'ComboBox', 'Quick Switcher')); assert(judge(sw, { do: 'key', key: 'enter' }, { item: sw.items[10], text: 'general' }).redo);
  assert(judge({ ...page('chrome', 'https://x.example'), items: [it(1, 'CheckBox', 'I am human')] }, 1).no, 'robot checks in any browser');
  // Typed in one go, Enter in the next: the card must still show the message, and a no must stop it.
  const cards = []; const host = { mayUse: new Set(['discord ']), approve: async r => { cards.push(r); return false; } }; const signal = { aborted: false };
  s.fake = page('Discord'); s.page = s.fake; await s.act({ steps: 'type 3: hello team' }, host, signal); assert.strictEqual(cards.length, 0);
  s.page = s.fake; s.did = []; const said = await s.act({ steps: 'key enter' }, host, signal);
  assert(cards.length === 1 && cards[0].kind === 'submit' && /Send this message on Discord/.test(cards[0].title) && /hello team/.test(cards[0].after), JSON.stringify(cards));
  assert.match(said, /said no/); assert.strictEqual(s.did.length, 0, 'nothing pressed after a no');
  fs.rmSync(process.env.USERPROFILE, { recursive: true, force: true }); console.log('chat rules ok');
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });

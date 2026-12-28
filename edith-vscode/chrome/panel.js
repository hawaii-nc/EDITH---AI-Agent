// Edith's panel in Chrome. It holds the shared tab and the line to her program on this computer. Closing it ends both.
const $ = id => document.getElementById(id);
const PORTS = [47615, 47616, 47617];
const OPS = new Set(['look', 'probe', 'press', 'fill', 'type', 'pick', 'enter', 'control']); // all she can ask of a page
let tab = null;      // { id, url, title } while she can see it
let line = null;     // { port, token } while her program answers
let busy = false;
let media = null;
let reply = null;

const make = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== undefined) n.textContent = text; return n; };
const add = node => { const log = $('log'); const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 80; log.append(node); while (log.childElementCount > 150) log.firstElementChild.remove(); if (atEnd) log.scrollTop = log.scrollHeight; return node; };
const note = text => add(make('div', 'note', text));
function state(name, text, mode = '') { document.body.dataset.state = name; document.body.dataset.mode = mode; if (text !== undefined) $('status').textContent = text; }
// Everything is inserted as plain text, so nothing on a page or from her can act as part of this panel.
function format(node, text) {
  node.textContent = '';
  text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/).forEach(p => { if (/^`.+`$/.test(p)) node.append(make('code', '', p.slice(1, -1))); else if (/^\*\*.+\*\*$/.test(p)) node.append(make('strong', '', p.slice(2, -2))); else node.append(p); });
}

// ---- The shared tab ----
async function run(id, op, args = []) {
  const go = () => chrome.scripting.executeScript({ target: { tabId: id }, args: [op, args], func: (op, args) => globalThis.__edithTab ? globalThis.__edithTab[op](...args) : '__new' });
  let [r] = await go();
  if (r.result === '__new') { await chrome.scripting.executeScript({ target: { tabId: id }, files: ['page.js'] }); [r] = await go(); }
  return r.result;
}
const noAccess = error => /cannot access|cannot be scripted|no tab with id|must request permission|extensions gallery/i.test(error.message);
// A page that is just changing can miss one step, so a hiccup is tried again. A plain no is not.
async function steady(id) { for (let i = 0; ; i++) { try { return await run(id, 'probe'); } catch (error) { if (noAccess(error) || i > 5) throw error; await new Promise(r => setTimeout(r, 400)); } } }
const site = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
function showTab(why) {
  $('tab').classList.toggle('on', !!tab);
  $('title').textContent = tab ? tab.title || site(tab.url) : 'No tab shared';
  $('where').textContent = tab ? `I can see this page on ${site(tab.url)}` : why || 'Press the Edith button at the top of Chrome to show me a page.';
  $('unshare').hidden = !tab;
  document.querySelectorAll('#chips button').forEach(b => { b.disabled = !tab || busy; });
  if (!tab) showMedia(null);
}
function lose(why) { tab = null; showTab(why); tell({ type: 'tab', tab: null }); }
async function share(id) {
  try {
    const t = await chrome.tabs.get(id);
    if (!/^https?:/.test(t.url || '')) return lose('I could not see that page. If it was still loading, press the Edith button once more. Chrome keeps its own pages hidden from me.');
    await steady(id);
    tab = { id, url: t.url, title: t.title };
    showTab(); tell({ type: 'tab', tab }); tick();
    $('input').focus();
  } catch (error) { lose(noAccess(error) ? 'Chrome does not let me see this page.' : `That page did not answer: ${error.message}`); }
}
chrome.storage.session.onChanged.addListener(async c => { if (c.shared && c.shared.newValue && c.shared.newValue.windowId === (await chrome.windows.getCurrent()).id) share(c.shared.newValue.id); });
chrome.tabs.onRemoved.addListener(id => { if (tab && id === tab.id) lose('That tab was closed.'); });
chrome.tabs.onUpdated.addListener(async (id, change) => {
  if (!tab || id !== tab.id || change.status !== 'complete') return;
  const before = tab;
  try { await steady(id); const t = await chrome.tabs.get(id); if (tab !== before) return; tab = { id, url: t.url, title: t.title }; showTab(); tell({ type: 'tab', tab }); } catch { if (tab === before) lose('This tab went to another site. Press the Edith button again if I should see it.'); }
});
$('unshare').onclick = () => { chrome.storage.session.remove('shared'); lose('You stopped sharing. Press the Edith button to show me a page again.'); };

// ---- The video on it, handled here without waiting for her ----
function showMedia(m) {
  media = m; $('video').hidden = !m; if (!m) return;
  $('toggle').textContent = m.paused ? 'Play' : 'Pause';
  if (document.activeElement !== $('time')) $('time').placeholder = m.ad ? 'Ad' : clock(m.at);
  $('ads').hidden = !/(^|\.)youtube\.com$/.test(site(tab.url));
}
const SKIP = { enter: 'You can skip this ad: press Enter', click: 'You can skip this ad: press Skip on the page' };
// Her program presses Skip with the mouse. After two presses that did not work on one ad, the button is only selected for the user.
const skips = { sent: 0, bad: 0, ad: false };
const mouse = () => !!line && skips.bad < 2;
chrome.storage.local.get('skip').then(s => { $('skip').checked = s.skip !== false; });
$('skip').onchange = () => { skips.bad = 0; chrome.storage.local.set({ skip: $('skip').checked }); };
function skipping(t) {
  const ad = !!(t.media && t.media.ad);
  if (ad !== skips.ad) { skips.ad = ad; skips.bad = 0; if (ad && line && $('skip').checked) tell({ type: 'ad' }); }
  if (t.ready === 'there' && line && Date.now() - skips.sent > 15000) { skips.sent = Date.now(); tell({ type: 'skip' }); }
}
function skipped(m) {
  skips.sent = 0;
  if (m.how === 'done') { skips.bad = 0; add(make('div', 'tool', 'Skipped an ad')); return; }
  if (m.how === 'off') skips.bad = 2; else if (m.how !== 'busy' && m.how !== 'none') skips.bad++; // off: using the screen is switched off in her window
  if (m.asked) { if (m.how === 'none') note('There is nothing to skip right now.'); else control({ do: 'skipAd', tried: true }); }
}
let ticking = false;
async function tick() {
  if (!tab || ticking || (document.hidden && !/(^|\.)youtube\.com$/.test(site(tab.url)))) return; // full screen hides this panel, and ads play there too
  ticking = true; const now = tab;
  try {
    const t = await run(now.id, 'tick', [$('skip').checked && (mouse() ? 'mouse' : 'select')]);
    if (tab === now && t) { showMedia(t.media); skipping(t); if (!busy && line) { if (SKIP[t.ready]) $('status').textContent = SKIP[t.ready]; else if (tick.ready) $('status').textContent = 'On the line'; tick.ready = t.ready; } else if (!line) $('tip').textContent = SKIP[t.ready] || ''; if (t.url !== now.url || t.title !== now.title) { tab = { ...now, url: t.url, title: t.title }; showTab(); tell({ type: 'tab', tab }); } }
  } catch (error) { if (tab === now && noAccess(error)) { const t = await chrome.tabs.get(now.id).catch(() => null); if (!t || t.status === 'complete') lose('This tab went to another site. Press the Edith button again if I should see it.'); } }
  ticking = false;
}
setInterval(tick, 1000);
async function control(c) {
  if (!tab) return;
  const m = await run(tab.id, 'control', [c.do === 'skipAd' ? { ...c, look: !c.tried && !!line } : c]).catch(() => 'none');
  if (m === 'skip there') { tell({ type: 'skip', asked: true }); return m; }
  if (/^skip /.test(m)) note(`I could not press Skip. ${m === 'skip enter' ? 'It is selected: press Enter.' : 'Press it on the page.'}`);
  else if (m === 'ad') note('An ad is playing. Try again when it is over.');
  else if (m === 'blocked') note('Chrome wants you to press play once yourself.');
  else if (m === 'none' || !m) note('The video on this page cannot do that.');
  else showMedia(m);
  return m;
}
$('toggle').onclick = () => control({ do: 'toggle' });
$('back').onclick = () => control({ do: 'by', by: -10 });
$('ahead').onclick = () => control({ do: 'by', by: 30 });
$('jump').onsubmit = e => { e.preventDefault(); const c = mediaCommand($('time').value); if (c && c.do === 'seek') { control(c); $('time').value = ''; } else note('Type a time such as 22:45.'); };

// ---- The line to her program: only on this computer, and both sides prove who they are first ----
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
let key;
async function proof(text) {
  if (!key) { const { secret } = await (await fetch(chrome.runtime.getURL('link.json'))).json(); key = await crypto.subtle.importKey('raw', Uint8Array.from(secret.match(/../g), x => parseInt(x, 16)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); }
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));
}
const send = (port, path, body) => fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', body: JSON.stringify(body) });
function tell(m) { if (line) send(line.port, '/say', { token: line.token, m }).catch(() => {}); }
async function connect() {
  for (const port of PORTS) {
    let stream;
    try {
      const n = hex(crypto.getRandomValues(new Uint8Array(16)));
      const hello = await (await send(port, '/hello', { n })).json();
      if (hello.proof !== await proof(`edith:${n}`)) continue; // some other program
      stream = await send(port, '/stream', { s: hello.s, proof: await proof(`panel:${hello.s}`) });
      if (!stream.ok) continue;
      $('tip').textContent = '';
      if (hello.version && hello.version !== chrome.runtime.getManifest().version) { const b = make('button', '', 'Update this panel'); b.onclick = () => chrome.runtime.reload(); $('tip').replaceChildren(b); }
    } catch { continue; }
    const reader = stream.body.pipeThrough(new TextDecoderStream()).getReader(); let left = '';
    try { for (;;) { const { done, value } = await reader.read(); if (done) break; const parts = (left + value).split('\n'); left = parts.pop(); for (const p of parts) if (p) hear(port, JSON.parse(p)); } } catch { /* she closed */ }
    line = null; setBusy(false);
    return;
  }
}
let elsewhere = false;
(async () => { for (;;) { await connect().catch(() => {}); if (elsewhere) { state('closed', 'Open in another Chrome window'); return; } state('closed', 'Not running. Open her with Ctrl+Alt+J'); await new Promise(r => setTimeout(r, 2500)); } })();

function setBusy(on) {
  busy = on; reply = null;
  $('send').textContent = on ? 'Stop' : 'Send';
  if (!on) document.querySelectorAll('.ask:not(.done)').forEach(a => a.finish('Cancelled.'));
  showTabButtons();
}
const showTabButtons = () => document.querySelectorAll('#chips button').forEach(b => { b.disabled = !tab || busy; });
function ask(m) {
  const box = make('div', `ask ${m.kind}`); box.dataset.id = m.id; box.append(make('p', 'title', m.title));
  if (m.kind === 'submit') box.append(make('p', 'warn', 'This goes out in your name and cannot be taken back. Check every answer.'));
  if (m.after) box.append(make('pre', '', m.after));
  const choices = make('div', 'choices');
  box.finish = text => { choices.replaceWith(make('p', '', text)); box.classList.add('done'); };
  if (m.here) {
    const yes = make('button', 'main', { submit: 'Send it', open: 'OK' }[m.kind] || 'Yes, do it'), no = make('button', '', 'No');
    yes.onclick = () => { yes.disabled = no.disabled = true; tell({ type: 'answer', id: m.id, ok: true }); }; no.onclick = () => { yes.disabled = no.disabled = true; tell({ type: 'answer', id: m.id, ok: false }); };
    choices.append(yes, no);
  } else choices.append(make('p', '', 'Answer this one in Edith\'s own window, where you can see all of it.'));
  box.append(choices); add(box); box.scrollIntoView({ block: 'nearest' });
  state('asking', 'Waiting for you');
}
async function perform(port, m) {
  let answer;
  try {
    if (!tab || m.tab !== tab.id) throw new Error('no access');
    if (m.op === 'go') { const url = new URL(m.args[0]); if (!/^https?:$/.test(url.protocol)) throw new Error('Not a web address.'); await chrome.tabs.update(tab.id, { url: url.href }); answer = { value: 'ok' }; }
    else if (m.op === 'back') { await chrome.tabs.goBack(tab.id); answer = { value: 'ok' }; }
    else if (OPS.has(m.op)) answer = { value: await run(tab.id, m.op, m.args) };
    else throw new Error('Unknown step.');
  } catch (error) { answer = { error: noAccess(error) ? 'no access' : error.message }; }
  tell({ type: 'done', id: m.id, ...answer });
}
function hear(port, m) {
  if (m.type === 'hi') { line = { port, token: m.token }; skips.sent = 0; state('ready', 'On the line'); if (tab) tell({ type: 'tab', tab }); }
  else if (m.type === 'do') perform(port, m);
  else if (m.type === 'replay') { $('log').textContent = ''; m.list.forEach(x => { if (x.type === 'text') format(add(make('div', 'edith')), x.text); else add(make('div', x.type, x.text)); }); if (!m.list.length) add(make('div', 'edith', 'Show me a page and ask away. I read it on this computer, and I ask before I press anything that counts.')); $('log').scrollTop = $('log').scrollHeight; setBusy(m.busy); if (m.busy) state('busy', 'Working'); }
  else if (m.type === 'skip') skipped(m);
  else if (m.type === 'moved') elsewhere = true;
  else if (m.type === 'private') lose(m.text);
  else if (m.type === 'clear') { $('log').textContent = ''; reply = null; }
  else if (m.type === 'user') { reply = null; add(make('div', 'user', m.text)); $('log').scrollTop = $('log').scrollHeight; }
  else if (m.type === 'text') { if (!reply) { reply = add(make('div', 'edith')); reply.raw = ''; } const log = $('log'); const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 80; reply.raw += m.text; format(reply, reply.raw); if (atEnd) log.scrollTop = log.scrollHeight; state('busy', 'Talking', 'talking'); }
  else if (m.type === 'tool') { reply = null; add(make('div', 'tool', m.text)); state('busy', 'Working'); }
  else if (m.type === 'note') note(m.text);
  else if (m.type === 'ask') ask(m);
  else if (m.type === 'answered') { const box = [...document.querySelectorAll('.ask')].find(b => b.dataset.id === m.id); if (box && !box.classList.contains('done')) box.finish(m.ok ? 'You allowed this.' : 'You said no.'); state('busy', 'Working'); }
  else if (m.type === 'paused') state(m.on ? 'asking' : 'busy', m.on ? 'Paused' : 'Working');
  else if (m.type === 'busy') { setBusy(m.on); if (m.on) state('busy', 'Reading and thinking'); }
  else if (m.type === 'state' && !busy) state(m.state === 'asleep' ? 'closed' : m.state === 'waking' ? 'busy' : m.state, m.text === 'Ready' || !m.text ? 'On the line' : m.state === 'asleep' ? 'Asleep. Send a message to wake her' : m.text);
}

async function say(text) {
  text = text.trim(); if (!text) return;
  const c = media && !busy && mediaCommand(text);
  if (c) { add(make('div', 'user', text)); const m = await control(c); if (m && typeof m === 'object') add(make('div', 'tool', `${m.paused ? 'Paused' : 'Playing'} at ${clock(m.at)}`)); return; }
  if (!line) return note('Edith is not running. Open her with Ctrl+Alt+J, then send it again.');
  tell({ type: 'send', text });
}
$('send').onclick = () => { if (busy) return tell({ type: 'stop' }); say($('input').value); if (line || media) $('input').value = ''; };
// While she works, Enter adds a word to what she is doing, as in her own window.
$('input').onkeydown = e => { if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return; e.preventDefault(); const text = $('input').value; if (!text.trim()) return; say(text); if (line || media) $('input').value = ''; };
document.querySelectorAll('[data-ask]').forEach(b => { b.onclick = () => say(b.dataset.ask); });
showTab();
(async () => { const { shared } = await chrome.storage.session.get('shared'); if (shared && Date.now() - shared.at < 15000 && shared.windowId === (await chrome.windows.getCurrent()).id) share(shared.id); })();

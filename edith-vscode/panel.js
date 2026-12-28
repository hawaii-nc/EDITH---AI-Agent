const vscode = acquireVsCodeApi();
const $ = id => document.getElementById(id);
const log = $('log');
let busy = false;
let since = 0;
let doing = '';
const LOOKS = ['', 'talking', 'reading', 'wink'];
let nextLook = 0;
// Changes Edith's picture, with a short break-up of the signal.
function look(name) {
  document.body.dataset.look = name;
  nextLook = Date.now() + 40000;
  $('portrait').classList.remove('glitch');
  void $('portrait').offsetWidth; // restarts the animation
  $('portrait').classList.add('glitch');
}
// Shows what Edith is doing on the call card, with a count of seconds while you wait.
let replaying = false;
// How far she is with waking up, reading or thinking. Measured where that is possible; for thinking it goes by how long it took before.
let bar = null;
const span = s => s < 60 ? `${s} s` : `${Math.floor(s / 60)} min${s % 60 >= 5 ? ` ${Math.round(s % 60 / 5) * 5} s` : ''}`;
function progress(m) {
  bar = m.on ? m : null;
  $('progress').hidden = $('left').hidden = !m.on;
  document.body.classList.toggle('waits', m.on);
  if (!m.on) { since = Date.now(); $('status').textContent = doing === 'Ready' ? 'On the line' : doing; return; }
  const percent = Math.round(m.at * 100);
  $('progress').setAttribute('aria-valuenow', percent);
  $('progress').firstElementChild.style.transform = `scaleX(${m.at})`;
  if ($('status').textContent !== m.label) $('status').textContent = m.label;
  $('left').textContent = `${percent}%, ${m.late ? 'taking longer than usual' : `${m.sure ? 'about' : 'roughly'} ${span(m.left)} left`}`;
}
function state(name, text) {
  if (replaying) return;
  const { dataset } = document.body;
  const next = name === 'busy' ? (text === 'Talking' ? 'talking' : 'reading') : /^Answered/.test(text) ? 'wink' : '';
  if (dataset.state !== name || dataset.look !== next) look(next);
  dataset.state = name;
  dataset.mode = text === 'Talking' ? 'talking' : '';
  if (text === undefined || (name === 'busy' && text === doing)) return;
  doing = text;
  since = Date.now();
  if (bar && !/^(waking|busy)$/.test(name)) progress({ on: false });
  if (!bar) $('status').textContent = name === 'ready' && text === 'Ready' ? 'On the line' : text;
}
setInterval(() => {
  const { state: now, look: shown } = document.body.dataset;
  if (now === 'ready' && Date.now() > nextLook) look(LOOKS[(LOOKS.indexOf(shown) + 1) % LOOKS.length]);
  const seconds = Math.round((Date.now() - since) / 1000);
  if (!bar && /^(waking|busy)$/.test(document.body.dataset.state) && doing !== 'Talking' && seconds > 2) $('status').textContent = `${doing} ${seconds}s`;
}, 1000);
let reply = null;
let thought = null;

const make = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
const add = node => {
  const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
  log.append(node);
  if (atEnd) log.scrollTop = log.scrollHeight;
  return node;
};

// Everything is inserted as plain text, so nothing Edith writes can act as part of this page.
function format(node, text) {
  node.textContent = '';
  text.split(/```/).forEach((part, i) => {
    if (i % 2) { node.append(make('pre', '', part.replace(/^[\w+-]*\n/, '').replace(/\n$/, ''))); return; }
    part.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/).forEach(piece => {
      if (/^`.+`$/.test(piece)) node.append(make('code', '', piece.slice(1, -1)));
      else if (/^\*\*.+\*\*$/.test(piece)) node.append(make('strong', '', piece.slice(2, -2)));
      else node.append(piece);
    });
  });
}

// Pictures waiting to go with the next message.
let pictures = [];
const picture = data => { const i = make('img'); i.src = `data:image/jpeg;base64,${data}`; i.alt = ''; return i; };
function showPictures() {
  $('pictures').hidden = !pictures.length;
  $('pictures').replaceChildren(...pictures.map(p => { const b = make('button'); b.title = 'Remove this picture'; b.append(picture(p.small), make('span', '', p.changed ? 'Only what changed' : 'Remove')); b.onclick = () => { pictures = pictures.filter(x => x !== p); if (p.changed) wholeNext = true; showPictures(); }; return b; }));
}
const shrink = (image, max) => { const k = Math.min(1, max / Math.max(image.width, image.height)); const c = make('canvas'); c.width = Math.max(1, Math.round(image.width * k)); c.height = Math.max(1, Math.round(image.height * k)); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(image, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.85).split(',')[1]; };
let wholeNext = false; // removing a "what changed" picture means the next one should show everything
function addPicture(url, snap, changed) {
  if (pictures.length >= 3) return add(make('div', 'note', 'Three pictures at a time is the most I can take.'));
  const image = new Image();
  image.onload = () => { pictures.push({ data: snap || shrink(image, 1280), small: shrink(image, 260), snap: !!snap, changed: !!changed }); showPictures(); $('input').focus(); };
  image.onerror = () => add(make('div', 'note', 'I could not open that picture. JPG, PNG and WebP work.'));
  image.src = url;
}
const readFiles = list => [...list].filter(f => f.type.startsWith('image/')).forEach(f => { const r = new FileReader(); r.onload = () => addPicture(r.result); r.readAsDataURL(f); });
$('pick').onclick = () => $('file').click();
$('file').onchange = e => { readFiles(e.target.files); e.target.value = ''; };
$('snap').onclick = () => { $('snap').disabled = true; vscode.postMessage({ type: 'snap', whole: wholeNext || pictures.some(p => p.snap) }); wholeNext = false; setTimeout(() => { $('snap').disabled = false; }, 4000); };
window.addEventListener('paste', e => { if ([...e.clipboardData.files].some(f => f.type.startsWith('image/'))) { e.preventDefault(); readFiles(e.clipboardData.files); } });
window.addEventListener('dragover', e => e.preventDefault());
window.addEventListener('drop', e => { e.preventDefault(); readFiles(e.dataTransfer.files); });

function send(text) {
  if (busy || (!text.trim() && !pictures.length)) return;
  vscode.postMessage({ type: 'send', text, pictures, think: $('think').checked });
  pictures = [];
  showPictures();
}

function ask(m) {
  const YES = { edit: 'Apply', create: 'Create', move: 'Move', delete: 'Move to Recycle Bin', open: 'OK', submit: 'Send it', hardware: 'Run', control: 'Yes, go ahead' };
  const box = make('div', `ask ${m.kind}${/^(delete|submit)$/.test(m.kind) ? ' hardware' : ''}`);
  box.append(make('p', 'title', m.title));
  if (m.kind === 'hardware') box.append(make('p', 'warn', 'This may move or change real hardware. Lift the wheels and clear the area first.'));
  if (m.kind === 'submit') box.append(make('p', 'warn', 'This goes out in your name and cannot be taken back. Check every answer.'));
  if (m.before) box.append(make('pre', 'old', m.before));
  box.append(make('pre', /^(edit|create)$/.test(m.kind) ? 'new' : '', m.after || '(removes the text above)'));
  for (const f of m.files || []) {
    const part = make('details', 'script');
    part.open = true;
    part.append(make('summary', '', `What is in ${f.name}`), make('pre', '', f.text));
    box.append(part);
  }
  if (m.warn) box.append(make('p', 'warn', m.warn));
  const choices = make('div', 'choices');
  const yes = make('button', 'main', YES[m.kind] || 'Go ahead');
  const no = make('button', '', 'No');
  const answer = ok => {
    vscode.postMessage({ type: 'answer', id: m.id, ok });
    choices.replaceWith(make('p', '', ok ? 'You allowed this.' : 'You said no.'));
    box.classList.add('done');
    state('busy', 'Working');
  };
  yes.onclick = () => answer(true);
  no.onclick = () => answer(false);
  choices.append(yes, no);
  box.append(choices);
  box.dataset.ask = m.id;
  box.close = ok => { if (box.classList.contains('done')) return; choices.replaceWith(make('p', '', ok ? 'You allowed this.' : 'You said no.')); box.classList.add('done'); state('busy', 'Working'); };
  add(box);
  box.scrollIntoView({ block: 'nearest' });
  state('asking', 'Waiting for you');
}

// Everything she knows about the user from the start. Saved without waking the model.
function about(m) {
  document.querySelectorAll('.about').forEach(old => old.remove());
  const box = make('form', 'about');
  box.append(make('p', 'title', 'About you'), make('p', 'hint', 'Fill in what you like and leave the rest empty. It stays on this computer. No passwords here.'));
  const inputs = m.fields.map(f => {
    const label = make('label', '', f.label);
    let input;
    if (f.id === 'resume') {
      input = make('select');
      input.append(...['', ...m.resumes].map(r => { const o = make('option', '', r || (m.resumes.length ? 'None' : 'None found in your folders')); o.value = r; o.selected = r === f.value; return o; }));
    } else { input = make('input'); input.maxLength = 400; input.value = f.value; }
    input.name = f.id;
    label.append(input);
    box.append(label);
    return input;
  });
  const choices = make('div', 'choices');
  const cancel = make('button', '', 'Cancel');
  cancel.type = 'button';
  cancel.onclick = () => box.remove();
  choices.append(make('button', 'main', 'Save'), cancel);
  box.append(choices);
  box.onsubmit = e => {
    e.preventDefault();
    vscode.postMessage({ type: 'aboutSave', values: Object.fromEntries(inputs.map(i => [i.name, i.value])) });
    box.remove();
    document.querySelectorAll('[data-about]').forEach(b => b.remove());
  };
  add(box);
  box.scrollIntoView({ block: 'nearest' });
  inputs[0].focus();
}

// The user's own Gemini key. It goes straight to Windows to be encrypted and is never shown again.
function gemini(m) {
  document.querySelectorAll('.about').forEach(old => old.remove());
  const box = make('form', 'about');
  box.append(make('p', 'title', 'Faster web answers'), make('p', '', m.on ? 'This is on. Gemini reads web pages for me when I look something up.' : 'With a free Gemini key, Gemini reads web pages for me and I only read the short answer. Without it I read them myself, which is slower.'),
    make('p', 'hint', 'My questions and the public links go to Google. On the free plan Google may keep them and have people read them, so I never send your files, name or contact details. You need to be 18 or older. The key is encrypted and stays on this computer.'));
  const label = make('label', '', m.on ? 'Replace the key' : 'Paste your key');
  const input = make('input');
  input.type = 'password';
  input.autocomplete = 'off';
  input.maxLength = 200;
  label.append(input);
  const choices = make('div', 'choices');
  const site = make('button', '', 'Get a key');
  const off = make('button', '', 'Turn off');
  const cancel = make('button', '', 'Close');
  for (const b of [site, off, cancel]) b.type = 'button';
  site.onclick = () => vscode.postMessage({ type: 'geminiSite' });
  off.onclick = () => { vscode.postMessage({ type: 'geminiSave', key: '' }); box.remove(); };
  cancel.onclick = () => box.remove();
  choices.append(make('button', 'main', 'Save'), site, ...(m.on ? [off] : []), cancel);
  box.append(label, choices);
  box.onsubmit = e => { e.preventDefault(); if (!input.value.trim()) return input.focus(); vscode.postMessage({ type: 'geminiSave', key: input.value.trim() }); input.value = ''; box.remove(); };
  add(box);
  box.scrollIntoView({ block: 'nearest' });
  input.focus();
}

const ago = at => { const m = Math.round((Date.now() - at) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(at).toLocaleDateString(); };
function chats(m) {
  document.querySelectorAll('.chats').forEach(old => old.remove());
  const box = make('div', 'chats');
  box.append(make('p', 'title', m.list.length ? 'Earlier chats' : 'No earlier chats here yet'));
  for (const c of m.list) {
    const row = make('div', 'row');
    const open = make('button', 'open', c.title);
    open.append(make('span', '', ago(c.at)));
    open.onclick = () => vscode.postMessage({ type: 'chat', id: c.id });
    const drop = make('button', '', 'Delete');
    drop.onclick = () => {
      if (drop.textContent === 'Delete') { drop.textContent = 'Delete for good?'; setTimeout(() => { drop.textContent = 'Delete'; }, 4000); return; }
      vscode.postMessage({ type: 'dropChat', id: c.id });
      row.remove();
    };
    row.append(open, drop);
    box.append(row);
  }
  add(box);
  box.scrollIntoView({ block: 'nearest' });
}

window.addEventListener('message', ({ data }) => {
  if (data.type !== 'replay') return handle(data);
  replaying = true;
  for (const m of data.list) { if (m.type !== 'text') reply = null; handle(m); }
  replaying = false;
  reply = thought = null;
  add(make('div', 'note', 'Picked up where we left off.'));
  log.scrollTop = log.scrollHeight;
});
function handle(m) {
  if (m.type === 'text') {
    if (!reply) { reply = add(make('div', 'edith live')); reply.raw = ''; }
    const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
    reply.raw += m.text;
    format(reply, reply.raw);
    if (atEnd) log.scrollTop = log.scrollHeight;
    state('busy', 'Talking');
  } else if (m.type === 'thought') {
    if (!thought) {
      const box = make('details', 'thought');
      box.open = true;
      box.append(make('summary', '', 'Thinking'), thought = make('div'));
      add(box);
    }
    thought.textContent += m.text;
    thought.scrollTop = thought.scrollHeight;
  } else if (m.type === 'tool') {
    reply = thought = null;
    add(make('div', 'tool', m.text));
    state('busy', 'Working');
  } else if (m.type === 'note') add(make('div', 'note', m.text));
  else if (m.type === 'made') {
    const box = make('div', 'made');
    const name = make('div', 'name', m.name);
    name.append(make('span', '', m.where));
    const open = make('button', 'main', 'Open');
    const folder = make('button', '', 'Show folder');
    open.onclick = () => vscode.postMessage({ type: 'show', id: m.id });
    folder.onclick = () => vscode.postMessage({ type: 'show', id: m.id, folder: true });
    box.append(name, open, folder);
    add(box);
  } else if (m.type === 'about') about(m);
  else if (m.type === 'snapped') { $('snap').disabled = false; if (m.same) { wholeNext = true; add(make('div', 'note', 'Nothing on your screen has changed since the last picture, so just ask. Press Snap screen again for a whole new one.')); } else { if (m.changed) pictures = pictures.filter(p => !p.snap); addPicture(`data:image/jpeg;base64,${m.data}`, m.data, m.changed); } }
  else if (m.type === 'gallery') {
    const box = make('div', 'gallery');
    box.append(...m.list.map(p => { const b = make('button'); b.title = p.name; if (p.data) b.append(picture(p.data)); b.append(make('span', '', p.name)); b.onclick = () => vscode.postMessage({ type: 'photo', id: p.id }); return b; }));
    add(box);
  }
  else if (m.type === 'gemini') gemini(m);
  else if (m.type === 'chats') chats(m);
  else if (m.type === 'forms') { $('autosend').hidden = m.left > 0; $('forms').checked = m.auto; }
  else if (m.type === 'progress') progress(m);
  else if (m.type === 'quiet') $('quiet').checked = m.on;
  else if (m.type === 'control') { $('screen').checked = m.screen; $('discord').checked = m.discord; }
  else if (m.type === 'ask') ask(m);
  else if (m.type === 'answered') { const box = [...document.querySelectorAll('.ask')].find(b => b.dataset.ask === m.id); if (box) box.close(m.ok); }
  else if (m.type === 'paused') { document.querySelectorAll('.paused').forEach(p => p.remove()); if (m.on) { const p = make('div', 'note paused', `${m.text} `); const b = make('button', '', 'Carry on'); b.onclick = () => vscode.postMessage({ type: 'resume' }); p.append(b); add(p); state('asking', 'Paused'); } else if (busy) state('busy', 'Working'); }
  else if (m.type === 'user') {
    reply = thought = null;
    const said = make('div', 'user', m.text);
    if ((m.pictures || []).length) { const row = make('div', 'sent'); row.append(...m.pictures.map(picture)); said.append(row); }
    add(said);
    log.scrollTop = log.scrollHeight;
  } else if (m.type === 'busy') {
    busy = m.on;
    reply = thought = null;
    $('send').textContent = busy ? 'Stop' : 'Send';
    document.querySelectorAll('[data-ask], [data-send=new], [data-send=undo], [data-send=sleep], [data-send=chats], [data-send=about], .chats button, #projects').forEach(b => { b.disabled = busy; });
    document.querySelectorAll('.choices').forEach(c => { if (!busy) c.replaceWith(make('p', '', 'Cancelled.')); });
    if (busy) state('busy', 'Thinking');
  } else if (m.type === 'state') state(m.state, m.text);
  else if (m.type === 'projects') {
    $('projects').replaceChildren(...m.list.map(p => { const o = make('option', '', p.name); o.value = p.path; o.title = p.where; o.selected = p.path === m.current; return o; }), make('option', '', 'Choose another folder...'));
  }
  else if (m.type === 'focus') $('input').focus();
  else if (m.type === 'clear') {
    log.textContent = '';
    reply = thought = null;
    $('project').textContent = m.project;
    $('chips').replaceChildren(...m.chips.map(c => { const b = make('button', '', c.label); b.dataset.ask = c.ask || ''; if (c.about) b.dataset.about = ''; b.onclick = () => c.chat ? vscode.postMessage({ type: 'chat', id: c.chat }) : c.about ? vscode.postMessage({ type: 'about' }) : send(c.ask); return b; }));
    add(make('div', 'edith', m.project ? `Online, and working in ${m.project}. What do you need done?` : 'Online. I can work anywhere on your computer. What do you need done?'));
    if (!m.known) add(make('div', 'note', 'I do not know much about you yet. Press About me and I will remember it in every chat.'));
    if (!m.trusted) add(make('div', 'note', 'VS Code does not trust this window, so here I can only look and talk. Use the Edith window from your desktop, or press Manage in the Restricted Mode bar at the top, then Trust.'));
  }
}

$('send').onclick = () => {
  if (busy) return vscode.postMessage({ type: 'stop' });
  send($('input').value);
  $('input').value = '';
};
$('input').onkeydown = e => {
  if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
  e.preventDefault();
  if (!busy) $('send').click();
};
$('auto').onchange = e => vscode.postMessage({ type: 'autoFix', on: e.target.checked });
$('quiet').onchange = e => vscode.postMessage({ type: 'quiet', on: e.target.checked });
for (const name of ['screen', 'discord']) $(name).onchange = e => vscode.postMessage({ type: 'control', name, on: e.target.checked });
$('forms').onchange = e => vscode.postMessage({ type: 'autoSend', on: e.target.checked });
$('projects').onchange = e => vscode.postMessage(e.target.selectedIndex === e.target.length - 1 ? { type: 'browse' } : { type: 'project', path: e.target.value });
document.querySelectorAll('[data-send]').forEach(b => { b.onclick = () => vscode.postMessage({ type: b.dataset.send }); });
for (const [event, on] of [['focus', true], ['blur', false]]) window.addEventListener(event, () => vscode.postMessage({ type: 'seen', on }));
vscode.postMessage({ type: 'ready' });

// One chat with Edith. VS Code and the desktop window both use this; `place` supplies what differs between them.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Edith, sleep, awake, isQuiet, setQuiet } = require('./brain');
const { Store, ABOUT } = require('./store');
const { Wait } = require('./wait');
const { walk } = require('./common');
const { HOME, short } = require('./safety');
const { Browser, JOB_SITES, readFields } = require('./browser');
const { readMoves } = require('./files');
const { Screen, readSteps } = require('./apps');
const { Live } = require('./live');
const { topic } = require('./quick');
const { notePlaces } = require('./web');
const lookup = require('./lookup');
const { showFile } = require('./tools');
const library = require('./library');
const parts = require('./parts');
const { control, setControl } = require('./control');

const names = list => [].concat(list || []).map(p => path.basename(String(p.from || p).replace(/[\\/]+$/, ''))).slice(0, 3).join(', ');
const host = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return 'a page'; } };
const DOING = {
  search: a => `Searching inside files for "${a.text}"`,
  find_files: a => `Looking for ${a.name}`,
  list_folder: a => `Looking in ${a.folder}`,
  read_file: a => `Reading ${a.path}`,
  problems: () => 'Checking VS Code problems',
  edit_file: a => `Editing ${a.path}`,
  create_file: a => `Creating ${a.path}`,
  use_parts: a => `Copying ready parts: ${[].concat(a.parts || []).join(', ').slice(0, 80)}`,
  make_folders: a => `Making folders: ${names(a.paths)}`,
  move_files: a => `Planning moves: ${names(readMoves(a.moves))}`,
  trash: a => `Clearing out ${names(a.paths)}`,
  web_search: a => `Searching the web for "${a.query}"`,
  read_page: a => `Reading ${host(a.url)}${a.find ? ` about ${a.find}` : ''}`,
  browser_open: a => `${a.search ? `Searching ${host(a.url)} for "${a.search}"` : `Opening ${host(a.url)}`} in my browser`,
  browser_fill: a => `Filling in ${readFields(a.fields).length} fields`,
  browser_click: a => /^back$/i.test(a.words || '') ? 'Going back a page' : a.words ? `Pressing "${String(a.words).slice(0, 60)}"` : 'Pressing a button on the page',
  find_project: a => `Looking for the project: ${[a.about, a.output].filter(Boolean).join(', ').slice(0, 80)}`,
  open_code: a => `Opening ${a.folder} in VS Code`,
  find_photos: a => `Looking for photos ${[a.name, a.from && `from ${a.from}`, a.to && `to ${a.to}`].filter(Boolean).join(' ')}`,
  look_at_picture: a => `Looking at ${a.path}`,
  screen_look: a => `Looking at ${a.app || 'your screen'}`,
  screen_do: a => `Planning ${readSteps(a.steps).length} steps in the app`,
  computer_status: () => 'Checking this computer',
  rover_comms: () => 'Testing the rover network',
  open: a => `Opening ${a.target}`,
  run_command: a => `Command: ${a.command}`,
  remember: a => `${a.about === 'engineering' ? 'Adding to my library' : 'Remembering'}: ${a.note}`,
  kicad_check: () => 'Running KiCad\'s checks',
  kicad_circuit: a => a.find ? `Tracing ${a.find} in the schematic` : 'Reading the schematic',
  kicad_set_value: a => `Setting ${a.ref} to ${a.value}`,
  kicad_export: a => `Exporting ${String(a.what).replace('_', ' ')}`,
  kicad_find_part: a => `Finding ${a.find} in KiCad's library`,
  kicad_new: a => `Drawing the circuit ${a.name}`,
  freecad_model: a => `Measuring ${a.file}`,
  freecad_change: a => `Changing ${a.object}.${a.property} to ${a.value}`,
  freecad_make: a => `Designing ${a.name}`
};

// How many forms the user checks before Edith may send any herself, and how many she may then send in a day.
const CHECK_FIRST = 5;
const PER_DAY = 10;
const TIDY_AT = 45000;
const REMIND = 3 * 60000; // one more nudge if a question has waited this long
const KEPT = new Set(['user', 'text', 'tool', 'note', 'made', 'gallery']); // what a saved chat shows again
const MAX_PICTURES = 3;
const isPicture = d => typeof d === 'string' && d.length < 6e6 && /^[A-Za-z0-9+/]+=*$/.test(d);

// Files that look like a resume, in the places people keep them.
function resumes() {
  const found = [];
  const look = (dir, depth) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (found.length >= 12) return;
      if (e.isDirectory() && depth < 3 && !e.name.startsWith('.')) look(path.join(dir, e.name), depth + 1);
      else if (e.isFile() && /(^|[^a-z])(resume|r\u00e9sum\u00e9|cv)([^a-z]|$)/i.test(e.name) && /\.(pdf|docx)$/i.test(e.name)) found.push(short(path.join(dir, e.name)));
    }
  };
  for (const n of ['Desktop', 'Documents', 'Downloads']) look(path.join(HOME, n), 0);
  return found;
}

class Session {
  constructor(place) {
    this.place = place;
    this.waiting = new Map();
    this.autoFix = false;
    this.browser = new Browser();
    this.screen = new Screen();
    this.madeFiles = [];
    this.live = new Live(m => this.fromLive(m));
    this.screen.watch = p => this.live.send({ window: p.hwnd || 0, title: String(p.title || '').slice(0, 90) });
    this.browser.onFrame = (frame, title) => this.live.send({ frame, title });
    this.browser.onMark = (x, y) => this.live.send({ mark: [x, y] });
    this.browser.onTrouble = text => this.store.log(`TROUBLE  ${text}`);
    this.browser.paused = () => !!this.paused;
    this.browser.onSkip = () => { this.store.log('SCREEN  Skipped an ad'); this.live.send({ step: 'Skip the ad' }); };
  }

  // A button on the live window. Everything here is also possible in the chat.
  fromLive(m) {
    if (m.press === 'pause') this.pause();
    else if (m.press === 'resume') this.resume();
    else if (m.press === 'stop') this.stop();
    else if (m.press === 'chat') { if (this.place.toFront) this.place.toFront(); }
    else if (m.press === 'close' || m.press === 'gone') { this.live.hidden = this.busy; this.live.close(); if (this.paused) this.stop(); } // nobody could press Carry on any more
    else if (m.id && this.waiting.has(m.id)) this.settle(m.id, m.answer === true);
    else if (m.say) this.steer(String(m.say).slice(0, 600));
  }
  pause(text = 'Paused. The mouse is yours.') {
    if (!this.busy || this.paused) return;
    let go;
    const wait = new Promise(resolve => { go = resolve; });
    this.paused = { wait, go };
    this.live.send({ paused: true, text });
    this.post({ type: 'paused', on: true, text });
  }
  resume() {
    if (!this.paused) return;
    this.paused.go();
    this.paused = null;
    this.live.send({ paused: false, text: 'Carrying on' });
    this.post({ type: 'paused', on: false });
  }
  // A word to her while she works. She reads it as soon as the step she is on is done.
  steer(text) {
    if (!this.busy) return this.send(text, false);
    this.toEdith.notes.push(text);
    this.post({ type: 'user', text });
    notePlaces(text, this.toEdith);
    this.toEdith.facts += `\n${text}`;
    this.toEdith.proof.push({ where: 'you', text });
    this.toEdith.asked = `${this.toEdith.asked || ''}\n${text}`.slice(-900);
    this.resume();
  }

  post(message) {
    if (this.chat && KEPT.has(message.type)) {
      const { view } = this.chat;
      const last = view[view.length - 1];
      if (message.type === 'text' && last && last.type === 'text') last.text += message.text; else view.push({ ...message });
    }
    this.place.post(message);
  }
  alert(title, text) { if (this.place.notify) this.place.notify(title, String(text).replace(/\s+/g, ' ').trim().slice(0, 140)); }

  receive(m) {
    if (m.type === 'ready' || m.type === 'new') this.newChat();
    else if (this.busy && /^(chat|chats|dropChat|about|aboutSave)$/.test(m.type)) this.place.post({ type: 'note', text: 'Let me finish this first, or press Stop.' });
    else if (m.type === 'chats') this.place.post({ type: 'chats', list: this.store.chats().filter(c => c.id !== this.chat.id) });
    else if (m.type === 'chat') this.reopen(m.id);
    else if (m.type === 'dropChat') this.store.removeChat(m.id);
    else if (m.type === 'about') this.askAbout();
    else if (m.type === 'gemini') this.place.post({ type: 'gemini', on: lookup.hasKey() });
    else if (m.type === 'geminiSave') this.saveGemini(m.key);
    else if (m.type === 'geminiSite') this.place.openUrl('https://aistudio.google.com/apikey');
    else if (m.type === 'aboutSave') this.saveAbout(m.values);
    else if (m.type === 'send') this.send(String(m.text), !!m.think, [].concat(m.pictures || []).filter(p => p && isPicture(p.data)).slice(0, MAX_PICTURES));
    else if (m.type === 'snap') this.snap(!!m.whole);
    else if (m.type === 'photo' && this.chat.photos && this.chat.photos[m.id]) this.show(this.chat.photos[m.id]);
    else if (m.type === 'stop') this.stop();
    else if (m.type === 'pause') this.pause();
    else if (m.type === 'resume') this.resume();
    else if (m.type === 'steer' && String(m.text || '').trim()) this.steer(String(m.text).slice(0, 4000));
    else if (m.type === 'answer') this.settle(m.id, m.ok === true);
    else if (m.type === 'autoFix') this.autoFix = !!m.on;
    else if (m.type === 'quiet') this.quiet(m.on === true);
    else if (m.type === 'control') this.allow(m.name, m.on === true);
    else if (m.type === 'autoSend') this.forms(f => { f.auto = !!m.on && f.checked >= CHECK_FIRST; });
    else if (m.type === 'show' && this.madeFiles[m.id]) this.show(m.folder ? path.dirname(this.madeFiles[m.id]) : this.madeFiles[m.id]);
    else if (m.type === 'undo') this.undo();
    else if (m.type === 'sleep') this.sleep();
    else if (m.type === 'personality') this.place.openFile(this.store.personalityFile);
    else if (m.type === 'memory') this.openMemory();
  }

  settle(id, ok) {
    const waiting = this.waiting.get(id);
    if (!waiting) return;
    this.waiting.delete(id);
    if (this.chat) this.chat.view.push({ type: 'tool', text: `${ok ? 'You allowed' : 'You said no to'}: ${waiting.what.split(': ')[0]}` });
    this.store.log(`${ok ? 'ALLOWED' : 'REFUSED'}  ${waiting.what}`);
    this.live.send({ ask: null });
    this.place.post({ type: 'answered', id, ok }); // whichever window it was not answered in
    waiting.resolve(ok);
  }

  stop() {
    if (this.abort) this.abort.abort();
    this.resume();
    if (this.warming) this.warming.abort();
    clearTimeout(this.later);
    if (this.keeping) this.keeping.abort();
    for (const id of [...this.waiting.keys()]) this.settle(id, false);
  }

  openMemory() {
    const file = this.whole ? this.store.userFile : this.store.projectFile;
    if (!fs.existsSync(file)) fs.writeFileSync(file, '');
    return this.place.openFile(file);
  }

  // Shortcuts that fit what is in the folder.
  chips() {
    const files = walk(this.root);
    const has = pattern => files.some(f => pattern.test(f));
    const [last] = this.store.chats();
    return [
      ...(last && Date.now() - last.at < 7 * 86400000 ? [{ label: `Continue: ${last.title.slice(0, 32)}`, chat: last.id }] : []),
      ...(this.store.aboutText() ? [] : [{ label: 'Get to know me', about: true }]),
      ['Yes, do it', 'Yes, do it.'],
      ...(this.place.desktop ? [] : [['Look at this file', 'What am I looking at, and does anything worry you?']]),
      ...(has(/\.kicad_pro$/i) ? [['Check my board', 'Check my KiCad project. What should I fix first?']] : []),
      ...(has(/\.fcstd$/i) ? [['Review my part', `Look at ${files.find(f => /\.fcstd$/i.test(f))} in FreeCAD. Does anything worry you?`]] : []),
      ...(has(/\.(py|ino|c|cpp|h|js|ts)$/i) ? [['Check my code', 'Any problems with this project I should fix first?']] : []),
      ['Research something', 'I want something researched and written up. Ask me what.'],
      ['Tidy Downloads', 'Look at my Downloads folder and sort the loose files into sensible folders.'],
      ['Start a project', 'I want to start a new project. Ask me what it should do.'],
      ['Check my computer', 'How is my computer doing right now?']
    ].map(c => Array.isArray(c) ? { label: c[0], ask: c[1] } : c);
  }

  reopen(id) {
    let saved;
    try { saved = this.store.loadChat(id); } catch { return this.post({ type: 'note', text: 'That chat could not be opened.' }); }
    if (String(saved.root).toLowerCase() !== this.root.toLowerCase()) return this.post({ type: 'note', text: 'That chat belongs to another project. Open that project first.' });
    this.newChat(saved);
  }

  newChat(saved) {
    this.stop();
    const home = path.join(HOME, 'Edith');
    fs.mkdirSync(home, { recursive: true });
    this.root = this.place.root() || home;
    this.whole = this.root.toLowerCase() === home.toLowerCase();
    this.store = new Store(this.root);
    this.place.forget();
    this.chat = saved || { id: crypto.randomUUID(), root: this.root, title: '', at: 0, view: [], made: [], messages: [] };
    this.madeFiles = this.chat.made;
    this.toEdith = this.host();
    this.screen.forget();
    this.edith = new Edith(this.toEdith, this.store.load());
    if (saved) this.edith.resume(saved.messages);
    this.post({ type: 'clear', project: this.whole ? '' : path.basename(this.root), trusted: this.place.trusted(), known: !!this.store.aboutText(), chips: saved ? this.chips().filter(c => c.ask) : this.chips() });
    if (saved) this.place.post({ type: 'replay', list: saved.view });
    this.forms();
    this.place.post({ type: 'quiet', on: isQuiet() });
    this.place.post({ type: 'control', ...control() });
    this.warmed = this.warm();
  }

  // Written to disk as it goes, so closing the window or a crash loses nothing.
  keep(chat, edith) {
    if (!chat.title) return;
    chat.at = Date.now();
    chat.messages = edith.history();
    try { this.store.saveChat(chat); } catch (error) { this.store.log(`RESULT  Chat not saved: ${error.message}`); }
  }

  askAbout() {
    const now = this.store.about();
    const found = resumes();
    if (now.resume && !found.includes(now.resume)) found.unshift(now.resume);
    this.place.post({ type: 'about', resumes: found, fields: ABOUT.map(([id, label]) => ({ id, label, value: now[id] || '' })) });
  }
  // The key is never logged, shown again or given to her.
  async saveGemini(key) {
    const problem = await lookup.saveKey(key).catch(error => error.message);
    this.place.post({ type: 'note', text: problem || await lookup.tryKey() });
  }
  saveAbout(values) {
    this.store.saveAbout(values);
    const text = this.store.aboutText();
    this.edith.learn(text ? `What you know now:\n${text}` : 'It is empty now.');
    this.place.post({ type: 'note', text: text ? 'Saved. I will remember this in every chat.' : 'Cleared.' });
  }

  async warm(quietly) {
    const abort = new AbortController();
    this.warming = abort;
    const wait = new Wait(quietly ? null : m => this.place.post(m));
    if (!quietly) this.post({ type: 'state', state: 'waking', text: 'Waking up' });
    let state = { state: 'ready', text: 'Ready' };
    try { await this.edith.warmUp(abort.signal, { once: () => this.post({ type: 'state', state: 'waking', text: 'Saving what I know, so I wake up fast from now on' }), wait }); } catch (error) { state = error.message === 'stopped' ? { state: 'asleep', text: '' } : { state: 'error', text: error.message }; }
    wait.end();
    if (this.warming === abort && !this.busy && !quietly) this.post({ type: 'state', ...state });
    if (state.state === 'ready' && !quietly) this.keepLater();
  }

  // Fewer processor cores. The new number takes effect when she is loaded again: now if she is awake and free, else with the next message.
  async quiet(on) {
    try { setQuiet(on); } catch (error) { this.place.post({ type: 'note', text: `That could not be saved: ${error.message}` }); return this.place.post({ type: 'quiet', on: isQuiet() }); }
    this.place.post({ type: 'note', text: `${on ? 'Quiet mode is on. I use fewer processor cores and work slower.' : 'Quiet mode is off. I work at full speed.'}${this.busy ? ' It starts with your next message.' : ''}` });
    if (!this.busy && await awake() && !this.busy) { if (this.warming) this.warming.abort(); this.warmed = this.warm(); }
  }

  // The two switches that begin off: using the screen, and Discord. They count at once, also for what she is doing now.
  allow(name, on) {
    try { setControl(name, on); } catch (error) { this.place.post({ type: 'note', text: `That could not be saved: ${error.message}` }); }
    const now = control();
    if (this.toEdith) this.toEdith.mayUse = new Set(); // she asks again before the first press in each app
    if (this.store) this.store.log(`SWITCH  ${name} ${now[name] ? 'on' : 'off'}`);
    this.place.post({ type: 'control', ...now });
    const everyone = 'This counts for everyone who uses this Windows account.';
    if (name === 'screen') this.place.post({ type: 'note', text: now.screen ? `I can now see your windows and use your mouse and keyboard. I still ask before I use an app for the first time in a chat. ${everyone}` : 'I can no longer see your windows or use your mouse and keyboard.' });
    if (name === 'discord') this.place.post({ type: 'note', text: now.discord ? `I can now use Discord on websites${now.screen ? ' and in its app' : '. For its app, also tick "Use my screen"'}. I would be acting as whoever is signed in there. Discord does not allow software to run a normal account and can close accounts for it. ${everyone}` : 'I no longer use Discord.' });
  }

  // After half a minute in which nobody asked for anything.
  keepLater() {
    clearTimeout(this.later);
    this.later = setTimeout(async () => {
      if (this.busy) return;
      const abort = new AbortController(); this.keeping = abort;
      try { await this.edith.keepOpening(abort.signal); await this.edith.keepHard(abort.signal); } catch { /* another time */ }
      if (this.keeping === abort) this.keeping = null;
    }, 30000);
    if (this.later.unref) this.later.unref();
  }

  // Gives back the 24 GB she uses, for heavy boards and models. The next message wakes her.
  async sleep() {
    this.stop();
    try { await sleep(); this.post({ type: 'state', state: 'asleep', text: 'Asleep. Her memory is free for other programs. Send a message to wake her.' }); }
    catch (error) { this.post({ type: 'state', state: 'error', text: error.message }); }
  }

  // A picture of the screen, plus the words on it: the words are exact where her eyes are not.
  // After the first one, only the part that changed: fewer pixels to look at, and sharper ones.
  async snap(whole) {
    const again = !whole && this.snapFor === this.edith && this.edith.messages.some(m => m.images);
    const shot = await this.screen.call({ do: 'shot', max: 1000, new: again }, 20).catch(error => ({ error: error.message }));
    if (shot.part === 'same') return this.place.post({ type: 'snapped', same: true });
    if (shot.error || !shot.data) return this.place.post({ type: 'note', text: `I could not take a picture of the screen: ${shot.error || 'nothing came back'}.` });
    this.snapped = { part: shot.part, where: shot.where };
    try { const p = this.busy ? null : await this.screen.read(''); if (p && !p.error) Object.assign(this.snapped, { page: p, words: this.screen.tell(p, { limit: 2500 }) }); } catch { /* the picture is enough */ }
    this.place.post({ type: 'snapped', data: shot.data, changed: shot.part === 'changed' });
  }

  host() {
    const { place } = this;
    return {
      root: this.root,
      whole: this.whole,
      browser: this.chrome ? this.chrome.front(this.browser) : this.browser,
      screen: this.screen,
      pictures: [], // files she asked to look at
      facts: '',
      proof: [], // what was read, said or run, and where, so the library can say where a fact came from
      work: {},
      step: text => { this.store.log(`SCREEN  ${text}`); this.live.send({ step: text }); this.post({ type: 'tool', text }); },
      log: text => this.store.log(text),
      aboutName: () => String(this.store.about().call || '').trim(),
      notes: [], // what the user said while she was working
      wait: new Wait(m => this.place.post(m)), // the bar in the window
      // Waits here while paused. True if it did.
      hold: async () => { let waited = false; while (this.paused) { waited = true; await this.paused.wait; } return waited; },
      stopped: () => !!(this.abort && this.abort.signal.aborted),
      // The user moved the mouse: they have it until they press Carry on. Without the live window there is no such button, so she stops.
      takeover: async () => { if (!this.live.on) return false; this.pause('You have the mouse. Press play to go on'); while (this.paused) await this.paused.wait; return true; },
      openCode: (folder, file, line) => place.openCode(folder, file, line),
      gallery: list => {
        const photos = this.chat.photos = this.chat.photos || [];
        this.post({ type: 'gallery', list: list.map(p => ({ id: photos.push(p.file) - 1, name: path.basename(p.file), data: p.data })) });
      },
      seen: new Set(), // web addresses that came from the user, a search or a page
      pages: new Map(),
      wrote: new Set(), // files she wrote in this chat
      desktop: place.desktop,
      trusted: () => place.trusted(),
      onText: text => this.post({ type: 'text', text }),
      onThought: text => this.post({ type: 'thought', text }),
      onTool: (name, args) => {
        const inTab = name.startsWith('browser_') && !!this.toEdith.browser.uses && this.toEdith.browser.uses(name, args);
        const what = (DOING[name] || (() => name))(args).replace(/ in my browser$/, inTab ? ' in your tab' : ' in my browser');
        this.store.log(`TOOL  ${what}`);
        if (/^(screen|browser)_/.test(name) && !inTab) this.live.open();
        this.live.send({ state: 'busy', text: what });
        this.post({ type: 'tool', text: what });
      },
      onResult: (name, _args, result) => {
        if (!/^(Blocked|Error|Not (edited|changed|built|searched)|Stopped)/.test(result)) return;
        this.store.log(`RESULT  ${result}`);
        this.post({ type: 'note', text: result.split('. Do not try')[0].split('\n')[0] });
      },
      approve: request => {
        if (request.kind === 'edit' && this.autoFix) { this.store.log(`AUTO-FIX  ${request.title}`); return Promise.resolve(true); }
        const id = crypto.randomUUID();
        return new Promise(resolve => {
          this.waiting.set(id, { resolve, kind: request.kind, what: `${request.title}: ${request.kind === 'edit' ? '' : request.after}` });
          this.post({ type: 'ask', id, ...request });
          this.live.ask(id, request);
          if (!this.live.on) this.alert('Edith needs your yes', request.title);
          setTimeout(() => { if (this.waiting.has(id)) this.alert('Edith is still waiting for you', request.title); }, REMIND).unref();
        });
      },
      isDirty: file => place.isDirty(file),
      save: (file, before, after) => this.store.save(file, before, after, this.batch),
      saveBinary: (file, data) => this.store.saveBinary(file, data, this.batch),
      makeFolder: folder => this.store.makeFolder(folder, this.batch),
      move: (from, to) => this.store.move(from, to, this.batch),
      made: file => this.madeOne(file),
      show: file => this.show(file),
      submit: form => this.submit(form),
      auto: url => { const site = new URL(url).hostname; return this.mayAutoSend({ site, known: JOB_SITES.test(site) }); },
      openUrl: url => place.openUrl(url),
      openFile: file => place.openFile(file),
      remember: (note, about) => this.store.remember(note, this.whole ? 'user' : about),
      problems: () => place.problems()
    };
  }

  // A button for each finished thing, so the user can open it straight from the chat.
  madeOne(file) {
    let id = this.madeFiles.indexOf(file);
    if (id >= 0) return;
    id = this.madeFiles.push(file) - 1;
    this.post({ type: 'made', id, name: path.basename(file), where: path.relative(HOME, path.dirname(file)).replace(/\\/g, '/') || 'your home folder' });
  }
  show(file) {
    if (!fs.existsSync(file)) return this.place.post({ type: 'note', text: `${path.basename(file)} is not there any more. It was moved, renamed or deleted.` });
    return showFile(file, f => this.place.openFile(f));
  }

  // The user's rule: they check the first five forms. Only then can they let Edith send some by herself.
  forms(change) {
    const file = path.join(this.store.home, 'forms.json');
    let f = { checked: 0, auto: false, sites: [], day: '', today: 0 };
    try { f = { ...f, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch { /* none sent yet */ }
    const day = new Date().toDateString();
    if (f.day !== day) { f.day = day; f.today = 0; }
    if (change) { change(f); fs.writeFileSync(file, JSON.stringify(f)); }
    this.post({ type: 'forms', left: Math.max(0, CHECK_FIRST - f.checked), auto: f.auto });
    return f;
  }
  mayAutoSend({ site, known, delicate }) {
    const f = this.forms();
    return f.auto && f.checked >= CHECK_FIRST && f.today < PER_DAY && !delicate && (known || f.sites.includes(site));
  }
  async submit(form) {
    const site = new URL(form.url).hostname;
    const auto = !form.own && this.mayAutoSend({ ...form, site }); // in the user's own tab she always asks
    const list = form.fields.join('\n') || '(nothing filled in)';
    if (auto) this.store.log(`SENT BY HERSELF  ${form.button} on ${site}`);
    else if (!await this.toEdith.approve({ kind: form.onward ? 'open' : 'submit', title: form.onward ? `Go to the next step on ${site}` : `Send this on ${site}`, after: `${form.title}\n\n${list}` })) return false;
    if (form.onward) return true;
    if (!form.own) this.forms(f => { f.today++; if (!auto) f.checked++; if (!f.sites.includes(site)) f.sites.push(site); });
    const stamp = new Date().toLocaleString('sv').replace(/:/g, '.');
    this.store.save(path.join(HOME, 'Documents', 'Edith', 'Sent', `${stamp} ${site}.txt`), null, `${form.title}\n${form.url}\nPressed "${form.button}" on ${new Date().toLocaleString()}${auto ? ' (sent by Edith on her own)' : ' (you said yes)'}\n\n${list}\n`, 'sent');
    return true;
  }

  // `shared`: written beside a tab the user is showing her.
  async send(text, think, pictures = [], shared = false) {
    if (this.busy) return;
    if (!text.trim() && pictures.length) text = 'What do you see here, and does anything need my attention?';
    if (!text.trim()) return;
    this.busy = true;
    clearTimeout(this.later);
    if (this.keeping) this.keeping.abort(); // the user comes first
    if (this.studying) await this.studying;
    this.live.hidden = false;
    this.live.send({ state: 'busy', text: 'Thinking' });
    this.toEdith.notes.length = 0;
    this.toEdith.shown = new Set();
    this.toEdith.finds = new Map();
    this.toEdith.mayNotUse = new Set(); // a no holds for the whole message; asking again is up to the user
    lookup.online();
    this.abort = new AbortController();
    this.batch = crypto.randomUUID();
    const { chat, edith } = this; // a new chat may start before this one has stopped
    if (!chat.title) chat.title = text.replace(/\s+/g, ' ').trim().slice(0, 70);
    this.post({ type: 'user', text, pictures: pictures.map(p => p.small).filter(isPicture) });
    this.keep(chat, edith);
    this.post({ type: 'busy', on: true });
    this.place.post({ type: 'quiet', on: isQuiet() }); // it may have been switched in the other app
    this.place.post({ type: 'control', ...control() });
    const start = Date.now();
    notePlaces(text, this.toEdith);
    this.toEdith.said = `${this.toEdith.said || ''}\n${text}`; // only the user's own words
    this.toEdith.facts = `${this.toEdith.facts || ''}\n${text}`;
    // What pages are cut down to. "Continue" or "yes, do it" is still about what was asked before.
    this.toEdith.asked = (topic(text).length > 1 ? text : `${this.toEdith.asked || ''}\n${text}`).slice(-900);
    this.toEdith.direct = new Set();
    this.toEdith.work = {};
    this.toEdith.proof.push({ where: 'you', text });
    let state = { state: 'ready', text: '' };
    try {
      let words = '';
      if (pictures.some(p => p.snap) && this.snapped) {
        const { part, where, page, words: read } = this.snapped;
        if (part === 'changed') words = `[The picture shows only what changed on the screen since the last one, from top to bottom: the ${where}. The rest looks the same. Pink is just filling.]\n`;
        if (read) { words += `[What was on the screen in the picture]\n${read}\n\n`; this.screen.saw(page); }
        this.snapped = null;
        this.snapFor = edith;
        await this.screen.call({ do: 'sent' });
      }
      const given = this.chrome ? await this.chrome.first(this.toEdith, text, shared) : null;
      const saved = await library.recall(text, this.toEdith).catch(() => ''); // no model in this, and nothing at all if nothing fits
      if (saved) this.post({ type: 'tool', text: 'Found something in my library' });
      const ready = this.place.trusted() ? parts.offer(text, this.toEdith) : null;
      if (ready) this.post({ type: 'tool', text: `I have ready parts for this: ${ready.names.join(', ')}` });
      await this.warmed; // still waking up: her bar shows that first, then the one for this message
      const known = [saved, ready && ready.text].filter(Boolean).join('\n\n');
      await edith.say((given ? '' : await this.place.onScreen()) + words + text, { images: pictures.map(p => p.data), think, signal: this.abort.signal, given: [given, known && { name: 'read_file', args: { path: 'Documents/Edith Library' }, result: known }].filter(Boolean) });
      const seconds = Math.max(1, (Date.now() - start) / 1000);
      const { typed = 0, ready: copied = 0 } = this.toEdith.work;
      const made = Math.round(copied / 3.6); // about 3.6 characters of code to a token
      if (typed) this.store.log(`SPEED  ${Math.round(seconds)} s: she wrote ${typed} tokens${made ? `, ready parts added ${made}, together ${((typed + made) / seconds).toFixed(1)} a second` : `, ${(typed / seconds).toFixed(1)} a second with reading and tools`}`);
      state.text = this.abort.signal.aborted ? 'Stopped' : `Answered in ${Math.round(seconds)}s${made ? `, ${Math.round((typed + made) / seconds)} tokens a second with ready parts` : ''}`;
    } catch (error) {
      this.post({ type: 'note', text: error.message });
      state = { state: 'error', text: '' };
    }
    this.busy = false;
    this.resume();
    { const said = chat.view.filter(v => v.type === 'text').pop(); this.live.send({ done: state.state === 'error' ? 'Something went wrong. The chat says what.' : this.abort.signal.aborted ? 'Stopped' : said ? said.text.replace(/\s+/g, ' ').trim().slice(0, 160) : 'Done', bad: state.state === 'error' }); }
    this.keep(chat, edith);
    if (Date.now() - start > 20000 && !this.abort.signal.aborted) { const said = chat.view.filter(v => v.type === 'text').pop(); this.alert(state.state === 'error' ? 'Edith hit a problem' : 'Edith is done', said ? said.text : text); }
    this.post({ type: 'busy', on: false });
    this.post({ type: 'state', ...state });
    if (state.state !== 'ready') return;
    if (!this.abort.signal.aborted && this.edith === edith && library.worth(text, this.toEdith)) await this.study(chat, edith);
    if (!this.busy && this.edith === edith && edith.tidy(TIDY_AT)) this.warm(true);
  }

  // After the answer, so nobody waits for it. A new message stops it at once.
  async study(chat, edith) {
    const abort = new AbortController(); this.keeping = abort;
    this.studying = edith.study(abort.signal);
    await this.studying;
    this.studying = null;
    if (this.keeping === abort) this.keeping = null;
    this.keep(chat, edith);
  }

  undo() {
    if (this.busy) return this.post({ type: 'note', text: 'Press Stop first, then undo.' });
    const result = this.store.undo(this.root);
    let text = 'There is nothing to undo here.';
    if (result) {
      text = result.restored.length ? `Put back: ${result.restored.join(', ')}.` : '';
      if (result.skipped.length) text += ` Left alone because it changed since: ${result.skipped.join(', ')}.`;
      this.store.log(`UNDO  ${text}`);
      if (result.restored.length) this.edith.messages.push({ role: 'user', content: '[I undid your last file changes.]' }, { role: 'assistant', content: 'Understood. Those changes are gone.' });
    }
    this.post({ type: 'note', text: text.trim() });
  }
}

module.exports = { Session };

// Edith's files, kept in one plain folder: personality, memory, action log and backups.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

// The questions in "About me", and how each answer is put to her.
const ABOUT = [
  ['call', 'What should I call you?', 'Call them'],
  ['study', 'School, major and year', 'Studies'],
  ['work', 'What are you working on?', 'Working on'],
  ['skills', 'Skills and tools you use', 'Skills and tools'],
  ['goals', 'What are you aiming for?', 'Goals'],
  ['style', 'How do you like things done?', 'How they like things done'],
  ['resume', 'Your resume', 'Their resume, to read when facts about them are needed']
];
const CHAT_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

const hash = data => crypto.createHash('sha256').update(data).digest('hex');

class Store {
  constructor(root, home = path.join(os.homedir(), '.edith')) {
    this.home = home;
    this.root = root;
    fs.mkdirSync(path.join(home, 'projects'), { recursive: true });
    this.personalityFile = path.join(home, 'EDITH.md');
    if (!fs.existsSync(this.personalityFile)) fs.copyFileSync(path.join(__dirname, 'EDITH.md'), this.personalityFile);
    this.userFile = path.join(home, 'memory.md');
    this.logFile = path.join(home, 'actions.log');
    this.projectFile = null;
    if (root) {
      const id = crypto.createHash('sha256').update(root.toLowerCase()).digest('hex').slice(0, 6);
      this.projectFile = path.join(home, 'projects', `${path.basename(root).replace(/[^\w.-]/g, '_') || 'drive'}-${id}.md`);
    }
    this.undoFile = path.join(home, 'undo.json');
    this.aboutFile = path.join(home, 'about.json');
    this.chatFolder = path.join(home, 'chats');
  }

  read(file, max) {
    if (!file || !fs.existsSync(file)) return '';
    const text = fs.readFileSync(file, 'utf8').trim();
    return text.length > max ? text.slice(-max) : text;
  }

  // The newest notes win if memory grows past its share of the prompt.
  load() {
    return { personality: this.read(this.personalityFile, 5000), userMemory: [this.aboutText(), this.read(this.userFile, 3500)].filter(Boolean).join('\n'), projectMemory: this.read(this.projectFile, 2500) };
  }

  about() { try { return JSON.parse(fs.readFileSync(this.aboutFile, 'utf8')); } catch { return {}; } }
  aboutText() { const a = this.about(); return ABOUT.filter(([id]) => a[id]).map(([id, , says]) => `- ${says}: ${a[id]}`).join('\n'); }
  saveAbout(given) {
    const a = {};
    for (const [id] of ABOUT) { const text = String((given || {})[id] || '').replace(/\s+/g, ' ').trim().slice(0, 400); if (text) a[id] = text; }
    fs.writeFileSync(this.aboutFile, JSON.stringify(a, null, 1));
  }

  // One file per chat, only on this computer.
  chatFile(id) { if (!CHAT_ID.test(String(id))) throw new Error('That is not a saved chat.'); return path.join(this.chatFolder, `${id}.json`); }
  saveChat(chat) {
    fs.mkdirSync(this.chatFolder, { recursive: true });
    const file = this.chatFile(chat.id);
    fs.writeFileSync(`${file}.new`, JSON.stringify(chat));
    fs.renameSync(`${file}.new`, file); // so a crash cannot leave half a chat
  }
  loadChat(id) { return JSON.parse(fs.readFileSync(this.chatFile(id), 'utf8')); }
  removeChat(id) { fs.rmSync(this.chatFile(id), { force: true }); }
  chats() {
    let names = [];
    try { names = fs.readdirSync(this.chatFolder).filter(n => n.endsWith('.json') && CHAT_ID.test(n.slice(0, -5))); } catch { return []; }
    return names.map(n => { try { return { n, at: fs.statSync(path.join(this.chatFolder, n)).mtimeMs }; } catch { return null; } }).filter(Boolean).sort((a, b) => b.at - a.at).slice(0, 200)
      .flatMap(({ n }) => { try { const c = this.loadChat(n.slice(0, -5)); return c.root.toLowerCase() === this.root.toLowerCase() ? [{ id: c.id, title: c.title, at: c.at }] : []; } catch { return []; } }).slice(0, 30);
  }

  remember(note, about) {
    const file = about === 'project' && this.projectFile ? this.projectFile : this.userFile;
    // A note is only replaced by one that says everything it said and more, so no fact is ever lost.
    const words = t => new Set(t.toLowerCase().match(/[a-z0-9]+/g) || []);
    const mine = words(note);
    const same = line => [...words(line)].every(w => mine.has(w));
    const kept = this.read(file, 1e6).split('\n').filter(l => l.trim() && !(l.startsWith('- ') && same(l)));
    fs.writeFileSync(file, `${[...kept, `- ${note}`].join('\n')}\n`);
  }

  log(line) {
    fs.appendFileSync(this.logFile, `${new Date().toLocaleString()}  ${line.replace(/\s*\r?\n\s*/g, ' ⏎ ').slice(0, 1000)}\n`);
  }

  undoList() {
    try { return JSON.parse(fs.readFileSync(this.undoFile, 'utf8')); } catch { return []; }
  }

  // Records the old text on disk before the file is touched, so undo survives a restart.
  save(file, before, after, batch) {
    this.record({ file, before, after, batch });
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, after);
  }

  record(change) {
    fs.writeFileSync(this.undoFile, JSON.stringify([...this.undoList(), { ...change, root: this.root }].slice(-300)));
  }

  // Documents and other files that are not plain text. An old version is kept aside, not in the list.
  saveBinary(file, data, batch) {
    let backup = null;
    if (fs.existsSync(file)) {
      backup = path.join(this.home, 'backups', crypto.randomUUID());
      fs.mkdirSync(path.dirname(backup), { recursive: true });
      fs.copyFileSync(file, backup);
    }
    this.record({ kind: 'binary', file, backup, hash: hash(data), batch });
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data);
  }

  makeFolder(folder, batch) {
    if (fs.existsSync(folder)) return;
    this.record({ kind: 'folder', file: folder, batch });
    fs.mkdirSync(folder, { recursive: true });
  }

  move(from, to, batch) {
    this.record({ kind: 'move', file: to, from, batch });
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.renameSync(from, to);
  }

  // Puts one change back. Returns false if the file is no longer as Edith left it.
  revert(change) {
    const { file } = change;
    if (change.kind === 'move') {
      if (!fs.existsSync(file) || fs.existsSync(change.from)) return false;
      fs.mkdirSync(path.dirname(change.from), { recursive: true });
      fs.renameSync(file, change.from);
      return true;
    }
    if (change.kind === 'folder') { try { fs.rmdirSync(file); return true; } catch { return false; } } // only if empty
    if (change.kind === 'binary') {
      if (!fs.existsSync(file) || hash(fs.readFileSync(file)) !== change.hash) return false;
      if (change.backup) fs.copyFileSync(change.backup, file); else fs.unlinkSync(file);
      return true;
    }
    const now = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
    if (now !== change.after) return false;
    if (change.before === null) fs.unlinkSync(file); else fs.writeFileSync(file, change.before);
    return true;
  }

  // Undoes the latest message's changes. Files edited since then are left alone.
  undo(root) {
    const all = this.undoList();
    const last = all.filter(c => root && (c.root ? c.root.toLowerCase() === root.toLowerCase() : c.file.toLowerCase().startsWith(root.toLowerCase() + path.sep))).pop();
    if (!last) return null;
    const restored = [];
    const skipped = [];
    const keep = [];
    for (const change of [...all].reverse()) {
      if (change.batch !== last.batch) { keep.unshift(change); continue; }
      let ok = false;
      try { ok = this.revert(change); } catch { /* in use: leave it */ }
      if (!ok) { keep.unshift(change); skipped.push(change.file); } else restored.push(change.file);
    }
    fs.writeFileSync(this.undoFile, JSON.stringify(keep));
    const names = files => [...new Set(files.map(f => path.basename(f)))];
    return { restored: names(restored), skipped: names(skipped) };
  }
}

module.exports = { Store, ABOUT };

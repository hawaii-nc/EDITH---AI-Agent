// The tab the user shares with Edith from their own Chrome, through her panel there (the folder "chrome").
// They are signed in on such a page, so she may look, but nearly every press needs a yes, and links from it are never treated as public.
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Browser, readFields, AT_CHECK, NEVER, RISKY_LINK, SENDS } = require('./browser');
const { MONEY, CONTROLS } = require('./apps');
const { webAddress, allowed, sameKey } = require('./web');
const { notesFor, plainPage, searchAddress, wordsIn, videoAddress } = require('./notes');
const { bestParts } = require('./lookup');
const quick = require('./quick');
const { mediaCommand, clock } = require('./chrome/say.js');
const { screenOn, discordOn, isDiscordSite, DISCORD_OFF } = require('./control');

const PORTS = [47615, 47616, 47617]; // the same three as in the panel's manifest
const ORIGIN = 'chrome-extension://gbpfkonomhmdpcafpcekiklgcjnpmpid';
const LOST = 'I can no longer see that tab: it went to another site, or it was closed. Tell the user to press the Edith button in Chrome again on the page they mean. Do not try another way.';
const PRIVATE_SITE = 'I stay out of banks, payments, passwords and sites that can control this computer. That tab stays private.';
// Buttons that only show something. On a page where the user is signed in, every other one could change or send something.
const SAFE = /^(?:(?:show|see|view|read|load)(?: (?:more|all|less|fewer|full|the|details?|results?|comments?|replies|reviews?|transcript|answers?|description|text|\d+))+|(?:expand|collapse|hide|open|close)(?: (?:all|the|menu|search|sidebar|navigation|details?|comments?|description|transcript|dialog|filters?))*|(?:\.\.\.|…)? ?more|less|menu|search|filters?|sort(?: by)?|(?:next|previous)(?: page| slide)?|back|play|pause|mute|unmute|skip(?: ads?)?|captions|transcript|help)$/i;
// Whether a message is about the page beside it. If not, she gets only its name, which costs her a second and not twenty.
const ABOUT = /\b(this|these|that|those|here|page|tab|site|website|video|article|post|e-?mail|message|thread|comments?|it|its|he|she|they|him|her|them|summar\w*|read|explain|translate|click|press|fill|scroll|find|look|reply|answer|check|compare|price|reviews?|channel|open|next)\b/i;
const MINE = /\b(this|my|the|current|open|that) (open |current |chrome |youtube )*(tab|web ?page|page|video|site|website)\b|\b(in|on) (my )?chrome\b/i;

// Words that ask her to take the tab somewhere. Without one of them their page stays where it is, and she reads other pages in her own window.
const MOVES = /\b(open|go|take me|bring|visit|search|find|look (?:up|for)|play|watch|show|click|press|next|previous|switch|navigate|reply|fill|buy|add|pull up|get me to)\b/i;
const NEWEST = /\b(new|newest|latest|last|recent|first|top)\b/i;
const SKIP = 'The advert can be skipped now, but pressing it with the mouse did not work: the video may be covered, or the user is using the mouse. The Skip button is selected in their tab: tell them to press Enter there, or to click Skip. Do not try it again yourself.';
const SKIP_OFF = 'The advert can be skipped now, but using the mouse is turned off on this computer ("Use my screen" in your window). The Skip button is selected in their tab: tell them to press Enter there, or to click Skip. Do not try it again yourself.';

const site = url => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
const origin = url => { try { return new URL(url).origin; } catch { return ''; } };
const barred = url => { const s = site(url); return !/^https?:/.test(url) || MONEY.test(`.${s}`) || CONTROLS.test(s); };
const noDiscord = url => !discordOn() && isDiscordSite(url);
const DISCORD_TAB = 'Using Discord is turned off on this computer, so that tab stays private. You can turn it on in my own window: tick "Use Discord" at the bottom.';
const wait = ms => new Promise(r => setTimeout(r, ms));

// A page often opens with its menus. They go to the end, so the start she is given is about something. Nothing is thrown away.
function menusLast(text) {
  const rows = text.split('\n'); const i = rows.findIndex(r => r.trim().length >= 60);
  return i <= 14 || /^A box is open/.test(text) ? text : [...rows.slice(i - 8), 'From the menus at the top', ...rows.slice(0, i - 8)].join('\n');
}
// A passage that stops in the middle of a sentence loses the very thing it was about to say.
function finished(parts, text) {
  const flat = text.replace(/\s+/g, ' ');
  return parts.map(p => {
    if (/[.!?]["')\]]*$/.test(p.trim())) return p;
    const end = p.replace(/\s+/g, ' ').trim().slice(-60); const at = flat.indexOf(end); if (at < 0) return p;
    const more = flat.slice(at + end.length, at + end.length + 320); const stop = more.search(/[.!?](?=\s|\[)/);
    return p + (stop >= 0 ? more.slice(0, stop + 1) : more.replace(/\s+\S*$/, ''));
  });
}
// The start, then how each later part begins: enough to say what a long page is about without reading all of it.
function gist(text, most) {
  if (text.length <= most) return text;
  const head = text.slice(0, Math.round(most * 0.45)).replace(/\s+\S*$/, '');
  const rest = text.slice(head.length).split('\n').map(p => p.trim()).filter(p => p.length > 60);
  let room = most - head.length; const each = Math.max(90, Math.min(260, Math.floor(room / Math.max(1, rest.length)))); const out = [];
  for (const p of rest) { const s = p.length <= each ? p : (p.slice(0, each).match(/^.*[.!?](?=\s)/) || [`${p.slice(0, each).replace(/\s+\S*$/, '')} ...`])[0]; if (s.length + 1 > room) break; out.push(s); room -= s.length + 1; }
  return `${head} ...\n\nHow the later parts begin\n${out.join('\n')}`;
}

// Works like her own window, with every rule in browser.js, but the hands are the panel's. Whatever is not rewritten here fails instead of reaching the wrong page.
class Tab extends Browser {
  constructor(ask) { super(); this.ask = ask; this.on = null; this.known = new Set(); }
  get shared() { return true; }
  share(tab) {
    if (!tab) { this.on = this.page = this.session = null; return; }
    if (!this.on || this.on.id !== tab.id || origin(this.on.url) !== origin(tab.url)) { this.page = null; this.picks = null; this.known.clear(); }
    this.on = tab; this.session = 'tab';
  }
  async start() { if (!this.on) throw new Error(LOST); }
  async launch() { throw new Error('Not in a shared tab.'); }
  async send() { throw new Error('Not in a shared tab.'); }
  async evaluate() { throw new Error('Not in a shared tab.'); }
  close() {}

  async see() {
    if (!this.on || barred(this.on.url)) throw new Error(this.on ? PRIVATE_SITE : LOST);
    if (noDiscord(this.on.url)) throw new Error(DISCORD_OFF);
    const p = await this.ask('look');
    if (!p || !p.url) throw new Error(LOST);
    if (barred(p.url)) throw new Error(PRIVATE_SITE);
    if (noDiscord(p.url)) throw new Error(DISCORD_OFF);
    this.on = { ...this.on, url: p.url, title: p.title };
    this.media = p.media; this.full = p.facts ? p.text : menusLast(p.text); this.picked = p.selected || '';
    p.video = ''; p.frames = [];
    return this.withPicks({ ...p, text: this.full.slice(0, 2000) });
  }
  async look() { this.page = await this.see(); return this.page; }
  async settle() {
    let before = '';
    for (let i = 0; i < 24; i++) {
      await wait(350);
      const now = await this.ask('probe').catch(error => { if (/no access/.test(error.message) && i > 6) throw error; return ''; });
      if (now && now.startsWith('complete') && now === before) return;
      before = now;
    }
  }
  async element(n) { if (!this.page || ![...this.page.buttons, ...this.page.links, ...this.page.fields].some(x => x.n === Number(n))) throw new Error('That number is not on the page any more.'); return Number(n); }
  async did(op, args) { const said = await this.ask(op, args); if (said === 'gone') throw new Error('That is not on the page any more.'); return said; }
  press(n) { return this.did('press', [n]); }
  enter(n) { return this.did('enter', [n]); }
  put(n, value) { return this.did('fill', [n, value]); }
  typeIn(n, text) { return this.did('type', [n, text]); }
  pick(text) { return this.did('pick', [text]); }
  async attachFile() { throw new Error('In the user\'s own tab only they can attach a file. Tell them which file to pick.'); }
  asks(button) { return !button.searches && !/^(tab|summary)$/.test(button.role || '') && !SAFE.test(String(button.text).replace(/\s+/g, ' ').trim()); }
  permit(form, host) {
    if (!form.small || form.onward) return host.submit({ ...form, own: true });
    return host.approve({ kind: 'control', title: `Press "${form.button.slice(0, 60)}" on ${site(form.url)}`, after: [form.title, form.about].filter(Boolean).join('\n') });
  }

  async safely(work) {
    try { return await work(); } catch (error) {
      if (!/no access|no longer see/.test(error.message)) throw error;
      this.page = null; return LOST;
    }
  }

  // A page she only reads is cut to what fits the question. A form is given whole.
  fit(host) {
    const p = this.page; const near = (list, most) => [...list].sort((a, b) => b.area - a.area).slice(0, most); // an open box first, menus last
    if (p.robot || p.password || this.isForm(p)) return null;
    if (this.whole === sameKey(p.url)) return { text: gist(this.full, 5500), fields: p.fields.slice(0, 10), links: p.links.slice(0, 12), buttons: p.buttons.slice(0, 10) };
    if (this.seek) { const parts = finished(bestParts(this.seek, this.full, 2600), this.full); return { text: parts.length ? `The parts of this page about "${this.seek}"\n${parts.map(x => `- ${x}`).join('\n')}` : `Nothing on this page is about "${this.seek}".`, fields: [], links: [], buttons: [] }; }
    if (quick.WHOLE.test(host.asked || '')) return { text: gist(this.full, 4200), fields: [], links: [], buttons: [] };
    const cut = super.fit(host) || { fields: p.fields.slice(0, 6), links: near(p.links, 10), buttons: near(p.buttons, 8) };
    if (cut.list) return cut;
    const words = quick.topic(host.asked);
    if (this.full.length <= 1500 || !words.length) return { ...cut, text: this.full.slice(0, 1500) };
    // Lists put the newest first, so then the top matters most. A video's own facts are always given whole.
    const newest = NEWEST.test(host.asked || '') && !p.facts; const start = this.full.slice(0, Math.max(newest ? 2400 : 350, (p.facts || '').length + 1)).replace(/\s+\S*$/, '');
    const parts = bestParts(host.asked.replace(/\b(?:say|says|said|tell|when|page|video|article)\b/gi, ' '), this.full.slice(start.length), newest || p.facts ? 700 : 2200, host.shown); const whole = finished(parts, this.full);
    return { ...cut, text: parts.length ? `${start} ...\n${whole.map(x => `- ${x}`).join('\n')}` : this.full.slice(0, 1500) };
  }
  mediaLine() {
    const m = this.media; if (!m) return '';
    return `${m.ad ? 'An advert is playing before the video.' : `The video on this page is ${m.paused ? 'paused' : 'playing'} at ${clock(m.at)}${m.long ? ` of ${clock(m.long)}` : ''}.`} To control it use browser_click with words: "pause", "play", a time such as "22:45", "forward 30", "back 10", "mute", "speed 1.5" or "next video".`;
  }
  describe(host) {
    this.page.links.forEach(l => this.known.add(sameKey(l.url)));
    // Links of a signed-in page can hold private codes, so they do not count as public addresses.
    const own = Object.create(host, { seen: { value: new Set() } });
    return [`The tab the user is showing you in their own Chrome, already open in front of them. They are signed in there as themselves. You see it only while they share it.`, this.mediaLine(), this.picked ? `The user has selected this text: "${this.picked}"` : '', super.describe(own).replace(/open this address again/g, 'use browser_open with this same address').replace('(Cut down to what fits the request. To see the whole page,', '(These are the parts that fit the question. If the answer is here, give it now and open nothing else. Only if it is missing: to see the whole page,')].filter(Boolean).join('\n\n');
  }

  async go(url) { await this.ask('go', [url]); this.picks = null; await wait(500); await this.settle(); await this.look(); }
  open(args, host) {
    return this.safely(async () => {
      this.seek = '';
      // A search from the page they are on, for a mere question, means that page.
      if (args.search && !MOVES.test(host.asked || '') && sameKey(this.address(args.url || this.on.url).href) === sameKey(this.on.url)) { await this.look(); this.seek = String(args.search).slice(0, 120); return this.describe(host); }
      const words = args.search || wordsIn(args.url || '');
      const found = words ? searchAddress(args.url, words) : '';
      const url = this.address(found || args.url);
      this.whole = ''; this.newest = '';
      if (this.page && this.page.robot) { await this.look(); if (this.page.robot) return AT_CHECK; }
      if (sameKey(url.href) === sameKey(this.on.url)) { await this.look(); this.whole = sameKey(this.page.url); return this.describe(host); }
      if (!found && !this.known.has(sameKey(url.href)) && !plainPage(url, host.said) && !await allowed(url, host)) return 'The user said no.';
      await this.go(videoAddress(url.href) || url.href);
      return this.describe(host);
    });
  }
  address(url) { return webAddress(url); }
  follow(link, host) {
    return this.safely(async () => {
      if (link.text.length < 30 && (NEVER.test(link.text) || RISKY_LINK.test(link.text))) return `Blocked by a fail-safe: only the user may press "${link.text}".`;
      const url = this.address(link.url);
      if (sameKey(url.href) !== sameKey(this.page.url) && !MOVES.test(host.asked || '')) return `Not pressed: that link would take the user away from the page they are reading, and they only asked a question. Answer from what you have. If it is not enough, use browser_open with this same address for the whole page, or read_page with ${url.href}`;
      if (url.origin === origin(this.page.url)) { await this.go(url.href); return this.describe(host); }
      if (!await host.approve({ kind: 'open', title: `Open a link to another site: ${site(url.href)}`, after: `${link.text}\n${url.href}` })) return 'The user said no.';
      await this.ask('go', [url.href]);
      this.page = null;
      return `Opened ${url.href} in the user's tab. You cannot see it there until they press the Edith button on it. If you need to read it yourself, use read_page.`;
    });
  }
  back(host) { return this.safely(async () => { await this.ask('back'); await wait(600); await this.settle(); await this.look(); return `Went back.\n${this.describe(host)}`; }); }

  fill(args, host, base) {
    return this.safely(async () => {
      if (!this.page) await this.look();
      // Without a button that sends it, a page may save every answer the moment it is typed.
      const now = readFields(args.fields).map(x => ({ ...x, f: this.page.fields.find(f => f.n === Number(x.number)) })).filter(x => x.f && !x.f.searching);
      if (now.length && !this.page.buttons.some(b => (b.sends && !b.searches) || SENDS.test(b.text)) && !await host.approve({ kind: 'control', title: `Fill in ${now.length === 1 ? 'a field' : `${now.length} fields`} on ${site(this.page.url)}`, after: `${now.map(x => `${x.f.label || x.f.name || 'Field'}: ${x.value}`).join('\n')}\n\nThis page may save it straight away.` })) return 'The user said no. Leave the page as it is.';
      return super.fill(args, host, base);
    });
  }
  click(args, host) {
    return this.safely(async () => {
      const c = !args.number && this.media && mediaCommand(args.words);
      if (c) { if (host.step) host.step(`Video: ${args.words}`); return this.control(c); }
      if (!this.page) await this.look();
      const chosen = this.page.buttons.find(b => b.n === Number(args.number));
      if (this.media && this.media.ad && /^skip\b/i.test(String(args.number ? chosen && chosen.text : args.words))) return this.control({ do: 'skipAd' });
      const state = () => JSON.stringify([this.page.url, this.full, this.page.fields, this.page.buttons.map(b => [b.text, b.on])]); const before = state();
      const said = await super.click(args, host);
      return /^Pressed /.test(said) && this.page && state() === before ? `${said}\n\nNothing on the page changed, so this may not have worked. Some sites only take a press from the user. Do not say it is done.` : said;
    });
  }
  async control(c) {
    const m = await this.ask('control', [c]);
    if (/^skip /.test(m)) { const how = this.skip && await this.skip(true); return how === 'done' ? 'Done. The advert was skipped. Just say so.' : how === 'off' ? SKIP_OFF : SKIP; }
    if (m === 'ad') return 'An advert is playing, so that has to wait until it is over.';
    if (!m || typeof m === 'string') return m === 'blocked' ? 'Chrome did not let the video start. The user has to press play once.' : 'There is no video on this page that can do that.';
    this.media = m;
    return `Done. The video is ${m.paused ? 'paused' : 'playing'} at ${clock(m.at)}${m.muted ? ', muted' : ''}${m.rate !== 1 ? `, at ${m.rate} times speed` : ''}. Just say so.`;
  }
}

// Decides which of the two a page tool means: her own window, or the shared tab.
class Front {
  constructor(own, tab) { this.own = own; this.tab = tab; this.now = own; }
  get shared() { return this.now === this.tab; }
  get page() { return this.now.page; }
  begin(shared, host) { this.host = host; this.now = shared && this.tab.on ? this.tab : this.own; }
  // Another page of the same site opens in the tab, unless something typed there would be lost.
  choose(args) {
    if (!this.shared || !this.tab.on) return this.own;
    let url; try { url = new URL(/^[a-z]+:\/\//i.test(args.url) ? args.url : `https://${args.url}`); } catch { return this.own; }
    const typed = this.tab.page && this.tab.page.fields.some(f => f.value && !f.searching && !f.idle && !f.fixed && !/^(radio|checkbox|choice|range|color)$/.test(f.kind));
    if (sameKey(url.href) === sameKey(this.tab.on.url)) return this.tab; // a search there never leaves the page unless they asked to go
    return site(url.href) === site(this.tab.on.url) && !typed && MOVES.test((this.host && this.host.asked) || '') ? this.tab : this.own;
  }
  uses(name, args) { return (name === 'browser_open' ? this.choose(args) : this.now) === this.tab; }
  open(args, host) { this.now = this.choose(args); return this.now.open(args, host); }
  fill(args, host, base) { return this.now.fill(args, host, base); }
  click(args, host) { return this.now.click(args, host); }
}

const SHOWN = new Set(['user', 'text', 'tool', 'note', 'ask', 'answered', 'busy', 'state', 'paused', 'clear']);
const ANSWERS = new Set(['open', 'submit', 'control']); // the cards that fit in the panel; changes to files are checked in her own window
class ChromeLink {
  constructor(session, folder) {
    this.session = session; this.folder = folder; this.asked = new Map(); this.offers = new Map(); this.next = 0;
    this.tab = new Tab((op, args = []) => this.call(op, args));
    this.tab.skip = asked => this.skip(asked);
  }
  front(own) { return (this.router = new Front(own, this.tab)); }

  // What she is given with a message written beside a tab, or null. The same page is not given twice.
  async first(host, text, shared) {
    const { router, tab } = this;
    router.begin(tab.on && (shared || MINE.test(text)), host);
    if (!router.shared) return null;
    tab.whole = ''; tab.newest = ''; tab.seek = '';
    const say = result => ({ name: 'browser_open', args: { url: tab.on ? tab.on.url : '' }, result });
    if (!shared || ABOUT.test(text) || quick.topic(text).length < 2) {
      this.session.post({ type: 'tool', text: `Looking at ${site(tab.on.url)}` });
      const result = await tab.safely(async () => { await tab.look(); return tab.describe(host); }).catch(error => `The tab could not be read: ${error.message}`);
      if (!tab.page) return say(result);
      const all = result + notesFor({ url: tab.page.url, own: true }, host);
      if (this.session.edith.messages.some(m => m.role === 'tool' && m.content === all)) return null;
      return say(all);
    }
    return say(`The user has this tab open in their own Chrome: "${String(tab.on.title || '').slice(0, 120)}". It is not read yet. If the question is about it, use browser_open with this same address. Otherwise leave it.`);
  }

  secret() { try { const { secret } = JSON.parse(fs.readFileSync(path.join(this.folder, 'link.json'), 'utf8')); return /^[0-9a-f]{64}$/.test(secret) ? Buffer.from(secret, 'hex') : null; } catch { return null; } }
  version() { try { return JSON.parse(fs.readFileSync(path.join(this.folder, 'manifest.json'), 'utf8')).version; } catch { return ''; } }
  proof(text) { return crypto.createHmac('sha256', this.key).update(text).digest('hex'); }

  // Listens only on this computer, and only answers the panel. Each side proves it knows the secret without ever sending it.
  async listen(ports = PORTS) {
    this.key = this.secret();
    if (!this.key) return false; // the panel is not installed
    for (const port of ports) {
      const server = http.createServer((req, res) => this.serve(req, res));
      const ok = await new Promise(r => { server.once('error', () => r(false)); server.listen(port, '127.0.0.1', () => r(true)); });
      if (ok) { this.server = server; this.port = port; return true; }
    }
    throw new Error('its three places on this computer are all taken.');
  }
  serve(req, res) {
    const refuse = code => { res.writeHead(code); res.end(); };
    if (req.method !== 'POST' || req.headers.host !== `127.0.0.1:${this.port}` || req.headers.origin !== ORIGIN) return refuse(403);
    let body = '';
    req.setEncoding('utf8');
    req.on('data', c => { body += c; if (body.length > 4e6) req.destroy(); });
    req.on('end', () => {
      let m; try { m = JSON.parse(body); } catch { return refuse(400); }
      if (!m || typeof m !== 'object') return refuse(400);
      if (req.url === '/hello' && /^[0-9a-f]{32,64}$/.test(m.n)) {
        const s = crypto.randomBytes(16).toString('hex');
        for (const [k, at] of this.offers) if (Date.now() - at > 10000 || this.offers.size > 20) this.offers.delete(k);
        this.offers.set(s, Date.now());
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ proof: this.proof(`edith:${m.n}`), s, version: this.version() }));
      }
      const same = (a, b) => typeof a === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
      if (req.url === '/stream') {
        const at = this.offers.get(m.s); this.offers.delete(m.s);
        if (!at || Date.now() - at > 10000 || !same(m.proof, this.proof(`panel:${m.s}`))) return refuse(403);
        return this.join(res);
      }
      if (req.url === '/say') {
        if (!this.token || !same(m.token, this.token)) return refuse(403);
        res.writeHead(204); res.end();
        return this.hear(m.m || {});
      }
      refuse(404);
    });
  }
  join(res) {
    if (this.out) { this.write({ type: 'moved' }); this.out.end(); }
    this.share(null);
    this.out = res; this.token = crypto.randomBytes(24).toString('hex');
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store' });
    this.write({ type: 'hi', token: this.token });
    const { chat, busy } = this.session;
    this.write({ type: 'replay', busy: !!busy, list: chat ? chat.view.filter(v => /^(user|text|note)$/.test(v.type)).slice(-12).map(v => ({ type: v.type, text: String(v.text).slice(0, 4000) })) : [] });
    res.on('close', () => { if (this.out === res) { this.out = this.token = null; this.share(null); } });
  }
  write(m) { if (this.out) this.out.write(`${JSON.stringify(m)}\n`); }
  post(m) {
    if (!this.out || !SHOWN.has(m.type)) return;
    if (m.type === 'user') return this.write({ type: 'user', text: m.text });
    if (m.type === 'ask') return this.write({ type: 'ask', id: m.id, kind: m.kind, title: m.title, after: ANSWERS.has(m.kind) ? m.after : '', here: ANSWERS.has(m.kind) });
    this.write(m);
  }
  share(tab) {
    this.tab.share(tab);
    for (const w of this.asked.values()) if (!tab) w.no(new Error('no access'));
  }
  hear(m) {
    const { session } = this;
    if (m.type === 'done' && this.asked.has(m.id)) { const w = this.asked.get(m.id); return m.error ? w.no(new Error(String(m.error).slice(0, 200))) : w.yes(m.value); }
    if (m.type === 'tab') {
      const t = m.tab;
      if (!t || typeof t.url !== 'string') return this.share(null);
      if (barred(t.url) || noDiscord(t.url)) { this.share(null); return this.write({ type: 'private', text: barred(t.url) ? PRIVATE_SITE : DISCORD_TAB }); }
      return this.share({ id: Number(t.id), url: t.url, title: String(t.title || '').slice(0, 200) });
    }
    if (m.type === 'send' && String(m.text || '').trim()) {
      const text = String(m.text).slice(0, 4000);
      if (!session.edith) return this.write({ type: 'note', text: 'I am still starting. Try again in a moment.' });
      return session.busy ? session.steer(text) : session.send(text, false, [], true);
    }
    if (m.type === 'ad') return this.tab.on && this.ready();
    if (m.type === 'skip') return this.skip(m.asked === true).then(how => this.write({ type: 'skip', how, asked: m.asked === true }));
    if (m.type === 'stop') return session.stop();
    if (m.type === 'resume') return session.resume();
    if (m.type === 'answer') { const w = session.waiting.get(m.id); if (w && ANSWERS.has(w.kind)) session.settle(m.id, m.ok === true); }
  }
  // YouTube takes Skip only from a real press, so she uses the user's mouse, as she does in other apps. ui.ps1 presses nothing but a button called Skip.
  // The answer is 'done' only when the button is gone afterwards.
  async skip(asked = false) {
    if (this.pressing) return asked ? this.pressing : 'busy';
    this.pressing = this.press(asked).catch(() => 'failed').finally(() => { this.pressing = null; });
    return this.pressing;
  }
  async press(asked) {
    if (!screenOn()) return 'off'; // the panel then only selects the button
    const there = async () => /^skip /.test(await this.call('control', [{ do: 'skipAd', look: true }]));
    for (let i = 0; ; i++) {
      const { on } = this.tab;
      if (!on || !/(^|\.)youtube\.com$/.test(site(on.url)) || !await there()) return 'none';
      const r = await this.session.screen.call({ do: 'skip', title: on.title }, 20); this.rest();
      if (r.ok) { for (let k = 0; k < 6; k++) { await wait(300); if (!await there()) return 'done'; } return 'failed'; }
      if (r.error !== 'busy') return r.error;
      if (!asked || i > 7) return 'busy'; // the user's hand is on the mouse or keys: the panel asks again in a second
      await wait(600);
    }
  }
  // The part that can use the mouse takes a few seconds to start, so it starts with the advert. It goes away again when nobody needs it.
  ready() { if (!screenOn()) return; const s = this.session.screen; if (!s.child || s.child.exitCode !== null) this.woke = true; s.start().catch(() => {}); this.rest(); }
  rest() { clearTimeout(this.resting); const s = this.session.screen; const { next } = s; this.resting = setTimeout(() => { if (this.woke && s.next === next && !this.session.busy) { s.stop(); this.woke = false; } }, 180000); this.resting.unref(); }
  call(op, args) {
    return new Promise((resolve, reject) => {
      if (!this.out || !this.tab.on) return reject(new Error('no access'));
      const id = ++this.next; const end = f => v => { clearTimeout(timer); this.asked.delete(id); f(v); };
      const timer = setTimeout(() => end(reject)(new Error('The page did not answer.')), 20000);
      this.asked.set(id, { yes: end(resolve), no: end(reject) });
      this.write({ type: 'do', id, tab: this.tab.on.id, op, args });
    });
  }
  close() { if (this.out) this.out.end(); if (this.server) this.server.close(); }
}

module.exports = { menusLast, finished, ChromeLink, Tab, Front, SAFE, gist, ORIGIN, PORTS };

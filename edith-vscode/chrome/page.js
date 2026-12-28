// Made by chrome-build.js from browser.js. Do not change it here.
// Runs in the shared tab, apart from the page's own scripts. It can only do what is listed at the end.
globalThis.__edithTab = (() => {
  const thing = n => { const e = (globalThis.__edith || [])[Number(n) - 1]; return e && e.isConnected ? e : null; };
  const PRIVATE = /password|passcode|\bpin\b|card.?(number|no\b)|credit.?card|debit|cvv|cvc|security code|expir(y|ation)|social security|\bssn\b|passport|routing|account.?number|iban|bank|driver'?s? licen[cs]e|tax id|one.?time|verification code|\botp\b/i;
  const see = () => (() => {
  const frameOf = e => e.ownerDocument.defaultView;
  const seen = e => { const s = frameOf(e).getComputedStyle(e); if (s.visibility === 'hidden' || s.display === 'none') return false; const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
  const shown = e => seen(e) || (/^(checkbox|radio|file)$/.test(e.type) && (e.type === 'file' || [...(e.labels || [])].some(seen)));
  const clean = s => String(s || '').replace(/\s+/g, ' ').trim();
  const words = e => clean(e ? e.innerText || e.textContent : '');
  const pure = e => { if (!e.querySelector('select,textarea,option')) return words(e); const c = e.cloneNode(true); c.querySelectorAll('select,textarea,option,datalist,script,style').forEach(x => x.remove()); return clean(c.textContent); };
  // A field without a label of its own usually has its name right beside it.
  const near = e => { let p = e.parentElement; for (let i = 0; i < 8 && p; i++, p = p.parentElement) { if (p.querySelectorAll('input:not([type=hidden]),select,textarea').length > 1) return ''; const s = pure(p); if (s) return s.length <= 80 ? s : ''; } return ''; };
  const label = (e, field) => { const root = e.getRootNode(); const by = (e.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean).map(i => words(root.getElementById ? root.getElementById(i) : null)).join(' ');
    const own = clean(by || e.getAttribute('aria-label') || [...(e.labels || [])].map(pure).join(' ')); if (own) return own.slice(0, 140);
    const hint = clean(e.placeholder || e.getAttribute('aria-placeholder') || e.title), side = field ? near(e) : ''; return (side && hint && side !== hint ? side + ' (' + hint + ')' : side || hint || clean(e.name || e.id)).slice(0, 140); };
  const group = e => { const f = e.closest('fieldset,[role=radiogroup],[role=group]'); return f ? words(f.querySelector('legend,label,[id]')).slice(0, 160) : ''; };
  // Parts of a page can sit in frames from the same site or inside components, out of reach of an ordinary search.
  const docs = [], every = [];
  const walk = root => { docs.push(root); for (const e of root.querySelectorAll('*')) { if (every.length > 20000) return; every.push(e); if (e.shadowRoot) walk(e.shadowRoot); else if (e.tagName === 'IFRAME' && !/google_ads|aswift|doubleclick|adsbygoogle/i.test(e.id + e.name + e.src) && !e.closest('ins,[id*=google_ads],[id*="-ad-"],[class*=adsby]') && seen(e)) { let d = null; try { d = e.contentDocument; } catch { /* another site */ } if (d && d.body) walk(d); } } };
  walk(document);
  const REAL = 'input,textarea,select,button,a[href],summary,[role=button],[role=combobox],[role=tab],[role=menuitem],[role=option],[role=switch],[role=checkbox],[role=radio],[role=link],[contenteditable=true],[contenteditable=""]';
  const found = every.filter(e => e.matches(REAL));
  const inside = new Set(); for (const e of found) for (let p = e.parentElement; p && !inside.has(p); p = p.parentElement) inside.add(p);
  // Things made to be clicked that are not real buttons: the hand pointer gives them away.
  const hand = e => frameOf(e).getComputedStyle(e).cursor === 'pointer';
  const custom = new Set(every.length > 8000 ? [] : every.filter(e => !inside.has(e) && !e.closest(REAL) && !e.closest('label') && e.parentElement && (e.hasAttribute('onclick') || (hand(e) && !hand(e.parentElement))) && /^.{1,70}$/.test(words(e) || clean(e.getAttribute('aria-label') || e.title))));
  const AD = 'ytd-ad-slot-renderer,ytd-promoted-sparkles-web-renderer,ytd-display-ad-renderer,ytd-in-feed-ad-layout-renderer,ytd-companion-slot-renderer,ytd-player-legacy-desktop-watch-ads-renderer,#masthead-ad,.ytp-ad-module,.video-ads,[data-component-type="sp-sponsored-result"],.AdHolder,#tads,#tadsb,#bottomads,[data-text-ad],ins.adsbygoogle,[id^="google_ads"],[id^="div-gpt-ad"],[id*="taboola"],[class*="taboola"],[class*="OUTBRAIN"],[aria-label="Advertisement"],[aria-label="Sponsored"],[aria-label="Ads"],[data-ad-slot],[data-ad],[class~="advertisement"],[class~="ad-container"],[class~="ad-banner"],[class~="ad-slot"]';
  const ADLINK = /doubleclick\.net|googleadservices|googlesyndication|\/aclk\?|\/sspa\/click|amazon-adsystem|taboola\.com|outbrain\.com|bing\.com\/aclick/;
  const ads = new Set(), whole = document.body ? document.body.innerText.length : 0;
  const card = e => { let best = null, p = e; for (let i = 0; i < 12 && p && p !== document.body; i++, p = p.parentElement) { if (p.querySelector('h1,main,[role=main]') || (p.innerText || '').length > Math.max(600, whole * 0.3)) break; const like = p.parentElement ? [...p.parentElement.children].filter(x => x !== p && x.tagName === p.tagName && x.className && x.className.split && x.className.split(' ')[0] === String(p.className).split(' ')[0]).length : 0; if (like || p.matches('li,article,aside,[role=listitem],iframe')) { best = p; if (p.querySelector('a[href]')) break; } else if (!best && p.querySelector('a[href]')) best = p; } return best; };
  for (const e of every) {
    if (e.matches(AD)) ads.add(e);
    else if (e.tagName === 'A' && ADLINK.test(e.href)) ads.add(card(e) || e);
    else if (e.childElementCount < 3 && e.textContent.length < 40 && /^\s*(sponsored|advertisement|ad|ads|promoted|paid promotion)\s*[·:]?\s*$/i.test(e.textContent) && !e.closest('nav,header') && seen(e)) { const c = card(e); if (c) ads.add(c); }
  }
  const isAd = e => { for (let p = e; p; p = p.parentElement) if (ads.has(p)) return true; return false; };
  const skip = e => /^\s*skip( ads?)?\s*$/i.test(e.innerText || ''); // the button that ends a video ad is worth pressing
  // Menus around the page: listed last and left out of the text.
  const FRAME = 'nav,header,footer,[role=navigation],[role=banner],[role=contentinfo]';
  const around = e => { const f = e.closest(FRAME); return !!f && !f.closest('main,article,[role=main],[role=dialog]'); };
  globalThis.__edith = globalThis.__edith || []; const ids = globalThis.__ids = globalThis.__ids || new WeakMap(), names = globalThis.__names = globalThis.__names || new WeakMap();
  const number = e => { if (!ids.has(e)) ids.set(e, globalThis.__edith.push(e)); return ids.get(e); };
  const arts = document.querySelectorAll('article'), main = document.querySelector('main,[role=main]') || (arts.length === 1 ? arts[0] : null);
  // What a button belongs to, for the ones that say the same thing many times, such as Add to basket.
  const about = e => { let p = e.parentElement; for (let i = 0; i < 6 && p; i++, p = p.parentElement) { const h = p.querySelector('h1,h2,h3,h4,h5,h6,[role=heading]'); if (h) return words(h).slice(0, 60); if (p.matches('tr,li')) return words(p).replace(words(e), '').trim().slice(0, 60); } return ''; };
  const said = new Map();
  const pop = every.filter(e => e.matches('dialog[open],[role=dialog],[role=alertdialog],[aria-modal=true]') && seen(e)).pop();
  const fields = [], buttons = [], links = [];
  for (const e of every) {
    if (!custom.has(e) && !e.matches(REAL)) continue;
    if (ads.size && isAd(e) && !skip(e)) continue;
    if (e.disabled || e.type === 'hidden' || e.closest('[aria-hidden=true],[inert]') && !/^(checkbox|radio|file)$/.test(e.type) || !shown(e)) continue;
    const tag = e.tagName.toLowerCase(), type = (e.type || '').toLowerCase(), role = e.getAttribute('role') || '';
    const field = (tag === 'input' && !/^(submit|button|image|reset)$/.test(type)) || tag === 'textarea' || tag === 'select' || e.isContentEditable;
    if (field && e.isContentEditable && e.parentElement && e.parentElement.isContentEditable) continue;
    const area = pop && pop.contains(e) ? 2 : (main ? main.contains(e) : !around(e)) ? 1 : 0;
    if (field) { if (!names.has(e)) names.set(e, label(e, true)); const name = names.get(e); fields.push({ n: number(e), kind: tag === 'select' ? 'choice' : role === 'combobox' ? 'combobox' : tag === 'textarea' || e.isContentEditable ? 'long text' : type || 'text', label: name, group: /radio|checkbox/.test(type) ? group(e) : '', name: e.name || '', auto: e.autocomplete || '', fixed: !!e.readOnly,
      value: /checkbox|radio/.test(type) ? (e.checked ? 'yes' : '') : type === 'file' ? [...e.files].map(f => f.name).join() : type === 'password' ? '' : tag === 'select' ? words(e.selectedOptions[0]) : (e.value || (e.isContentEditable ? words(e) : '')).slice(0, 300),
      idle: tag === 'select' && e.selectedIndex <= 0 && [...e.options].every(o => !o.defaultSelected), searching: type === 'search' || !!e.closest('[role=search]') || /\bsearch\b/i.test(name + ' ' + e.name + ' ' + (e.placeholder || '')), required: e.required || e.getAttribute('aria-required') === 'true' || /\*\s*$/.test(name), options: tag === 'select' ? [...e.options].map(words).filter(Boolean).slice(0, 60) : null, wrong: e.getAttribute('aria-invalid') === 'true' || (!!e.value && !/^(checkbox|radio)$/.test(type) && !!e.validity && !e.validity.valid) }); }
    else if (tag === 'a' && role !== 'button' && role !== 'tab') { const text = (words(e) || label(e)).slice(0, 70); if (/[^\W\d_]{2}|[^\x00-\x7f]{2}/.test(text) && links.length < 400) links.push({ n: number(e), text, url: e.href, area }); }
    else { const on = e.getAttribute('aria-checked') === 'true' || e.getAttribute('aria-selected') === 'true' || e.getAttribute('aria-expanded') === 'true';
      if (buttons.length < 150) said.set(e, buttons.length), buttons.push({ n: number(e), role: role || tag, text: (words(e) || e.value || label(e)).slice(0, 70), on, area, plain: /^(tab|option|menuitem|switch|checkbox|radio)$/.test(role) || tag === 'summary', sends: type === 'submit' && !!e.form, searches: !!(e.form && (e.form.getAttribute('role') === 'search' || e.form.querySelector('input[type=search]'))) }); }
  }
  const times = {}; for (const b of buttons) times[b.text] = (times[b.text] || 0) + 1;
  for (const [e, i] of said) if (times[buttons[i].text] > 1) buttons[i].about = about(e);
  const frames = every.filter(e => e.tagName === 'IFRAME' && seen(e));
  const robot = frames.some(f => f.getBoundingClientRect().height > 40 && /recaptcha\/(api2|enterprise)\/(anchor|bframe)|hcaptcha|challenges\.cloudflare|arkoselabs/.test(f.src)) || /verify (that )?you are (a )?human|are you a robot/i.test(document.body ? document.body.innerText.slice(0, 3000) : '');
  // The words on the page in reading order, without menus, ads and lists of choices.
  const tidy = s => s.replace(/[ \t]*\n\s*/g, '\n').trim();
  const read = (top, most) => {
    const ok = new Map(), fine = e => { if (!e || e === top) return true; if (ok.has(e)) return ok.get(e); const s = e.nodeType === 1 && !/^(SCRIPT|STYLE|NOSCRIPT|SELECT|TEXTAREA|TEMPLATE|SVG)$/i.test(e.tagName) && !ads.has(e) && e.getAttribute('aria-hidden') !== 'true' && !(e.matches(FRAME) && around(e)); const st = s && getComputedStyle(e); const r = !!(s && st.display !== 'none' && st.visibility !== 'hidden' && fine(e.parentElement)); ok.set(e, r); return r; };
    const block = e => { while (e && e !== top && /^(inline|contents)/.test(getComputedStyle(e).display)) e = e.parentElement; return e; };
    let out = '', last = null; const w = document.createTreeWalker(top, 4);
    while (out.length < most && w.nextNode()) { const s = w.currentNode.data.replace(/\s+/g, ' '); if (!s.trim() || !fine(w.currentNode.parentElement)) continue; const at = block(w.currentNode.parentElement); out += (last && at !== last ? '\n' : '') + s; last = at; }
    return tidy(out);
  };
  let words2 = document.body ? read(main && main.innerText.length > 200 ? main : document.body, 60000) : '';
  if (words2.length < 120 && document.body) words2 = tidy(document.body.innerText).slice(0, 1400);
  return { url: location.href, title: document.title, ads: ads.size, text: (pop ? 'A box is open on top of the page: ' + tidy(pop.innerText).slice(0, 700) + '\n' : '') + words2, fields, buttons, links, robot, video: /(^|\.)youtube\.com$/.test(location.hostname) && /^\/(watch|shorts)/.test(location.pathname) ? (v => (v ? (v.paused ? 'paused' : 'playing') : 'loading'))(document.querySelector('video')) : '', adPlaying: !!document.querySelector('.html5-video-player.ad-showing'), password: fields.some(f => f.kind === 'password'),
    frames: frames.map(f => f.src).filter(s => /^https/.test(s) && /greenhouse|lever|ashby|workable|form|apply|job/i.test(s)).slice(0, 3) };
})();
  const videos = () => (() => { const say = e => (e ? e.innerText || '' : '').replace(/\s+/g, ' ').trim(); const out = { channels: [], videos: [] };
  for (const e of document.querySelectorAll('ytd-channel-renderer,ytd-video-renderer')) { if (e.closest('ytd-ad-slot-renderer') || !e.getBoundingClientRect().height) continue;
    if (e.tagName === 'YTD-CHANNEL-RENDERER') { const a = e.querySelector('a[href^="/@"]'); if (a) out.channels.push({ name: say(e.querySelector('#channel-title,ytd-channel-name')).slice(0, 60), handle: a.getAttribute('href').slice(1), size: (say(e).match(/[\d.]+[KMB]? subscribers/) || [''])[0] }); continue; }
    const a = e.querySelector('a#video-title'); if (a) out.videos.push({ url: a.href, title: say(a).slice(0, 110), who: say(e.querySelector('ytd-channel-name a')).slice(0, 50), about: [...new Set([...e.querySelectorAll('#metadata-line span')].map(say).filter(Boolean))].slice(0, 2).map(x => /^[\d.,]+[KMB]?$/.test(x) ? x + ' views' : x), long: (e.innerText.match(/^\s*(\d+:\d\d(:\d\d)?)/) || [])[1] || '' }); }
  return out; })();
  const watch = () => (() => { if (!/(^|\.)youtube\.com$/.test(location.hostname) || location.pathname !== '/watch') return ''; const say = (s, most) => { const e = document.querySelector(s); return e ? e.textContent.replace(/\s+/g, ' ').trim().slice(0, most) : ''; };
  const title = say('ytd-watch-metadata h1', 200); if (!title) return ''; const row = (name, v) => v ? name + ': ' + v : '';
  const likes = ((document.querySelector('ytd-watch-metadata like-button-view-model button') || document.createElement('i')).getAttribute('aria-label') || '').match(/[\d.,]+ ?(?:thousand|million|billion|[KMB]\b)?/);
  return ['The video on this page: ' + title, row('Channel', say('ytd-watch-metadata #owner ytd-channel-name a', 80)), row('Subscribers', say('ytd-watch-metadata #owner-sub-count', 40)), row('Views and date of this video', say('ytd-watch-info-text #tooltip', 100)), row('Likes', likes ? likes[0] : ''), row('Description', say('ytd-watch-metadata ytd-text-inline-expander', 700))].filter(Boolean).join('\n'); })();
  const choose = (want => {
  const clean = s => String(s || '').replace(/\s+/g, ' ').trim(), w = clean(want).toLowerCase();
  const all = [...document.querySelectorAll('[role=option],[id*="-option-"],[role=listbox] li,.ui-menu-item')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && e.getAttribute('aria-disabled') !== 'true'; });
  const text = e => clean(e.innerText).toLowerCase();
  const o = all.find(e => text(e) === w) || all.find(e => text(e).startsWith(w)) || all.find(e => text(e).includes(w));
  if (!o) return { options: all.map(e => clean(e.innerText)).filter(Boolean).slice(0, 12) };
  o.scrollIntoView({ block: 'nearest' }); for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) o.dispatchEvent(new (t[0] === 'p' ? PointerEvent : MouseEvent)(t, { bubbles: true, cancelable: true, button: 0, view: window })); if (o.isConnected) o.click(); return { picked: clean(o.innerText) };
});
  const write = function (value) {
  this.scrollIntoView({ block: 'center' }); this.focus();
  const tell = () => { for (const t of ['input', 'change']) this.dispatchEvent(new Event(t, { bubbles: true })); };
  const tag = this.tagName, yes = /^(yes|true|on|checked|x)$/i.test(value.trim());
  if (tag === 'SELECT') { const want = value.trim().toLowerCase(), all = [...this.options]; const o = all.find(o => o.text.trim().toLowerCase() === want) || all.find(o => o.text.toLowerCase().includes(want) && want); if (!o) return 'no such option'; this.value = o.value; tell(); return 'ok'; }
  if (this.type === 'checkbox' || this.type === 'radio') { const on = yes || !/^(no|false|off)$/i.test(value.trim()); if (this.checked !== on && !(this.type === 'radio' && !on)) this.click(); return 'ok'; }
  if (this.isContentEditable) { this.textContent = value; tell(); return 'ok'; }
  const set = Object.getOwnPropertyDescriptor(tag === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set;
  if (this.type === 'date') { const d = new Date(/^d{4}-dd?-dd?$/.test(value.trim()) ? value.trim() + 'T00:00' : value); if (!isNaN(d)) value = [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); }
  if (this.readOnly) return 'the page does not let anyone type there';
  set.call(this, value); tell(); this.dispatchEvent(new Event('blur', { bubbles: true })); return this.value === '' && value ? 'the page refused it' : 'ok';
};
  const skipButton = () => (() => { const ok = b => { const r = b.getBoundingClientRect(), s = getComputedStyle(b); return r.width > 8 && r.height > 8 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.2 && !b.disabled; }; return [...document.querySelectorAll('.ytp-skip-ad-button,.ytp-ad-skip-button,.ytp-ad-skip-button-modern,.video-ads button')].find(b => ok(b) && /^\s*skip\b/i.test(b.innerText || b.getAttribute('aria-label') || '')) || null; })();
  const hit = e => {
    e.scrollIntoView({ block: 'center', behavior: 'instant' });
    const r = e.getBoundingClientRect(), at = { bubbles: true, cancelable: true, composed: true, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, view: window };
    for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) e.dispatchEvent(new (t[0] === 'p' ? PointerEvent : MouseEvent)(t, at));
    if (e.isConnected) e.click();
  };
  // The video or sound that matters: playing before paused, big before small. Silent loops in the background are decoration.
  const select = b => { const now = document.activeElement; if (now !== b && now && now !== document.body && !now.closest('.html5-video-player')) return 'click'; b.focus({ preventScroll: true }); return document.hasFocus() && document.activeElement === b ? 'enter' : 'click'; };
  const player = () => { const size = v => { const r = v.getBoundingClientRect(); return r.width * r.height; }; return [...document.querySelectorAll('video,audio')].filter(v => v.readyState > 0 && !(v.muted && v.loop && !v.controls)).sort((a, b) => (a.paused - b.paused) || size(b) - size(a))[0] || null; };
  const adOn = () => !!document.querySelector('.html5-video-player.ad-showing');
  const media = () => { const v = player(); return v ? { at: Math.floor(v.currentTime), long: Number.isFinite(v.duration) ? Math.floor(v.duration) : 0, paused: v.paused, muted: v.muted, rate: v.playbackRate, ad: adOn() } : null; };
  return {
    look: () => {
      const p = see();
      for (const f of p.fields) if (f.value && PRIVATE.test([f.label, f.name, f.auto, f.group].join(' '))) f.value = '(filled in, hidden)';
      p.links = p.links.slice(0, 300);
      p.facts = watch();
      if (p.facts) { const box = /^A box is open/.test(p.text) ? p.text.slice(0, 600) + '\n' : ''; const c = document.querySelector('ytd-comments'); p.text = box + p.facts + (c && c.innerText.trim() ? '\nWhat viewers wrote below it\n' + c.innerText.slice(0, 20000) : ''); }
      p.media = media();
      p.selected = String(getSelection() || '').replace(/\s+/g, ' ').trim().slice(0, 1500);
      if (/(^|\.)youtube\.com$/.test(location.hostname) && location.pathname === '/results') p.list = videos();
      return p;
    },
    probe: () => document.readyState + '|' + location.href + '|' + (document.body ? Math.round(document.body.innerText.length / 40) : 0),
    press: n => { const e = thing(n); if (!e) return 'gone'; hit(e); return 'ok'; },
    fill: (n, value) => { const e = thing(n); return e ? write.call(e, String(value)) : 'gone'; },
    type: (n, text) => { const e = thing(n); if (!e) return 'gone'; hit(e); e.focus(); if (e.isContentEditable) e.textContent = text; else Object.getOwnPropertyDescriptor(e.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set.call(e, text); e.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, inputType: 'insertText' })); return 'ok'; },
    pick: text => choose(text),
    enter: n => { const e = thing(n); if (!e) return 'gone'; e.focus(); const o = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true, composed: true }; const on = e.dispatchEvent(new KeyboardEvent('keydown', o)); if (on && e.form && e.tagName === 'INPUT') e.form.requestSubmit(); e.dispatchEvent(new KeyboardEvent('keyup', o)); return 'ok'; },
    // Once a second while the panel is open: where the video is. YouTube takes Skip only from a real mouse or key, so her program presses it on the screen. If that fails, it is selected: Enter presses it.
    tick: skip => { let ready = ''; if (skip && /(^|\.)youtube\.com$/.test(location.hostname)) { const b = skipButton(); if (b) ready = skip === 'mouse' ? 'there' : select(b); } return { media: media(), ready, title: document.title, url: location.href }; },
    control: async c => {
      const v = player(); if (!v) return 'none';
      const youtube = /(^|\.)youtube\.com$/.test(location.hostname);
      if (c.do === 'skipAd') { const b = youtube && skipButton(); return b ? 'skip ' + (c.look ? 'there' : select(b)) : adOn() ? 'ad' : 'none'; }
      if (adOn() && /^(seek|by|rate)$/.test(c.do)) return 'ad';
      if (c.do === 'pause') v.pause();
      else if (c.do === 'play') { try { await v.play(); } catch { return 'blocked'; } }
      else if (c.do === 'toggle') { if (v.paused) { try { await v.play(); } catch { return 'blocked'; } } else v.pause(); }
      else if (c.do === 'mute' || c.do === 'unmute') v.muted = c.do === 'mute';
      else if (c.do === 'seek' || c.do === 'by') {
        const to = c.do === 'seek' ? Number(c.to) : v.currentTime + Number(c.by); if (!Number.isFinite(to)) return 'none';
        // A player that is still starting puts the time back, or swaps the video for another one. It counts once it has stayed there twice.
        for (let i = 0, held = 0; i < 14 && held < 2; i++) { const w = player() || v; const goal = Math.max(0, Number.isFinite(w.duration) ? Math.min(to, w.duration - 0.5) : to); if (Math.abs(w.currentTime - goal) < 6 && i) held++; else { held = 0; w.currentTime = goal; } if (held < 2) await new Promise(r => setTimeout(r, 300)); }
        const w = player() || v; if (Math.abs(w.currentTime - to) > 8 && !(Number.isFinite(w.duration) && to > w.duration - 1) && to > 0) return 'none';
      }
      else if (c.do === 'rate') v.playbackRate = Math.min(3, Math.max(0.25, c.more ? v.playbackRate + Number(c.more) : Number(c.to) || 1));
      else if (c.do === 'next') { const b = youtube && document.querySelector('.ytp-next-button'); if (!b) return 'none'; hit(b); await new Promise(r => setTimeout(r, 1500)); }
      else return 'none';
      return media();
    }
  };
})();

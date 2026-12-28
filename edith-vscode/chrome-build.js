// Writes chrome/page.js from the same page-reading code her own window uses, so the two never drift apart. Run after changing browser.js: node chrome-build.js
const fs = require('fs');
const path = require('path');
const { LOOK, FILL, PICK, VIDEOS, WATCH, SKIP_AD, PRIVATE_FIELD } = require('./browser');

function build() {
  const long = LOOK.split(': document.body, 2000)');
  if (long.length !== 2) throw new Error('The text limit in LOOK has moved.');
  return `// Made by chrome-build.js from browser.js. Do not change it here.
// Runs in the shared tab, apart from the page's own scripts. It can only do what is listed at the end.
globalThis.__edithTab = (() => {
  const thing = n => { const e = (globalThis.__edith || [])[Number(n) - 1]; return e && e.isConnected ? e : null; };
  const PRIVATE = ${PRIVATE_FIELD};
  const see = () => ${long.join(': document.body, 60000)')};
  const videos = () => ${VIDEOS};
  const watch = () => ${WATCH};
  const choose = ${PICK};
  const write = ${FILL};
  const skipButton = () => ${SKIP_AD};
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
      if (p.facts) { const box = /^A box is open/.test(p.text) ? p.text.slice(0, 600) + '\\n' : ''; const c = document.querySelector('ytd-comments'); p.text = box + p.facts + (c && c.innerText.trim() ? '\\nWhat viewers wrote below it\\n' + c.innerText.slice(0, 20000) : ''); }
      p.media = media();
      p.selected = String(getSelection() || '').replace(/\\s+/g, ' ').trim().slice(0, 1500);
      if (/(^|\\.)youtube\\.com$/.test(location.hostname) && location.pathname === '/results') p.list = videos();
      return p;
    },
    probe: () => document.readyState + '|' + location.href + '|' + (document.body ? Math.round(document.body.innerText.length / 40) : 0),
    press: n => { const e = thing(n); if (!e) return 'gone'; hit(e); return 'ok'; },
    fill: (n, value) => { const e = thing(n); return e ? write.call(e, String(value)) : 'gone'; },
    type: (n, text) => { const e = thing(n); if (!e) return 'gone'; hit(e); e.focus(); if (e.isContentEditable) e.textContent = text; else Object.getOwnPropertyDescriptor(e.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set.call(e, text); e.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, inputType: 'insertText' })); return 'ok'; },
    pick: text => choose(text),
    enter: n => { const e = thing(n); if (!e) return 'gone'; e.focus(); const o = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true, composed: true }; const on = e.dispatchEvent(new KeyboardEvent('keydown', o)); if (on && e.form && e.tagName === 'INPUT') e.form.requestSubmit(); e.dispatchEvent(new KeyboardEvent('keyup', o)); return 'ok'; },
    // Once a second while the panel is open: where the video is. YouTube takes Skip only from a real mouse or key, so her program presses it on the screen. If that fails, it is selected: Enter presses it.
    tick: skip => { let ready = ''; if (skip && /(^|\\.)youtube\\.com$/.test(location.hostname)) { const b = skipButton(); if (b) ready = skip === 'mouse' ? 'there' : select(b); } return { media: media(), ready, title: document.title, url: location.href }; },
    control: async c => {
      const v = player(); if (!v) return 'none';
      const youtube = /(^|\\.)youtube\\.com$/.test(location.hostname);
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
`;
}
module.exports = { build };
if (require.main === module) { fs.writeFileSync(path.join(__dirname, 'chrome', 'page.js'), build()); console.log('chrome/page.js written'); }

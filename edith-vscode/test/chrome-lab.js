// A real Chrome with a throwaway profile and Edith's button in it, driven through a private pipe. Used by chrome-test.js.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const wait = ms => new Promise(r => setTimeout(r, ms));
const CHROME = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].map(p => path.join(p || '', 'Google', 'Chrome', 'Application', 'chrome.exe')).find(f => fs.existsSync(f));

class Lab {
  constructor(extension, { show = false, env = process.env, size = '1280,900' } = {}) { Object.assign(this, { extension, show, env, size }); this.next = 0; this.waiting = new Map(); this.pages = new Map(); }
  async start() {
    this.profile = fs.mkdtempSync(path.join(os.tmpdir(), 'edith-chrome-'));
    this.child = spawn(CHROME, [...(this.show ? ['--window-position=40,40'] : ['--headless=new']), '--remote-debugging-pipe', '--enable-unsafe-extension-debugging', `--user-data-dir=${this.profile}`, '--no-first-run', '--no-default-browser-check', '--disable-sync', '--mute-audio', `--window-size=${this.size}`, 'about:blank'], { env: Object.fromEntries(Object.entries(this.env).filter(([k]) => !/^(ELECTRON_|VSCODE_|CHROME_|NODE_)/i.test(k))), stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
    let left = ''; this.child.stdio[4].setEncoding('utf8');
    this.child.stdio[4].on('data', d => { const parts = (left + d).split('\0'); left = parts.pop(); for (const p of parts) { const m = JSON.parse(p); const w = this.waiting.get(m.id); if (w) { this.waiting.delete(m.id); m.error ? w.no(new Error(`${w.method}: ${m.error.message}`)) : w.yes(m.result); } } });
    this.child.on('exit', () => { for (const w of this.waiting.values()) w.no(new Error('Chrome closed')); });
    this.id = (await this.send('Extensions.loadUnpacked', { path: this.extension })).id;
    return this.id;
  }
  send(method, params = {}, sessionId) { const id = ++this.next; return new Promise((yes, no) => { this.waiting.set(id, { yes, no, method }); this.child.stdio[3].write(`${JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })}\0`); setTimeout(() => { if (this.waiting.delete(id)) no(new Error(`${method}: no answer`)); }, 20000).unref(); }); }
  async targets(test) { return (await this.send('Target.getTargets', { filter: [{}] })).targetInfos.filter(t => test(t)); }
  async attach(targetId) { if (!this.pages.has(targetId)) this.pages.set(targetId, (await this.send('Target.attachToTarget', { targetId, flatten: true })).sessionId); return this.pages.get(targetId); }
  async open(url) { const { targetId } = await this.send('Target.createTarget', { url }); await this.attach(targetId); await wait(700); return targetId; }
  async js(targetId, expression) { const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }, await this.attach(targetId)); if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text); return r.result.value; }
  async button(targetId) { const url = await this.js(targetId, 'location.href'); await this.send('Target.activateTarget', { targetId }); const [tab] = await this.targets(t => t.type === 'tab' && t.url === url); return this.send('Extensions.triggerAction', { id: this.id, targetId: tab.targetId }); }
  async panel() { for (let i = 0; i < 40; i++) { const [t] = await this.targets(x => x.url === `chrome-extension://${this.id}/panel.html`); if (t) return t.targetId; await wait(150); } throw new Error('The panel did not open.'); }
  async shot(targetId, file) { const { data } = await this.send('Page.captureScreenshot', { format: 'png' }, await this.attach(targetId)); fs.writeFileSync(file, Buffer.from(data, 'base64')); }
  async close() { try { await this.send('Browser.close'); } catch { /* gone */ } await wait(500); if (this.child.exitCode === null) this.child.kill(); await wait(300); try { fs.rmSync(this.profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 300 }); } catch { /* still closing */ } }
}
module.exports = { Lab, wait, CHROME };

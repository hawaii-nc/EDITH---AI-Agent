// The live window that opens while Edith uses an app or a website. It shows what she sees and does, and has the buttons to steer her.
const path = require('path');
const { spawn } = require('child_process');

const YES = { control: 'Yes, go ahead', submit: 'Send it', open: 'OK', delete: 'Move to Recycle Bin', move: 'Move', create: 'Create' };
// These need more room to read than the live window has, so they are answered in the chat.
const IN_CHAT = new Set(['edit', 'hardware', 'run', 'command']);

class Live {
  constructor(onPress) { this.onPress = onPress; this.child = null; this.hidden = false; }
  get on() { return !!this.child; }

  open() {
    if (this.child || this.hidden || process.env.EDITH_NO_LIVE) return;
    const child = spawn('powershell.exe', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'live.ps1')], { windowsHide: true });
    this.child = child;
    let left = '';
    child.stdout.setEncoding('utf8');
    child.stdin.on('error', () => {});
    child.stdout.on('data', chunk => {
      const lines = (left + chunk).split('\n');
      left = lines.pop();
      for (const line of lines) { let m; try { m = JSON.parse(line); } catch { continue; } if (this.child === child) this.onPress(m); }
    });
    const gone = () => { if (this.child !== child) return; this.child = null; this.onPress({ press: 'gone' }); };
    child.on('exit', gone);
    child.on('error', gone);
  }
  send(message) { if (this.child) this.child.stdin.write(`${JSON.stringify(message)}\n`); }
  ask(id, r) { this.send({ ask: { id, kind: r.kind, title: r.title, after: String(r.after || '').slice(0, 4000), warn: r.kind === 'submit' ? /^Send this message/.test(r.title) ? 'This goes out in your name.' : 'This goes out in your name and cannot be taken back. Check every answer.' : r.warn || '', ...(IN_CHAT.has(r.kind) || (r.files || []).length ? { inChat: true, yes: 'Read it in the chat' } : { yes: YES[r.kind] || 'Go ahead' }) } }); }
  close() { const { child } = this; this.child = null; if (child) { child.stdin.end(); setTimeout(() => child.kill(), 1500).unref(); } }
}

module.exports = { Live };

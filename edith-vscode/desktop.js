// Edith in her own window, for working beside KiCad, FreeCAD or anything else.
// A tiny server that only this computer, and only the window holding the key, can talk to. It ends when the window closes.
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
delete process.env.ELECTRON_RUN_AS_NODE; // Otherwise a VS Code opened from here would start as plain Node.
const { Session } = require('./session');
const { powershell, toast } = require('./common');
const { tooBroad } = require('./safety');

const HOME = path.join(os.homedir(), '.edith');
const SETTINGS = path.join(HOME, 'desktop.json');
const DEFAULT = path.join(os.homedir(), 'Edith');
const ROAMING = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
const key = crypto.randomBytes(24).toString('hex');
const nonce = crypto.randomBytes(16).toString('hex');

const readJson = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } };
const isFolder = f => { try { return fs.statSync(f).isDirectory(); } catch { return false; } };
const usable = f => typeof f === 'string' && isFolder(f) && !tooBroad(f);
let settings = readJson(SETTINGS);
const save = () => { fs.mkdirSync(HOME, { recursive: true }); fs.writeFileSync(SETTINGS, JSON.stringify(settings)); };

let current = DEFAULT; // always opens on the whole computer; recent projects are one click away
fs.mkdirSync(DEFAULT, { recursive: true });

// Projects you had open lately in Edith, KiCad, FreeCAD or VS Code.
function recent() {
  const found = [current, ...(settings.recent || [])];
  const strings = (value, out = []) => {
    if (typeof value === 'string') out.push(value);
    else if (value && typeof value === 'object') Object.values(value).forEach(v => strings(v, out));
    return out;
  };
  const newestFirst = dir => { try { return fs.readdirSync(dir).sort((a, b) => b.localeCompare(a, undefined, { numeric: true })); } catch { return []; } };
  for (const v of newestFirst(path.join(ROAMING, 'kicad')).slice(0, 1)) found.push(...strings(readJson(path.join(ROAMING, 'kicad', v, 'kicad.json'))).filter(s => /\.kicad_pro$/i.test(s)).map(s => path.dirname(s)));
  for (const v of ['', ...newestFirst(path.join(ROAMING, 'FreeCAD'))].slice(0, 6)) {
    try { found.push(...[...fs.readFileSync(path.join(ROAMING, 'FreeCAD', v, 'user.cfg'), 'utf8').matchAll(/Name="MRU\d+"[^>]*>([^<]+\.FCStd)</gi)].map(m => path.dirname(m[1]))); } catch { /* not that version */ }
  }
  found.push(...strings(readJson(path.join(ROAMING, 'Code', 'User', 'globalStorage', 'storage.json')).windowsState).filter(s => /^file:\/\/\/[a-z]/i.test(s)).map(s => decodeURIComponent(s.slice(8)).replace(/^([a-z])%3A/i, '$1:')));
  found.push(DEFAULT);
  const seen = new Map();
  for (const f of found) { const full = path.resolve(f); if (!seen.has(full.toLowerCase()) && usable(full)) seen.set(full.toLowerCase(), full); }
  // The whole computer always comes first.
  return [DEFAULT, ...[...seen.values()].filter(f => f.toLowerCase() !== DEFAULT.toLowerCase())].slice(0, 12);
}

let page = null; // the open window's event stream
let queue = [];
let chrome = null; // the panel in the user's Chrome, if they added it
const toWindow = message => { if (page) page.write(`data: ${JSON.stringify(message)}\n\n`); else queue.push(message); };
const post = message => { toWindow(message); if (chrome) chrome.post(message); };

let lastSeen = '';
let looking = true; // whether her window is the one in front
const place = {
  desktop: true,
  post,
  root: () => current,
  trusted: () => true, // you picked the folder yourself, and every change still asks
  isDirty: () => false,
  problems: () => '',
  forget: () => { lastSeen = ''; },
  notify: (title, text) => { if (!looking) toast(title, text); },
  toFront: () => { powershell(`$t = Add-Type -PassThru -Name W -Namespace E -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetForegroundWindow(System.IntPtr h); [DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr h, int c); [DllImport("user32.dll")] public static extern bool IsIconic(System.IntPtr h);'
Get-Process msedge -ErrorAction SilentlyContinue | Where-Object MainWindowTitle -eq 'Edith' | Select-Object -First 1 | ForEach-Object { if ($t::IsIconic($_.MainWindowHandle)) { [void]$t::ShowWindow($_.MainWindowHandle, 9) }; [void]$t::SetForegroundWindow($_.MainWindowHandle) }; exit 0`, { seconds: 10 }); },
  openUrl: url => { powershell('Start-Process $env:EDITH_URL', { env: { EDITH_URL: url }, seconds: 20 }); },
  openFile: async file => { await powershell('Start-Process -FilePath $env:EDITH_CODE -ArgumentList "`"$env:EDITH_FILE`""', { env: { EDITH_CODE: process.execPath, EDITH_FILE: file }, seconds: 20 }); },
  openCode: async (folder, file, line) => { await powershell('$a = @("`"$env:EDITH_DIR`""); if ($env:EDITH_FILE) { $a += "-g", "`"$env:EDITH_FILE`"" }; Start-Process -FilePath $env:EDITH_CODE -ArgumentList $a', { env: { EDITH_CODE: process.execPath, EDITH_DIR: folder, EDITH_FILE: file ? `${file}:${line}` : '' }, seconds: 20 }); return `Opened ${path.basename(folder)} in VS Code${file ? ` at ${path.basename(file)} line ${line}` : ''}.`; },
  // Names of open CAD windows, so "this board" means something.
  onScreen: async () => {
    const titles = (await powershell('Get-Process kicad,eeschema,pcbnew,freecad -ErrorAction SilentlyContinue | Where-Object MainWindowTitle | ForEach-Object { $_.MainWindowTitle }; exit 0', { seconds: 10 })).slice(0, 300);
    if (titles === lastSeen || titles === '(no output)') return '';
    lastSeen = titles;
    return `[Open on screen: ${titles.replace(/\s*\r?\n\s*/g, '; ')}]\n\n`;
  }
};
const session = new Session(place);
const { ChromeLink } = require('./chrome');
chrome = new ChromeLink(session, path.join(HOME, 'chrome'));
session.chrome = chrome;

const showProjects = () => post({ type: 'projects', current, list: recent().map(f => ({ path: f, name: f.toLowerCase() === DEFAULT.toLowerCase() ? 'My whole computer' : path.basename(f), where: path.dirname(f) })) });
function choose(folder) {
  if (!usable(folder)) return post({ type: 'note', text: 'Pick a project folder. Whole drives, your home folder and Windows folders are off limits.' });
  settings = { ...settings, last: folder, recent: [folder, ...(settings.recent || []).filter(f => f !== folder)].slice(0, 8) };
  save();
  current = folder;
  showProjects();
  session.newChat();
}
const BROWSE = `Add-Type -AssemblyName System.Windows.Forms
$top = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true }
$pick = New-Object System.Windows.Forms.FolderBrowserDialog -Property @{ Description = 'Choose a project folder for Edith' }
if ($pick.ShowDialog($top) -eq 'OK') { [Console]::OutputEncoding = [Text.Encoding]::UTF8; "PICKED:$($pick.SelectedPath)" }`;

async function receive(m) {
  if (m.type === 'seen') { looking = !!m.on; return; }
  if (m.type === 'project') { if (recent().includes(m.path)) choose(m.path); else showProjects(); return; }
  if (m.type === 'browse') {
    const picked = (await powershell(BROWSE, { seconds: 300 })).match(/PICKED:(.+)/);
    return picked ? choose(picked[1].trim()) : showProjects();
  }
  if (m.type === 'ready') showProjects();
  session.receive(m);
}

const FILES = { '/panel.css': 'text/css', '/panel.js': 'text/javascript', '/desktop-page.js': 'text/javascript', '/icon-neon.svg': 'image/svg+xml', '/background.webp': 'image/webp', '/portrait.webp': 'image/webp', '/portrait-talking.webp': 'image/webp', '/portrait-reading.jpg': 'image/jpeg', '/portrait-wink.jpg': 'image/jpeg' };
let port;
let closing;
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const refuse = code => { res.writeHead(code); res.end(); };
  // Another website open in a browser must not be able to reach her.
  if (req.headers.host !== `127.0.0.1:${port}`) return refuse(403);
  if (req.headers.origin && req.headers.origin !== `http://127.0.0.1:${port}`) return refuse(403);
  const given = Buffer.from(String(url.searchParams.get('key') || req.headers['x-edith-key'] || ''));
  const allowed = given.length === key.length && crypto.timingSafeEqual(given, Buffer.from(key));
  if (FILES[url.pathname] && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': FILES[url.pathname], 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
    return res.end(fs.readFileSync(path.join(__dirname, url.pathname.slice(1))));
  }
  if (!allowed) return refuse(403);
  if (url.pathname === '/' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' });
    return res.end(fs.readFileSync(path.join(__dirname, 'panel.html'), 'utf8')
      .replace('{{source}}', "'self'; connect-src 'self'").replace('{{images}}', "'self' data:").replace('{{css}}', '/panel.css').replace('{{js}}', '/panel.js')
      .replace('{{head}}', '<link rel="icon" href="/icon-neon.svg">').replace('{{boot}}', `<script nonce="${nonce}" src="/desktop-page.js"></script>`)
      .replace('<body>', '<body class="desktop">').replace(/{{nonce}}/g, nonce));
  }
  if (url.pathname === '/events' && req.method === 'GET') {
    clearTimeout(closing);
    if (page) page.end();
    page = res;
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
    res.write(':ok\n\n');
    for (const m of queue.splice(0)) post(m);
    req.on('close', () => { if (page === res) { page = null; closing = setTimeout(quit, 4000); } });
    return;
  }
  if (url.pathname === '/send' && req.method === 'POST') {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', chunk => { body += chunk; if (body.length > 20e6) req.destroy(); }); // room for pictures
    req.on('end', () => {
      let m;
      try { m = JSON.parse(body); } catch { return refuse(400); }
      res.writeHead(204); res.end();
      receive(m).catch(error => post({ type: 'note', text: error.message }));
    });
    return;
  }
  refuse(404);
});
function quit() { chrome.close(); session.stop(); session.browser.close(); session.screen.stop(); session.live.close(); setTimeout(() => process.exit(0), 1500); }

if (!process.env.EDITH_TEST) require('./brain').preload();
chrome.listen().catch(error => post({ type: 'note', text: `The Chrome button will not work this time: ${error.message}` }));
server.listen(0, '127.0.0.1', () => {
  port = server.address().port;
  const address = `http://127.0.0.1:${port}/?key=${key}`;
  if (process.env.EDITH_TEST) return console.log(address);
  const edge = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles].map(p => path.join(p || '', 'Microsoft', 'Edge', 'Application', 'msedge.exe')).find(f => fs.existsSync(f));
  if (!edge) process.exit(3);
  const [width, height] = [460, 900];
  const left = Math.max(0, (Number(process.env.EDITH_SCREEN_W) || 1500) - width - 16);
  spawn(edge, [`--app=${address}`, `--user-data-dir=${path.join(HOME, 'window')}`, `--window-size=${width},${height}`, `--window-position=${left},40`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync'], { detached: true, stdio: 'ignore' }).unref();
  closing = setTimeout(quit, 60000); // the window never appeared
});

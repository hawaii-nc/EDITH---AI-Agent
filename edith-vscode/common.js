// Small pieces shared by the tools.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const safety = require('./safety');

const SKIP = new Set(['.git', '.vscode', 'node_modules', 'build', 'install', 'log', 'dist', 'exports', '__pycache__', '.venv', 'venv', '.pio']);
const str = { type: 'string' };
const tool = (name, description, properties = {}, required = Object.keys(properties)) =>
  ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } });
const cap = (text, max) => text.length > max ? text.slice(0, max) + '\n...(cut off)' : text;

function walk(root, dir = root, found = [], depth = 0) {
  if (depth > 8) return found;
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return found; }
  for (const entry of entries) {
    if (found.length >= 1500) break;
    const full = path.join(dir, entry.name);
    if (safety.isSecret(entry.name)) continue;
    if (entry.isDirectory() && !SKIP.has(entry.name) && !entry.name.endsWith('-backups')) walk(root, full, found, depth + 1);
    else if (entry.isFile()) found.push(path.relative(root, full).replace(/\\/g, '/'));
  }
  return found;
}

// Runs a program and kills its whole process tree on stop or timeout.
function run(program, args, { cwd, signal, env, seconds = 60, max } = {}) {
  return new Promise(resolve => {
    const child = spawn(program, args, { cwd, env: { ...process.env, ...env }, windowsHide: true });
    let output = '';
    let ended = '';
    const add = chunk => { if (output.length < (max || 20000)) output += chunk; };
    const kill = why => { ended = why; spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }); };
    const timer = setTimeout(() => kill(`Stopped after ${seconds} seconds.`), seconds * 1000);
    const onStop = () => kill('Stopped by the user.');
    if (signal) signal.addEventListener('abort', onStop, { once: true });
    const finish = (code, extra) => {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onStop);
      resolve({ code, text: cap(`${output.trim()}${extra}`.trim() || '(no output)', max || 5000) });
    };
    child.stdout.on('data', add);
    child.stderr.on('data', add);
    child.on('error', error => finish(-1, `\n${error.message}`));
    child.on('close', code => finish(ended ? -1 : code, ended ? `\n${ended}` : code ? `\nexit code ${code}` : ''));
  });
}
const powershell = async (command, options) => (await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], options)).text;

// A Windows notification. The words go in as plain text through the environment, so they cannot act as code or markup.
const TOAST = `$null=[Windows.UI.Notifications.ToastNotificationManager,Windows.UI.Notifications,ContentType=WindowsRuntime]
$x=[Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)
$t=$x.GetElementsByTagName('text'); $null=$t.Item(0).AppendChild($x.CreateTextNode($env:EDITH_TITLE)); $null=$t.Item(1).AppendChild($x.CreateTextNode($env:EDITH_TEXT))
$id=if(Test-Path 'HKCU:\\Software\\Classes\\AppUserModelId\\Edith'){'Edith'}else{'{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe'}
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($id).Show([Windows.UI.Notifications.ToastNotification]::new($x)); 'shown'`;
const toast = (title, text) => powershell(TOAST, { env: { EDITH_TITLE: title, EDITH_TEXT: text }, seconds: 20 });
// Python's installer often leaves it off the PATH, where Windows' "get it from the Store" stub answers instead.
function pythonFolder() {
  const base = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Python');
  try {
    return fs.readdirSync(base).filter(n => /^Python3\d+$/.test(n) && fs.existsSync(path.join(base, n, 'python.exe')))
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true })).map(n => path.join(base, n))[0] || '';
  } catch { return ''; }
}
// Programs installed since VS Code opened are on Windows' saved PATH but not on ours.
const FRESH_PATH = "$env:Path=(@($env:EDITH_PY,[Environment]::GetEnvironmentVariable('Path','Machine'),[Environment]::GetEnvironmentVariable('Path','User'),$env:Path) | Where-Object { $_ }) -join ';'; ";
// "a && b" does not exist in this PowerShell: run b only if a worked.
function joined(command) {
  const parts = []; let part = ''; let quote = '';
  for (let i = 0; i < command.length; i++) {
    const c = command[i];
    if (quote) { if (c === quote) quote = ''; } else if (c === '"' || c === "'") quote = c;
    else if (c === '&' && command[i + 1] === '&') { parts.push(part.trim()); part = ''; i++; continue; }
    part += c;
  }
  parts.push(part.trim());
  return parts.reduceRight((rest, p) => rest ? `${p}; if ($?) { ${rest} }` : p, '');
}
const userCommand = (command, options) => {
  const python = pythonFolder();
  return powershell(FRESH_PATH + joined(command), { ...options, env: { EDITH_PY: python && `${python};${path.join(python, 'Scripts')}` } });
};
// Which languages commands can use, so Edith need not run a command to find out.
function languages() {
  const folders = [pythonFolder(), ...(process.env.Path || process.env.PATH || '').split(';')].filter(f => f && !/\\WindowsApps\\?$/i.test(f));
  const has = exe => folders.some(f => { try { return fs.existsSync(path.join(f, `${exe}.exe`)); } catch { return false; } });
  const names = { python: 'python', node: 'node', git: 'git', gcc: 'gcc', java: 'java', 'arduino-cli': 'arduino-cli' };
  const found = Object.keys(names).filter(has);
  return `Commands can use: PowerShell${found.length ? `, ${found.join(', ')}` : ''}. Not found: ${Object.keys(names).filter(n => !found.includes(n)).join(', ') || 'none'}.`;
}

module.exports = { joined, toast, userCommand, languages, SKIP, str, tool, cap, walk, run, powershell };

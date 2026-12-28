// Finds the script files a command is about to run, so the user sees what is inside them and not only their names.
const fs = require('fs');
const path = require('path');
const { short, isSecret, blockedReason, mayMoveHardware } = require('./safety');

const SCRIPT = /\.(py|pyw|js|mjs|cjs|ts|ps1|psm1|bat|cmd|sh|rb|pl|lua|r)$/i;
const RUNNER = /^(python[\d.]*|pythonw|py|node|ruby|perl|lua|rscript|bash|sh|powershell|pwsh|cmd)(\.exe)?$/i;
const SHELL = /\.(ps1|psm1|bat|cmd)$/i;
const RISKS = [
  [/\b(rmtree|os\.(remove|unlink|rmdir)|unlink(Sync)?\(|rmSync|fs\.rm\b|rmdir|Remove-Item|send2trash|\bdel\s+\/|\brm\s+-)/i, 'delete files'],
  [/\b(requests|urllib|httpx|aiohttp|socket|smtplib|ftplib|paramiko|fetch\(|axios|Invoke-WebRequest|Invoke-RestMethod|curl|wget)\b/i, 'use the internet'],
  [/\b(subprocess|os\.(system|popen|startfile)|child_process|Start-Process|eval\(|exec\()/i, 'start other programs'],
  [/\b(os\.(rename|replace)|shutil\.(move|copy)|Move-Item|Rename-Item)\b/i, 'move or replace files'],
  [/\b(winreg|ctypes|pyautogui|keyboard|pynput|reg(\.exe)?\s+add)\b/i, 'control Windows itself']
];
const MAX_FILES = 6;
const MAX_LINES = 200;

const words = command => [...command.matchAll(/"([^"]+)"|'([^']+)'|[^\s;|&()<>"']+/g)].map(m => m[1] || m[2] || m[0]);
const isFile = f => { try { return fs.statSync(f).isFile(); } catch { return false; } };

// Files written as "Edith/tool/x.py" while the command already runs in Edith mean the folder above it.
function startIn(command, cwd, home) {
  const names = words(command).filter(w => /[\\/]/.test(w) && SCRIPT.test(w) && !path.isAbsolute(w));
  return names.length && names.every(n => !isFile(path.join(cwd, n)) && isFile(path.join(home, n))) ? home : cwd;
}

function scriptsIn(command, cwd, wrote = []) {
  const found = new Map();
  const add = file => {
    const full = path.resolve(file);
    if (found.has(full.toLowerCase()) || found.size >= MAX_FILES || !isFile(full)) return;
    if (isSecret(full)) { found.set(full.toLowerCase(), { full, text: '(this file may hold passwords or keys, so it is not shown)' }); return; }
    const text = fs.statSync(full).size > 2e6 ? '(too big to show)' : fs.readFileSync(full, 'utf8');
    found.set(full.toLowerCase(), { full, text });
    // Other files of the same project that this one brings in.
    const dir = path.dirname(full);
    if (/\.pyw?$/i.test(full)) for (const m of text.matchAll(/^\s*(?:from\s+\.?([\w.]+)\s+import|import\s+([\w., ]+))/gm)) for (const n of (m[1] || m[2]).split(',')) add(path.join(dir, `${n.trim().split(/\s/)[0].replace(/\./g, path.sep)}.py`));
    if (/\.[mc]?js$/i.test(full)) for (const m of text.matchAll(/(?:require\(|from\s+|import\s+)['"](\.[^'"]+)['"]/g)) for (const end of ['', '.js', '.mjs']) add(path.join(dir, m[1] + end));
  };
  const all = words(command);
  all.forEach((w, i) => {
    if (SCRIPT.test(w)) add(path.resolve(cwd, w));
    if (w === '-m' && all[i + 1]) { const name = all[i + 1].replace(/\./g, path.sep); add(path.resolve(cwd, `${name}.py`)); add(path.resolve(cwd, name, '__main__.py')); }
    // The first plain word after python or node is the script, whatever it is called.
    if (RUNNER.test(path.basename(w))) { const next = all.slice(i + 1).find(x => !x.startsWith('-')); if (next) add(path.resolve(cwd, next)); }
  });
  // A command can change folder first, so a file she wrote counts when its name is mentioned.
  for (const f of wrote) if (SCRIPT.test(f) && command.toLowerCase().includes(path.basename(f).toLowerCase())) add(f);
  const unseen = wrote.filter(f => SCRIPT.test(f) && isFile(f) && !found.has(path.resolve(f).toLowerCase()));

  const files = [...found.values()];
  const risks = [...new Set(files.flatMap(f => RISKS.filter(([p]) => p.test(f.text)).map(([, what]) => what)))];
  const blocked = files.filter(f => SHELL.test(f.full)).flatMap(f => f.text.split('\n').map(l => blockedReason(l.slice(0, 600))).filter(Boolean).map(why => `${path.basename(f.full)} ${why}`))[0] || null;
  return {
    files, blocked, hardware: files.some(f => mayMoveHardware(f.text)),
    show: files.map(f => { const lines = f.text.split('\n'); return { name: short(f.full), text: lines.slice(0, MAX_LINES).join('\n') + (lines.length > MAX_LINES ? `\n...and ${lines.length - MAX_LINES} more lines. Open the file to see them.` : '') }; }),
    warn: [risks.length ? `This script can ${risks.join(', ')}.` : '', found.size >= MAX_FILES ? 'It uses more files than are shown here.' : '', unseen.length && /\b(pytest|unittest|npm|npx|make|cargo|dotnet)\b|\s\.\s*$/i.test(command) ? `It may also run files I wrote in this chat: ${unseen.slice(0, 5).map(f => path.basename(f)).join(', ')}.` : ''].filter(Boolean).join(' '),
    // What was shown must be what runs.
    unchanged: () => files.every(f => f.text.startsWith('(') || (isFile(f.full) && fs.readFileSync(f.full, 'utf8') === f.text))
  };
}

module.exports = { scriptsIn, startIn };

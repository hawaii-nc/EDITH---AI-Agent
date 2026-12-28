// Fail-safes. These are fixed in code: neither the model nor EDITH.md can turn them off.
const fs = require('fs');
const os = require('os');
const path = require('path');

const BLOCKED = [
  [/\b(remove-item|rm|ri|del|erase|rd|rmdir)\b[^|;]*(\s-r|\s\/s)/i, 'deletes whole folders'],
  [/\|\s*(remove-item|rm|ri|del|erase)\b/i, 'deletes many files at once'],
  [/\b(format-volume|clear-disk|initialize-disk|remove-partition|diskpart|format(\.com)?\s+[a-z]:|cipher\s+\/w)/i, 'can wipe a drive'],
  [/\b(shutdown|restart-computer|stop-computer|logoff)\b/i, 'shuts down or restarts the computer'],
  [/\b(bcdedit|vssadmin|wbadmin|reg(\.exe)?\s+(add|delete|import)|regedit)\b|\bhk(lm|cu|cr):/i, 'changes Windows system settings'],
  [/\b(set-executionpolicy|(set|add)-mppreference|netsh|set-netfirewall\w*|new-netfirewallrule)\b/i, 'changes security settings'],
  [/\b(net1?(\.exe)?\s+(user|localgroup)|new-localuser|add-localgroupmember|runas)\b|-verb\s+runas/i, 'changes accounts or admin rights'],
  [/\b(schtasks|register-scheduledtask|new-service|sc(\.exe)?\s+(create|config|delete))\b/i, 'installs something that runs by itself'],
  [/\b(invoke-expression|iex|invoke-command|add-type)\b|\s-e(c|nc|ncodedcommand)?\s|frombase64string|downloadstring/i, 'hides or downloads the code it runs'],
  [/\bgit\s+(push\b.*(\s-f\b|--force)|reset\s+.*--hard|clean\b|branch\s+-D)/i, 'can destroy Git work'],
  [/\bollama(\.exe)?\s+(rm|create|cp)\b/i, 'changes your AI models'],
  [/(^|[;&|]\s*["']?|\\)comms(\.cmd)?["']?(\s+(on|off|watch|edith|check)\b|\s*($|[;&|]))|comms-mode\.ps1|set-ip\.ps1/i, 'can change this computer\'s network address, so only the user runs it (use rover_comms to test)'],
  [/\.edith\b/i, "touches Edith's own rules, memory or logs"]
];
const HARDWARE = /\b(ros2?\s+(run|launch|topic\s+pub|service\s+call|action)|rostopic|roslaunch|cansend|candump|serialport|pyserial|arduino-cli\s+upload|platformio|pio\s+run|esptool|avrdude|ssh|mosquitto_pub)\b|\bcom\d+\b/i;
const SECRET = /(^|[\\/])(\.env[^\\/]*|\.ssh|\.aws|\.gnupg|\.git-credentials|\.npmrc|\.netrc|id_(rsa|dsa|ecdsa|ed25519)[^\\/]*|[^\\/]*\.(pem|key|pfx|p12|kdbx)|(secrets?|credentials?)(\.[^\\/]*)?)([\\/]|$)/i;

function blockedReason(command) {
  if (command.length > 600) return 'is too long to check properly';
  const hit = BLOCKED.find(([pattern]) => pattern.test(command));
  return hit ? hit[1] : null;
}

const mayMoveHardware = command => HARDWARE.test(command);
const isSecret = file => SECRET.test(String(file));

// Resolves a project path and refuses anything outside the project, links included.
function inside(root, relative) {
  const full = path.resolve(root, String(relative));
  let existing = full;
  while (!fs.existsSync(existing)) existing = path.dirname(existing);
  const real = fs.realpathSync(existing);
  const rel = path.relative(fs.realpathSync(root), real);
  if (rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) throw new Error('That path is outside the project.');
  if (/(^|[\\/])\.(git|vscode)([\\/]|$)/i.test(rel) || /(^|[\\/])\.(git|vscode)([\\/]|$)/i.test(path.relative(root, full))) throw new Error('That folder is off limits.');
  if (isSecret(full) || isSecret(real)) throw new Error('That file may hold passwords or keys, so it is off limits.');
  return full;
}

// A project is one folder. Drives, home, and system or settings folders would hand over far too much.
function tooBroad(folder) {
  const full = path.resolve(String(folder)).toLowerCase();
  const home = os.homedir().toLowerCase();
  const within = parent => parent && (full === parent.toLowerCase() || full.startsWith(parent.toLowerCase() + path.sep));
  if (full === path.parse(full).root || home === full || home.startsWith(full + path.sep)) return true;
  if (['desktop', 'documents', 'downloads', 'onedrive'].some(n => full === path.join(home, n))) return true;
  return [process.env.SystemRoot, process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.ProgramData, path.join(home, '.edith'), path.join(home, '.ssh'), path.join(home, 'appdata', 'roaming')].some(within);
}

// Everyday folders, where Edith may make new things without asking.
const HOME = os.homedir();
const EVERYDAY = ['Desktop', 'Documents', 'Downloads', 'Edith'].map(n => path.join(HOME, n));
const NAMED = new Set(['desktop', 'documents', 'downloads', 'pictures', 'music', 'videos']);
const RUNS = /\.(exe|com|scr|bat|cmd|ps1|psm1|vbs|vbe|jse|wsf|hta|reg|lnk|url|msi|msix|dll|cpl|pif)$/i;
const within = (parent, child) => { const rel = path.relative(parent, child); return rel === '' || (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel)); };

// Turns "Documents/x", "~/x", a full path or a path in the current folder into a real place, and refuses private ones.
// `free` means she may make new things there without asking.
function reach(base, given) {
  const text = String(given ?? '').trim().replace(/^["']|["']$/g, '').replace(/^(~|%userprofile%|\$env:userprofile|\$home)(?=[\\/]|$)/i, () => HOME);
  if (!text || /[\0*?"<>|]/.test(text.replace(/^\\\\\?\\/, '')) || /^\\\\/.test(text)) throw new Error('Give a normal path, such as Documents/Notes/plan.docx.');
  const first = text.split(/[\\/]/)[0];
  // Tools show places as "Edith/x" or "project/x". Given back, that means the same place, not a second folder inside it.
  const again = [short(base), path.basename(base)].find(p => text.replace(/\\/g, '/').toLowerCase().concat('/').startsWith(p.toLowerCase() + '/'));
  const full = path.isAbsolute(text) ? path.resolve(text)
    : fs.existsSync(path.join(base, first)) ? path.resolve(base, text)
    : again ? path.resolve(base, text.slice(again.length).replace(/^[\\/]+/, '') || '.')
    : NAMED.has(first.toLowerCase()) ? path.resolve(HOME, text) : path.resolve(base, text);
  if (/:/.test(full.slice(2))) throw new Error('Give a normal path, such as Documents/Notes/plan.docx.');
  let existing = full;
  while (!fs.existsSync(existing) && path.dirname(existing) !== existing) existing = path.dirname(existing);
  const real = path.join(fs.realpathSync.native(existing), path.relative(existing, full));
  const inBase = within(fs.realpathSync.native(base), real);
  if (!inBase && !within(HOME, real)) throw new Error('That is outside your own folders, so it is off limits.');
  const rel = path.relative(inBase ? fs.realpathSync.native(base) : HOME, real);
  if (rel.split(path.sep).some(p => /^\.(?!gitignore$|editorconfig$|prettierrc$|eslintrc)/.test(p)) || (!inBase && /^appdata([\\/]|$)/i.test(rel))) throw new Error('That is a hidden settings folder, so it is off limits.');
  if (isSecret(full) || isSecret(real)) throw new Error('That file may hold passwords or keys, so it is off limits.');
  return { full, free: (inBase || EVERYDAY.some(f => within(f, real))) && !RUNS.test(full) };
}
// The folders everything else lives in. They are never moved or thrown away.
const isAnchor = (base, full) => [HOME, base, ...EVERYDAY, ...['Pictures', 'Music', 'Videos', 'OneDrive'].map(n => path.join(HOME, n))].some(f => within(full, f));
const short = full => within(HOME, full) ? path.relative(HOME, full).replace(/\\/g, '/') || 'your home folder' : full;

module.exports = { reach, isAnchor, short, HOME, tooBroad, blockedReason, mayMoveHardware, isSecret, inside };

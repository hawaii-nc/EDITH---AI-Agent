// Two switches that stay off until someone turns them on in her window: using the screen, and using Discord.
// They are kept in one file, so the Edith window, VS Code and the Chrome button always agree. A missing or broken file means off.
// She cannot turn them on herself: her tools and commands may not touch the .edith folder.
const fs = require('fs');
const path = require('path');
const { HOME } = require('./safety');

const FILE = path.join(HOME, '.edith', 'control.json');
const NAMES = ['screen', 'discord'];
const control = () => { let c = {}; try { c = JSON.parse(fs.readFileSync(FILE, 'utf8')) || {}; } catch { /* never turned on */ } return Object.fromEntries(NAMES.map(n => [n, c[n] === true])); };
function setControl(name, on) {
  if (!NAMES.includes(name)) return;
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify({ ...control(), [name]: on === true }));
}
const screenOn = () => control().screen;
const discordOn = () => control().discord;

const DISCORD_SITE = /(^|\.)(discord\.com|discord\.gg|discordapp\.com)$/i;
const isDiscordApp = name => /^discord/i.test(String(name || ''));
const isDiscordSite = url => { try { return DISCORD_SITE.test(new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(url) ? url : `https://${url}`).hostname); } catch { return false; } };

const HOW = box => `Do not try another way. Tell the user it is off, and that they can tick "${box}" at the bottom of your window if they want it.`;
const SCREEN_OFF = `Blocked by a fail-safe: seeing and using the user's screen is turned off on this computer. ${HOW('Use my screen')}`;
const DISCORD_OFF = `Blocked by a fail-safe: using Discord is turned off on this computer. ${HOW('Use Discord')}`;

// A command or script could move the mouse or post to Discord too, so those ways are closed while the switch is off.
const MOVES_MOUSE = /\b(sendkeys|sendinput|sendwait|mouse_event|keybd_event|setcursorpos|pyautogui|pydirectinput|pynput|pywinauto|autohotkey|appactivate)\b/i;
const CALLS_DISCORD = /\bdiscord(app)?\.com\/api\b|\bdiscord:\/\//i;
function offReason(texts) {
  const { screen, discord } = control();
  if (!screen && texts.some(t => MOVES_MOUSE.test(t))) return SCREEN_OFF;
  if (!discord && texts.some(t => CALLS_DISCORD.test(t))) return DISCORD_OFF;
  return null;
}

module.exports = { control, setControl, screenOn, discordOn, isDiscordApp, isDiscordSite, offReason, SCREEN_OFF, DISCORD_OFF };

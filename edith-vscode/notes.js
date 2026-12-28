// What Edith knows about one website or app. It is only read when she gets there, so it costs nothing the rest of the time.
// The built-in notes are here. What she learns with the user is kept in ~/.edith/notes, one small file each, which the user can open, change or delete.
const fs = require('fs');
const os = require('os');
const path = require('path');

const MAX = 1200; // characters, about 5 seconds of reading
// site: the web address it belongs to. app: the program's name. find: where that site shows its search results.
const PLACES = {
  youtube: { name: 'YouTube', site: /(^|\.)youtube\.com$/, find: 'https://www.youtube.com/results?search_query=', tips: `- To find a video, open youtube.com with search. Press the video by its title.
- Newest video of a channel: open youtube.com/@Name/videos. You get the list at once, without a window. To show the user a channel, use the tool open instead.
- A video opens in the user's own browser, because YouTube stops videos in yours. Then you are done. You cannot see or control it there.
- To start at a time, do not press the video. Open its address with &t= and the seconds: 22:45 is youtube.com/watch?v=...&t=1365s.` },
  discord: { name: 'Discord', site: /(^|\.)discord\.com$/, app: /^discord$/i, tips: `- To get to a server, channel or person: key ctrl+k, look at the new numbers, type the name in the Quick Switcher box, click the result.
- The Quick Switcher only finds servers, channels and people, and Enter does not work there. It cannot open the Friends page.
- Friends page and message requests: look with find "Direct Messages", click that button, then click Friends. Then you are done.
- The newest messages are at the end of the text.
- To write: type in the box named "Message ...", then key enter. The user sees the message and decides.
- Voice channels start a call. Only click one if the user asked for that.` },
  amazon: { name: 'Amazon', site: /(^|\.)amazon\.[a-z.]+$/, find: 'https://www.amazon.com/s?k=', tips: `- To look for something, open amazon.com with search.
- Sponsored items are already left out. Compare price with delivery, the rating and the number of ratings.
- "I am human" or "Continue shopping" is a robot check: stop and tell the user.
- Never add to the cart, buy or sign in.` },
  wikipedia: { name: 'Wikipedia', site: /(^|\.)wikipedia\.org$/, find: 'https://en.wikipedia.org/w/index.php?search=', tips: `- To find an article, open en.wikipedia.org with search. An exact title opens the article straight away.
- To only read it, read_page is faster than the browser.` },
  github: { name: 'GitHub', site: /(^|\.)github\.com$/, find: 'https://github.com/search?type=repositories&q=', tips: `- To find a project, open github.com with search. The README is on the project's first page; read_page is the fastest way to read it.
- Say when it was last changed and what licence it has before suggesting it.` },
  digikey: { name: 'DigiKey', site: /(^|\.)digikey\.[a-z.]+$/, find: 'https://www.digikey.com/en/products/result?keywords=', tips: `- Search by exact part number. Check that it is in stock and active, and the package, before suggesting it.
- It often shows a robot check. If it does, stop and use web_search for the datasheet instead.` },
  mouser: { name: 'Mouser', site: /(^|\.)mouser\.[a-z.]+$/, find: 'https://www.mouser.com/c/?q=', tips: `- Search by exact part number. Check stock, lifecycle and package.
- It often shows a robot check. If it does, stop and use web_search for the datasheet instead.` },
  spotify: { name: 'Spotify', site: /(^|\.)spotify\.com$/, app: /^spotify$/i, tips: `- To play something: click Search, type the name, look, then press the Play button beside the right result.
- Say what is playing now, as the screen shows it.` },
  explorer: { name: 'File Explorer', app: /^explorer$/i, tips: '- Your file tools are faster and can be undone. Use this window only to show the user something.' },
  kicad: { name: 'KiCad', app: /^(kicad|eeschema|pcbnew)$/i, tool: /^kicad_/, tips: `- Find the chip with kicad_find_part first, and copy the values from its datasheet.
- After a change, run the checks again and quote their numbers.
- You cannot lay out a board. Say which connections still need the user's eyes.` },
  freecad: { name: 'FreeCAD', app: /^freecad$/i, tool: /^freecad_/, tips: `- Read the model's sizes before changing one, and measure again after.
- Give every size in millimetres, and say which hole or wall you changed.` }
};

const folder = () => path.join(process.env.USERPROFILE || os.homedir(), '.edith', 'notes');
const siteOf = url => { try { return new URL(/^[a-z]+:\/\//i.test(url) ? url : `https://${url}`).hostname.toLowerCase(); } catch { return ''; } };
// Other sites get a name of their own, so she can learn about any of them: shop.example.com is "example.com".
const plain = site => site.replace(/^www\./, '').split('.').slice(-2).join('.');

// Which place this is, or null.
function placeOf({ url, app, tool }) {
  const site = url ? siteOf(url) : '';
  for (const [id, p] of Object.entries(PLACES)) if ((site && p.site && p.site.test(site)) || (!site && app && p.app && p.app.test(app)) || (tool && p.tool && p.tool.test(tool))) return { id, name: p.name };
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(site)) return { id: plain(site), name: plain(site) };
  if (app && /^[\w .-]{2,40}$/.test(app)) return { id: app.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name: app };
  return null;
}
const fileOf = id => path.join(folder(), `${id.replace(/[^a-z0-9.-]/g, '')}.md`);
const learned = id => { try { return fs.readFileSync(fileOf(id), 'utf8').trim(); } catch { return ''; } };

// The notes for a place, once in each chat.
function notesFor(where, host) {
  const place = placeOf(where);
  if (!place) return '';
  host.placeNow = place;
  host.noted = host.noted || new Set();
  const once = `${place.id}${where.own ? ' tab' : ''}`;
  if (host.noted.has(once)) return '';
  host.noted.add(once);
  const mine = learned(place.id).slice(-600);
  // In a tab of the user's own, only what she learned from them applies: the rest is about her own window.
  const text = [PLACES[place.id] && !where.own ? PLACES[place.id].tips : '', mine].filter(Boolean).join('\n').slice(0, MAX);
  return text ? `\n\nYour own notes about ${place.name}\n${text}` : '';
}

// Something the user wants her to do differently at this place. The newest notes win.
function learn(id, note) {
  fs.mkdirSync(folder(), { recursive: true });
  const old = learned(id).split('\n').filter(l => l.trim() && l !== `- ${note}`);
  fs.writeFileSync(fileOf(id), `${[...old, `- ${note}`].slice(-12).join('\n')}\n`);
}

// Straight to a site's results, for the sites above. Only the words go into the address.
function searchAddress(url, words) {
  const text = String(words || '').replace(/\s+/g, ' ').trim();
  const site = siteOf(url);
  const p = Object.values(PLACES).find(x => x.find && x.site.test(site));
  if (!text || !p) return '';
  if (text.length > 120 || /[\w.+-]+@[\w-]+\.\w+|\b\d{3}[-. )]\s?\d{3}[-. ]\d{4}\b|https?:|[a-z]:\\/i.test(text)) return '';
  return p.find + encodeURIComponent(text);
}

// The words in such an address, if it is nothing but a plain search. Anything else in it still needs a yes.
function wordsIn(url) {
  let u; try { u = new URL(url); } catch { return ''; }
  const p = Object.values(PLACES).find(x => x.find && x.site.test(u.hostname));
  if (!p || u.protocol !== 'https:' || u.username || u.port || u.hash) return '';
  const f = new URL(p.find); const key = [...f.searchParams.keys()].pop();
  if (u.pathname !== f.pathname || u.hostname.replace(/^www\./, '') !== f.hostname.replace(/^www\./, '')) return '';
  const extra = [...u.searchParams].filter(([k, v]) => k !== key && f.searchParams.get(k) !== v);
  return extra.length || u.searchParams.getAll(key).length !== 1 ? '' : u.searchParams.get(key);
}

// Pages that need no card: the front page of a site the user named themselves, and a plain channel or video page.
function plainPage(url, said) {
  if (url.protocol !== 'https:' || url.username || url.port || url.hash) return false;
  const site = url.hostname.replace(/^www\./, '');
  if (url.pathname === '/' && !url.search) { const word = site.split('.')[0]; return site.split('.').length === 2 && word.length > 2 && new RegExp(`(^|[^a-z0-9])${word.replace(/[^a-z0-9-]/g, '')}([^a-z0-9]|$)`, 'i').test(said || ''); }
  if (site !== 'youtube.com') return false;
  if (/^\/@[\w.-]{3,30}(\/videos)?$/.test(url.pathname)) return !url.search;
  return url.pathname === '/watch' && /^[\w-]{11}$/.test(url.searchParams.get('v') || '') && [...url.searchParams].every(([k, v]) => k === 'v' || (k === 't' && /^\d{1,6}s?$/.test(v)));
}

// The address of a video on YouTube, with only the video, the time and the playlist left in it. Empty for any other page.
function videoAddress(address) {
  let u; try { u = new URL(address); } catch { return ''; }
  if (u.protocol !== 'https:' || u.username || u.port) return '';
  const site = u.hostname.replace(/^(www|m)\./, ''); const path = u.pathname;
  const id = site === 'youtu.be' ? path.slice(1) : site !== 'youtube.com' ? '' : path === '/watch' ? u.searchParams.get('v') : (path.match(/^\/(?:shorts|live)\/([\w-]+)\/?$/) || [])[1];
  if (!/^[\w-]{11}$/.test(id || '')) return '';
  const time = (u.searchParams.get('t') || '').match(/^(?:(\d{1,2})h)?(?:(\d{1,3})m)?(?:(\d{1,6})s?)?$/); const secs = time ? (Number(time[1]) || 0) * 3600 + (Number(time[2]) || 0) * 60 + (Number(time[3]) || 0) : 0;
  const list = u.searchParams.get('list');
  return `https://www.youtube.com/watch?v=${id}${/^PL[\w-]{10,60}$/.test(list || '') ? `&list=${list}` : ''}${secs ? `&t=${secs}s` : ''}`;
}

module.exports = { videoAddress, plainPage, wordsIn, notesFor, learn, placeOf, searchAddress, folder, PLACES };

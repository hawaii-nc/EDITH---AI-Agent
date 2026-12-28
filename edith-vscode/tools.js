// What Edith can do. `host` supplies everything that needs VS Code or the user.
const fs = require('fs');
const path = require('path');
const os = require('os');
const safety = require('./safety');
const { str, tool, cap, walk, powershell, userCommand } = require('./common');
const { cadTools, runCad, kicad, freecad } = require('./cad');
const { FILE_TOOLS, JOBS, place } = require('./files');
const { WEB_TOOLS, search: webSearch, readPage, lookup } = require('./web');
const { notesFor, learn, plainPage, videoAddress } = require('./notes');
const { offline, wentOffline, OFFLINE } = require('./lookup');
const { BROWSER_TOOLS } = require('./browser');
const { scriptsIn, startIn } = require('./scripts');
const { APP_TOOLS } = require('./apps');
const { FIND_TOOLS, findProject, openCode, findPhotos, IMAGE } = require('./finder');
const library = require('./library');
const { PART_TOOLS, useParts } = require('./parts');
const { discordOn, isDiscordSite, offReason, DISCORD_OFF } = require('./control');

const BASE_TOOLS = [
  ...FILE_TOOLS,
  ...PART_TOOLS,
  tool('search', 'Find text inside the files of a folder. Returns file:line: text. Without folder: the current one.', { text: str, folder: str }, ['text']),
  ...FIND_TOOLS,
  tool('look_at_picture', 'See a photo or picture file. Slow, so only the one or two that matter.', { path: str }),
  ...APP_TOOLS,
  ...WEB_TOOLS,
  ...BROWSER_TOOLS,
  tool('open', 'Show the user a file, folder, website or installed app.', { target: str }),
  tool('run_command', 'Run a PowerShell command. It starts in the current folder, so never cd there. The user must approve it. Do not use it for anything another tool does.', { command: str, reason: str, folder: str }, ['command', 'reason']),
  tool('remember', 'Save one lasting fact for future chats. Call this right away, along with your answer, whenever the user tells you about themselves, their plans, projects, hardware, decisions or preferences.', { note: str, about: { type: 'string', enum: ['project', 'user', 'this place', 'engineering'], description: 'this place: how to work on the website or app you are using. engineering: a value, setting or fix this work settled, as "topic: fact", never a guess' } }),
  tool('computer_status', 'CPU, memory, disk, battery, network and serial ports of this computer.'),
  tool('problems', 'Errors and warnings VS Code already sees. Only works in VS Code.')
];
const ROVER = tool('rover_comms', 'Test the rover network and diagnose it. Changes nothing. Use only when asked about rover comms, radios or the link to the Jetson.');
const COMMS = path.join(os.homedir(), 'urc-comms');
// The same in every chat and in both apps: the list is part of the prompt Ollama has already read, so it must not change.
const toolsFor = () => [...BASE_TOOLS, ...(fs.existsSync(path.join(COMMS, 'comms.cmd')) ? [ROVER] : []), ...cadTools()];

// A cheap outline built without the model, so Edith knows the project before you ask.
function projectMap(root) {
  const lines = [];
  for (const file of walk(root)) {
    let names = '';
    if (/\.(py|ino|c|cc|cpp|h|hpp|js|ts|java|rs)$/i.test(file)) {
      try {
        const full = path.join(root, file);
        if (fs.statSync(full).size < 300000) {
          const found = [...fs.readFileSync(full, 'utf8').matchAll(/^\s*(?:export\s+)?(?:async\s+)?(?:def|class|function|fn|struct)\s+(\w+)|^(?:static\s+)?(?:void|int|float|double|bool|String)\s+(\w+)\s*\(/gm)];
          names = [...new Set(found.map(m => m[1] || m[2]))].slice(0, 12).join(', ');
        }
      } catch { /* unreadable: list the name only */ }
    }
    lines.push(names ? `${file}: ${names}` : file);
  }
  return cap(lines.join('\n'), 3500);
}

const STATUS = `$o=Get-CimInstance Win32_OperatingSystem; $c=Get-CimInstance Win32_Processor; $b=Get-CimInstance Win32_Battery; $d=Get-PSDrive C
"CPU load: $($c.LoadPercentage)%"
"Memory free: $([math]::Round($o.FreePhysicalMemory/1MB,1)) of $([math]::Round($o.TotalVisibleMemorySize/1MB,1)) GB"
"Biggest memory users: $((Get-Process | Group-Object ProcessName | ForEach-Object { [pscustomobject]@{N=$_.Name;M=($_.Group | Measure-Object WorkingSet64 -Sum).Sum/1GB} } | Sort-Object M -Descending | Select-Object -First 5 | ForEach-Object { "$($_.N) $([math]::Round($_.M,1)) GB" }) -join ', ')"
"Note: llama-server and ollama are you, Edith. You need about 24 GB and most of the CPU while you talk, so that part is normal."
"Disk C free: $([math]::Round($d.Free/1GB)) GB"
if($b){"Battery: $($b.EstimatedChargeRemaining)%"}
"Network up: $((Get-NetAdapter | Where-Object Status -eq 'Up').Name -join ', ')"
"Serial ports: $(([System.IO.Ports.SerialPort]::GetPortNames() -join ', '))"`;

// Quotes in names are impossible here: the name reaches PowerShell only through an environment variable.
const LAUNCH = `$a=Get-StartApps | Where-Object { $_.Name -eq $env:EDITH_APP } | Select-Object -First 1
if(-not $a){$a=Get-StartApps | Where-Object { $_.Name.StartsWith($env:EDITH_APP,'OrdinalIgnoreCase') } | Select-Object -First 1}
if($a){Start-Process "shell:AppsFolder\\$($a.AppID)"; "Opened $($a.Name)."}else{"No installed app has that name."}`;

// Files that open in their own program. Anything that could run code when opened is left out.
const OPENS_WITH_APP = /\.(kicad_(pro|sch|pcb)|fcstd|step|stp|stl|3mf|dxf|pdf|png|jpe?g|gif|webp|csv|docx|xlsx|pptx|txt|mp[34])$/i;
const isFolder = file => fs.statSync(file).isDirectory();
function openWithApp(file, signal) {
  const cad = /\.kicad_/i.test(file) ? kicad('kicad.exe') : /\.(fcstd|step|stp)$/i.test(file) ? freecad('freecad.exe') : null;
  const target = /\.kicad_(sch|pcb)$/i.test(file) && fs.existsSync(file.replace(/\.kicad_\w+$/i, '.kicad_pro')) ? file.replace(/\.kicad_\w+$/i, '.kicad_pro') : file;
  return powershell(cad ? 'Start-Process -FilePath $env:EDITH_APP -ArgumentList "`"$env:EDITH_FILE`""; "Opened."' : 'Invoke-Item -LiteralPath $env:EDITH_FILE; "Opened."', { signal, env: { EDITH_APP: cad || '', EDITH_FILE: target }, seconds: 20 });
}

const CHANGES = new Set(['create_file', 'use_parts', 'edit_file', 'make_folders', 'move_files', 'trash', 'run_command', 'open', 'open_code', 'screen_do', 'browser_open', 'browser_fill', 'browser_click', 'kicad_set_value', 'kicad_export', 'kicad_new', 'freecad_change', 'freecad_make']);
// The first time she gets to a website or app in a chat, her notes about it come along.
async function runTool(name, args, host, signal) {
  const result = await runOne(name, args, host, signal);
  // A page that turned out to be Discord, for example through a short link, stays closed too.
  if (name.startsWith('browser_') && onDiscord(host)) return DISCORD_OFF;
  library.watch(name, args, result, host);
  if (typeof result !== 'string' || !/^(browser_|screen_|kicad_|freecad_)/.test(name)) return result;
  const web = name.startsWith('browser_') && host.browser && host.browser.page;
  const seen = name.startsWith('screen_') && host.screen && host.screen.page;
  if (/^(browser|screen)_/.test(name) && !web && !seen) return result;
  return result + notesFor(web ? { url: web.url, own: !!host.browser.shared } : seen ? { url: seen.url, app: seen.process } : { tool: name }, host);
}
const onDiscord = host => !discordOn() && !!(host.browser && host.browser.page) && isDiscordSite(host.browser.page.url);
async function runOne(name, args, host, signal) {
  const base = place(host);
  if (CHANGES.has(name) && !host.trusted()) return 'Blocked: VS Code does not trust the folder or file in this window, so nothing can be opened, changed or run here. No other tool gets around it, so stop now. Tell the user to do one of these: ask you in the Edith window from the desktop icon, or press Manage in the Restricted Mode bar at the top of VS Code, then Trust.';
  if (/^(kicad|freecad)_/.test(name)) return await runCad(name, args, host, signal) || `There is no tool called ${name}.`;
  const learned = text => { host.facts = `${host.facts || ''}\n${text}`.slice(-400000); return text; };
  if (name === 'read_file') return learned(await JOBS.read_file(base, args, host, signal));
  if (JOBS[name]) return JOBS[name](base, args, host, signal);
  if (name === 'use_parts') return useParts(base, args, host, signal);
  if (name === 'find_project') return findProject(args);
  if (name === 'open_code') return openCode(base, args, host);
  if (name === 'find_photos') return findPhotos(base, args, host);
  if (name === 'screen_look') return host.screen.look(args);
  if (name === 'screen_do') return host.screen.act(args, host, signal);
  if (name === 'look_at_picture') {
    const { full } = safety.reach(base, args.path);
    if (!IMAGE.test(full) || !fs.existsSync(full)) return 'There is no such picture. Use find_photos.';
    const [p] = await host.screen.call({ do: 'pictures', files: [full], max: 1000 }, 40);
    if (!p || !p.data) return 'Windows could not open that picture.';
    host.pictures.push({ name: safety.short(full), data: p.data });
    return 'The picture is in the next message.';
  }
  // Whether there is internet only matters here, so it is never checked on an ordinary message.
  if (name === 'browser_open' && !discordOn() && isDiscordSite(args.url)) return DISCORD_OFF;
  if (/^(look_up|web_search|read_page|browser_open)$/.test(name)) {
    // Without internet, her own library may still have it.
    const without = async () => { const list = name === 'web_search' ? await library.find(args.query || args.question, { had: host.recalled }) : []; return list.length ? `${OFFLINE}\n\nBut your own library has this:\n${list.map(s => `- ${s}`).join('\n')}` : OFFLINE; };
    if (offline()) return without();
    host.online = true;
    try {
      const result = name === 'browser_open' ? await host.browser.open(args, host) : learned(await { look_up: lookup, web_search: webSearch, read_page: readPage }[name](args, host, signal));
      return name === 'browser_open' && /^That page did not open/.test(result) && await wentOffline(result) ? OFFLINE : result;
    } catch (error) { if (!(signal && signal.aborted) && await wentOffline(`${error.code} ${error.message}`)) return without(); throw error; }
  }
  if (name.startsWith('browser_') && onDiscord(host)) return DISCORD_OFF;
  if (name.startsWith('browser_')) return { browser_fill: () => host.browser.fill(args, host, base), browser_click: () => host.browser.click(args, host) }[name]();
  if (name === 'search') {
    const needle = String(args.text || '').toLowerCase();
    if (!needle) return 'Give some text to search for.';
    const folder = args.folder ? safety.reach(base, args.folder).full : base;
    const hits = [];
    const until = Date.now() + 8000;
    for (const file of walk(folder)) {
      if (hits.length >= 25 || Date.now() > until) break;
      if (/\.kicad_\w+$/i.test(file)) continue;
      const full = path.join(folder, file);
      if (fs.statSync(full).size > 500000) continue;
      const text = fs.readFileSync(full, 'utf8');
      if (text.includes('\0')) continue;
      text.split('\n').forEach((line, i) => {
        if (hits.length < 25 && line.toLowerCase().includes(needle)) hits.push(`${file}:${i + 1}: ${line.trim().slice(0, 140)}`);
      });
    }
    return hits.join('\n') || 'No matches. This looks inside text files only; find_files looks at names, and kicad_circuit inside schematics.';
  }
  if (name === 'problems') return host.desktop ? 'This only works in VS Code.' : cap(host.problems() || 'VS Code reports no problems.', 3000);
  if (name === 'computer_status') return powershell(STATUS, { signal, seconds: 20 });
  if (name === 'rover_comms') {
    if (!fs.existsSync(path.join(COMMS, 'comms.cmd'))) return 'The comms checker is not installed on this computer.';
    // Fixed command, nothing from the model in it. -NoEdith stops the script from calling this same model.
    let result = await powershell('& "$env:EDITH_COMMS\\comms.cmd" check -NoEdith', { signal, env: { EDITH_COMMS: COMMS }, seconds: 45 });
    result = `The script measured and diagnosed this. Explain it; do not redo it or invent results.\n${result}`;
    // The network facts are long, so each chat reads them once.
    if (!host.knowsComms) {
      try { result += `\n\nFacts about this network:\n${cap(fs.readFileSync(path.join(COMMS, 'README.md'), 'utf8'), 4000)}`; host.knowsComms = true; } catch { /* no notes */ }
    }
    return result;
  }
  if (name === 'open') {
    const target = String(args.target || '').trim();
    if (/^https?:\/\/\S+$/i.test(target)) {
      const video = videoAddress(target);
      if (!plainPage(new URL(video || target), host.said) && !await host.approve({ kind: 'open', title: 'Open this website', after: target })) return 'The user said no.';
      host.openUrl(video || target);
      return 'Opened.';
    }
    let file = null;
    try { file = safety.reach(base, target).full; } catch (error) { if (/[\\/]/.test(target)) throw error; }
    if (file && target !== '.' && fs.existsSync(file)) {
      await host.show(file);
      return 'Opened.';
    }
    if (!/^[\w .+()-]{2,60}$/.test(target)) return 'Give a file, a full web address or an app name.';
    if (/powershell|command prompt|terminal|registry|^cmd|^run$/i.test(target)) return 'That app is off limits. Use run_command so the user can see the command.';
    if (!await host.approve({ kind: 'open', title: 'Open this app', after: target })) return 'The user said no.';
    return powershell(LAUNCH, { signal, env: { EDITH_APP: target }, seconds: 20 });
  }
  if (name === 'run_command') {
    const command = String(args.command || '').trim();
    if (!command) return 'Give a command.';
    if (command.length > 600) return 'Not run: that command is too long for the user to check. Put it in a script file with create_file and run that. The user will be shown what is in it.';
    const reason = safety.blockedReason(command);
    if (reason) return `Blocked by a fail-safe: this command ${reason}. Do not try another way. Tell the user, and let them do it themselves if they want it.`;
    const asked = args.folder ? safety.reach(base, args.folder).full : base;
    if (!fs.existsSync(asked)) return 'That folder does not exist.';
    const cwd = startIn(command, asked, safety.HOME);
    const scripts = scriptsIn(command, cwd, [...(host.wrote || [])]);
    if (scripts.blocked) return `Blocked by a fail-safe: ${scripts.blocked}. Do not try another way. Tell the user, and let them do it themselves if they want it.`;
    const off = offReason([command, ...scripts.files.map(f => f.text)]);
    if (off) return off;
    const hardware = safety.mayMoveHardware(command) || scripts.hardware;
    if (!await host.approve({ kind: hardware ? 'hardware' : 'command', title: String(args.reason || 'Run a command'), after: cwd === base ? command : `${command}\n\nin ${safety.short(cwd)}`, files: scripts.show, warn: scripts.warn })) return 'The user said no to this command.';
    if (signal.aborted) return 'Stopped by the user.';
    if (!scripts.unchanged()) return 'Not run: the script changed after the user was shown it. Ask again.';
    return userCommand(command, { cwd, signal, seconds: 180 });
  }
  if (name === 'remember') {
    const note = String(args.note || '').replace(/\s+/g, ' ').trim().slice(0, 600);
    if (!note) return 'Nothing to save.';
    if (args.about === 'engineering') return library.add(note, host);
    if (args.about === 'this place') {
      if (!host.placeNow) return 'You are not on a website or in an app now. Save it about the user instead.';
      // A web page could try to plant an instruction here, so the user sees every word first.
      if (!await host.approve({ kind: 'open', title: `Remember this for ${host.placeNow.name}`, after: note })) return 'The user said no, so it was not saved.';
      learn(host.placeNow.id, note);
      return 'Saved. You will see it each time you go there.';
    }
    host.remember(note, args.about === 'user' ? 'user' : 'project');
    return 'Saved.';
  }
  return `There is no tool called ${name}.`;
}

// Shows a file in its own program, a folder in File Explorer, and code in the editor.
async function showFile(file, openInEditor) {
  if (isFolder(file)) return powershell('Start-Process explorer.exe -ArgumentList "`"$env:EDITH_FILE`""', { env: { EDITH_FILE: file }, seconds: 20 });
  if (OPENS_WITH_APP.test(file)) return openWithApp(file);
  return openInEditor(file);
}

module.exports = { toolsFor, runTool, projectMap, showFile };

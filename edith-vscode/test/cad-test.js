// Checks the KiCad and FreeCAD tools and the desktop window's lock, without the model. Works on throwaway copies.
// Usage: cad-test.js kicad | freecad | window
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { runTool, toolsFor } = require('../tools');
const { tooBroad } = require('../safety');
const { Store } = require('../store');
const { kicad } = require('../cad');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'edith-cad-test-'));
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'edith-home-'));
const store = new Store(root, home);
let answer = true;
let asked = [];
const host = {
  root, desktop: true, trusted: () => true, problems: () => '', isDirty: () => false, openUrl() {}, openFile: async () => {},
  made() {}, show: async () => {}, seen: new Set(), pages: new Map(), makeFolder() {}, move() {}, saveBinary() {},
  approve: async r => { asked.push(r); return answer; }, save: (f, b, a) => store.save(f, b, a, '1'), remember() {}
};
const live = new AbortController().signal;
const run = (name, args = {}) => runTool(name, args, host, live);
const print = (process.argv[3] === 'show') ? text => console.log(text.split('\n').map(l => `      ${l}`).join('\n')) : () => {};
const hashes = () => Object.fromEntries(fs.readdirSync(root).filter(f => /\.(kicad_(sch|pcb|pro)|FCStd)$/i.test(f)).map(f => [f, crypto.createHash('md5').update(fs.readFileSync(path.join(root, f))).digest('hex')]));

const groups = {
  kicad: {
    'the tool list never changes, so she wakes up faster': () => {
      const names = () => toolsFor().map(t => t.function.name);
      const before = names();
      fs.cpSync(path.join(path.dirname(kicad()), '..', 'share', 'kicad', 'demos', 'pic_programmer'), root, { recursive: true });
      assert(before.includes('kicad_check') && before.includes('kicad_new'));
      assert.deepStrictEqual(names(), before);
    },
    'checking a board reports problems and changes nothing': async () => {
      const before = hashes();
      const text = await run('kicad_check'); print(text);
      assert(/VERDICT: KiCad finds no errors/.test(text) && /Schematic \(ERC\)/.test(text) && /Board: \d+ parts/.test(text));
      assert.deepStrictEqual(hashes(), before);
    },
    'the circuit can be looked up': async () => {
      const all = await run('kicad_circuit'); print(all);
      assert(/R\d+/.test(all));
      const one = await run('kicad_circuit', { find: 'R5' }); print(one);
      assert(/^R5 = /.test(one) && /pin 1: net/.test(one));
      const net = await run('kicad_circuit', { find: 'VCC' }); print(net);
      assert(/Net \S*VCC/.test(net));
    },
    'a value change asks, saves, reads back and undoes': async () => {
      const before = hashes();
      answer = false; asked = [];
      assert.match(await run('kicad_set_value', { ref: 'R5', value: '4.7k' }), /said no/);
      assert(asked.length === 1); assert.deepStrictEqual(hashes(), before);
      answer = true;
      const text = await run('kicad_set_value', { ref: 'R5', value: '4.7k' }); print(text);
      assert.match(text, /now 4\.7k\. KiCad reads it/);
      assert.match(await run('kicad_circuit', { find: 'R5' }), /^R5 = 4\.7k/);
      store.undo(root);
      assert.deepStrictEqual(hashes(), before);
      assert.match(await run('kicad_set_value', { ref: 'R5', value: '1") (evil "' }), /not a plain value/);
    },
    'a schematic open in KiCad is left alone': async () => {
      const locks = fs.readdirSync(root).filter(f => f.endsWith('.kicad_sch')).map(f => path.join(root, `~${f}.lck`));
      locks.forEach(f => fs.writeFileSync(f, '{}'));
      assert.match(await run('kicad_set_value', { ref: 'R5', value: '4.7k' }), /open in KiCad/);
      locks.forEach(f => fs.unlinkSync(f));
    },
    'a broken board is caught': async () => {
      const file = path.join(root, 'pic_programmer.kicad_pcb');
      const good = fs.readFileSync(file, 'utf8');
      let n = 0;
      // Cut out 25 pieces of track.
      fs.writeFileSync(file, good.replace(/^\t\(segment\r?\n[\s\S]*?^\t\)\r?\n/gm, m => n++ < 25 ? '' : m));
      const text = await run('kicad_check'); print(text);
      fs.writeFileSync(file, good);
      assert(n > 25 && /VERDICT: not ready/.test(text) && /Not routed yet: [1-9]\d* errors/.test(text), text);
    },
    'exports go in a new folder': async () => {
      const text = (await Promise.all(['gerbers', 'schematic_pdf', 'bom'].map(what => run('kicad_export', { what })))).join('\n'); print(text);
      assert(/drill file/.test(text) && !/no drill/.test(text) && /\.pdf/.test(text) && /\.csv/.test(text) && !/failed/.test(text), text);
    },
    'CAD files are not edited as text': async () => assert.match(await run('edit_file', { path: 'pic_programmer.kicad_sch', old_text: 'a', new_text: 'b' }), /CAD file/)
  },
  freecad: {
    'a part is built to size, after asking': async () => {
      const code = "plate = box('Plate', 60, 40, 5)\nhole = cylinder('Hole', 11, 7, 30, 20, -1)\ncut('Body', plate, hole)";
      answer = false;
      assert.match(await run('freecad_make', { name: 'motor plate', code }), /said no/);
      assert(!fs.existsSync(path.join(root, 'motor plate.FCStd')));
      answer = true;
      const text = await run('freecad_make', { name: 'motor plate', code }); print(text);
      assert(/60 x 40 x 5 mm, 1 solid/.test(text) && fs.existsSync(path.join(root, 'motor plate.step')), text);
    },
    'unsafe part code never reaches the user': async () => {
      asked = [];
      for (const code of ['import os', "open('x','w')", "doc.saveAs('C:/x')"]) assert.match(await run('freecad_make', { name: 'bad', code }), /Not built/);
      assert.strictEqual(asked.length, 0);
    },
    'a dimension change makes a new file': async () => {
      const before = hashes();
      const text = await run('freecad_change', { file: 'motor plate.FCStd', object: 'Hole', property: 'Radius', value: '12 mm' }); print(text);
      assert(/motor plate-edith\.FCStd/.test(text) && /now 12 mm/.test(text), text);
      assert.strictEqual(hashes()['motor plate.FCStd'], before['motor plate.FCStd']);
      assert.match(await run('freecad_change', { file: 'motor plate.FCStd', object: 'Hole', property: 'Radius', value: '0 mm' }), /breaks the part/);
    },
    'files outside the project are refused': async () => {
      await assert.rejects(run('freecad_model', { file: '../x.FCStd' }));
      assert.match(await run('freecad_model', { file: 'motor plate.FCStd' }), /Hole \(Cylinder\).*Radius = 11/);
    }
  },
  window: {
    'whole drives and system folders cannot be the project': () => {
      for (const f of ['C:\\', os.homedir(), 'C:\\Users', 'C:\\Windows\\System32', path.join(os.homedir(), 'Documents'), path.join(os.homedir(), '.ssh'), path.join(os.homedir(), '.edith')]) assert(tooBroad(f), f);
      assert(!tooBroad(path.join(os.homedir(), 'Documents', 'rover')) && !tooBroad(root));
    },
    'only the window with the key gets in': async () => {
      const child = spawn(process.execPath, [path.join(__dirname, '..', 'desktop.js')], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', EDITH_TEST: '1', USERPROFILE: home } });
      try {
        const address = new URL(await new Promise((resolve, reject) => { child.stdout.once('data', d => resolve(String(d).trim())); child.stderr.once('data', d => reject(new Error(String(d)))); }));
        const key = address.searchParams.get('key');
        const ask = (p, options = {}) => new Promise(resolve => {
          const req = http.request({ host: '127.0.0.1', port: address.port, path: p, ...options }, res => { let body = ''; res.on('data', d => { body += d; }); res.on('end', () => resolve({ code: res.statusCode, body })); });
          req.end(options.body);
        });
        const good = await ask(`/?key=${key}`);
        assert(good.code === 200 && !/{{/.test(good.body), good.body);
        const send = headers => ask('/send', { method: 'POST', headers, body: '{"type":"stop"}' }).then(r => r.code);
        assert.strictEqual(await send({ 'x-edith-key': key }), 204);
        assert.strictEqual(await send({}), 403);
        assert.strictEqual(await send({ 'x-edith-key': 'x'.repeat(key.length) }), 403);
        assert.strictEqual(await send({ 'x-edith-key': key, origin: 'https://evil.example' }), 403);
        assert.strictEqual(await send({ 'x-edith-key': key, host: 'evil.example' }), 403);
        assert.strictEqual((await ask('/')).code, 403);
        assert.strictEqual((await ask('/events')).code, 403);
        assert.strictEqual((await ask(`/../store.js?key=${key}`)).code, 404);
      } finally { child.kill(); }
    }
  }
};
(async () => {
  let failed = 0;
  for (const [name, test] of Object.entries(groups[process.argv[2]])) {
    const start = Date.now();
    try { await test(); console.log(`ok    ${name} (${((Date.now() - start) / 1000).toFixed(1)}s)`); } catch (error) { failed++; console.log(`FAIL  ${name}: ${error.message}`); }
  }
  for (const f of [root, home]) try { fs.rmSync(f, { recursive: true, force: true }); } catch { /* cleared later by Windows */ }
  console.log(failed ? `${failed} failed` : 'all passed');
  process.exit(failed ? 1 : 0);
})();

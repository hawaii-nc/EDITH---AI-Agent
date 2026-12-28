// Run by speed.ps1 -Prepare, when fast wake-up is on. After an update her instructions have changed, and reading them takes about two minutes. Doing that here
// means nobody waits for it when they open her. Does nothing if the copy on disk still fits.
const fs = require('fs');
const path = require('path');
const { Edith } = require('./brain');
const { Store } = require('./store');
const { HOME } = require('./safety');

const root = path.join(HOME, 'Edith');
fs.mkdirSync(root, { recursive: true });
const edith = new Edith({ root, whole: true }, new Store(root).load());
if (edith.isKept() && edith.isOpeningKept() && edith.isHardKept()) console.log('Fast wake-up: already prepared.');
else {
  console.log('Fast wake-up: she is reading her instructions now, so you need not wait for it later. This can take up to five minutes.');
  edith.prepare(AbortSignal.timeout(8 * 60000)).then(
    () => console.log(edith.isKept() && edith.isHardKept() ? 'Fast wake-up: ready.' : 'Fast wake-up: not saved. Restart Ollama once and run this again.'),
    error => console.log(`Fast wake-up: not prepared (${error.message}). She will do it when you open her.`));
}

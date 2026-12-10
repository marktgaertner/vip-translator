// Baut verkaufsdashboard/index.html aus den Quelldateien in src/:
//   node verkaufsdashboard/bauen.mjs
// Das Ergebnis ist eine einzelne Datei ohne Abhängigkeiten (läuft per Doppelklick).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const lies = f => readFileSync(join(here, 'src', f), 'utf8').trim();

export function bauen() {
  let t = lies('template.html');
  const config = JSON.stringify(JSON.parse(lies('config.json')), null, 2);
  const teile = { '/*@CSS*/': lies('style.css'), '/*@CONFIG*/': config, '/*@KERN*/': lies('kern.js'), '/*@UI*/': lies('ui.js') };
  for (const [k, v] of Object.entries(teile)) {
    if (/<\/script/i.test(v) && k !== '/*@CSS*/') throw new Error('"</script" in ' + k + ' nicht erlaubt');
    t = t.replace(k, () => v);
  }
  return t.replace('%%LOGO%%', () => lies('logo.txt'));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = bauen();
  writeFileSync(join(here, 'index.html'), out);
  console.log('verkaufsdashboard/index.html geschrieben (' + Math.round(out.length / 1024) + ' KB)');
}

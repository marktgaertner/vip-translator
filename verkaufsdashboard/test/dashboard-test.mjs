// Prüft die Rechenlogik des Verkaufsdashboards ohne Browser.
// Aufruf: node verkaufsdashboard/test/dashboard-test.mjs
// Optional mit echter Datei (wird nie eingecheckt): VERKAUF_CSV=/pfad/datei.csv node verkaufsdashboard/test/dashboard-test.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(dir, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
function block(id) {
  const m = html.match(new RegExp('<script id="' + id + '"[^>]*>([\\s\\S]*?)</script>'));
  assert.ok(m, 'Skriptblock ' + id + ' fehlt');
  return m[1];
}
const ctx = { TextDecoder, Intl, Map, console };
vm.createContext(ctx);
vm.runInContext(block('dash-kern') + ';this.K=DashKern;', ctx);
const K = ctx.K;
const cfg = JSON.parse(block('dash-config'));
let ok = 0;
function test(name, fn) { fn(); ok++; console.log('ok  ' + name); }

// Text -> Windows-1252-Bytes (wie der Kassenexport)
function cp1252(text) {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); out[i] = c === 0x20ac ? 0x80 : c < 256 ? c : 0x3f; }
  return out;
}
function lade(B, name, bytes, stueck = 9973) {
  const enc = K.waehleCodierung(bytes.subarray(0, 65536));
  const E = new K.Einleser(B, cfg, name); E.setzeCodierung(enc.codierung);
  const dec = new TextDecoder(enc.codierung);
  for (let o = enc.bom; o < bytes.length; o += stueck) E.feed(dec.decode(bytes.subarray(o, Math.min(bytes.length, o + stueck)), { stream: o + stueck < bytes.length }));
  return E.ende();
}

test('index.html entspricht den Quellen (node verkaufsdashboard/bauen.mjs ausgeführt)', () => {
  const quellen = ['kern.js', 'ui.js'].map(f => fs.readFileSync(path.join(root, 'src', f), 'utf8'));
  assert.equal(block('dash-kern').trim(), quellen[0].trim(), 'kern.js nicht eingebaut');
  assert.equal(block('dash-ui').trim(), quellen[1].trim(), 'ui.js nicht eingebaut');
  assert.deepEqual(cfg, JSON.parse(fs.readFileSync(path.join(root, 'src', 'config.json'), 'utf8')));
});

const text = K.beispielCSV({ produktId: true });
const bytes = cp1252(text);

test('Codierung und Trenner werden erkannt', () => {
  assert.equal(K.waehleCodierung(bytes).codierung, 'windows-1252');
  assert.equal(K.waehleCodierung(new TextEncoder().encode(text)).codierung, 'utf-8');
  assert.equal(K.erkenneTrenner(text.split('\n')[0]), ';');
});

test('Zahlen und Daten', () => {
  assert.equal(K.cents('976.264,26 €'), 97626426);
  assert.equal(K.cents('-7,20 €'), -720);
  assert.equal(K.cents('3,5'), 350);
  assert.equal(K.fmtDatum(K.tagVon('01.04.2025')), '01.04.2025');
  assert.equal(K.tagVon('2025-04-01'), K.tagVon('01.04.25'));
  assert.equal(K.wochentag(K.tagVon('01.01.2025')), 2); // Mittwoch
  assert.equal(K.isoWoche(K.tagVon('29.12.2025')).woche, 1);
});

const B = K.neuerSammler();
const info = lade(B, 'beispiel.csv', bytes);

test('Einlesen in Blöcken: Summenzeile stimmt, keine Fehler', () => {
  assert.equal(info.fehlerAnzahl, 0);
  assert.ok(info.zeilen > 5000);
  assert.ok(info.summe, 'Summenzeile erkannt');
  assert.equal(info.summe.cent, info.summeIst.cent);
  assert.equal(info.summe.qty, info.summeIst.qty);
  assert.equal(info.produktIdVorhanden, true);
});

const ds = K.anwenden(B, cfg);
const alle = K.filter(ds, {});

test('Zuordnung: Standorte, Gruppen, Produkt-IDs', () => {
  assert.equal(ds.prodUnbekannt.length, 0, 'unbekannte Produkte: ' + ds.prodUnbekannt.join(', '));
  assert.ok(ds.grpNames.includes('4-Fahrten-Karte'));
  // gleiche Bezeichnung, verschiedene Produkt-IDs -> eigene Varianten
  const vier = ds.varLabel.filter(l => l.startsWith('4-Fahrten-Karte-Regeltarif'));
  assert.ok(vier.length >= 3, 'Varianten: ' + vier.join(' | '));
});

test('Kennzahlen und Pivot ergeben dieselbe Summe', () => {
  const kz = K.kennzahlen(ds, alle);
  assert.equal(kz.cent, info.summeIst.cent);
  const dims = K.dimensionen(ds);
  for (const [z, s] of [['standort', 'zahlungsart'], ['produktgruppe', 'jahr'], ['monat', 'produktart'], ['variante', null], ['wochentag', 'standortart']]) {
    const p = K.pivot(ds, alle, dims.byId[z], s ? dims.byId[s] : null, 'umsatz');
    assert.equal(Math.round(p.gesamt), kz.cent, z + ' × ' + s);
    assert.equal(Math.round(p.zeilen.reduce((a, r) => a + r.summe, 0)), kz.cent);
  }
  const st = K.pivot(ds, alle, dims.byId.standort, null, 'stueck');
  assert.equal(st.gesamt, kz.qty);
});

test('Filter: Zeitraum, Standortart, Zahlung', () => {
  const von = ds.dayMin, bis = ds.dayMin + 30;
  const idx = K.filter(ds, { von, bis });
  for (const i of idx) assert.ok(ds.day[i] >= von && ds.day[i] <= bis);
  const kdz = ds.sartNames.indexOf('Kundenzentrum'), m = new Uint8Array(ds.sartNames.length); m[kdz] = 1;
  const nurKdz = K.filter(ds, { m: { sart: m } });
  assert.ok(nurKdz.length > 0 && nurKdz.length < alle.length);
  for (const i of nurKdz) assert.equal(ds.stArts[ds.st[i]], 'Kundenzentrum');
  const bar = new Uint8Array(3); bar[0] = 1; const karte = new Uint8Array(3); karte[1] = 1;
  const a = K.kennzahlen(ds, K.filter(ds, { m: { zk: bar } })).cent, b = K.kennzahlen(ds, K.filter(ds, { m: { zk: karte } })).cent;
  assert.equal(a + b + K.kennzahlen(ds, K.filter(ds, { m: { zk: new Uint8Array([0, 0, 1]) } })).cent, K.kennzahlen(ds, alle).cent);
});

test('Zweite Datei, Überschneidung wird gemeldet, Entfernen stellt Ausgangslage her', () => {
  const B2 = K.neuerSammler();
  lade(B2, 'a.csv', bytes);
  const n1 = B2.n;
  lade(B2, 'b.csv', cp1252(K.beispielCSV({ seed: 3, von: '15.03.2026', tage: 40 })));
  const ds2 = K.anwenden(B2, cfg);
  const f = K.pruefen(ds2);
  assert.ok(f.some(x => x.stufe === 'warn' && /überschneid/i.test(x.titel + x.text)), 'Überschneidung nicht gemeldet');
  K.dateiEntfernen(B2, 1);
  assert.equal(B2.n, n1);
  assert.equal(K.kennzahlen(K.anwenden(B2, cfg), K.filter(K.anwenden(B2, cfg), {})).cent, info.summeIst.cent);
});

test('Fehlende Pflichtspalte gibt verständlichen Fehler', () => {
  const E = new K.Einleser(K.neuerSammler(), cfg, 'kaputt.csv'); E.setzeCodierung('utf-8');
  assert.throws(() => { E.feed('Datum;Produkt;Anzahl\r\n01.01.2025;X;1\r\n'); E.ende(); }, /Pflichtspalten/);
});

test('Prüfung liefert Befunde ohne Absturz', () => {
  const f = K.pruefen(ds);
  assert.ok(Array.isArray(f) && f.length > 0);
  assert.ok(f.some(x => x.stufe === 'ok' && /Summenzeile/.test(x.titel)));
});

if (process.env.VERKAUF_CSV) {
  test('Echte Datei: ' + path.basename(process.env.VERKAUF_CSV), () => {
    const Br = K.neuerSammler(), t0 = Date.now();
    const inf = lade(Br, 'echt.csv', new Uint8Array(fs.readFileSync(process.env.VERKAUF_CSV)), 262144);
    const d = K.anwenden(Br, cfg), kz = K.kennzahlen(d, K.filter(d, {}));
    console.log('    ' + inf.zeilen + ' Zeilen, ' + (kz.cent / 100).toFixed(2) + ' €, ' + d.stNames.length + ' Standorte, ' + (Date.now() - t0) + ' ms');
    assert.equal(inf.fehlerAnzahl, 0);
    if (inf.summe) assert.equal(inf.summe.cent, inf.summeIst.cent);
    assert.equal(d.prodUnbekannt.length, 0, 'Produkte ohne Gruppe: ' + d.prodUnbekannt.join(', '));
  });
}
console.log(ok + ' Tests bestanden');

/* ViP Verkaufsdashboard - Kern ohne DOM.
   Einlesen (blockweise, auch für Millionen Zeilen), Zuordnung, Filter,
   Auswertung, Prüfung. Getestet mit: node verkaufsdashboard/test/dashboard-test.mjs */
var DashKern = (function () {
  'use strict';

  var TAG = 86400000;
  var WOCHENTAGE = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
  var WT_KURZ = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  var MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  var MO_KURZ = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

  /* ======================= Zahlen, Datum, Text ======================= */
  function norm(s) { return String(s == null ? '' : s).toUpperCase().replace(/\s+/g, ' ').trim(); }
  function normSpalte(s) {
    return String(s || '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]/g, '');
  }

  // "2,30 €", "-22,60 €", "976.264,26 €", "1234.5" -> Cent (ganze Zahl) oder NaN
  var centCache = new Map();
  function cents(s) {
    if (s == null) return NaN;
    var c = centCache.get(s);
    if (c !== undefined) return c;
    var r = centsRoh(s);
    if (centCache.size < 20000) centCache.set(s, r);
    return r;
  }
  function centsRoh(s0) {
    var s = String(s0).replace(/[\s €]|EUR/gi, '');
    if (s === '' || s === '-') return NaN;
    var neg = false;
    if (s[0] === '-' || s[0] === '−') { neg = true; s = s.slice(1); } else if (s[0] === '+') s = s.slice(1);
    if (s[s.length - 1] === '-') { neg = true; s = s.slice(0, -1); }
    var lc = s.lastIndexOf(','), ld = s.lastIndexOf('.'), dec = -1;
    if (lc >= 0 && ld >= 0) dec = Math.max(lc, ld);
    else if (lc >= 0) dec = lc;
    else if (ld >= 0) dec = (s.length - ld - 1 <= 2 && s.indexOf('.') === ld) ? ld : -1;
    var ip = dec >= 0 ? s.slice(0, dec) : s, fp = dec >= 0 ? s.slice(dec + 1) : '';
    ip = ip.replace(/[.,]/g, '');
    if (!/^\d*$/.test(ip) || !/^\d{0,2}$/.test(fp)) return NaN;
    var v = (+(ip || '0')) * 100 + (fp ? (fp.length === 1 ? +fp * 10 : +fp) : 0);
    return neg ? -v : v;
  }
  function ganzzahl(s) {
    var t = String(s == null ? '' : s).replace(/[\s .]/g, '').replace(',', '.');
    if (t === '' || !/^[+-]?\d+(\.0+)?$/.test(t)) return NaN;
    return Math.round(+t);
  }

  // "01.01.2025", "1.1.25", "2025-01-01" -> Tag seit 1970 (UTC) oder NaN
  var datumCache = new Map();
  function tagVon(s) {
    var c = datumCache.get(s);
    if (c !== undefined) return c;
    var r = tagVonRoh(s);
    if (datumCache.size < 5000) datumCache.set(s, r);
    return r;
  }
  function tagVonRoh(s0) {
    var s = String(s0 == null ? '' : s0).trim(), m, y, mo, d;
    if ((m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})(?:\D.*)?$/))) { d = +m[1]; mo = +m[2]; y = +m[3]; }
    else if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:\D.*)?$/))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) { d = +m[1]; mo = +m[2]; y = +m[3]; }
    else return NaN;
    if (y < 100) y += 2000;
    var t = Date.UTC(y, mo - 1, d);
    var chk = new Date(t);
    if (chk.getUTCFullYear() !== y || chk.getUTCMonth() !== mo - 1 || chk.getUTCDate() !== d) return NaN;
    return Math.round(t / TAG);
  }
  function datumVon(tag) { var t = new Date(tag * TAG); return { y: t.getUTCFullYear(), m: t.getUTCMonth(), d: t.getUTCDate() }; }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function fmtDatum(tag) { var o = datumVon(tag); return p2(o.d) + '.' + p2(o.m + 1) + '.' + o.y; }
  function isoDatum(tag) { var o = datumVon(tag); return o.y + '-' + p2(o.m + 1) + '-' + p2(o.d); }
  function wochentag(tag) { return ((tag + 3) % 7 + 7) % 7; } // 0 = Montag
  function isoWoche(tag) {
    var thu = tag - wochentag(tag) + 3, y = datumVon(thu).y, jan1 = Math.round(Date.UTC(y, 0, 1) / TAG);
    return { jahr: y, woche: Math.floor((thu - jan1) / 7) + 1 };
  }

  /* ======================= CSV: Zeichensatz, Trenner, Parser ======================= */
  // Zeichensatz aus den ersten Bytes: gültiges UTF-8 oder Windows-1252 (Excel/Kassensysteme).
  function waehleCodierung(u8) {
    var bom = (u8[0] === 0xEF && u8[1] === 0xBB && u8[2] === 0xBF) ? 3 : 0;
    var head = u8.subarray(bom);
    // an einer Zeichengrenze kappen, damit ein abgeschnittenes Mehrbyte-Zeichen nicht täuscht
    var end = head.length;
    while (end > 0 && end > head.length - 4 && (head[end - 1] & 0xC0) === 0x80) end--;
    if (end > 0 && head[end - 1] >= 0xC0) end--;
    try { new TextDecoder('utf-8', { fatal: true }).decode(head.subarray(0, end)); return { codierung: 'utf-8', bom: bom }; }
    catch (e) { return { codierung: 'windows-1252', bom: 0 }; }
  }
  function erkenneTrenner(text) {
    var counts = { ';': 0, ',': 0, '\t': 0, '|': 0 }, inQ = false, n = Math.min(text.length, 6000);
    for (var i = 0; i < n; i++) {
      var c = text[i];
      if (c === '"') inQ = !inQ;
      else if (!inQ && c === '\n') break;
      else if (!inQ && counts[c] !== undefined) counts[c]++;
    }
    var best = ';', max = -1;
    for (var k in counts) if (counts[k] > max) { max = counts[k]; best = k; }
    return best;
  }
  // Parser für vollständige Datensätze (Anführungszeichen, "" als Escape, CRLF).
  function parseCSV(text, delim) {
    var rows = [], row = [], n = text.length, i = 0, d = delim.charCodeAt(0);
    while (i < n) {
      var c = text.charCodeAt(i), field, m;
      if (c === 34) {
        var j = i + 1, f = '';
        for (;;) {
          var k = text.indexOf('"', j);
          if (k < 0) { f += text.slice(j); i = n; break; }
          f += text.slice(j, k);
          if (text.charCodeAt(k + 1) === 34) { f += '"'; j = k + 2; continue; }
          i = k + 1; break;
        }
        field = f; m = i;
        while (m < n) { var cc = text.charCodeAt(m); if (cc === d || cc === 10 || cc === 13) break; m++; }
        if (m > i) { field += text.slice(i, m); i = m; }
      } else {
        m = i;
        while (m < n) { var c2 = text.charCodeAt(m); if (c2 === d || c2 === 10 || c2 === 13) break; m++; }
        field = text.slice(i, m); i = m;
      }
      var t = text.charCodeAt(i);
      if (t === d) { row.push(field); i++; if (i >= n) { row.push(''); rows.push(row); row = []; } continue; }
      row.push(field);
      if (t === 13 && text.charCodeAt(i + 1) === 10) i += 2; else i++;
      rows.push(row); row = [];
    }
    if (row.length) rows.push(row);
    return rows.filter(function (r) { return !(r.length === 1 && r[0] === ''); });
  }

  /* ======================= Wachsende Spalten, Wörterbücher ======================= */
  function Grow(Type) { this.T = Type; this.a = new Type(1 << 14); this.n = 0; }
  Grow.prototype.push = function (v) {
    if (this.n === this.a.length) { var b = new this.T(this.a.length * 2); b.set(this.a); this.a = b; }
    this.a[this.n++] = v;
  };
  Grow.prototype.view = function () { return this.a.subarray(0, this.n); };
  function Dict() { this.map = new Map(); this.list = []; }
  Dict.prototype.id = function (s) {
    var i = this.map.get(s);
    if (i === undefined) { i = this.list.length; this.map.set(s, i); this.list.push(s); }
    return i;
  };

  var SPALTEN = ['geraet', 'standort', 'datum', 'produkt', 'produktId', 'einzelpreis', 'preisIdent', 'preisstufe', 'anzahl', 'betrag', 'zahlungsart', 'kartentyp', 'buchung'];
  var PFLICHT = ['standort', 'datum', 'produkt', 'anzahl', 'betrag'];
  var SPALTEN_NAMEN = { geraet: 'Geräte-ID', standort: 'Standort', datum: 'Datum', produkt: 'Produkt', produktId: 'Produkt-ID', einzelpreis: 'Einzelpreis', preisIdent: 'Preis Ident', preisstufe: 'Preisstufe', anzahl: 'Anzahl', betrag: 'Betrag', zahlungsart: 'Zahlungsart', kartentyp: 'Zahlkartentyp', buchung: 'Buchungsdatum' };

  function ordneSpalten(kopf, cfg) {
    var syn = cfg.spalten || {}, map = {}, belegt = {};
    var keys = kopf.map(normSpalte);
    SPALTEN.forEach(function (f) {
      var liste = (syn[f] || []).map(normSpalte);
      for (var i = 0; i < keys.length; i++) {
        if (!belegt[i] && keys[i] && liste.indexOf(keys[i]) >= 0) { map[f] = i; belegt[i] = true; return; }
      }
    });
    var fehlt = PFLICHT.filter(function (f) { return map[f] === undefined; });
    var unbekannt = kopf.filter(function (h, i) { return !belegt[i] && String(h).trim() !== ''; });
    return { map: map, fehlt: fehlt, unbekannt: unbekannt };
  }

  /* ======================= Sammler (mehrere Dateien) ======================= */
  function neuerSammler() {
    return {
      cols: {
        day: new Grow(Int32Array), buch: new Grow(Int32Array), cent: new Grow(Int32Array), einz: new Grow(Int32Array),
        qty: new Grow(Int32Array), file: new Grow(Int16Array), rSt: new Grow(Uint16Array), rVar: new Grow(Uint16Array),
        rStufe: new Grow(Uint16Array), rZahl: new Grow(Uint8Array), rKarte: new Grow(Uint8Array), rGer: new Grow(Uint16Array)
      },
      stD: new Dict(), prodD: new Dict(), varD: new Dict(), stufeD: new Dict(), zahlD: new Dict(), karteD: new Dict(), gerD: new Dict(),
      varProd: [], varId: [], // je Variante: Produktindex, Produkt-ID bzw. Preis-Ident
      dateien: [], n: 0
    };
  }

  // Liest eine Datei blockweise: feed(text) ... ende().
  function Einleser(B, cfg, name) {
    this.B = B; this.cfg = cfg; this.carry = ''; this.kopf = null; this.delim = null; this.sp = null;
    this.zeile = 0; this.maxF = 30;
    this.fileIdx = B.dateien.length;
    this.info = { name: name || 'Datei', zeilen: 0, ignoriert: 0, fehler: [], fehlerAnzahl: 0, summe: null, von: null, bis: null, summeIst: { qty: 0, cent: 0 },
      codierung: '', trenner: '', unbekannteSpalten: [], produktIdVorhanden: false };
    B.dateien.push(this.info);
    this.vonTag = Infinity; this.bisTag = -Infinity;
  }
  Einleser.prototype.setzeCodierung = function (c) { this.info.codierung = c; };
  Einleser.prototype.feed = function (text) {
    text = this.carry + text;
    var q = false, last = -1, n = text.length;
    for (var i = 0; i < n; i++) {
      var c = text.charCodeAt(i);
      if (c === 34) q = !q; else if (c === 10 && !q) last = i;
    }
    if (last < 0) { this.carry = text; return; }
    this.carry = text.slice(last + 1);
    this.block(text.slice(0, last + 1));
  };
  Einleser.prototype.ende = function () {
    if (this.carry.replace(/\s/g, '') !== '') this.block(this.carry + '\n');
    this.carry = '';
    if (!this.kopf) throw new Error('Die Datei ist leer oder enthält keine Kopfzeile.');
    var i = this.info;
    i.von = this.vonTag === Infinity ? null : this.vonTag; i.bis = this.bisTag === -Infinity ? null : this.bisTag;
    return i;
  };
  Einleser.prototype.block = function (text) {
    if (!this.delim) { this.delim = erkenneTrenner(text); this.info.trenner = this.delim; }
    var rows = parseCSV(text, this.delim);
    for (var r = 0; r < rows.length; r++) {
      var rec = rows[r];
      this.zeile++;
      if (!this.kopf) {
        this.kopf = rec.map(function (x) { return String(x).trim(); });
        this.sp = ordneSpalten(this.kopf, this.cfg);
        this.info.unbekannteSpalten = this.sp.unbekannt;
        this.info.produktIdVorhanden = this.sp.map.produktId !== undefined;
        if (this.sp.fehlt.length) {
          throw new Error('Pflichtspalten nicht gefunden: ' + this.sp.fehlt.map(function (f) { return SPALTEN_NAMEN[f]; }).join(', ') +
            '. Gefundene Spalten: ' + this.kopf.filter(Boolean).join(', ') + '. (Zuordnung der Spaltennamen: Einstellungen.)');
        }
        continue;
      }
      this.datensatz(rec);
    }
  };
  Einleser.prototype.fehler = function (grund) {
    this.info.fehlerAnzahl++;
    if (this.info.fehler.length < this.maxF) this.info.fehler.push({ zeile: this.zeile, grund: grund });
  };
  Einleser.prototype.datensatz = function (rec) {
    var m = this.sp.map, B = this.B, C = B.cols, i = this.info;
    function f(k) { var ix = m[k]; return ix === undefined || ix >= rec.length ? '' : rec[ix]; }
    var standort = f('standort').trim(), datum = f('datum').trim(), produkt = f('produkt').trim();
    var anzahlS = f('anzahl'), betragS = f('betrag');
    if (standort === '' && datum === '' && produkt === '') {
      // Summenzeile am Ende der Auswertung: nur Anzahl und Betrag gefüllt
      if (anzahlS.trim() !== '' && betragS.trim() !== '') {
        var sa = ganzzahl(anzahlS), sb = cents(betragS);
        if (!isNaN(sa) && !isNaN(sb)) { i.summe = { qty: sa, cent: sb }; return; }
      }
      i.ignoriert++; return;
    }
    var tag = tagVon(datum); if (isNaN(tag)) { this.fehler('Datum nicht lesbar: "' + datum + '"'); return; }
    var qty = ganzzahl(anzahlS); if (isNaN(qty)) { this.fehler('Anzahl nicht lesbar: "' + anzahlS + '"'); return; }
    var cent = cents(betragS); if (isNaN(cent)) { this.fehler('Betrag nicht lesbar: "' + betragS + '"'); return; }
    var buchS = f('buchung').trim(), buch = buchS === '' ? tag : tagVon(buchS); if (isNaN(buch)) buch = tag;
    var ez = f('einzelpreis').trim(), einz = ez === '' ? NaN : cents(ez);
    var pid = f('produktId').trim() || f('preisIdent').trim();
    var pi = B.prodD.id(produkt), vk = pi + '\u0001' + pid, vi = B.varD.map.get(vk);
    if (vi === undefined) { vi = B.varD.id(vk); B.varProd[vi] = pi; B.varId[vi] = pid; }
    C.day.push(tag); C.buch.push(buch); C.cent.push(cent); C.einz.push(isNaN(einz) ? -2147483648 : einz); C.qty.push(qty);
    C.file.push(this.fileIdx); C.rSt.push(B.stD.id(standort)); C.rVar.push(vi);
    C.rStufe.push(B.stufeD.id(f('preisstufe').trim())); C.rZahl.push(B.zahlD.id(f('zahlungsart').trim()));
    C.rKarte.push(B.karteD.id(f('kartentyp').trim())); C.rGer.push(B.gerD.id(f('geraet').trim()));
    B.n++; i.zeilen++; i.summeIst.qty += qty; i.summeIst.cent += cent;
    if (tag < this.vonTag) this.vonTag = tag; if (tag > this.bisTag) this.bisTag = tag;
  };

  // Datei wieder entfernen: Zeilen dieser Datei fallen heraus, spätere Dateien rücken nach.
  function dateiEntfernen(B, fileIdx) {
    var keep = [], cols = B.cols, file = cols.file.view();
    for (var i = 0; i < B.n; i++) if (file[i] !== fileIdx) keep.push(i);
    var neu = {};
    Object.keys(cols).forEach(function (k) {
      var g = new Grow(cols[k].T), src = cols[k].view();
      for (var j = 0; j < keep.length; j++) g.push(src[keep[j]]);
      neu[k] = g;
    });
    var nf = neu.file.view();
    for (var j = 0; j < nf.length; j++) if (nf[j] > fileIdx) nf[j]--;
    B.cols = neu; B.n = keep.length; B.dateien.splice(fileIdx, 1);
  }

  /* ======================= Zuordnung (Einstellungen anwenden) ======================= */
  function schoen(raw, cfg) {
    var gross = (cfg.grossbuchstaben || []).map(function (x) { return x.toUpperCase(); }), ers = cfg.ersetzungen || {};
    var s = raw.replace(/_/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
    s = s.replace(/(^|[ .\-\/])([a-zäöüß])/g, function (m, a, b) { return a + b.toUpperCase(); });
    return s.split(' ').map(function (w) {
      var u = w.replace(/[^A-Za-zÄÖÜäöüß]/g, '').toUpperCase();
      if (ers[u]) return ers[u];
      if (gross.indexOf(u) >= 0) return w.toUpperCase();
      return w;
    }).join(' ');
  }
  function standortAutoArt(key) { return /^KDZ\b/.test(key) ? 'Kundenzentrum' : 'Verkaufsstelle'; }

  // Leitet aus Rohdaten + Einstellungen alle Auswertungsspalten ab (schnell, ohne neu einzulesen).
  function anwenden(B, cfg) {
    var ds = { B: B, n: B.n, warnungen: [] }, C = B.cols;
    ds.day = C.day.view(); ds.buch = C.buch.view(); ds.cent = C.cent.view(); ds.einz = C.einz.view(); ds.qty = C.qty.view(); ds.file = C.file.view();
    ds.rSt = C.rSt.view(); ds.rVar = C.rVar.view(); ds.rStufe = C.rStufe.view(); ds.rZahl = C.rZahl.view(); ds.rKarte = C.rKarte.view(); ds.rGer = C.rGer.view();

    // Standorte (gleicher Anzeigename = zusammengeführt)
    var sMap = cfg.standorte || {}, stNames = [], stArts = [], stRawKeys = [], byName = {}, rawToSt = new Uint16Array(B.stD.list.length || 1);
    B.stD.list.forEach(function (raw, i) {
      var key = norm(raw), c = sMap[key];
      var name = c && c.name ? c.name : schoen(raw, cfg), art = c && c.art ? c.art : standortAutoArt(key), lk = name.toLowerCase();
      if (byName[lk] === undefined) { byName[lk] = stNames.length; stNames.push(name); stArts.push(art); stRawKeys.push([]); }
      rawToSt[i] = byName[lk]; stRawKeys[byName[lk]].push(raw);
    });
    ds.stNames = stNames; ds.stArts = stArts; ds.stRaw = stRawKeys;
    var artList = (cfg.standortArten || []).slice();
    stArts.forEach(function (a) { if (artList.indexOf(a) < 0) artList.push(a); });
    ds.sartNames = artList; ds.stSart = stArts.map(function (a) { return artList.indexOf(a); });

    // Produktgruppen
    var regeln = [];
    (cfg.produktgruppen || []).forEach(function (r) {
      try { regeln.push({ re: new RegExp(r.muster, 'i'), gruppe: r.gruppe, art: r.art }); } catch (e) { ds.warnungen.push('Ungültiges Muster in den Produktgruppen: ' + r.muster); }
    });
    var artNames = (cfg.arten || []).map(function (a) { return a.id; }), artColors = (cfg.arten || []).map(function (a) { return a.farbe; });
    var rest = cfg.restart || 'Souvenirs & Sonstiges';
    if (artNames.indexOf(rest) < 0) { artNames.push(rest); artColors.push('#7A8A84'); }
    var grpNames = [], grpArt = [], grpIdx = {}, prodGrp = [], prodUnbekannt = [];
    B.prodD.list.forEach(function (p, i) {
      var g = null;
      for (var r = 0; r < regeln.length; r++) if (regeln[r].re.test(p)) { g = regeln[r]; break; }
      var gn = g ? g.gruppe : 'Sonstige', ga = g ? g.art : rest;
      if (!g) prodUnbekannt.push(p);
      if (ga && artNames.indexOf(ga) < 0) { artNames.push(ga); artColors.push('#7A8A84'); }
      if (grpIdx[gn] === undefined) { grpIdx[gn] = grpNames.length; grpNames.push(gn); grpArt.push(artNames.indexOf(ga)); }
      prodGrp[i] = grpIdx[gn];
    });
    ds.grpNames = grpNames; ds.grpArt = grpArt; ds.artNames = artNames; ds.artColors = artColors; ds.prodUnbekannt = prodUnbekannt;
    ds.prodNames = B.prodD.list.slice();
    ds.varProd = B.varProd; ds.varLabel = B.varD.list.map(function (k, i) {
      var id = B.varId[i], p = B.prodD.list[B.varProd[i]]; return id ? p + ' · ' + id : p;
    });
    ds.varId = B.varId;

    // Zahlungsart und Kartentypen
    var zk = B.zahlD.list.map(function (z) { var s = z.toLowerCase(); return /bar/.test(s) ? 0 : /karte|card|ec|giro|visa|master|maestro/.test(s) ? 1 : 2; });
    ds.zahlNames = B.zahlD.list.map(function (z) { return z === '' ? 'ohne Angabe' : z; });
    ds.zkOfRaw = zk; ds.zkNames = ['Bar', 'Karte', 'Sonstige'];
    var kgMap = cfg.kartengruppen || {}, kgNames = [], kgIdx = {}, kRawToKg = [];
    B.karteD.list.forEach(function (k, i) {
      var g = k === '' ? 'ohne Karte' : (kgMap[k] || kgMap[k.toLowerCase()] || kgMap[norm(k)] || k);
      if (kgIdx[g] === undefined) { kgIdx[g] = kgNames.length; kgNames.push(g); }
      kRawToKg[i] = kgIdx[g];
    });
    ds.kartenNames = B.karteD.list.map(function (k) { return k === '' ? 'ohne Karte' : k; });
    ds.kgNames = kgNames;
    ds.stufeNames = B.stufeD.list.map(function (s) { return s === '' ? 'ohne Angabe' : s; });
    ds.gerNames = B.gerD.list;

    // Zeilenweise ableiten
    var n = B.n, st = new Uint16Array(n), grp = new Uint16Array(n), art = new Uint8Array(n), zkRow = new Uint8Array(n), kg = new Uint8Array(n), prod = new Uint16Array(n);
    var vp = B.varProd, pa = prodGrp.map(function (g) { return grpArt[g]; });
    for (var i = 0; i < n; i++) {
      st[i] = rawToSt[ds.rSt[i]];
      var p = vp[ds.rVar[i]]; prod[i] = p; grp[i] = prodGrp[p]; art[i] = pa[p];
      zkRow[i] = zk[ds.rZahl[i]]; kg[i] = kRawToKg[ds.rKarte[i]];
    }
    ds.st = st; ds.grp = grp; ds.art = art; ds.zk = zkRow; ds.kg = kg; ds.prod = prod;
    var mn = Infinity, mx = -Infinity;
    for (var j = 0; j < n; j++) { if (ds.day[j] < mn) mn = ds.day[j]; if (ds.day[j] > mx) mx = ds.day[j]; }
    ds.dayMin = n ? mn : 0; ds.dayMax = n ? mx : 0;
    var bm = -Infinity; for (var j2 = 0; j2 < n; j2++) if (ds.buch[j2] > bm) bm = ds.buch[j2];
    ds.buchMax = n ? bm : 0;
    ds.cfg = cfg;
    return ds;
  }

  /* ======================= Filter und Summen ======================= */
  // f: { von, bis, basis: 'verkauf'|'buchung', m: { st, sart, art, grp, var, zk, kg, file } }  (m.* = Uint8Array-Masken)
  function filter(ds, f) {
    var basis = f.basis === 'buchung' ? ds.buch : ds.day, m = f.m || {}, n = ds.n, out = new Int32Array(n), c = 0;
    var von = f.von == null ? -Infinity : f.von, bis = f.bis == null ? Infinity : f.bis;
    var mst = m.st, msa = m.sart, mart = m.art, mgrp = m.grp, mvar = m.var, mzk = m.zk, mkg = m.kg, mfile = m.file, stSart = ds.stSart;
    for (var i = 0; i < n; i++) {
      var d = basis[i];
      if (d < von || d > bis) continue;
      if (mst && !mst[ds.st[i]]) continue;
      if (msa && !msa[stSart[ds.st[i]]]) continue;
      if (mart && !mart[ds.art[i]]) continue;
      if (mgrp && !mgrp[ds.grp[i]]) continue;
      if (mvar && !mvar[ds.rVar[i]]) continue;
      if (mzk && !mzk[ds.zk[i]]) continue;
      if (mkg && !mkg[ds.kg[i]]) continue;
      if (mfile && !mfile[ds.file[i]]) continue;
      out[c++] = i;
    }
    return out.subarray(0, c);
  }

  // Kennzahlen über eine Zeilenauswahl. "Storno" = negative Anzahl bei Produktart "Fahrausweise" (Regel in cfg.storno).
  function kennzahlen(ds, idx, basisTage) {
    var cent = 0, qty = 0, karte = 0, sPos = 0, sNeg = 0, sNegQty = 0, sNegRows = 0, tage = {}, nT = 0;
    var stArt = (ds.cfg.storno && ds.cfg.storno.art) || 'Fahrausweise', stAi = ds.artNames.indexOf(stArt);
    var basis = basisTage || ds.day;
    for (var k = 0; k < idx.length; k++) {
      var i = idx[k], c = ds.cent[i], q = ds.qty[i];
      cent += c; qty += q;
      if (ds.zk[i] === 1) karte += c;
      var d = basis[i]; if (!tage[d]) { tage[d] = 1; nT++; }
      if (ds.art[i] === stAi) { if (q < 0) { sNeg += c; sNegQty += q; sNegRows++; } else sPos += c; }
    }
    return { cent: cent, qty: qty, positionen: idx.length, karteCent: karte, stornoCent: sNeg, stornoQty: sNegQty, stornoPositionen: sNegRows,
      stornoQuote: sPos > 0 ? -sNeg / sPos : 0, kartenAnteil: cent !== 0 ? karte / cent : 0, verkaufstage: nT };
  }

  /* ======================= Dimensionen und Pivot ======================= */
  // Jede Dimension liefert je Zeile einen dichten Index 0..size-1 und Beschriftungen.
  function dimensionen(ds, basisTage) {
    var y0 = datumVon(ds.dayMin).y, y1 = datumVon(Math.max(ds.dayMax, ds.buchMax || ds.dayMax)).y, ny = Math.max(1, y1 - y0 + 1);
    var day = basisTage || ds.day, jahr = function (i) { return datumVon(day[i]).y - y0; };
    var dtab = {};
    function memo(i) { var d = day[i], o = dtab[d]; if (!o) { var t = datumVon(d); o = dtab[d] = { y: t.y - y0, m: t.m }; } return o; }
    var dims = [
      { id: 'jahr', label: 'Jahr', zeit: true, size: ny, key: function (i) { return memo(i).y; }, name: function (k) { return String(y0 + k); } },
      { id: 'quartal', label: 'Quartal', zeit: true, size: ny * 4, key: function (i) { var o = memo(i); return o.y * 4 + Math.floor(o.m / 3); }, name: function (k) { return 'Q' + (k % 4 + 1) + ' ' + (y0 + Math.floor(k / 4)); } },
      { id: 'monat', label: 'Monat (mit Jahr)', zeit: true, size: ny * 12, key: function (i) { var o = memo(i); return o.y * 12 + o.m; }, name: function (k) { return MO_KURZ[k % 12] + ' ' + (y0 + Math.floor(k / 12)); } },
      { id: 'monatnr', label: 'Monat (Jan–Dez)', zeit: true, size: 12, key: function (i) { return memo(i).m; }, name: function (k) { return MONATE[k]; } },
      { id: 'wochentag', label: 'Wochentag', zeit: true, size: 7, key: function (i) { return wochentag(day[i]); }, name: function (k) { return WOCHENTAGE[k]; } },
      { id: 'tag', label: 'Tag', zeit: true, size: ds.dayMax - ds.dayMin + 1, key: function (i) { return day[i] - ds.dayMin; }, name: function (k) { return fmtDatum(ds.dayMin + k); } },
      { id: 'standort', label: 'Standort', size: ds.stNames.length, key: function (i) { return ds.st[i]; }, name: function (k) { return ds.stNames[k]; } },
      { id: 'standortart', label: 'Standortart', size: ds.sartNames.length, key: function (i) { return ds.stSart[ds.st[i]]; }, name: function (k) { return ds.sartNames[k]; } },
      { id: 'produktart', label: 'Produktart', size: ds.artNames.length, key: function (i) { return ds.art[i]; }, name: function (k) { return ds.artNames[k]; } },
      { id: 'produktgruppe', label: 'Produktgruppe', size: ds.grpNames.length, key: function (i) { return ds.grp[i]; }, name: function (k) { return ds.grpNames[k]; } },
      { id: 'produkt', label: 'Produktbezeichnung', size: ds.prodNames.length, key: function (i) { return ds.prod[i]; }, name: function (k) { return ds.prodNames[k]; } },
      { id: 'variante', label: ds.B.dateien.some(function (d) { return d.produktIdVorhanden; }) ? 'Produkt-ID (Variante)' : 'Preis-Ident (Variante)', size: ds.varLabel.length, key: function (i) { return ds.rVar[i]; }, name: function (k) { return ds.varLabel[k]; } },
      { id: 'preisstufe', label: 'Preisstufe / Tarifbereich', size: ds.stufeNames.length, key: function (i) { return ds.rStufe[i]; }, name: function (k) { return ds.stufeNames[k]; } },
      { id: 'zahlungsart', label: 'Zahlungsart', size: 3, key: function (i) { return ds.zk[i]; }, name: function (k) { return ds.zkNames[k]; } },
      { id: 'kartentyp', label: 'Zahlkartentyp', size: ds.kartenNames.length, key: function (i) { return ds.rKarte[i]; }, name: function (k) { return ds.kartenNames[k]; } },
      { id: 'kartengruppe', label: 'Kartengruppe', size: ds.kgNames.length, key: function (i) { return ds.kg[i]; }, name: function (k) { return ds.kgNames[k]; } },
      { id: 'geraet', label: 'Gerät', size: ds.gerNames.length, key: function (i) { return ds.rGer[i]; }, name: function (k) { return ds.gerNames[k]; } },
      { id: 'datei', label: 'Quelldatei', size: ds.B.dateien.length, key: function (i) { return ds.file[i]; }, name: function (k) { return ds.B.dateien[k] ? ds.B.dateien[k].name : '?'; } }
    ];
    var map = {}; dims.forEach(function (d) { map[d.id] = d; });
    dims.byId = map;
    return dims;
  }
  var MASSE = {
    umsatz: { label: 'Umsatz (€)', einheit: 'eur' },
    stueck: { label: 'Stück', einheit: 'zahl' },
    positionen: { label: 'Positionen (Buchungszeilen)', einheit: 'zahl' },
    schnitt: { label: 'Ø Preis je Stück (€)', einheit: 'eur' },
    storno: { label: 'Storno-Umsatz (€)', einheit: 'eur' }
  };
  // Pivot: Zeilen-Dimension, optionale Spalten-Dimension, Kennzahl. Ergebnis: Matrix + Summen.
  function pivot(ds, idx, zeilenDim, spaltenDim, mass) {
    var nr = zeilenDim.size, nc = spaltenDim ? spaltenDim.size : 1;
    if (nr * nc > 3000000) throw new Error('Zu viele Kombinationen (' + nr + ' × ' + nc + '). Bitte gröbere Gliederung wählen.');
    var A = new Float64Array(nr * nc * 4); // Umsatz, Stück, Positionen, Storno-Umsatz
    var kz = zeilenDim.key, ks = spaltenDim ? spaltenDim.key : null, stAi = ds.artNames.indexOf((ds.cfg.storno && ds.cfg.storno.art) || 'Fahrausweise');
    for (var k = 0; k < idx.length; k++) {
      var i = idx[k], o = (kz(i) * nc + (ks ? ks(i) : 0)) * 4, q = ds.qty[i];
      A[o] += ds.cent[i]; A[o + 1] += q; A[o + 2] += 1; if (q < 0 && ds.art[i] === stAi) A[o + 3] += ds.cent[i];
    }
    function wert(o) {
      return mass === 'umsatz' ? A[o] : mass === 'stueck' ? A[o + 1] : mass === 'positionen' ? A[o + 2] : mass === 'storno' ? A[o + 3] : (A[o + 1] ? A[o] / A[o + 1] : 0);
    }
    var rows = [], cols = [], rowSum = [], colSum = new Array(nc).fill(0), roh = [];
    var rsum = new Float64Array(nr * 4), csum = new Float64Array(nc * 4), tot = new Float64Array(4);
    for (var r = 0; r < nr; r++) for (var c = 0; c < nc; c++) {
      var oo = (r * nc + c) * 4;
      for (var t = 0; t < 4; t++) { rsum[r * 4 + t] += A[oo + t]; csum[c * 4 + t] += A[oo + t]; tot[t] += A[oo + t]; }
    }
    function w2(S, o) { return mass === 'umsatz' ? S[o] : mass === 'stueck' ? S[o + 1] : mass === 'positionen' ? S[o + 2] : mass === 'storno' ? S[o + 3] : (S[o + 1] ? S[o] / S[o + 1] : 0); }
    for (var r2 = 0; r2 < nr; r2++) {
      if (rsum[r2 * 4 + 2] === 0) continue; // Zeilen ohne Daten weglassen
      var vals = [];
      for (var c2 = 0; c2 < nc; c2++) vals.push(wert((r2 * nc + c2) * 4));
      rows.push({ key: r2, label: zeilenDim.name(r2), werte: vals, summe: w2(rsum, r2 * 4), umsatz: rsum[r2 * 4], stueck: rsum[r2 * 4 + 1] });
    }
    for (var c3 = 0; c3 < nc; c3++) if (csum[c3 * 4 + 2] > 0) cols.push({ key: c3, label: spaltenDim ? spaltenDim.name(c3) : '' });
    return { zeilen: rows, spalten: spaltenDim ? cols : null, gesamt: w2(tot, 0), spaltenSummen: spaltenDim ? cols.map(function (cc) { return w2(csum, cc.key * 4); }) : null, mass: mass };
  }

  /* ======================= Prüfungen ======================= */
  function median(a) { if (!a.length) return 0; var s = a.slice().sort(function (x, y) { return x - y; }), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
  function pruefen(ds) {
    var cfg = ds.cfg, th = cfg.schwellen || {}, F = [], B = ds.B, n = ds.n;
    function add(stufe, titel, text, details) { F.push({ stufe: stufe, titel: titel, text: text, details: details || [] }); }

    // 1) Summenzeilen der Dateien
    B.dateien.forEach(function (d) {
      if (d.summe) {
        var dq = d.summeIst.qty - d.summe.qty, dc = d.summeIst.cent - d.summe.cent;
        if (dq === 0 && dc === 0) add('ok', 'Summenzeile stimmt: ' + d.name, 'Anzahl und Betrag aller eingelesenen Zeilen entsprechen der Summenzeile der Datei (' + d.summe.qty + ' Stück, ' + (d.summe.cent / 100).toFixed(2) + ' €).');
        else add('warn', 'Summenzeile weicht ab: ' + d.name, 'Eingelesen: ' + d.summeIst.qty + ' Stück / ' + (d.summeIst.cent / 100).toFixed(2) + ' €, laut Datei: ' + d.summe.qty + ' / ' + (d.summe.cent / 100).toFixed(2) + ' €. Differenz: ' + dq + ' Stück / ' + (dc / 100).toFixed(2) + ' €. Möglicherweise wurden Zeilen übersprungen oder die Datei ist unvollständig.');
      } else add('info', 'Keine Summenzeile: ' + d.name, 'Die Datei enthält keine Summenzeile, ein Abgleich ist nicht möglich.');
      if (d.fehlerAnzahl) add('warn', d.fehlerAnzahl + ' Zeilen nicht lesbar: ' + d.name, 'Diese Zeilen fehlen in der Auswertung.', d.fehler.map(function (e) { return 'Zeile ' + e.zeile + ': ' + e.grund; }));
    });

    // 2) Zeiträume mehrfach abgedeckt?
    var dd = B.dateien.filter(function (d) { return d.von != null; });
    for (var a = 0; a < dd.length; a++) for (var b = a + 1; b < dd.length; b++) {
      var lo = Math.max(dd[a].von, dd[b].von), hi = Math.min(dd[a].bis, dd[b].bis);
      if (lo <= hi) add('warn', 'Zeiträume überschneiden sich', '„' + dd[a].name + '“ und „' + dd[b].name + '“ enthalten beide Daten vom ' + fmtDatum(lo) + ' bis ' + fmtDatum(hi) + '. Dadurch können Umsätze doppelt gezählt werden. Eine der Dateien entfernen oder die Auswertung auf eine Datei beschränken (Filter „Quelldatei“ im Tab „Freie Auswertung“).');
    }

    // 3) Standort-Namensvarianten
    var keys = ds.stNames.map(function (nm, i) { return { i: i, k: nm.toLowerCase().replace(/[^a-z0-9äöüß]/g, ''), raw: ds.stRaw[i].join(' / ') }; }), vs = [];
    for (var x = 0; x < keys.length; x++) for (var y = x + 1; y < keys.length; y++) {
      var p = keys[x].k, q = keys[y].k, mn = Math.min(p.length, q.length);
      if (mn >= 10 && (p.indexOf(q) === 0 || q.indexOf(p) === 0)) vs.push(ds.stNames[x] + '  ↔  ' + ds.stNames[y]);
    }
    if (vs.length) add('info', 'Mögliche Namensvarianten bei Standorten', 'Diese Namen sehen nach demselben Standort aus (abgeschnittene oder anders geschriebene Namen). Wenn es derselbe Standort ist: in den Einstellungen denselben Anzeigenamen vergeben, dann werden sie zusammengefasst.', vs);

    // 4) Platzhalter und leere Preisstufen
    var platz = {}, leer = 0, einzMis = 0, mis = {}, verz = 0, verzMax = 0, thV = th.buchungsverzugTage || 5, mc = 0;
    for (var i = 0; i < n; i++) {
      var s = B.stufeD.list[ds.rStufe[i]];
      if (s === '') leer++; else if (/^\[.*\]$/.test(s)) platz[s] = (platz[s] || 0) + 1;
      var e = ds.einz[i];
      if (e !== -2147483648 && e * ds.qty[i] !== ds.cent[i]) { einzMis++; var pn = ds.prodNames[ds.prod[i]]; mis[pn] = (mis[pn] || 0) + 1; }
      var dv = ds.buch[i] - ds.day[i];
      if (dv > thV || dv < 0) { verz++; if (dv > verzMax) verzMax = dv; }
    }
    Object.keys(platz).forEach(function (k) { add('warn', 'Platzhalter statt Preisstufe: ' + k, platz[k] + ' Zeilen haben im Export keinen echten Wert („' + k + '“). Das deutet auf einen Fehler in der Abfrage hin; diese Zeilen erscheinen in „Tarifbereich“ unter diesem Namen.'); });
    if (leer) add('info', 'Preisstufe ohne Angabe', leer + ' Zeilen haben keine Preisstufe (z. B. Einzahlungen, Souvenirs).');
    if (einzMis) add('warn', 'Betrag ≠ Einzelpreis × Anzahl', einzMis + ' Zeilen weichen ab (z. B. Rabatte, Preisänderungen oder Rundungen).', Object.keys(mis).sort(function (a, b) { return mis[b] - mis[a]; }).slice(0, 8).map(function (k) { return k + ': ' + mis[k] + ' Zeilen'; }));
    else if (n) add('ok', 'Beträge passen', 'Betrag = Einzelpreis × Anzahl in allen Zeilen mit Einzelpreis.');
    if (verz) add('info', 'Buchung weicht stark vom Verkaufstag ab', verz + ' Zeilen wurden mehr als ' + thV + ' Tage nach dem Verkauf oder davor gebucht (max. ' + verzMax + ' Tage).');

    // 5) Nicht zugeordnete Produkte
    if (ds.prodUnbekannt.length) add('info', ds.prodUnbekannt.length + ' Produkte ohne Produktgruppe', 'Sie stehen unter „Sonstige“. Zuordnung in den Einstellungen (Produktgruppen) ergänzen.', ds.prodUnbekannt.slice(0, 25));

    // 6) Tage ohne Verkauf im Zeitraum
    if (n) {
      var has = {}; for (var j = 0; j < n; j++) has[ds.day[j]] = 1;
      var miss = []; for (var d0 = ds.dayMin; d0 <= ds.dayMax; d0++) if (!has[d0]) miss.push(d0);
      if (miss.length) add('info', miss.length + ' Tage ohne jeden Verkauf', 'Im Zeitraum ' + fmtDatum(ds.dayMin) + ' – ' + fmtDatum(ds.dayMax) + ' gibt es Tage ganz ohne Daten (bei vollständigen Daten wäre das ungewöhnlich).', miss.slice(0, 20).map(fmtDatum));
    }

    // 7) Tagesumsatz-Ausreißer (je Wochentag, robust)
    if (n) {
      var tagSum = {}; for (var k = 0; k < n; k++) tagSum[ds.day[k]] = (tagSum[ds.day[k]] || 0) + ds.cent[k];
      var perWt = [[], [], [], [], [], [], []];
      Object.keys(tagSum).forEach(function (d) { perWt[wochentag(+d)].push(tagSum[d]); });
      var stat = perWt.map(function (arr) { var m = median(arr), mad = median(arr.map(function (v) { return Math.abs(v - m); })); return { m: m, mad: mad }; });
      var fak = th.ausreisserFaktor || 5, aus = [];
      Object.keys(tagSum).forEach(function (d) {
        var s = stat[wochentag(+d)], v = tagSum[d];
        if (s.mad > 0 && Math.abs(v - s.m) > fak * 1.4826 * s.mad) aus.push({ d: +d, v: v, m: s.m });
      });
      aus.sort(function (a, b) { return Math.abs(b.v - b.m) - Math.abs(a.v - a.m); });
      if (aus.length) add('info', aus.length + ' auffällige Tagesumsätze', 'Der Gesamtumsatz weicht an diesen Tagen stark vom üblichen Wert des gleichen Wochentags ab (z. B. Feiertage, Ausfall einer Abfrage, Sonderaktionen).', aus.slice(0, 10).map(function (o) { return fmtDatum(o.d) + ' (' + WT_KURZ[wochentag(o.d)] + '): ' + (o.v / 100).toFixed(2) + ' € statt üblich ca. ' + (o.m / 100).toFixed(2) + ' €'; }));
    }

    // 8) Storno-Ausreißer je Standort
    if (n) {
      var stArt = (cfg.storno && cfg.storno.art) || 'Fahrausweise', ai = ds.artNames.indexOf(stArt), pos = new Float64Array(ds.stNames.length), neg = new Float64Array(ds.stNames.length), cnt = new Int32Array(ds.stNames.length);
      for (var r = 0; r < n; r++) if (ds.art[r] === ai) { if (ds.qty[r] < 0) neg[ds.st[r]] += ds.cent[r]; else { pos[ds.st[r]] += ds.cent[r]; cnt[ds.st[r]]++; } }
      var quoten = [], list = [];
      for (var s2 = 0; s2 < pos.length; s2++) if (cnt[s2] >= 50 && pos[s2] > 0) { var qu = -neg[s2] / pos[s2]; quoten.push(qu); list.push({ s: s2, q: qu }); }
      var med = median(quoten), schw = Math.max(th.stornoMinQuote || 0.02, 3 * med);
      var hoch = list.filter(function (o) { return o.q > schw; }).sort(function (a, b) { return b.q - a.q; });
      if (hoch.length) add('info', 'Hohe Stornoquote bei ' + hoch.length + ' Standort(en)', 'Mehr als das Dreifache des Mittelwerts aller Standorte (Median ' + (med * 100).toFixed(1).replace('.', ',') + ' %).', hoch.slice(0, 8).map(function (o) { return ds.stNames[o.s] + ': ' + (o.q * 100).toFixed(1).replace('.', ',') + ' %'; }));
    }
    var order = { warn: 0, info: 1, ok: 2 };
    F.sort(function (a, b) { return order[a.stufe] - order[b.stufe]; });
    return F;
  }

  /* ======================= Beispieldaten (erfunden) ======================= */
  function zufall(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function eur2(c) {
    var neg = c < 0, a = Math.abs(c), i = Math.floor(a / 100), f = a % 100;
    return (neg ? '-' : '') + String(i).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + p2(f) + ' €';
  }
  // Erzeugt eine CSV im Format der Fahrscheinverkauf-Abrechnung (Windows-Stil, Semikolon, Summenzeile).
  function beispielCSV(opt) {
    opt = opt || {};
    var rnd = zufall(opt.seed || 7), von = tagVon(opt.von || '01.01.2026'), tage = opt.tage || 90, mitId = !!opt.produktId;
    var orte = [
      ['KDZ MUSTERSTADT HBF', 3, 1.0, [9101, 9102, 9103], 0.3], ['KDZ BEISPIELPLATZ', 2, 0.8, [9104], 0.25], ['SERVICE AGENTUR NORD', 1, 0.45, [9105], 0.2],
      ['KIOSK AM TESTWEG', 1, 0.3, [9106], 0.06], ['PRESSE SUED', 1, 0.25, [9107], 0.05], ['SUPERMARKT OST', 1, 0.2, [9108], 0.04],
      ['TANKSTELLE WEST', 1, 0.12, [9109], 0.05], ['BAEKEREI MITTE', 1, 0.1, [9110], 0.03]
    ];
    var prod = [
      ['Einzelfahrausweis-Regeltarif', 300, 'B1', 'Potsdam AB', 12], ['Einzelfahrausweis-Regeltarif', 370, 'B3', 'Potsdam ABC', 4], ['Einzelfahrausweis-Ermäßigungstarif', 210, 'B2', 'Potsdam AB', 3],
      ['4-Fahrten-Karte-Regeltarif', 960, 'A4', 'Potsdam AB', 18], ['4-Fahrten-Karte-Regeltarif', 1200, 'A5', 'Potsdam ABC', 4], ['4-Fahrten-Karte-Regeltarif', 1680, 'A6', 'Berlin ABC', 3],
      ['24-Stunden-Karte-Regeltarif', 630, 'T1', 'Potsdam AB', 6], ['24-Stunden-Karte-Kleingruppe', 1550, 'T2', 'Potsdam AB', 1], ['Kurzstrecke-Regeltarif', 210, 'K1', 'Potsdam', 2],
      ['Monatskarte-VBB-Umweltkarte', 5700, 'M1', 'Potsdam AB', 2.5], ['Monatskarte-9-Uhr-Karte', 4800, 'M2', 'Potsdam AB', 1.2], ['Mobilitätsticket-Brandenburg', 2850, 'MB', 'Potsdam AB', 2.4],
      ['ABO-Einzahlung', 4350, '501001', '', 0.8], ['EBE-Einzahlung Kunde', 700, '501002', '', 0.4], ['DB-Produkte', 3700, 'DB1', '', 0.5], ['Guthabenquittung ViP', -2260, 'GHQ', '', 0.5],
      ['Fahrradstadtplan', 300, 'SZ1', '', 0.05]
    ];
    var wtF = [1.0, 1.0, 1.0, 1.05, 1.15, 0.9, 0.45], zeilen = [], sumQ = 0, sumC = 0, wsum = prod.reduce(function (a, p) { return a + p[4]; }, 0);
    for (var t = 0; t < tage; t++) {
      var tag = von + t, wd = wochentag(tag);
      orte.forEach(function (o) {
        if (wd === 6 && o[2] < 0.5 && rnd() < 0.7) return;
        if (wd >= 5 && /^KDZ BEISPIEL/.test(o[0])) return;
        var cnt = Math.round(70 * o[2] * wtF[wd] * (0.8 + rnd() * 0.4));
        for (var k = 0; k < cnt; k++) {
          var r = rnd() * wsum, pi = 0, acc = 0;
          for (; pi < prod.length; pi++) { acc += prod[pi][4]; if (r < acc) break; }
          var p = prod[Math.min(pi, prod.length - 1)];
          var qty = p[1] < 0 ? -1 : (rnd() < 0.03 ? -1 : (rnd() < 0.08 ? 2 : 1));
          var preis = p[1], card = rnd() < o[4] + (p[1] > 4000 ? 0.25 : 0), isCard = card ? 1 : 0, betrag = preis * qty;
          var buch = tag + (isCard && rnd() < 0.5 ? 1 : 0), dev = o[3][Math.floor(rnd() * o[3].length)];
          sumQ += qty; sumC += betrag;
          var row = [String(dev), o[0], fmtDatum(tag), p[0]];
          if (mitId) row.push(p[2] + '-' + (/Berlin/.test(p[3]) ? 'BER' : 'POT'));
          row.push(eur2(preis), p[2], p[3], String(qty), eur2(betrag), isCard ? 'Karte' : 'Bar', isCard ? (rnd() < 0.75 ? 'Girocard' : rnd() < 0.7 ? 'Visacard' : 'Mastercard') : '', fmtDatum(buch), '');
          zeilen.push(row);
        }
      });
    }
    var kopf = ['Geräte-ID (int.)', 'Standort', 'Datum', 'Produkt'];
    if (mitId) kopf.push('Produkt-ID');
    kopf = kopf.concat(['Einzelpreis', 'Preis Ident', 'Preisstufe - Druck', 'Anzahl', 'Betrag', 'Zahlungsart', 'Zahlkartetyp', 'Buchungsdatum', '']);
    function q(v) { return '"' + String(v).replace(/"/g, '""') + '"'; }
    var out = [kopf.map(q).join(';')];
    zeilen.forEach(function (r) { out.push(r.map(q).join(';')); });
    var sum = kopf.map(function () { return ''; }); sum[kopf.indexOf('Anzahl')] = String(sumQ); sum[kopf.indexOf('Betrag')] = eur2(sumC);
    out.push(sum.map(q).join(';'));
    return out.join('\r\n') + '\r\n';
  }

  return {
    cents: cents, ganzzahl: ganzzahl, tagVon: tagVon, datumVon: datumVon, fmtDatum: fmtDatum, isoDatum: isoDatum, wochentag: wochentag, isoWoche: isoWoche, norm: norm,
    waehleCodierung: waehleCodierung, erkenneTrenner: erkenneTrenner, parseCSV: parseCSV, ordneSpalten: ordneSpalten,
    neuerSammler: neuerSammler, Einleser: Einleser, dateiEntfernen: dateiEntfernen, anwenden: anwenden, schoen: schoen,
    filter: filter, kennzahlen: kennzahlen, dimensionen: dimensionen, pivot: pivot, MASSE: MASSE, pruefen: pruefen, beispielCSV: beispielCSV,
    WOCHENTAGE: WOCHENTAGE, WT_KURZ: WT_KURZ, MONATE: MONATE, MO_KURZ: MO_KURZ, SPALTEN_NAMEN: SPALTEN_NAMEN
  };
})();

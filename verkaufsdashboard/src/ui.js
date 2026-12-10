/* ViP Verkaufsdashboard - Oberfläche. Rechenlogik steht in kern.js. */
(function () {
  'use strict';
  var K = DashKern;
  var DEFAULT_CFG = JSON.parse(document.getElementById('dash-config').textContent);
  var LS_KEY = 'vip-verkaufsdashboard-einstellungen';
  var PALETTE = ['#006A4D', '#1467A8', '#F39200', '#C23B3B', '#7A8A84', '#41A62A', '#8E5BA8', '#00A3A3', '#B58900', '#555E7A', '#D96F9C', '#7B5E3B'];
  var FONT = 'Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif';

  var S = { cfg: null, B: null, ds: null, idx: null, kz: null, kzPrev: null, f: { von: null, bis: null, basis: 'verkauf' }, sel: null, varSet: {},
    tab: 'uebersicht', dirty: {}, findings: null, demo: false, exp: {}, sort: {}, offen: {},
    zeit: 'auto', pv: { z: 'standort', s: '', m: 'umsatz', typ: 'balken', top: 20 }, datenQ: '', prodQ: '', set: { tab: 'standorte' } };

  /* ======================= Helfer ======================= */
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var nf0 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 }), nf1 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }), nf2 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function eur(c) { return nf2.format(c / 100) + ' €'; }
  function zahl(n) { return nf0.format(Math.round(n)); }
  function pct(x) { return nf1.format(x * 100) + ' %'; }
  function achse(c) { var e = c / 100, a = Math.abs(e); return a >= 1e6 ? nf1.format(e / 1e6) + ' Mio.' : a >= 1e3 ? nf0.format(Math.round(e / 1e3 * 10) / 10 === Math.round(e / 1e3) ? e / 1e3 : e / 1e3) + ' Tsd.' : nf0.format(e); }
  function massFmt(m, v) { return (m === 'umsatz' || m === 'storno' || m === 'schnitt') ? eur(v) : zahl(v); }
  function massAchse(m, v) { return (m === 'umsatz' || m === 'storno' || m === 'schnitt') ? achse(v) : (Math.abs(v) >= 1000 ? nf1.format(v / 1000).replace(',0', '') + ' Tsd.' : nf0.format(v)); }
  function debounce(fn, ms) { var t; return function () { var a = arguments, th = this; clearTimeout(t); t = setTimeout(function () { fn.apply(th, a); }, ms); }; }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* privat */ } }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) { /* egal */ } }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function lighten(hex, a) { var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; return 'rgb(' + Math.round(r + (255 - r) * a) + ',' + Math.round(g + (255 - g) * a) + ',' + Math.round(b + (255 - b) * a) + ')'; }

  function ladeConfig() {
    var c = clone(DEFAULT_CFG), l = lsGet(LS_KEY);
    if (l) { try { var o = JSON.parse(l); if (o && o.version === DEFAULT_CFG.version) { c = o; S.eigeneConfig = true; } else S.configVerworfen = true; } catch (e) { /* defekt */ } }
    return c;
  }
  S.cfg = ladeConfig();
  function configSichern() { lsSet(LS_KEY, JSON.stringify(S.cfg)); S.eigeneConfig = true; }

  function csvText(kopf, zeilen) {
    function q(v) { v = v == null ? '' : String(v); return /[;"\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
    return '﻿' + [kopf.map(q).join(';')].concat(zeilen.map(function (r) { return r.map(q).join(';'); })).join('\r\n') + '\r\n';
  }
  function csvZahl(v, d) { return (Math.round(v * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d).replace('.', ','); }
  function herunterladen(name, blob) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
  }
  function exportRegistrieren(id, name, kopf, zeilen) { S.exp[id] = { name: name, kopf: kopf, zeilen: zeilen }; }
  function exportCSV(id) {
    var e = S.exp[id]; if (!e) return;
    herunterladen(e.name + '.csv', new Blob([csvText(e.kopf, typeof e.zeilen === 'function' ? e.zeilen() : e.zeilen)], { type: 'text/csv;charset=utf-8' }));
  }
  function exportPNG(svgId) {
    var svg = $(svgId); if (!svg) return;
    var vb = svg.viewBox.baseVal, titel = svg.getAttribute('data-titel') || '', sub = svg.getAttribute('data-sub') || '', sc = 2, kopfH = 46;
    var xml = new XMLSerializer().serializeToString(svg), img = new Image();
    img.onload = function () {
      var c = document.createElement('canvas'); c.width = vb.width * sc; c.height = (vb.height + kopfH) * sc;
      var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.scale(sc, sc);
      g.fillStyle = '#0B1612'; g.font = 'bold 17px ' + FONT; g.fillText(titel, 12, 22);
      g.fillStyle = '#55665F'; g.font = '12.5px ' + FONT; g.fillText(sub, 12, 40);
      g.drawImage(img, 0, kopfH, vb.width, vb.height);
      c.toBlob(function (b) { herunterladen((svg.getAttribute('data-datei') || 'diagramm') + '.png', b); }, 'image/png');
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  }
  function zeitraumText() { return K.fmtDatum(S.f.von) + ' – ' + K.fmtDatum(S.f.bis) + (S.f.basis === 'buchung' ? ' (nach Buchungsdatum)' : '') + ' · ' + zahl(S.idx.length) + ' Positionen'; }

  /* ======================= Diagramme (SVG) ======================= */
  function niceScale(min, max, ticks) {
    if (max === min) { max = min + 1; }
    var span = max - min, raw = span / (ticks || 5), mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag;
    var step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag;
    return { min: Math.floor(min / step) * step, max: Math.ceil(max / step) * step, step: step };
  }
  function svgKopf(id, w, h, o) {
    return '<svg class="chart" id="' + id + '" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '" font-family="' + FONT + '" data-titel="' + esc(o.titel || '') + '" data-sub="' + esc(o.sub || '') + '" data-datei="' + esc(o.datei || 'diagramm') + '" role="img" aria-label="' + esc(o.titel || 'Diagramm') + '"><rect width="' + w + '" height="' + h + '" fill="#fff"/>';
  }
  function legendeSVG(serien, w, y) {
    var x = 12, out = '';
    serien.forEach(function (s) {
      var tw = Math.min(150, 14 + s.name.length * 6.6);
      if (x + tw > w - 8) { x = 12; y += 18; }
      out += '<rect x="' + x + '" y="' + (y - 9) + '" width="10" height="10" fill="' + s.farbe + '"/><text x="' + (x + 14) + '" y="' + y + '" font-size="11.5" fill="#16241F">' + esc(s.name.length > 22 ? s.name.slice(0, 21) + '…' : s.name) + '</text>';
      x += tw + 12;
    });
    return { svg: out, y: y };
  }
  // Säulen (gestapelt oder gruppiert). o: {id, labels, serien:[{name,farbe,werte}], stapel, fmt, tipFmt, h, titel, sub, datei, achseFmt}
  function svgSaeulen(o) {
    var W = 980, n = o.labels.length, serien = o.serien, ns = serien.length, L = 64, R = 12, T = 12;
    var rot = n > 14 || o.labels.some(function (l) { return l.length > 8; });
    var maxLab = rot ? o.labels.reduce(function (m, l) { return Math.max(m, l.length); }, 0) : 0, Bm = rot ? Math.min(90, 14 + maxLab * 5.2) : 26;
    var leg = serien.length > 1 || o.zeigeLegende ? Math.ceil(serien.length / 7) * 18 + 6 : 0, H = (o.h || 300) + leg, ph = (o.h || 300) - T - Bm - 0, pw = W - L - R;
    var pos = [], neg = [], i, j, mx = 0, mn = 0;
    for (i = 0; i < n; i++) {
      var p = 0, q = 0, mp = 0, mq = 0;
      for (j = 0; j < ns; j++) { var v = serien[j].werte[i] || 0; if (v >= 0) { p += v; if (v > mp) mp = v; } else { q += v; if (v < mq) mq = v; } }
      pos.push(o.stapel ? p : mp); neg.push(o.stapel ? q : mq); if (pos[i] > mx) mx = pos[i]; if (neg[i] < mn) mn = neg[i];
    }
    var sc = niceScale(mn, mx || 1, 5), y0 = T, yS = function (v) { return y0 + ph - (v - sc.min) / (sc.max - sc.min) * ph; };
    var out = svgKopf(o.id, W, H, o), v2;
    for (v2 = sc.min; v2 <= sc.max + sc.step / 2; v2 += sc.step) {
      out += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + yS(v2) + '" y2="' + yS(v2) + '" stroke="#E1E9E5"/><text x="' + (L - 6) + '" y="' + (yS(v2) + 4) + '" font-size="11" text-anchor="end" fill="#55665F">' + esc((o.achseFmt || achse)(v2)) + '</text>';
    }
    var slot = pw / Math.max(n, 1), bw = Math.max(1, slot * 0.78), gw = o.stapel ? bw : bw / ns;
    for (i = 0; i < n; i++) {
      var x = L + slot * i + (slot - bw) / 2, up = 0, dn = 0, tip = [];
      for (j = 0; j < ns; j++) {
        var v = serien[j].werte[i] || 0; if (!v) continue;
        var rx, ry, rh;
        if (o.stapel) { rx = x; if (v >= 0) { ry = yS(up + v); rh = yS(up) - ry; up += v; } else { ry = yS(dn); rh = yS(dn + v) - ry; dn += v; } }
        else { rx = x + gw * j; ry = v >= 0 ? yS(v) : yS(0); rh = Math.abs(yS(v) - yS(0)); }
        out += '<rect x="' + rx.toFixed(1) + '" y="' + ry.toFixed(1) + '" width="' + Math.max(0.6, gw - (n > 60 ? 0 : 0.6)).toFixed(1) + '" height="' + Math.max(0.5, rh).toFixed(1) + '" fill="' + serien[j].farbe + '"><title>' + esc(o.labels[i] + ' · ' + serien[j].name + ': ' + (o.tipFmt || o.fmt)(v)) + '</title></rect>';
      }
    }
    out += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + yS(0) + '" y2="' + yS(0) + '" stroke="#55665F"/>';
    var every = Math.ceil(n / (rot ? 40 : 16));
    for (i = 0; i < n; i += every) {
      var lx = L + slot * i + slot / 2, ly = y0 + ph + 14;
      out += rot ? '<text transform="translate(' + (lx + 3) + ',' + ly + ') rotate(-45)" text-anchor="end" font-size="10.5" fill="#55665F">' + esc(o.labels[i]) + '</text>' : '<text x="' + lx + '" y="' + ly + '" text-anchor="middle" font-size="11" fill="#55665F">' + esc(o.labels[i]) + '</text>';
    }
    if (leg) out += legendeSVG(serien, W, (o.h || 300) + 6).svg;
    return out + '</svg>';
  }
  // Horizontale Balken (gestapelt oder gruppiert)
  function svgBalken(o) {
    var W = 980, n = o.labels.length, serien = o.serien, ns = serien.length, ml = Math.min(300, Math.max(90, o.labels.reduce(function (m, l) { return Math.max(m, l.length); }, 0) * 6.4)), L = ml + 10, R = 90, rowH = o.stapel || ns === 1 ? 24 : 12 * ns + 8;
    var leg = ns > 1 ? Math.ceil(ns / 7) * 18 + 8 : 0, T = 6, ph = n * rowH, H = T + ph + 24 + leg, pw = W - L - R, i, j, mx = 0, mn = 0;
    for (i = 0; i < n; i++) { var p = 0, q = 0, mp = 0, mq = 0; for (j = 0; j < ns; j++) { var v = serien[j].werte[i] || 0; if (v >= 0) { p += v; mp = Math.max(mp, v); } else { q += v; mq = Math.min(mq, v); } } mx = Math.max(mx, o.stapel ? p : mp); mn = Math.min(mn, o.stapel ? q : mq); }
    var sc = niceScale(mn, mx || 1, 5), xS = function (v) { return L + (v - sc.min) / (sc.max - sc.min) * pw; }, out = svgKopf(o.id, W, H, o), v2;
    for (v2 = sc.min; v2 <= sc.max + sc.step / 2; v2 += sc.step) out += '<line x1="' + xS(v2) + '" x2="' + xS(v2) + '" y1="' + T + '" y2="' + (T + ph) + '" stroke="#E1E9E5"/><text x="' + xS(v2) + '" y="' + (T + ph + 15) + '" font-size="11" text-anchor="middle" fill="#55665F">' + esc((o.achseFmt || achse)(v2)) + '</text>';
    for (i = 0; i < n; i++) {
      var y = T + i * rowH, up = 0, dn = 0, tot = 0;
      out += '<text x="' + (L - 8) + '" y="' + (y + (o.stapel || ns === 1 ? 16 : 14)) + '" font-size="12.5" text-anchor="end" fill="#16241F">' + esc(o.labels[i].length > 44 ? o.labels[i].slice(0, 43) + '…' : o.labels[i]) + '</text>';
      for (j = 0; j < ns; j++) {
        var val = serien[j].werte[i] || 0; tot += val; if (!val) continue;
        var x1, x2, yy = o.stapel || ns === 1 ? y + 3 : y + 3 + j * 12, hh = o.stapel || ns === 1 ? rowH - 7 : 10;
        if (o.stapel) { if (val >= 0) { x1 = xS(up); x2 = xS(up + val); up += val; } else { x1 = xS(dn + val); x2 = xS(dn); dn += val; } } else { x1 = xS(Math.min(0, val)); x2 = xS(Math.max(0, val)); }
        out += '<rect x="' + x1.toFixed(1) + '" y="' + yy + '" width="' + Math.max(0.6, x2 - x1).toFixed(1) + '" height="' + hh + '" fill="' + serien[j].farbe + '"><title>' + esc(o.labels[i] + ' · ' + serien[j].name + ': ' + o.fmt(val)) + '</title></rect>';
      }
      var tx = o.stapel ? xS(up) : xS(Math.max(0, tot)); if (!o.stapel && ns > 1) tx = xS(Math.max.apply(null, serien.map(function (s) { return s.werte[i] || 0; }).concat([0])));
      out += '<text x="' + (tx + 5) + '" y="' + (y + (o.stapel || ns === 1 ? 16 : 14)) + '" font-size="11.5" fill="#55665F">' + esc(o.fmt(o.stapel ? tot : serien[0].werte[i] || 0)) + '</text>';
    }
    out += '<line x1="' + xS(0) + '" x2="' + xS(0) + '" y1="' + T + '" y2="' + (T + ph) + '" stroke="#55665F"/>';
    if (leg) out += legendeSVG(serien, W, T + ph + 38).svg;
    return out + '</svg>';
  }
  function svgLinien(o) {
    var W = 980, n = o.labels.length, serien = o.serien, ns = serien.length, L = 64, R = 14, T = 12, Bm = 28, leg = Math.ceil(ns / 7) * 18 + 8, hh = o.h || 280, H = hh + leg, ph = hh - T - Bm, pw = W - L - R, i, j, mx = 0, mn = 0;
    serien.forEach(function (s) { s.werte.forEach(function (v) { if (v != null) { mx = Math.max(mx, v); mn = Math.min(mn, v); } }); });
    var sc = niceScale(mn, mx || 1, 5), yS = function (v) { return T + ph - (v - sc.min) / (sc.max - sc.min) * ph; }, xS = function (k) { return n === 1 ? L + pw / 2 : L + pw * k / (n - 1); };
    var out = svgKopf(o.id, W, H, o), v2;
    for (v2 = sc.min; v2 <= sc.max + sc.step / 2; v2 += sc.step) out += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + yS(v2) + '" y2="' + yS(v2) + '" stroke="#E1E9E5"/><text x="' + (L - 6) + '" y="' + (yS(v2) + 4) + '" font-size="11" text-anchor="end" fill="#55665F">' + esc((o.achseFmt || achse)(v2)) + '</text>';
    var every = Math.ceil(n / 14);
    for (i = 0; i < n; i += every) out += '<text x="' + xS(i) + '" y="' + (T + ph + 16) + '" text-anchor="middle" font-size="11" fill="#55665F">' + esc(o.labels[i]) + '</text>';
    serien.forEach(function (s) {
      var pts = [], seg = '';
      for (j = 0; j < n; j++) { var v = s.werte[j]; if (v == null) { if (pts.length) { seg += '<polyline fill="none" stroke="' + s.farbe + '" stroke-width="2.2" points="' + pts.join(' ') + '"/>'; pts = []; } continue; } pts.push(xS(j).toFixed(1) + ',' + yS(v).toFixed(1)); }
      if (pts.length) seg += '<polyline fill="none" stroke="' + s.farbe + '" stroke-width="2.2" points="' + pts.join(' ') + '"/>';
      out += seg;
      for (j = 0; j < n; j++) if (s.werte[j] != null) out += '<rect x="' + (xS(j) - 2.5).toFixed(1) + '" y="' + (yS(s.werte[j]) - 2.5).toFixed(1) + '" width="5" height="5" fill="' + s.farbe + '"><title>' + esc(o.labels[j] + ' · ' + s.name + ': ' + o.fmt(s.werte[j])) + '</title></rect>';
    });
    out += legendeSVG(serien, W, hh + 12).svg;
    return out + '</svg>';
  }
  function svgHeat(o) { // o: {id, spalten:n, zellen:[[wt, spalte, wert, tip]], spaltenLabel:[...], max}
    var cs = 17, L = 34, T = 22, W = Math.max(520, L + o.spalten * (cs + 1) + 14), H = T + 7 * (cs + 1) + 30, out = svgKopf(o.id, W, H, o), i;
    for (i = 0; i < 7; i++) out += '<text x="' + (L - 6) + '" y="' + (T + i * (cs + 1) + 13) + '" font-size="11" text-anchor="end" fill="#55665F">' + K.WT_KURZ[i] + '</text>';
    o.spaltenLabel.forEach(function (lb, c) { if (lb) out += '<text x="' + (L + c * (cs + 1)) + '" y="' + (T - 6) + '" font-size="10.5" fill="#55665F">' + esc(lb) + '</text>'; });
    o.zellen.forEach(function (z) {
      var a = o.max > 0 ? Math.max(0, Math.min(1, z[2] / o.max)) : 0;
      out += '<rect x="' + (L + z[1] * (cs + 1)) + '" y="' + (T + z[0] * (cs + 1)) + '" width="' + cs + '" height="' + cs + '" fill="' + (z[2] === null ? '#F2F5F4' : lighten('#006A4D', 1 - (0.12 + 0.88 * a))) + '"><title>' + esc(z[3]) + '</title></rect>';
    });
    return out + '</svg>';
  }
  function spark(werte, w, h) {
    var mx = Math.max.apply(null, werte.concat([1])), n = werte.length, pts = werte.map(function (v, i) { return (n === 1 ? w / 2 : i * (w - 2) / (n - 1) + 1).toFixed(1) + ',' + (h - 2 - (v / mx) * (h - 4)).toFixed(1); });
    return '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '"><polyline fill="none" stroke="#006A4D" stroke-width="1.6" points="' + pts.join(' ') + '"/></svg>';
  }

  /* ======================= HTML-Bausteine ======================= */
  function kopf(titel, o) {
    o = o || {};
    return '<div class="card-head"><h2>' + esc(titel) + '</h2><div class="tools">' + (o.extra || '') + (o.csv ? '<button class="btn sec sm" type="button" data-csv="' + o.csv + '">CSV</button>' : '') + (o.png ? '<button class="btn sec sm" type="button" data-png="' + o.png + '">PNG</button>' : '') + '</div></div>';
  }
  function balkenListe(items, fmt, farbe) {
    var mx = items.reduce(function (m, i) { return Math.max(m, Math.abs(i.v)); }, 0) || 1;
    return '<div class="bl">' + items.map(function (i) {
      return '<div class="bl-row"><span class="bl-name" title="' + esc(i.name) + '">' + esc(i.name) + '</span><span class="bl-bar"><i style="width:' + (Math.abs(i.v) / mx * 100).toFixed(1) + '%;background:' + (i.farbe || farbe || '') + '"></i></span><span class="bl-val">' + esc(i.text || fmt(i.v)) + '</span></div>';
    }).join('') + '</div>';
  }
  function legendeHtml(namen, farben) { return '<div class="legend">' + namen.map(function (n, i) { return '<span><i style="background:' + farben[i] + '"></i>' + esc(n) + '</span>'; }).join('') + '</div>'; }
  // Sortierbare Tabelle. cols: [{k,label,fmt(row),num,sortV(row)}]
  function tabelle(id, cols, rows, o) {
    o = o || {};
    var st = S.sort[id] || o.sort || { k: cols[0].k, dir: -1 };
    var col = cols.filter(function (c) { return c.k === st.k; })[0] || cols[0], sv = col.sortV || function (r) { return r[col.k]; };
    rows = rows.slice().sort(function (a, b) { var x = sv(a), y = sv(b); return (typeof x === 'string' ? x.localeCompare(y, 'de') : x - y) * st.dir; });
    var h = '<div class="tablewrap"><table class="t" data-tid="' + id + '"><thead><tr>' + cols.map(function (c) { return '<th class="' + (c.num ? 'num' : '') + '" data-sort="' + c.k + '">' + esc(c.label) + (c.k === st.k ? '<span class="ar">' + (st.dir < 0 ? '▼' : '▲') + '</span>' : '') + '</th>'; }).join('') + '</tr></thead><tbody>';
    rows.forEach(function (r, i) {
      h += '<tr' + (o.click ? ' class="click" data-row="' + i + '" data-rk="' + esc(o.rowKey ? o.rowKey(r) : i) + '"' : '') + '>' + cols.map(function (c) { return '<td class="' + (c.num ? 'num' : '') + '">' + c.fmt(r) + '</td>'; }).join('') + '</tr>';
      if (o.detail && S.offen[o.detailKey(r)]) h += '<tr class="detailrow"><td colspan="' + cols.length + '">' + o.detail(r) + '</td></tr>';
    });
    if (o.summe) h += '<tr class="sum">' + cols.map(function (c) { return '<td class="' + (c.num ? 'num' : '') + '">' + (o.summe[c.k] == null ? '' : o.summe[c.k]) + '</td>'; }).join('') + '</tr>';
    return h + '</tbody></table></div>';
  }
  function bar(v, mx, farbe) { return '<span class="inl" style="width:' + Math.max(1, Math.round(Math.abs(v) / (mx || 1) * 90)) + 'px;background:' + (farbe || '') + '"></span>'; }

  /* ======================= Laden ======================= */
  function ladeStatus(html) { $('ladestatus').innerHTML = html; }
  function dateienLaden(liste) {
    var files = Array.prototype.slice.call(liste).filter(function (f) { return /\.(csv|txt)$/i.test(f.name) || f.type === 'text/csv' || f.type === 'text/plain' || !f.type; });
    if (!files.length) { ladeStatus('<div class="note bad">Keine CSV-Datei erkannt.</div>'); return Promise.resolve(); }
    S.demo = false;
    var gesamt = files.reduce(function (s, f) { return s + f.size; }, 0), gelesen = 0, meldungen = [], t0 = Date.now();
    if (!S.B) S.B = K.neuerSammler();
    var weiter = Promise.resolve();
    files.forEach(function (file) {
      weiter = weiter.then(function () {
        var idx0 = S.B.dateien.length;
        function fortschritt(b) { gelesen += b; var p = Math.min(100, gelesen / gesamt * 100); ladeStatus('<div class="note info">Lese „' + esc(file.name) + '“ … ' + zahl(S.B.n) + ' Zeilen</div><div class="progress"><i style="width:' + p.toFixed(1) + '%"></i></div>'); }
        return dateiLesen(file, fortschritt).then(function (info) {
          meldungen.push({ ok: true, name: file.name, info: info });
        }, function (err) {
          if (S.B.dateien.length > idx0) K.dateiEntfernen(S.B, idx0);
          meldungen.push({ ok: false, name: file.name, text: err && err.message ? err.message : String(err) });
        });
      });
    });
    return weiter.then(function () {
      var ok = meldungen.filter(function (m) { return m.ok; }).length;
      ladeStatus(meldungen.map(function (m) {
        return m.ok ? '<div class="note ok">„' + esc(m.name) + '“: ' + zahl(m.info.zeilen) + ' Zeilen gelesen (' + esc(m.info.codierung) + ', Trenner „' + esc(m.info.trenner === '\t' ? 'Tab' : m.info.trenner) + '“) in ' + ((Date.now() - t0) / 1000).toFixed(1).replace('.', ',') + ' s.</div>' : '<div class="note bad"><b>„' + esc(m.name) + '“ konnte nicht gelesen werden.</b><br>' + esc(m.text) + '</div>';
      }).join(''));
      if (ok) starteAuswertung();
    });
  }
  function dateiLesen(file, onBytes) {
    var B = S.B, E = new K.Einleser(B, S.cfg, file.name), dec = null, pending = new Uint8Array(0), erste = true;
    function concat(a, b) { var c = new Uint8Array(a.length + b.length); c.set(a); c.set(b, a.length); return c; }
    function verarbeite(u8, letzte) {
      if (erste) {
        pending = concat(pending, u8);
        if (pending.length < 65536 && !letzte) return;
        var c = K.waehleCodierung(pending.subarray(0, 65536)); E.setzeCodierung(c.codierung); dec = new TextDecoder(c.codierung);
        u8 = pending.subarray(c.bom); pending = null; erste = false;
      }
      E.feed(dec.decode(u8, { stream: !letzte }));
    }
    if (!file.stream) return file.arrayBuffer().then(function (buf) { var u8 = new Uint8Array(buf); onBytes(u8.length); verarbeite(u8, true); return E.ende(); });
    var reader = file.stream().getReader();
    function pump() {
      return reader.read().then(function (r) {
        if (r.done) { verarbeite(new Uint8Array(0), true); return E.ende(); }
        onBytes(r.value.length); verarbeite(r.value, false);
        return new Promise(function (res) { setTimeout(res, 0); }).then(pump);
      });
    }
    return pump();
  }
  function demoLaden() {
    S.B = K.neuerSammler(); S.cfg = S.cfg || ladeConfig();
    var E = new K.Einleser(S.B, S.cfg, 'Beispieldaten-Q1-2026 (erfunden).csv'); E.setzeCodierung('Beispiel');
    E.feed(K.beispielCSV({ produktId: true })); E.ende(); S.demo = true; starteAuswertung();
  }

  /* ======================= Auswertung starten ======================= */
  function starteAuswertung() {
    S.ds = K.anwenden(S.B, S.cfg);
    var ds = S.ds;
    S.f.von = ds.dayMin; S.f.bis = ds.dayMax; S.f.basis = 'verkauf';
    S.sel = { st: ones(ds.stNames.length), sart: ones(ds.sartNames.length), art: ones(ds.artNames.length), grp: ones(ds.grpNames.length), zk: ones(3), kg: ones(ds.kgNames.length), file: ones(S.B.dateien.length) }; S.varSet = {};
    S.findings = null;
    $('start').classList.add('hidden'); $('app').classList.remove('hidden'); $('btn-add').classList.remove('hidden');
    $('demo-banner').classList.toggle('hidden', !S.demo);
    baueTabs(); baueFilter(); zeigeDateien(); aktualisieren();
  }
  function ones(n) { var a = new Uint8Array(n); a.fill(1); return a; }
  function allesAn(a) { for (var i = 0; i < a.length; i++) if (!a[i]) return false; return true; }
  function filterObjekt(von, bis) {
    var m = {}, s = S.sel;
    ['st', 'sart', 'art', 'grp', 'zk', 'kg', 'file'].forEach(function (k) { if (!allesAn(s[k])) m[k] = s[k]; });
    var vs = Object.keys(S.varSet);
    if (vs.length) { var mv = new Uint8Array(S.ds.varLabel.length); vs.forEach(function (v) { mv[+v] = 1; }); m.var = mv; }
    return { von: von, bis: bis, basis: S.f.basis, m: m };
  }
  var aktualisieren = function () {
    var ds = S.ds, f = filterObjekt(S.f.von, S.f.bis);
    S.idx = K.filter(ds, f);
    S.kz = K.kennzahlen(ds, S.idx, S.f.basis === 'buchung' ? ds.buch : ds.day);
    var len = S.f.bis - S.f.von + 1, pv = S.f.von - len;
    S.kzPrev = null;
    if (pv >= ds.dayMin) { var ip = K.filter(ds, filterObjekt(pv, S.f.von - 1)); S.kzPrev = K.kennzahlen(ds, ip, S.f.basis === 'buchung' ? ds.buch : ds.day); S.prevText = K.fmtDatum(pv) + ' – ' + K.fmtDatum(S.f.von - 1); }
    S.dirty = {}; TABS.forEach(function (t) { S.dirty[t.id] = true; });
    renderKpis(); renderTab(S.tab); updFilterLabels();
  };
  var aktualisierenSpaeter = debounce(function () { aktualisieren(); }, 60);

  /* ======================= Dateien, Filter ======================= */
  function zeigeDateien() {
    var B = S.B, fund = S.findings || (S.findings = K.pruefen(S.ds)), warn = fund.filter(function (x) { return x.stufe === 'warn'; }).length;
    $('dateien').innerHTML = B.dateien.map(function (d, i) {
      return '<span class="chip"><b>' + esc(d.name) + '</b><span class="muted">' + (d.von != null ? K.fmtDatum(d.von) + ' – ' + K.fmtDatum(d.bis) + ' · ' : '') + zahl(d.zeilen) + ' Zeilen</span><button type="button" data-datei-weg="' + i + '" title="Datei entfernen" aria-label="Datei ' + esc(d.name) + ' entfernen">×</button></span>';
    }).join('') + '<button type="button" class="pillnote ' + (warn ? 'warn' : 'ok') + '" data-gehe="pruefung">' + (warn ? 'Prüfung: ' + warn + ' Warnung' + (warn > 1 ? 'en' : '') : 'Prüfung: keine Warnungen') + '</button>' +
      (S.cfg && S.configVerworfen ? '<span class="pillnote warn">Gespeicherte Einstellungen stammten von einer älteren Programmversion und wurden zurückgesetzt.</span>' : '');
  }
  function baueFilter() {
    var ds = S.ds, B = S.B;
    var stByArt = ds.sartNames.map(function (a, ai) { return ds.stNames.map(function (n, i) { return i; }).filter(function (i) { return ds.stSart[i] === ai; }).sort(function (x, y) { return ds.stNames[x].localeCompare(ds.stNames[y], 'de'); }); });
    function chips(key, namen, farben, auch) { return '<div class="checks">' + namen.map(function (n, i) { if (auch && !auch(i)) return ''; return '<label><input type="checkbox" data-fk="' + key + '" value="' + i + '" checked>' + (farben ? '<i style="background:' + farben[i] + '"></i>' : '') + esc(n) + '</label>'; }).join('') + '</div>'; }
    var quick = '<option value="">Schnellwahl …</option><option value="' + ds.dayMin + ':' + ds.dayMax + '">Gesamter Zeitraum</option>', y0 = K.datumVon(ds.dayMin).y, y1 = K.datumVon(ds.dayMax).y, y, q, m;
    function tagVon(y, mo) { return Math.round(Date.UTC(y, mo, 1) / 86400000); }
    var js = '', qs = '', ms = '';
    for (y = y0; y <= y1; y++) {
      js += '<option value="' + tagVon(y, 0) + ':' + (tagVon(y + 1, 0) - 1) + '">Jahr ' + y + '</option>';
      for (q = 0; q < 4; q++) { var a = tagVon(y, q * 3), b = tagVon(y, q * 3 + 3) - 1; if (b >= ds.dayMin && a <= ds.dayMax) qs += '<option value="' + a + ':' + b + '">Q' + (q + 1) + ' ' + y + '</option>'; }
      for (m = 0; m < 12; m++) { var a2 = tagVon(y, m), b2 = tagVon(y, m + 1) - 1; if (b2 >= ds.dayMin && a2 <= ds.dayMax) ms += '<option value="' + a2 + ':' + b2 + '">' + K.MONATE[m] + ' ' + y + '</option>'; }
    }
    quick += '<optgroup label="Jahre">' + js + '</optgroup><optgroup label="Quartale">' + qs + '</optgroup><optgroup label="Monate">' + ms + '</optgroup>';
    var stListe = stByArt.map(function (ids, ai) {
      if (!ids.length) return '';
      return '<div class="gh"><span>' + esc(ds.sartNames[ai]) + '</span><span><a href="#" data-st-art="' + ai + ':1">alle</a> · <a href="#" data-st-art="' + ai + ':0">keine</a></span></div>' + ids.map(function (i) { return '<label class="row"><input type="checkbox" data-fk="st" value="' + i + '" checked>' + esc(ds.stNames[i]) + '</label>'; }).join('');
    }).join('');
    var grpListe = ds.grpNames.map(function (n, i) { return { n: n, i: i }; }).sort(function (a, b) { return ds.artNames[ds.grpArt[a.i]].localeCompare(ds.artNames[ds.grpArt[b.i]], 'de') || a.n.localeCompare(b.n, 'de'); });
    var gl = '', last = -1;
    grpListe.forEach(function (g) { if (ds.grpArt[g.i] !== last) { last = ds.grpArt[g.i]; gl += '<div class="gh"><span>' + esc(ds.artNames[last]) + '</span></div>'; } gl += '<label class="row"><input type="checkbox" data-fk="grp" value="' + g.i + '" checked>' + esc(g.n) + '</label>'; });
    $('filterbar').innerHTML =
      '<div class="fgroup"><label for="f-von">Zeitraum</label><div class="fbar-in"><input type="date" id="f-von"><span>bis</span><input type="date" id="f-bis"><select id="f-quick" aria-label="Schnellwahl Zeitraum">' + quick + '</select></div></div>' +
      '<div class="fgroup"><span class="fl">Auswertung nach</span><div class="tog" id="f-basis"><button type="button" data-b="verkauf" aria-pressed="true">Verkaufsdatum</button><button type="button" data-b="buchung" aria-pressed="false">Buchungsdatum</button></div></div>' +
      '<div class="fgroup"><span class="fl">Standort</span><details class="pop"><summary id="lbl-st">Alle</summary><div class="popbody">' + stListe + '</div></details></div>' +
      '<div class="fgroup"><span class="fl">Standortart</span>' + chips('sart', ds.sartNames, null, function (i) { return stByArt[i].length > 0; }) + '</div>' +
      '<div class="fgroup"><span class="fl">Produktart</span>' + chips('art', ds.artNames, ds.artColors) + '</div>' +
      '<div class="fgroup"><span class="fl">Produkte</span><details class="pop"><summary id="lbl-prod">Alle</summary><div class="popbody"><div class="gh"><span>Produktgruppen</span><span><a href="#" data-grp-all="1">alle</a> · <a href="#" data-grp-all="0">keine</a></span></div>' + gl +
        '<div class="gh"><span>Einzelne Produkte / IDs</span><span><a href="#" data-var-leer="1">Auswahl löschen</a></span></div><input type="search" id="var-q" placeholder="Bezeichnung oder ID suchen …"><div id="var-liste"></div></div></details></div>' +
      '<div class="fgroup"><span class="fl">Zahlung</span><div class="checks">' + ['Bar', 'Karte', 'Sonstige'].map(function (n, i) { return '<label><input type="checkbox" data-fk="zk" value="' + i + '" checked>' + n + '</label>'; }).join('') + '</div></div>' +
      (ds.kgNames.length > 1 ? '<div class="fgroup"><span class="fl">Kartentyp</span>' + chips('kg', ds.kgNames) + '</div>' : '') +
      (B.dateien.length > 1 ? '<div class="fgroup"><span class="fl">Quelldatei</span>' + chips('file', B.dateien.map(function (d) { return d.name; })) + '</div>' : '') +
      '<div class="fgroup"><span class="fl">&nbsp;</span><button type="button" class="btn sec sm" id="f-reset">Zurücksetzen</button></div>';
    syncFilterUI(); varListe();
  }
  function syncFilterUI() {
    $('f-von').value = K.isoDatum(S.f.von); $('f-bis').value = K.isoDatum(S.f.bis); $('f-von').min = $('f-bis').min = K.isoDatum(S.ds.dayMin); $('f-von').max = $('f-bis').max = K.isoDatum(Math.max(S.ds.dayMax, S.ds.buchMax));
    document.querySelectorAll('#f-basis button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.b === S.f.basis)); });
    document.querySelectorAll('#filterbar [data-fk]').forEach(function (cb) {
      var k = cb.dataset.fk, v = +cb.value; cb.checked = k === 'var' ? !!S.varSet[v] : !!S.sel[k][v];
    });
  }
  function updFilterLabels() {
    var ds = S.ds, s = S.sel, ns = 0; for (var i = 0; i < s.st.length; i++) ns += s.st[i];
    $('lbl-st').textContent = ns === s.st.length ? 'Alle Standorte (' + ns + ')' : ns + ' von ' + s.st.length + ' Standorten';
    var ng = 0; for (var j = 0; j < s.grp.length; j++) ng += s.grp[j];
    var nv = Object.keys(S.varSet).length;
    $('lbl-prod').textContent = (ng === s.grp.length && !nv) ? 'Alle Produkte' : (nv ? nv + ' einzelne Produkte' + (ng < s.grp.length ? ' (+ Gruppenfilter)' : '') : ng + ' von ' + s.grp.length + ' Gruppen');
  }
  function varListe() {
    var q = ($('var-q').value || '').toLowerCase().trim(), ds = S.ds, out = '', n = 0;
    var gewaehlt = Object.keys(S.varSet).map(Number);
    var kand = gewaehlt.slice();
    if (q) for (var i = 0; i < ds.varLabel.length && kand.length < 60; i++) if (kand.indexOf(i) < 0 && ds.varLabel[i].toLowerCase().indexOf(q) >= 0) kand.push(i);
    kand.forEach(function (i) { n++; out += '<label class="row"><input type="checkbox" data-fk="var" value="' + i + '"' + (S.varSet[i] ? ' checked' : '') + '>' + esc(ds.varLabel[i]) + '</label>'; });
    $('var-liste').innerHTML = out || '<p class="muted" style="font-size:13.5px">' + (q ? 'Nichts gefunden.' : 'Tippen, um einzelne Produkte oder Produkt-IDs zu wählen. Ohne Auswahl werden alle Produkte der gewählten Gruppen ausgewertet.') + '</p>';
  }

  /* ======================= Kennzahlen ======================= */
  function delta(cur, prev, umgekehrt) {
    if (prev == null || prev === 0) return '';
    var d = (cur - prev) / Math.abs(prev), up = d > 0;
    return '<div class="d ' + (Math.abs(d) < 0.0005 ? '' : (up !== !!umgekehrt) ? 'up' : 'down') + '">' + (up ? '▲ ' : d < 0 ? '▼ ' : '') + nf1.format(Math.abs(d) * 100) + ' % ggü. Vorzeitraum</div>';
  }
  function renderKpis() {
    var kz = S.kz, p = S.kzPrev, tage = S.f.bis - S.f.von + 1;
    var stAktiv = {}; for (var i = 0; i < S.idx.length; i++) stAktiv[S.ds.st[S.idx[i]]] = 1;
    var sPrev = p ? p.cent / tage : null;
    $('kpis').innerHTML = [
      ['Umsatz', eur(kz.cent), p ? delta(kz.cent, p.cent) : ''],
      ['Stück', zahl(kz.qty), p ? delta(kz.qty, p.qty) : ''],
      ['Ø Umsatz je Kalendertag', eur(kz.cent / tage), p ? delta(kz.cent / tage, sPrev) : '<div class="d">' + zahl(tage) + ' Tage im Zeitraum</div>'],
      ['Kartenanteil am Umsatz', pct(kz.kartenAnteil), p ? '<div class="d">Vorzeitraum: ' + pct(p.kartenAnteil) + '</div>' : ''],
      ['Storno (Fahrausweise)', eur(kz.stornoCent), '<div class="d">' + pct(kz.stornoQuote) + ' vom Umsatz · ' + zahl(-kz.stornoQty) + ' Stück</div>'],
      ['Aktive Standorte', zahl(Object.keys(stAktiv).length), '<div class="d">' + zahl(kz.verkaufstage) + ' Verkaufstage</div>']
    ].map(function (k) { return '<div class="kpi"><div class="l">' + esc(k[0]) + '</div><div class="v">' + esc(k[1]) + '</div>' + (k[2] || '<div class="d">&nbsp;</div>') + '</div>'; }).join('') +
      (p ? '' : '');
    $('kpis').title = S.kzPrev ? 'Vorzeitraum: ' + S.prevText : '';
  }

  /* ======================= Tabs ======================= */
  var TABS = [
    { id: 'uebersicht', label: 'Übersicht', render: rUebersicht },
    { id: 'pivot', label: 'Freie Auswertung', render: rPivot },
    { id: 'standorte', label: 'Standorte', render: rStandorte },
    { id: 'produkte', label: 'Produkte', render: rProdukte },
    { id: 'zahlung', label: 'Zahlung', render: rZahlung },
    { id: 'zeit', label: 'Zeit & Jahre', render: rZeit },
    { id: 'pruefung', label: 'Prüfung', render: rPruefung },
    { id: 'daten', label: 'Daten', render: rDaten }
  ];
  function baueTabs() {
    $('tabs').innerHTML = TABS.map(function (t) { return '<button type="button" role="tab" id="tab-' + t.id + '" data-tab="' + t.id + '" aria-selected="' + (t.id === S.tab) + '">' + esc(t.label) + '</button>'; }).join('');
    $('panels').innerHTML = TABS.map(function (t) { return '<section class="panel' + (t.id === S.tab ? ' on' : '') + '" id="p-' + t.id + '" role="tabpanel" aria-labelledby="tab-' + t.id + '"></section>'; }).join('');
  }
  function renderTab(id) {
    S.tab = id;
    document.querySelectorAll('#tabs button').forEach(function (b) { b.setAttribute('aria-selected', String(b.dataset.tab === id)); });
    document.querySelectorAll('.panel').forEach(function (p) { p.classList.toggle('on', p.id === 'p-' + id); });
    if (S.dirty[id]) { var t = TABS.filter(function (x) { return x.id === id; })[0]; try { $('p-' + id).innerHTML = t.render(); } catch (e) { $('p-' + id).innerHTML = '<div class="note bad">' + esc(e.message) + '</div>'; } S.dirty[id] = false; }
  }

  /* ----- Übersicht ----- */
  function zeitBuckets(unit) {
    var ds = S.ds, von = S.f.von, bis = S.f.bis, basis = S.f.basis === 'buchung' ? ds.buch : ds.day, i;
    function startOf(d) { if (unit === 'tag') return d; if (unit === 'woche') return d - K.wochentag(d); var o = K.datumVon(d); return Math.round(Date.UTC(o.y, o.m, 1) / 86400000); }
    var starts = [], b2i = {}, d2b = new Int32Array(bis - von + 1), cur = startOf(von);
    while (cur <= bis) { b2i[cur] = starts.length; starts.push(cur); if (unit === 'tag') cur += 1; else if (unit === 'woche') cur += 7; else { var o = K.datumVon(cur); cur = Math.round(Date.UTC(o.y, o.m + 1, 1) / 86400000); } }
    for (var d = von; d <= bis; d++) d2b[d - von] = b2i[startOf(d)];
    var na = ds.artNames.length, werte = []; for (i = 0; i < na; i++) werte.push(new Float64Array(starts.length));
    for (var k = 0; k < S.idx.length; k++) { var r = S.idx[k]; werte[ds.art[r]][d2b[basis[r] - von]] += ds.cent[r]; }
    var mehrJahre = K.datumVon(von).y !== K.datumVon(bis).y;
    var labels = starts.map(function (s) {
      var o = K.datumVon(s);
      return unit === 'tag' ? (o.d < 10 ? '0' : '') + o.d + '.' + (o.m < 9 ? '0' : '') + (o.m + 1) + '.' : unit === 'woche' ? 'KW ' + K.isoWoche(s).woche + (mehrJahre ? '/' + String(K.isoWoche(s).jahr).slice(2) : '') : K.MO_KURZ[o.m] + ' ' + String(o.y).slice(2);
    });
    return { labels: labels, starts: starts, werte: werte };
  }
  function rUebersicht() {
    var ds = S.ds, span = S.f.bis - S.f.von + 1, unit = S.zeit === 'auto' ? (span <= 120 ? 'tag' : span <= 800 ? 'woche' : 'monat') : S.zeit;
    var zb = zeitBuckets(unit), serien = ds.artNames.map(function (n, i) { return { name: n, farbe: ds.artColors[i], werte: Array.prototype.slice.call(zb.werte[i]) }; }).filter(function (s) { return s.werte.some(function (v) { return v !== 0; }); });
    var tog = '<div class="tog" id="zeit-tog">' + [['tag', 'Tag'], ['woche', 'Woche'], ['monat', 'Monat']].map(function (u) { return '<button type="button" data-zeit="' + u[0] + '" aria-pressed="' + (u[0] === unit) + '">' + u[1] + '</button>'; }).join('') + '</div>';
    var titel = 'Umsatz je ' + { tag: 'Tag', woche: 'Woche', monat: 'Monat' }[unit] + ' nach Produktart';
    exportRegistrieren('ue-zeit', 'umsatz-' + unit, [unit === 'tag' ? 'Tag' : unit === 'woche' ? 'Woche (Montag)' : 'Monat'].concat(serien.map(function (s) { return s.name + ' (€)'; })).concat(['Summe (€)']),
      zb.starts.map(function (s, i) { var sum = 0; return [unit === 'monat' ? K.isoDatum(s).slice(0, 7) : K.fmtDatum(s)].concat(serien.map(function (x) { sum += x.werte[i]; return csvZahl(x.werte[i] / 100, 2); })).concat([csvZahl(sum / 100, 2)]); }));
    var h = '<div class="card">' + kopf(titel, { extra: tog, csv: 'ue-zeit', png: 'svg-ue-zeit' }) + svgSaeulen({ id: 'svg-ue-zeit', labels: zb.labels, serien: serien, stapel: true, fmt: eur, titel: titel, sub: zeitraumText(), datei: 'umsatz-' + unit, h: 300, zeigeLegende: true }) + '</div>';
    // Produktart-Anteile
    var perArt = new Float64Array(ds.artNames.length), perSt = new Float64Array(ds.stNames.length), perGrp = new Float64Array(ds.grpNames.length), i;
    for (i = 0; i < S.idx.length; i++) { var r = S.idx[i]; perArt[ds.art[r]] += ds.cent[r]; perSt[ds.st[r]] += ds.cent[r]; perGrp[ds.grp[r]] += ds.cent[r]; }
    var tot = S.kz.cent, posTot = 0; perArt.forEach(function (v) { if (v > 0) posTot += v; });
    var artItems = ds.artNames.map(function (n, i) { return { name: n, v: perArt[i], farbe: ds.artColors[i], text: eur(perArt[i]) + ' · ' + pct(tot ? perArt[i] / tot : 0) }; }).filter(function (x) { return x.v !== 0; }).sort(function (a, b) { return b.v - a.v; });
    function top(arr, namen, n) { return Array.prototype.map.call(arr, function (v, i) { return { name: namen[i], v: v, i: i }; }).filter(function (x) { return x.v > 0; }).sort(function (a, b) { return b.v - a.v; }).slice(0, n); }
    var stTop = top(perSt, ds.stNames, 10), gTop = top(perGrp, ds.grpNames, 10);
    exportRegistrieren('ue-st', 'top-standorte', ['Standort', 'Umsatz (€)'], stTop.map(function (x) { return [x.name, csvZahl(x.v / 100, 2)]; }));
    exportRegistrieren('ue-grp', 'top-produktgruppen', ['Produktgruppe', 'Umsatz (€)'], gTop.map(function (x) { return [x.name, csvZahl(x.v / 100, 2)]; }));
    h += '<div class="grid2" style="margin-top:12px"><div class="card">' + kopf('Umsatz nach Produktart') + '<div class="stack">' + artItems.filter(function (x) { return x.v > 0; }).map(function (x) { return '<i style="width:' + (x.v / (posTot || 1) * 100).toFixed(2) + '%;background:' + x.farbe + '" title="' + esc(x.name + ': ' + x.text) + '"></i>'; }).join('') + '</div>' + balkenListe(artItems, eur) + '</div>' +
      '<div class="card">' + kopf('Top 10 Standorte', { csv: 'ue-st' }) + balkenListe(stTop.map(function (x) { return { name: x.name, v: x.v }; }), eur) + '</div>' +
      '<div class="card">' + kopf('Top 10 Produktgruppen', { csv: 'ue-grp' }) + balkenListe(gTop.map(function (x) { return { name: x.name, v: x.v }; }), eur) + '</div></div>';
    return h;
  }

  /* ----- Freie Auswertung (Pivot) ----- */
  function rPivot() {
    var ds = S.ds, dims = K.dimensionen(ds, S.f.basis === 'buchung' ? ds.buch : null), pv = S.pv, dz = dims.byId[pv.z] || dims.byId.standort, dsp = pv.s ? dims.byId[pv.s] : null;
    function sel(id, cur, opts, leer) { return '<select id="' + id + '">' + (leer ? '<option value="">' + leer + '</option>' : '') + opts + '</select>'; }
    var dopt = function (cur) { return dims.map(function (d) { return '<option value="' + d.id + '"' + (d.id === cur ? ' selected' : '') + '>' + esc(d.label) + '</option>'; }).join(''); };
    var mopt = Object.keys(K.MASSE).map(function (m) { return '<option value="' + m + '"' + (m === pv.m ? ' selected' : '') + '>' + esc(K.MASSE[m].label) + '</option>'; }).join('');
    var topt = [['balken', 'Balken (waagerecht)'], ['saeulen', 'Säulen'], ['linien', 'Linien'], ['tabelle', 'Nur Tabelle']].map(function (t) { return '<option value="' + t[0] + '"' + (t[0] === pv.typ ? ' selected' : '') + '>' + t[1] + '</option>'; }).join('');
    var nopt = [5, 10, 20, 50, 0].map(function (n) { return '<option value="' + n + '"' + (n === pv.top ? ' selected' : '') + '>' + (n ? 'Top ' + n : 'alle') + '</option>'; }).join('');
    var ctrl = '<div class="ctrl"><div class="fgroup"><label for="pv-z">Zeilen</label>' + sel('pv-z', pv.z, dopt(pv.z)) + '</div><div class="fgroup"><label for="pv-s">Spalten (optional)</label>' + sel('pv-s', pv.s, dopt(pv.s), '— keine —') + '</div><div class="fgroup"><label for="pv-m">Kennzahl</label>' + sel('pv-m', pv.m, mopt) + '</div><div class="fgroup"><label for="pv-t">Darstellung</label>' + sel('pv-t', pv.typ, topt) + '</div><div class="fgroup"><label for="pv-n">Anzahl Zeilen im Diagramm</label>' + sel('pv-n', pv.top, nopt) + '</div></div>';
    var res;
    try { res = K.pivot(ds, S.idx, dz, dsp, pv.m); } catch (e) { return '<div class="card">' + kopf('Freie Auswertung') + ctrl + '<div class="note warn">' + esc(e.message) + '</div></div>'; }
    var zeitDim = !!dz.zeit, zeilen = res.zeilen.slice();
    if (!zeitDim) zeilen.sort(function (a, b) { return Math.abs(b.summe) - Math.abs(a.summe); });
    var limit = pv.top && !zeitDim ? pv.top : (pv.top ? Math.max(pv.top, 60) : 0), gez = limit ? zeilen.slice(0, limit) : zeilen;
    var farben = function (ci) { return dsp && dsp.id === 'produktart' ? ds.artColors[res.spalten[ci].key] : PALETTE[ci % PALETTE.length]; };
    var serien = res.spalten ? res.spalten.map(function (c, ci) { return { name: c.label, farbe: farben(ci), werte: gez.map(function (r) { return r.werte[c.key]; }) }; }) : [{ name: K.MASSE[pv.m].label, farbe: PALETTE[0], werte: gez.map(function (r) { return r.summe; }) }];
    var stapel = !!res.spalten && pv.m !== 'schnitt', fmt = function (v) { return massFmt(pv.m, v); }, titel = K.MASSE[pv.m].label + ' nach ' + dz.label + (dsp ? ' und ' + dsp.label : '');
    var chart = '';
    if (pv.typ !== 'tabelle' && gez.length) {
      var o = { id: 'svg-pv', labels: gez.map(function (r) { return r.label; }), serien: serien, stapel: stapel, fmt: fmt, achseFmt: function (v) { return massAchse(pv.m, v); }, titel: titel, sub: zeitraumText(), datei: 'auswertung', h: 320 };
      chart = pv.typ === 'balken' ? svgBalken(o) : pv.typ === 'linien' ? svgLinien(o) : svgSaeulen(o);
    }
    var kopfZ = [dz.label].concat(res.spalten ? res.spalten.map(function (c) { return c.label; }) : [K.MASSE[pv.m].label]).concat(res.spalten ? ['Summe'] : []);
    var csvRows = zeilen.map(function (r) { var dez = (pv.m === 'stueck' || pv.m === 'positionen') ? 0 : 2, cv = function (v) { return csvZahl(dez ? v / 100 : v, dez); }; return [r.label].concat(res.spalten ? res.spalten.map(function (c) { return cv(r.werte[c.key]); }).concat([cv(r.summe)]) : [cv(r.summe)]); });
    exportRegistrieren('pv', 'auswertung-' + dz.id + (dsp ? '-' + dsp.id : '') + '-' + pv.m, kopfZ, csvRows);
    var tab = '<div class="tablewrap"><table class="t"><thead><tr><th>' + esc(dz.label) + '</th>' + (res.spalten ? res.spalten.map(function (c) { return '<th class="num">' + esc(c.label) + '</th>'; }).join('') + '<th class="num">Summe</th>' : '<th class="num">' + esc(K.MASSE[pv.m].label) + '</th>') + '</tr></thead><tbody>';
    zeilen.slice(0, 600).forEach(function (r) { tab += '<tr><td>' + esc(r.label) + '</td>' + (res.spalten ? res.spalten.map(function (c) { return '<td class="num">' + fmt(r.werte[c.key]) + '</td>'; }).join('') + '<td class="num"><b>' + fmt(r.summe) + '</b></td>' : '<td class="num">' + fmt(r.summe) + '</td>'); tab += '</tr>'; });
    tab += '<tr class="sum"><td>Gesamt</td>' + (res.spalten ? res.spaltenSummen.map(function (v) { return '<td class="num">' + fmt(v) + '</td>'; }).join('') + '<td class="num">' + fmt(res.gesamt) + '</td>' : '<td class="num">' + fmt(res.gesamt) + '</td>') + '</tr></tbody></table></div>' + (zeilen.length > 600 ? '<p class="muted">Tabelle zeigt die ersten 600 von ' + zeilen.length + ' Zeilen; der CSV-Export enthält alle.</p>' : '');
    return '<div class="card">' + kopf('Freie Auswertung', { csv: 'pv', png: chart ? 'svg-pv' : '' }) + '<p class="muted" style="font-size:14px">Zeilen, Spalten und Kennzahl frei wählen – die Filter oben gelten weiterhin. Beispiele: Produktgruppe × Jahr, Standort × Zahlungsart, Monat × Produktart, Produkt-ID × Standort.</p>' + ctrl + chart + '</div><div class="card">' + kopf('Tabelle') + tab + '</div>';
  }

  /* ----- Standorte ----- */
  function rStandorte() {
    var ds = S.ds, ns = ds.stNames.length, idx = S.idx, i, r;
    var cent = new Float64Array(ns), qty = new Float64Array(ns), kart = new Float64Array(ns), sto = new Float64Array(ns), posn = new Float64Array(ns), tage = [], wochen = Math.ceil((S.f.bis - S.f.von + 1) / 7), spk = [];
    for (i = 0; i < ns; i++) { tage.push({}); spk.push(new Float64Array(wochen)); }
    var basis = S.f.basis === 'buchung' ? ds.buch : ds.day, stAi = ds.artNames.indexOf((ds.cfg.storno && ds.cfg.storno.art) || 'Fahrausweise');
    for (var k = 0; k < idx.length; k++) {
      r = idx[k]; var s = ds.st[r]; cent[s] += ds.cent[r]; qty[s] += ds.qty[r]; posn[s]++; tage[s][basis[r]] = 1; spk[s][Math.floor((basis[r] - S.f.von) / 7)] += ds.cent[r];
      if (ds.zk[r] === 1) kart[s] += ds.cent[r]; if (ds.qty[r] < 0 && ds.art[r] === stAi) sto[s] += ds.cent[r];
    }
    var total = S.kz.cent, mx = 0; for (i = 0; i < ns; i++) mx = Math.max(mx, Math.abs(cent[i]));
    var rows = []; for (i = 0; i < ns; i++) if (posn[i]) rows.push({ i: i, name: ds.stNames[i], art: ds.stArts[i], cent: cent[i], qty: qty[i], pos: posn[i], kart: cent[i] ? kart[i] / cent[i] : 0, sto: sto[i], tage: Object.keys(tage[i]).length, spk: spk[i] });
    var cols = [
      { k: 'name', label: 'Standort', fmt: function (r) { return '<span class="tw">' + (S.offen['st' + r.i] ? '▾' : '▸') + '</span>' + esc(r.name); } },
      { k: 'art', label: 'Art', fmt: function (r) { return esc(r.art); } },
      { k: 'cent', label: 'Umsatz', num: true, fmt: function (r) { return eur(r.cent); } },
      { k: 'anteil', label: 'Anteil', sortV: function (r) { return r.cent; }, fmt: function (r) { return bar(r.cent, mx) + (total ? pct(r.cent / total) : ''); } },
      { k: 'qty', label: 'Stück', num: true, fmt: function (r) { return zahl(r.qty); } },
      { k: 'sch', label: 'Ø/Verkaufstag', num: true, sortV: function (r) { return r.tage ? r.cent / r.tage : 0; }, fmt: function (r) { return r.tage ? eur(r.cent / r.tage) : '–'; } },
      { k: 'kart', label: 'Kartenanteil', num: true, fmt: function (r) { return pct(r.kart); } },
      { k: 'sto', label: 'Storno', num: true, sortV: function (r) { return -r.sto; }, fmt: function (r) { return r.sto ? eur(r.sto) : '–'; } },
      { k: 'tage', label: 'Verkaufstage', num: true, fmt: function (r) { return zahl(r.tage); } },
      { k: 'verlauf', label: 'Verlauf (Woche)', sortV: function () { return 0; }, fmt: function (r) { return spark(Array.prototype.slice.call(r.spk), 90, 22); } }
    ];
    exportRegistrieren('st', 'standorte', ['Standort', 'Art', 'Umsatz (€)', 'Stück', 'Positionen', 'Ø Umsatz je Verkaufstag (€)', 'Kartenanteil', 'Storno (€)', 'Verkaufstage'],
      rows.map(function (r) { return [r.name, r.art, csvZahl(r.cent / 100, 2), r.qty, r.pos, csvZahl(r.tage ? r.cent / r.tage / 100 : 0, 2), csvZahl(r.kart * 100, 1), csvZahl(r.sto / 100, 2), r.tage]; }));
    return '<div class="card">' + kopf('Standorte im Vergleich', { csv: 'st' }) + '<p class="muted" style="font-size:14px">Zeile anklicken für Details (Produkte, Zahlung, Wochentage).</p>' +
      tabelle('tb-st', cols, rows, { sort: { k: 'cent', dir: -1 }, click: true, rowKey: function (r) { return 'st' + r.i; }, detailKey: function (r) { return 'st' + r.i; }, detail: standortDetail,
        summe: { name: 'Gesamt', cent: eur(S.kz.cent), qty: zahl(S.kz.qty), kart: pct(S.kz.kartenAnteil), sto: eur(S.kz.stornoCent) } }) + '</div>';
  }
  function standortDetail(r) {
    var ds = S.ds, idx = S.idx, perG = new Float64Array(ds.grpNames.length), perW = new Float64Array(7), wd = [{}, {}, {}, {}, {}, {}, {}], zk = new Float64Array(3), basis = S.f.basis === 'buchung' ? ds.buch : ds.day;
    for (var k = 0; k < idx.length; k++) {
      var i = idx[k]; if (ds.st[i] !== r.i) continue;
      perG[ds.grp[i]] += ds.cent[i]; var w = K.wochentag(basis[i]); perW[w] += ds.cent[i]; wd[w][basis[i]] = 1; zk[ds.zk[i]] += ds.cent[i];
    }
    var g = Array.prototype.map.call(perG, function (v, i) { return { name: ds.grpNames[i], v: v }; }).filter(function (x) { return x.v > 0; }).sort(function (a, b) { return b.v - a.v; }).slice(0, 8);
    var wt = Array.prototype.map.call(perW, function (v, i) { var n = Object.keys(wd[i]).length; return { name: K.WOCHENTAGE[i], v: n ? v / n : 0, text: n ? eur(v / n) + ' (Ø, ' + n + ' Tage)' : '–' }; });
    var z = [{ name: 'Bar', v: zk[0] }, { name: 'Karte', v: zk[1] }, { name: 'Sonstige', v: zk[2] }].filter(function (x) { return x.v !== 0; });
    return '<div class="minis"><div><h3>Top Produktgruppen</h3>' + balkenListe(g, eur) + '</div><div><h3>Ø Umsatz je Wochentag</h3>' + balkenListe(wt, eur) + '</div><div><h3>Zahlung</h3>' + balkenListe(z.map(function (x) { return { name: x.name, v: x.v, text: eur(x.v) + ' · ' + pct(r.cent ? x.v / r.cent : 0) }; }), eur) + (ds.stRaw[r.i].length > 1 ? '<p class="muted" style="margin-top:8px;font-size:13px">Zusammengefasst aus: ' + esc(ds.stRaw[r.i].join(', ')) + '</p>' : '') + '</div></div>';
  }

  /* ----- Produkte (Gruppe → Bezeichnung → Variante) ----- */
  function rProdukte() {
    var ds = S.ds, nv = ds.varLabel.length, cent = new Float64Array(nv), qty = new Float64Array(nv), pos = new Float64Array(nv), sto = new Float64Array(nv), i, k, stAi = ds.artNames.indexOf((ds.cfg.storno && ds.cfg.storno.art) || 'Fahrausweise');
    for (k = 0; k < S.idx.length; k++) { i = S.idx[k]; var v = ds.rVar[i]; cent[v] += ds.cent[i]; qty[v] += ds.qty[i]; pos[v]++; if (ds.qty[i] < 0 && ds.art[i] === stAi) sto[v] += ds.qty[i]; }
    var groups = {}, q = S.prodQ.toLowerCase().trim(), mx = 0;
    for (var v2 = 0; v2 < nv; v2++) {
      if (!pos[v2]) continue;
      var p = ds.varProd[v2];
      var gi = grpOfProd(p);
      if (q && ds.varLabel[v2].toLowerCase().indexOf(q) < 0 && ds.grpNames[gi].toLowerCase().indexOf(q) < 0) continue;
      var G = groups[gi] || (groups[gi] = { i: gi, cent: 0, qty: 0, sto: 0, prods: {} });
      var P = G.prods[p] || (G.prods[p] = { i: p, cent: 0, qty: 0, sto: 0, vars: [] });
      G.cent += cent[v2]; G.qty += qty[v2]; G.sto += sto[v2]; P.cent += cent[v2]; P.qty += qty[v2]; P.sto += sto[v2]; P.vars.push({ i: v2, cent: cent[v2], qty: qty[v2], sto: sto[v2] });
    }
    var gl = Object.keys(groups).map(function (k) { return groups[k]; }).sort(function (a, b) { return b.cent - a.cent; });
    gl.forEach(function (G) { mx = Math.max(mx, Math.abs(G.cent)); });
    var total = S.kz.cent, rowsHtml = '', csv = [];
    function zeile(cls, offenKey, name, cent2, qty2, sto2, farbe, hat) {
      return '<tr class="' + cls + (hat ? ' click' : '') + '"' + (hat ? ' data-open="' + offenKey + '"' : '') + '><td>' + (hat ? '<span class="tw">' + (S.offen[offenKey] ? '▾' : '▸') + '</span>' : '<span class="tw"></span>') + esc(name) + '</td><td class="num">' + eur(cent2) + '</td><td class="num">' + bar(cent2, mx, farbe) + (total ? pct(cent2 / total) : '') + '</td><td class="num">' + zahl(qty2) + '</td><td class="num">' + (qty2 ? eur(cent2 / qty2) : '–') + '</td><td class="num">' + (sto2 ? zahl(-sto2) : '–') + '</td></tr>';
    }
    gl.forEach(function (G) {
      var gk = 'g' + G.i, pl = Object.keys(G.prods).map(function (k) { return G.prods[k]; }).sort(function (a, b) { return b.cent - a.cent; });
      rowsHtml += zeile('', gk, ds.grpNames[G.i], G.cent, G.qty, G.sto, ds.artColors[ds.grpArt[G.i]], true); csv.push([ds.grpNames[G.i], '', '', csvZahl(G.cent / 100, 2), G.qty]);
      pl.forEach(function (P) {
        var pk = 'p' + P.i;
        if (S.offen[gk]) rowsHtml += zeile('l1', pk, ds.prodNames[P.i], P.cent, P.qty, P.sto, ds.artColors[ds.grpArt[G.i]], P.vars.length > 1 || P.vars[0] && ds.varId[P.vars[0].i]);
        P.vars.sort(function (a, b) { return b.cent - a.cent; }).forEach(function (V) {
          csv.push([ds.grpNames[G.i], ds.prodNames[P.i], ds.varId[V.i] || '', csvZahl(V.cent / 100, 2), V.qty]);
          if (S.offen[gk] && S.offen[pk]) rowsHtml += zeile('l2', 'v' + V.i, (ds.varId[V.i] ? ds.varId[V.i] : '(ohne ID)'), V.cent, V.qty, V.sto, ds.artColors[ds.grpArt[G.i]], false);
        });
      });
    });
    exportRegistrieren('pr', 'produkte', ['Produktgruppe', 'Produktbezeichnung', ds.B.dateien.some(function (d) { return d.produktIdVorhanden; }) ? 'Produkt-ID' : 'Preis-Ident', 'Umsatz (€)', 'Stück'], csv);
    var idHinweis = ds.B.dateien.some(function (d) { return d.produktIdVorhanden; }) ? '' : '<div class="note info">Die Datei enthält keine Spalte „Produkt-ID“. Als dritte Ebene wird die „Preis Ident“ verwendet. Sobald eine Datei mit Produkt-ID geladen wird, nutzt das Dashboard diese.</div>';
    // Tarifbereich
    var perSt = new Float64Array(ds.stufeNames.length); for (k = 0; k < S.idx.length; k++) perSt[ds.rStufe[S.idx[k]]] += ds.cent[S.idx[k]];
    var stufen = Array.prototype.map.call(perSt, function (v, i) { return { name: ds.stufeNames[i], v: v }; }).filter(function (x) { return x.v !== 0; }).sort(function (a, b) { return b.v - a.v; });
    exportRegistrieren('pr-st', 'tarifbereiche', ['Preisstufe', 'Umsatz (€)'], stufen.map(function (x) { return [x.name, csvZahl(x.v / 100, 2)]; }));
    return '<div class="card">' + kopf('Produkte: Gruppe → Bezeichnung → Produkt-ID', { csv: 'pr', extra: '<input type="search" id="prod-q" placeholder="Suchen …" value="' + esc(S.prodQ) + '" aria-label="Produkte suchen" style="min-height:30px;border:1px solid var(--line-strong);padding:2px 8px">' }) + idHinweis +
      '<div class="tablewrap"><table class="t" id="tb-pr"><thead><tr><th>Produkt</th><th class="num">Umsatz</th><th class="num">Anteil</th><th class="num">Stück</th><th class="num">Ø Preis</th><th class="num">Storno (Stück)</th></tr></thead><tbody>' + rowsHtml + '</tbody></table></div><p class="muted" style="font-size:13px">Zeilen anklicken zum Aufklappen.</p></div>' +
      '<div class="card" style="margin-top:12px">' + kopf('Umsatz nach Preisstufe / Tarifbereich', { csv: 'pr-st' }) + balkenListe(stufen, eur) + '</div>';
  }
  function grpOfProd(p) { var ds = S.ds; if (!ds._pg) { ds._pg = new Int32Array(ds.prodNames.length).fill(-1); for (var i = 0; i < ds.n; i++) { var pp = ds.prod[i]; if (ds._pg[pp] < 0) ds._pg[pp] = ds.grp[i]; } } return ds._pg[p] < 0 ? 0 : ds._pg[p]; }

  /* ----- Zahlung ----- */
  function rZahlung() {
    var ds = S.ds, idx = S.idx, zk = new Float64Array(3), zq = new Float64Array(3), kt = new Float64Array(ds.kartenNames.length), kg = new Float64Array(ds.kgNames.length), ns = ds.stNames.length, sc = new Float64Array(ns), sk = new Float64Array(ns), k;
    for (k = 0; k < idx.length; k++) { var i = idx[k]; zk[ds.zk[i]] += ds.cent[i]; zq[ds.zk[i]]++; if (ds.zk[i] === 1) { kt[ds.rKarte[i]] += ds.cent[i]; kg[ds.kg[i]] += ds.cent[i]; } sc[ds.st[i]] += ds.cent[i]; if (ds.zk[i] === 1) sk[ds.st[i]] += ds.cent[i]; }
    var tot = S.kz.cent;
    var zItems = [0, 1, 2].filter(function (i) { return zq[i] > 0; }).map(function (i) { return { name: ds.zkNames[i], v: zk[i], text: eur(zk[i]) + ' · ' + pct(tot ? zk[i] / tot : 0) + ' · ' + zahl(zq[i]) + ' Pos.' }; });
    var kItems = Array.prototype.map.call(kt, function (v, i) { return { name: ds.kartenNames[i], v: v }; }).filter(function (x) { return x.v !== 0; }).sort(function (a, b) { return b.v - a.v; });
    var gItems = ds.kgNames.length > 1 ? Array.prototype.map.call(kg, function (v, i) { return { name: ds.kgNames[i], v: v }; }).filter(function (x) { return x.v !== 0 && x.name !== 'ohne Karte'; }).sort(function (a, b) { return b.v - a.v; }) : [];
    var sItems = []; for (k = 0; k < ns; k++) if (sc[k] > 0) sItems.push({ name: ds.stNames[k], v: sk[k] / sc[k], text: pct(sk[k] / sc[k]) + ' (' + eur(sk[k]) + ')' });
    sItems.sort(function (a, b) { return b.v - a.v; });
    exportRegistrieren('za-st', 'kartenanteil-je-standort', ['Standort', 'Kartenanteil (%)'], sItems.map(function (x) { return [x.name, csvZahl(x.v * 100, 1)]; }));
    exportRegistrieren('za-kt', 'kartentypen', ['Kartentyp', 'Umsatz (€)'], kItems.map(function (x) { return [x.name, csvZahl(x.v / 100, 2)]; }));
    // Verlauf Kartenanteil
    var span = S.f.bis - S.f.von + 1, unit = span <= 120 ? 'woche' : 'monat', zb = zeitBuckets(unit), nb = zb.starts.length, car = new Float64Array(nb), alle = new Float64Array(nb), basis = S.f.basis === 'buchung' ? ds.buch : ds.day;
    var d2b = {}; zb.starts.forEach(function (s, bi) { d2b[s] = bi; });
    function startOf(d) { if (unit === 'woche') return d - K.wochentag(d); var o = K.datumVon(d); return Math.round(Date.UTC(o.y, o.m, 1) / 86400000); }
    for (k = 0; k < idx.length; k++) { var r = idx[k], bi = d2b[startOf(basis[r])]; if (bi === undefined) continue; alle[bi] += ds.cent[r]; if (ds.zk[r] === 1) car[bi] += ds.cent[r]; }
    var linie = svgLinien({ id: 'svg-za', labels: zb.labels, serien: [{ name: 'Kartenanteil am Umsatz', farbe: '#1467A8', werte: Array.prototype.map.call(alle, function (a, j) { return a ? car[j] / a * 100 : null; }) }], fmt: function (v) { return nf1.format(v) + ' %'; }, achseFmt: function (v) { return nf0.format(v) + ' %'; }, titel: 'Kartenanteil im Zeitverlauf', sub: zeitraumText(), datei: 'kartenanteil-verlauf', h: 240 });
    return '<div class="grid2"><div class="card">' + kopf('Bar und Karte') + balkenListe(zItems, eur) + '</div><div class="card">' + kopf('Kartentypen (Umsatz)', { csv: 'za-kt' }) + balkenListe(kItems, eur) + (gItems.length ? '<h3>Nach Kartengruppe</h3>' + balkenListe(gItems, eur) : '') + '</div></div>' +
      '<div class="card" style="margin-top:12px">' + kopf('Kartenanteil im Zeitverlauf', { png: 'svg-za' }) + linie + '</div>' +
      '<div class="card" style="margin-top:12px">' + kopf('Kartenanteil je Standort', { csv: 'za-st' }) + balkenListe(sItems, pct) + '</div>';
  }

  /* ----- Zeit & Jahre ----- */
  function rZeit() {
    var ds = S.ds, idx = S.idx, basis = S.f.basis === 'buchung' ? ds.buch : ds.day, von = S.f.von, bis = S.f.bis, span = bis - von + 1, h = '';
    // Heatmap
    var w0 = von - K.wochentag(von), nw = Math.floor((bis - w0) / 7) + 1;
    if (span <= 420) {
      var tag = new Float64Array(span), has = new Uint8Array(span), k, mx = 0;
      for (k = 0; k < idx.length; k++) { var dd = basis[idx[k]] - von; tag[dd] += ds.cent[idx[k]]; has[dd] = 1; }
      var zellen = [], labels = [];
      for (var d = von; d <= bis; d++) { var w = Math.floor((d - w0) / 7), v = tag[d - von]; if (v > mx) mx = v; zellen.push([K.wochentag(d), w, has[d - von] ? v : null, K.WT_KURZ[K.wochentag(d)] + ' ' + K.fmtDatum(d) + ': ' + (has[d - von] ? eur(v) : 'keine Verkäufe')]); }
      for (var c = 0; c < nw; c++) { var ws = w0 + c * 7, o = K.datumVon(ws), wk = K.isoWoche(ws).woche; labels.push(c % 2 === 0 ? 'KW' + wk : ''); }
      h += '<div class="card">' + kopf('Umsatz je Tag (Wochentag × Kalenderwoche)', { png: 'svg-heat' }) + '<div style="overflow-x:auto">' + svgHeat({ id: 'svg-heat', spalten: nw, zellen: zellen, spaltenLabel: labels, max: mx, titel: 'Umsatz je Tag', sub: zeitraumText(), datei: 'heatmap' }) + '</div><p class="muted" style="font-size:13px">Dunkler = höherer Umsatz. Graue Felder: keine Verkäufe an diesem Tag.</p></div>';
    } else h += '<div class="note info">Die Tages-Heatmap wird bei Zeiträumen bis ca. 14 Monate gezeigt. Zeitraum oben eingrenzen (z. B. „Quartal“).</div>';
    // Wochentagsprofil
    var perW = new Float64Array(7), dsets = [{}, {}, {}, {}, {}, {}, {}];
    for (var j = 0; j < idx.length; j++) { var wd = K.wochentag(basis[idx[j]]); perW[wd] += ds.cent[idx[j]]; dsets[wd][basis[idx[j]]] = 1; }
    var wt = Array.prototype.map.call(perW, function (v, i) { var n = Object.keys(dsets[i]).length; return { name: K.WOCHENTAGE[i], v: n ? v / n : 0, text: n ? eur(v / n) + ' (Ø aus ' + n + ' Tagen)' : '–' }; });
    h += '<div class="card" style="margin-top:12px">' + kopf('Ø Umsatz je Wochentag') + balkenListe(wt, eur) + '</div>';
    // Jahresvergleich
    var dims = K.dimensionen(ds, basis), jahrDim = dims.byId.jahr, jahre = K.datumVon(ds.dayMax).y - K.datumVon(ds.dayMin).y + 1;
    if (jahre > 1) {
      var pv = K.pivot(ds, idx, dims.byId.monatnr, jahrDim, 'umsatz');
      var serien = pv.spalten.map(function (c, ci) { return { name: c.label, farbe: PALETTE[ci % PALETTE.length], werte: pv.zeilen.map(function (r) { return r.werte[c.key] || null; }) }; });
      var lbl = pv.zeilen.map(function (r) { return K.MO_KURZ[r.key]; });
      exportRegistrieren('ze-jahr', 'jahresvergleich-monatsumsatz', ['Monat'].concat(pv.spalten.map(function (c) { return c.label + ' (€)'; })), pv.zeilen.map(function (r) { return [r.label].concat(pv.spalten.map(function (c) { return csvZahl(r.werte[c.key] / 100, 2); })); }));
      h += '<div class="card" style="margin-top:12px">' + kopf('Jahresvergleich: Monatsumsatz', { csv: 'ze-jahr', png: 'svg-jahr' }) + svgLinien({ id: 'svg-jahr', labels: lbl, serien: serien, fmt: eur, titel: 'Jahresvergleich Monatsumsatz', sub: zeitraumText(), datei: 'jahresvergleich', h: 280 }) + '</div>';
    }
    // Monatstabelle mit Vergleichen
    var pm = K.pivot(ds, idx, dims.byId.monat, null, 'umsatz'), pst = K.pivot(ds, idx, dims.byId.monat, null, 'stueck'), mt = [], byKey = {};
    pm.zeilen.forEach(function (r, i) { byKey[r.key] = r.summe; });
    pm.zeilen.forEach(function (r, i) { mt.push({ label: r.label, key: r.key, cent: r.summe, qty: pst.zeilen[i].summe, vm: i > 0 && pm.zeilen[i - 1].key === r.key - 1 ? pm.zeilen[i - 1].summe : null, vj: byKey[r.key - 12] != null ? byKey[r.key - 12] : null }); });
    exportRegistrieren('ze-mon', 'monatsuebersicht', ['Monat', 'Umsatz (€)', 'Stück', 'Vormonat (%)', 'Vorjahresmonat (%)'], mt.map(function (m) { return [m.label, csvZahl(m.cent / 100, 2), m.qty, m.vm ? csvZahl((m.cent / m.vm - 1) * 100, 1) : '', m.vj ? csvZahl((m.cent / m.vj - 1) * 100, 1) : '']; }));
    function dl(a, b) { return b ? (a / b - 1 >= 0 ? '+' : '−') + nf1.format(Math.abs(a / b - 1) * 100) + ' %' : '–'; }
    h += '<div class="card" style="margin-top:12px">' + kopf('Monatsübersicht', { csv: 'ze-mon' }) + '<div class="tablewrap"><table class="t"><thead><tr><th>Monat</th><th class="num">Umsatz</th><th class="num">Stück</th><th class="num">ggü. Vormonat</th><th class="num">ggü. Vorjahresmonat</th></tr></thead><tbody>' +
      mt.map(function (m) { return '<tr><td>' + esc(m.label) + '</td><td class="num">' + eur(m.cent) + '</td><td class="num">' + zahl(m.qty) + '</td><td class="num">' + dl(m.cent, m.vm) + '</td><td class="num">' + dl(m.cent, m.vj) + '</td></tr>'; }).join('') + '</tbody></table></div>' +
      (mt.length && (K.datumVon(S.f.von).d !== 1 || S.f.bis !== monatsEnde(S.f.bis)) ? '<p class="muted" style="font-size:13px">Hinweis: Angebrochene Monate am Rand des Zeitraums sind nicht mit vollen Monaten vergleichbar.</p>' : '') + '</div>';
    return h;
  }
  function monatsEnde(d) { var o = K.datumVon(d); return Math.round(Date.UTC(o.y, o.m + 1, 1) / 86400000) - 1; }

  /* ----- Prüfung ----- */
  function rPruefung() {
    S.findings = K.pruefen(S.ds);
    var f = S.findings, nm = { warn: 'Warnung', info: 'Hinweis', ok: 'In Ordnung' };
    return '<div class="card">' + kopf('Prüfung der Daten') + '<p class="muted">Gilt für alle geladenen Dateien, unabhängig von den Filtern. Warnungen sollten vor einer Weitergabe der Zahlen geklärt werden.</p>' +
      f.map(function (x) { return '<div class="finding ' + x.stufe + '"><b>' + esc(nm[x.stufe]) + ': ' + esc(x.titel) + '</b><div>' + esc(x.text) + '</div>' + (x.details.length ? '<ul>' + x.details.map(function (d) { return '<li>' + esc(d) + '</li>'; }).join('') + '</ul>' : '') + '</div>'; }).join('') + '</div>';
  }

  /* ----- Rohdaten ----- */
  function rDaten() {
    var ds = S.ds, idx = S.idx, q = S.datenQ.toLowerCase().trim(), out = [], basis = S.f.basis === 'buchung' ? ds.buch : ds.day;
    for (var k = 0; k < idx.length && out.length < 400; k++) {
      var i = idx[k];
      if (q) { var hay = (ds.stNames[ds.st[i]] + ' ' + ds.varLabel[ds.rVar[i]] + ' ' + ds.stufeNames[ds.rStufe[i]]).toLowerCase(); if (hay.indexOf(q) < 0) continue; }
      out.push(i);
    }
    var kopfC = ['Datum', 'Standort', 'Produkt', 'Preisstufe', 'Anzahl', 'Betrag', 'Zahlung', 'Kartentyp', 'Buchungsdatum'];
    exportRegistrieren('da', 'rohdaten-gefiltert', kopfC.concat(['Produkt-ID / Preis-Ident']), function () { var r = []; for (var k2 = 0; k2 < idx.length && r.length < 1000000; k2++) { var i2 = idx[k2]; r.push([K.fmtDatum(ds.day[i2]), ds.stNames[ds.st[i2]], ds.prodNames[ds.prod[i2]], ds.stufeNames[ds.rStufe[i2]], ds.qty[i2], csvZahl(ds.cent[i2] / 100, 2), ds.zkNames[ds.zk[i2]], ds.kartenNames[ds.rKarte[i2]], K.fmtDatum(ds.buch[i2]), ds.varId[ds.rVar[i2]] || '']); } return r; });
    return '<div class="card">' + kopf('Einzelne Buchungszeilen', { csv: 'da', extra: '<input type="search" id="daten-q" placeholder="Standort / Produkt suchen …" value="' + esc(S.datenQ) + '" aria-label="Zeilen suchen" style="min-height:30px;border:1px solid var(--line-strong);padding:2px 8px">' }) +
      '<p class="muted" style="font-size:14px">' + zahl(idx.length) + ' Zeilen im Filter. Gezeigt werden die ersten ' + out.length + (q ? ' Treffer' : '') + '; der CSV-Export enthält alle gefilterten Zeilen.</p><div class="tablewrap"><table class="t"><thead><tr>' + kopfC.map(function (c, i) { return '<th class="' + (i === 4 || i === 5 ? 'num' : '') + '">' + c + '</th>'; }).join('') + '</tr></thead><tbody>' +
      out.map(function (i) { return '<tr><td>' + K.fmtDatum(ds.day[i]) + '</td><td>' + esc(ds.stNames[ds.st[i]]) + '</td><td>' + esc(ds.varLabel[ds.rVar[i]]) + '</td><td>' + esc(ds.stufeNames[ds.rStufe[i]]) + '</td><td class="num">' + ds.qty[i] + '</td><td class="num">' + eur(ds.cent[i]) + '</td><td>' + esc(ds.zkNames[ds.zk[i]]) + '</td><td>' + esc(ds.kartenNames[ds.rKarte[i]]) + '</td><td>' + K.fmtDatum(ds.buch[i]) + '</td></tr>'; }).join('') + '</tbody></table></div></div>';
  }

  /* ======================= Einstellungen ======================= */
  var einstSpeichern = debounce(function () { configSichern(); }, 200);
  function neuAnwenden(zeigeFilter) {
    S.ds = K.anwenden(S.B, S.cfg); S.findings = null;
    var ds = S.ds, alt = S.sel;
    S.sel = { st: ones(ds.stNames.length), sart: ones(ds.sartNames.length), art: ones(ds.artNames.length), grp: ones(ds.grpNames.length), zk: ones(3), kg: ones(ds.kgNames.length), file: ones(S.B.dateien.length) }; S.varSet = {};
    baueFilter(); zeigeDateien(); aktualisieren();
  }
  function dlgOeffnen() {
    $('dlg-body').innerHTML = '<div class="dlg-tabs" id="dlg-tabs">' + [['standorte', 'Standorte'], ['produkte', 'Produktgruppen'], ['karten', 'Karten & Regeln'], ['spalten', 'Spaltennamen'], ['sichern', 'Sichern & Teilen']].map(function (t) { return '<button type="button" data-st="' + t[0] + '" aria-selected="' + (t[0] === S.set.tab) + '">' + t[1] + '</button>'; }).join('') + '</div><div id="dlg-inhalt"></div>';
    dlgTab(S.set.tab);
    var d = $('dlg'); if (d.showModal) { if (!d.open) d.showModal(); } else d.setAttribute('open', '');
  }
  function dlgTab(t) {
    S.set.tab = t;
    document.querySelectorAll('#dlg-tabs button').forEach(function (b) { b.setAttribute('aria-selected', String(b.dataset.st === t)); });
    var h = '', cfg = S.cfg, ds = S.ds;
    var keinDaten = '<div class="note info">Erst eine Datei laden – dann erscheinen hier die Standorte und Produkte aus den Daten.</div>';
    if (t === 'standorte') {
      if (!S.B || !S.B.n) h = keinDaten;
      else {
        var cnt = {}, raws = S.B.stD.list, arten = cfg.standortArten.slice(), r;
        for (var i = 0; i < S.B.n; i++) { var key = S.B.cols.rSt.a[i]; cnt[key] = (cnt[key] || 0) + 1; }
        h = '<p>Die Standortnamen im Export sind oft abgeschnitten oder uneinheitlich. Hier lassen sich lesbare Namen vergeben. <b>Gleicher Anzeigename = die Standorte werden zusammengefasst.</b></p><div class="tablewrap"><table class="t"><thead><tr><th>Name in der Datei</th><th class="num">Zeilen</th><th>Anzeigename</th><th>Art</th></tr></thead><tbody>' +
          raws.map(function (raw, i) {
            var c = cfg.standorte[K.norm(raw)] || {};
            var anz = c.name || K.schoen(raw, cfg), art = c.art || (ds.stArts[ds.stNames.indexOf(anz)] || 'Verkaufsstelle');
            return '<tr><td>' + esc(raw) + '</td><td class="num">' + zahl(cnt[i] || 0) + '</td><td><input type="text" data-sn="' + esc(K.norm(raw)) + '" value="' + esc(anz) + '"></td><td><select data-sa="' + esc(K.norm(raw)) + '">' + arten.map(function (a) { return '<option' + (a === art ? ' selected' : '') + '>' + esc(a) + '</option>'; }).join('') + '</select></td></tr>';
          }).join('') + '</tbody></table></div>';
      }
    } else if (t === 'produkte') {
      var arts = (cfg.arten || []).map(function (a) { return a.id; });
      h = '<p>Regeln von oben nach unten: Die <b>erste passende</b> Regel gilt. „Muster“ ist ein Suchbegriff (regulärer Ausdruck, Groß-/Kleinschreibung egal), z. B. <code>^4-Fahrten</code> für alles, was mit „4-Fahrten“ beginnt.</p><div class="tablewrap"><table class="t"><thead><tr><th>Muster</th><th>Produktgruppe</th><th>Produktart</th><th class="num">Treffer</th><th></th></tr></thead><tbody>' +
        cfg.produktgruppen.map(function (g, i) {
          var n = 0; try { var re = new RegExp(g.muster, 'i'); if (S.B) S.B.prodD.list.forEach(function (p) { if (re.test(p)) n++; }); } catch (e) { n = -1; }
          return '<tr><td><input type="text" data-pg="' + i + ':muster" value="' + esc(g.muster) + '"></td><td><input type="text" data-pg="' + i + ':gruppe" value="' + esc(g.gruppe) + '"></td><td><select data-pg="' + i + ':art">' + arts.map(function (a) { return '<option' + (a === g.art ? ' selected' : '') + '>' + esc(a) + '</option>'; }).join('') + '</select></td><td class="num">' + (n < 0 ? 'ungültig' : n) + '</td><td style="white-space:nowrap"><button class="btn sec sm" type="button" data-pg-hoch="' + i + '" aria-label="nach oben">↑</button> <button class="btn sec sm" type="button" data-pg-runter="' + i + '" aria-label="nach unten">↓</button> <button class="btn sec sm" type="button" data-pg-weg="' + i + '" aria-label="Regel löschen">×</button></td></tr>';
        }).join('') + '</tbody></table></div><p style="margin-top:8px"><button class="btn sec sm" type="button" id="pg-neu">+ Regel hinzufügen</button></p>' +
        (ds && ds.prodUnbekannt.length ? '<div class="note warn"><b>' + ds.prodUnbekannt.length + ' Produkte ohne Regel</b> (erscheinen unter „Sonstige“):<ul>' + ds.prodUnbekannt.slice(0, 40).map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul></div>' : (ds ? '<div class="note ok">Alle Produkte in den geladenen Daten sind einer Gruppe zugeordnet.</div>' : ''));
    } else if (t === 'karten') {
      var kt = S.B ? S.B.karteD.list.filter(Boolean) : Object.keys(cfg.kartengruppen);
      h = '<h3>Kartengruppen</h3><p>Welche Zahlkartentypen sollen zusammengefasst werden (z. B. Girocard und Maestro)?</p><table class="t"><thead><tr><th>Kartentyp in der Datei</th><th>Gruppe</th></tr></thead><tbody>' +
        kt.map(function (k) { return '<tr><td>' + esc(k) + '</td><td><input type="text" data-kg="' + esc(k) + '" value="' + esc(cfg.kartengruppen[k] || k) + '"></td></tr>'; }).join('') + '</tbody></table>' +
        '<h3>Storno</h3><p>Als Storno zählen <b>Zeilen mit negativer Anzahl</b> in der Produktart:</p><select data-storno="art" style="max-width:320px">' + cfg.arten.map(function (a) { return '<option' + (a.id === cfg.storno.art ? ' selected' : '') + '>' + esc(a.id) + '</option>'; }).join('') + '</select>' +
        '<p class="muted" style="margin-top:6px">Die „Guthabenquittung“ (Auszahlung von Guthaben) ist eine eigene Produktart und zählt deshalb nicht als Storno.</p>' +
        '<h3>Schwellenwerte der Prüfung</h3><table class="t"><tbody><tr><td>Buchung später als … Tage nach Verkauf auffällig</td><td style="width:120px"><input type="text" data-sw="buchungsverzugTage" value="' + esc(cfg.schwellen.buchungsverzugTage) + '"></td></tr><tr><td>Tagesumsatz-Ausreißer: Abstand in „Streuungen“ (je Wochentag)</td><td><input type="text" data-sw="ausreisserFaktor" value="' + esc(cfg.schwellen.ausreisserFaktor) + '"></td></tr><tr><td>Stornoquote ab der ein Standort auffällt (mindestens, z. B. 0,02 = 2 %)</td><td><input type="text" data-sw="stornoMinQuote" value="' + esc(cfg.schwellen.stornoMinQuote) + '"></td></tr></tbody></table>';
    } else if (t === 'spalten') {
      h = '<p>Falls ein Export andere Spaltenüberschriften verwendet: hier die möglichen Namen je Feld eintragen (mit Komma getrennt). Gilt für Dateien, die danach geladen werden.</p><table class="t"><thead><tr><th>Feld</th><th>Mögliche Spaltennamen</th></tr></thead><tbody>' +
        Object.keys(K.SPALTEN_NAMEN).map(function (f) { return '<tr><td>' + esc(K.SPALTEN_NAMEN[f]) + ((['standort', 'datum', 'produkt', 'anzahl', 'betrag'].indexOf(f) >= 0) ? ' <b>*</b>' : '') + '</td><td><input type="text" data-sp="' + f + '" value="' + esc((cfg.spalten[f] || []).join(', ')) + '"></td></tr>'; }).join('') + '</tbody></table><p class="muted">* Pflichtfeld</p>';
    } else {
      h = '<p>Einstellungen werden <b>in diesem Browser</b> gespeichert (nicht die Verkaufsdaten). Wer dieselben Einstellungen nutzen soll, bekommt sie als Datei:</p><p><button class="btn" id="cfg-ex" type="button">Einstellungen exportieren (.json)</button> <button class="btn sec" id="cfg-im" type="button">Einstellungen laden …</button> <button class="btn sec" id="cfg-reset" type="button">Auf Standard zurücksetzen</button></p>' +
        '<div class="note info">Dauerhaft für alle: Entwickler tragen die Standardwerte in <code>verkaufsdashboard/src/config.json</code> ein und bauen die Datei neu (siehe README). Bei einer neuen Version der Standardwerte werden lokal gespeicherte Einstellungen zurückgesetzt – vorher exportieren.</div>' +
        '<p class="muted">Aktuell: ' + (S.eigeneConfig ? 'eigene Einstellungen aktiv' : 'Standardeinstellungen') + ' · Version ' + esc(cfg.version) + '</p>';
    }
    $('dlg-inhalt').innerHTML = h;
  }
  function einstellungGeaendert(neu) { configSichern(); if (S.B && S.B.n) neuAnwenden(); if (neu) dlgTab(S.set.tab); }

  /* ======================= Ereignisse ======================= */
  document.addEventListener('click', function (e) {
    var t = e.target;
    function hat(sel) { return t.closest(sel); }
    var el;
    if ((el = hat('[data-tab]'))) { renderTab(el.dataset.tab); return; }
    if ((el = hat('[data-gehe]'))) { renderTab(el.dataset.gehe); return; }
    if ((el = hat('[data-datei-weg]'))) { var ix = +el.dataset.dateiWeg, nm = S.B.dateien[ix].name; if (confirm('Datei „' + nm + '“ aus der Auswertung entfernen?')) { K.dateiEntfernen(S.B, ix); if (!S.B.n) { S.B = null; S.ds = null; $('app').classList.add('hidden'); $('start').classList.remove('hidden'); $('btn-add').classList.add('hidden'); ladeStatus(''); } else starteAuswertung(); } return; }
    if ((el = hat('[data-csv]'))) { exportCSV(el.dataset.csv); return; }
    if ((el = hat('[data-png]'))) { exportPNG(el.dataset.png); return; }
    if ((el = hat('[data-zeit]'))) { S.zeit = el.dataset.zeit; S.dirty.uebersicht = true; renderTab('uebersicht'); return; }
    if ((el = hat('th[data-sort]'))) { var tb = el.closest('table').dataset.tid, cur = S.sort[tb] || {}, k = el.dataset.sort; S.sort[tb] = { k: k, dir: cur.k === k ? -cur.dir : (k === 'name' || k === 'art' ? 1 : -1) }; S.dirty[S.tab] = true; renderTab(S.tab); return; }
    if ((el = hat('tr[data-rk]'))) { var rk = el.dataset.rk; S.offen[rk] = !S.offen[rk]; S.dirty[S.tab] = true; renderTab(S.tab); return; }
    if ((el = hat('tr[data-open]'))) { var ok = el.dataset.open; S.offen[ok] = !S.offen[ok]; S.dirty.produkte = true; renderTab('produkte'); return; }
    if ((el = hat('[data-datei-weg]'))) return;
    if (hat('#f-reset')) { S.f.von = S.ds.dayMin; S.f.bis = S.ds.dayMax; S.f.basis = 'verkauf'; Object.keys(S.sel).forEach(function (k) { S.sel[k].fill(1); }); S.varSet = {}; syncFilterUI(); varListe(); aktualisieren(); return; }
    if ((el = hat('#f-basis [data-b]'))) { S.f.basis = el.dataset.b; if (S.f.basis === 'buchung' && S.f.bis === S.ds.dayMax) S.f.bis = S.ds.buchMax; else if (S.f.basis === 'verkauf' && S.f.bis > S.ds.dayMax) S.f.bis = S.ds.dayMax; syncFilterUI(); aktualisieren(); return; }
    if ((el = hat('[data-st-art]'))) { e.preventDefault(); var pa = el.dataset.stArt.split(':'), on = pa[1] === '1'; S.ds.stNames.forEach(function (n, i) { if (S.ds.stSart[i] === +pa[0]) S.sel.st[i] = on ? 1 : 0; }); syncFilterUI(); aktualisieren(); return; }
    if ((el = hat('[data-grp-all]'))) { e.preventDefault(); S.sel.grp.fill(+el.dataset.grpAll); syncFilterUI(); aktualisieren(); return; }
    if (hat('[data-var-leer]')) { e.preventDefault(); S.varSet = {}; varListe(); aktualisieren(); return; }
    if (hat('#btn-settings')) { dlgOeffnen(); return; }
    if (hat('#dlg-zu')) { $('dlg').close ? $('dlg').close() : $('dlg').removeAttribute('open'); return; }
    if ((el = hat('#dlg-tabs [data-st]'))) { dlgTab(el.dataset.st); return; }
    if (hat('#btn-print')) { if (S.ds) { TABS.forEach(function (tb) { if (S.dirty[tb.id]) renderTab(tb.id); }); renderTab(S.tab); } window.print(); return; }
    if (hat('#btn-add')) { $('datei').click(); return; }
    if (hat('#btn-demo')) { demoLaden(); return; }
    if (hat('#pg-neu')) { S.cfg.produktgruppen.push({ muster: '', gruppe: 'Neue Gruppe', art: S.cfg.arten[0].id }); einstellungGeaendert(true); return; }
    if ((el = hat('[data-pg-weg]'))) { S.cfg.produktgruppen.splice(+el.dataset.pgWeg, 1); einstellungGeaendert(true); return; }
    if ((el = hat('[data-pg-hoch]'))) { var a = +el.dataset.pgHoch; if (a > 0) { var x = S.cfg.produktgruppen; x.splice(a - 1, 0, x.splice(a, 1)[0]); einstellungGeaendert(true); } return; }
    if ((el = hat('[data-pg-runter]'))) { var b = +el.dataset.pgRunter, y = S.cfg.produktgruppen; if (b < y.length - 1) { y.splice(b + 1, 0, y.splice(b, 1)[0]); einstellungGeaendert(true); } return; }
    if (hat('#cfg-ex')) { herunterladen('verkaufsdashboard-einstellungen.json', new Blob([JSON.stringify(S.cfg, null, 2)], { type: 'application/json' })); return; }
    if (hat('#cfg-im')) { $('cfg-datei').click(); return; }
    if (hat('#cfg-reset')) { if (confirm('Alle eigenen Einstellungen verwerfen und die Standardwerte verwenden?')) { lsDel(LS_KEY); S.cfg = clone(DEFAULT_CFG); S.eigeneConfig = false; einstellungGeaendert(true); } return; }
    // Popover schließen bei Klick außerhalb
    if (!hat('details.pop')) document.querySelectorAll('details.pop[open]').forEach(function (d) { d.removeAttribute('open'); });
  });
  document.addEventListener('change', function (e) {
    var t = e.target, v;
    if (t.id === 'datei') { dateienLaden(t.files).then(function () { t.value = ''; }); return; }
    if (t.id === 'cfg-datei') {
      var rd = new FileReader(); rd.onload = function () { try { var o = JSON.parse(rd.result); if (!o || !o.produktgruppen || !o.spalten) throw new Error('Das ist keine Einstellungsdatei.'); S.cfg = o; configSichern(); if (S.B && S.B.n) neuAnwenden(); dlgTab(S.set.tab); alert('Einstellungen geladen.'); } catch (er) { alert('Einstellungen konnten nicht geladen werden: ' + er.message); } t.value = ''; }; rd.readAsText(t.files[0]); return;
    }
    if (t.id === 'f-von' || t.id === 'f-bis') { var dv = K.tagVon(t.value); if (!isNaN(dv)) { if (t.id === 'f-von') S.f.von = Math.min(dv, S.f.bis); else S.f.bis = Math.max(dv, S.f.von); syncFilterUI(); aktualisieren(); } return; }
    if (t.id === 'f-quick') { if (t.value) { var p = t.value.split(':'); S.f.von = Math.max(+p[0], S.ds.dayMin); S.f.bis = Math.min(+p[1], S.f.basis === 'buchung' ? S.ds.buchMax : S.ds.dayMax); t.value = ''; syncFilterUI(); aktualisieren(); } return; }
    if (t.dataset.fk) { var k = t.dataset.fk, i = +t.value; if (k === 'var') { if (t.checked) S.varSet[i] = 1; else delete S.varSet[i]; } else S.sel[k][i] = t.checked ? 1 : 0; aktualisieren(); return; }
    if (t.id === 'pv-z') { S.pv.z = t.value; S.dirty.pivot = true; renderTab('pivot'); return; }
    if (t.id === 'pv-s') { S.pv.s = t.value; S.dirty.pivot = true; renderTab('pivot'); return; }
    if (t.id === 'pv-m') { S.pv.m = t.value; S.dirty.pivot = true; renderTab('pivot'); return; }
    if (t.id === 'pv-t') { S.pv.typ = t.value; S.dirty.pivot = true; renderTab('pivot'); return; }
    if (t.id === 'pv-n') { S.pv.top = +t.value; S.dirty.pivot = true; renderTab('pivot'); return; }
    // Einstellungen
    if (t.dataset.sn !== undefined || t.dataset.sa !== undefined) {
      var key = t.dataset.sn !== undefined ? t.dataset.sn : t.dataset.sa, c = S.cfg.standorte[key] || (S.cfg.standorte[key] = {}), row = t.closest('tr');
      c.name = row.querySelector('[data-sn]').value.trim(); c.art = row.querySelector('[data-sa]').value; if (!c.name) delete S.cfg.standorte[key];
      einstellungGeaendert(false); return;
    }
    if (t.dataset.pg) { var pp = t.dataset.pg.split(':'); S.cfg.produktgruppen[+pp[0]][pp[1]] = t.value; einstellungGeaendert(pp[1] === 'muster'); return; }
    if (t.dataset.kg) { if (t.value.trim()) S.cfg.kartengruppen[t.dataset.kg] = t.value.trim(); else delete S.cfg.kartengruppen[t.dataset.kg]; einstellungGeaendert(false); return; }
    if (t.dataset.storno) { S.cfg.storno.art = t.value; einstellungGeaendert(false); return; }
    if (t.dataset.sw) { v = parseFloat(String(t.value).replace(',', '.')); if (!isNaN(v)) S.cfg.schwellen[t.dataset.sw] = v; einstellungGeaendert(false); return; }
    if (t.dataset.sp) { S.cfg.spalten[t.dataset.sp] = t.value.split(',').map(function (x) { return x.trim(); }).filter(Boolean); configSichern(); return; }
  });
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (t.id === 'var-q') varListe();
    else if (t.id === 'prod-q') { S.prodQ = t.value; S.dirty.produkte = true; var pos = t.selectionStart; renderTab('produkte'); var n = $('prod-q'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }
    else if (t.id === 'daten-q') { S.datenQ = t.value; S.dirty.daten = true; var pos2 = t.selectionStart; renderTab('daten'); var n2 = $('daten-q'); if (n2) { n2.focus(); n2.setSelectionRange(pos2, pos2); } }
  });
  // Dateien ablegen
  var drop = $('drop');
  ['dragenter', 'dragover'].forEach(function (ev) { document.addEventListener(ev, function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0) { e.preventDefault(); drop.classList.add('over'); } }); });
  ['dragleave', 'drop'].forEach(function (ev) { document.addEventListener(ev, function (e) { if (ev === 'dragleave' && e.relatedTarget) return; drop.classList.remove('over'); }); });
  document.addEventListener('drop', function (e) { if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) { e.preventDefault(); dateienLaden(e.dataTransfer.files); } });
  window.addEventListener('beforeprint', function () { if (S.ds) TABS.forEach(function (tb) { if (S.dirty[tb.id]) renderTab(tb.id); }); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') document.querySelectorAll('details.pop[open]').forEach(function (d) { d.removeAttribute('open'); }); });

  // Für Tests und Entwickler: Zugriff auf den Zustand
  window.__dash = { S: S, K: K, aktualisieren: aktualisieren, renderTab: renderTab, dateienLaden: dateienLaden, demoLaden: demoLaden };
})();

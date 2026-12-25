/* Scheda - la scheda analitico-descrittiva del vino, didattica e interattiva.
   Dati: window.AIS_SCHEDA (data/scheda.js, generato da tools/scheda_dati.py). Stile: css/scheda.css (prefisso sc-).

   Scheda.mount(el, { openText })   disegna la scheda dentro el; openText({ch, par, u:[...]}) apre il passaggio nel testo
   Scheda.unmount()                 toglie tutto (ascoltatori compresi)
   Scheda.open(id)                  apre la spiegazione di una parte, voce, serie o termine (id di AIS_SCHEDA)
   La compilazione e le scelte restano in memoria finché la pagina è aperta; niente passa dallo Store. */
(function () {
  'use strict';

  var D = null, IX = null;            // dati e indice per id
  var root = null, opt = {}, mq = null, timers = [];
  var ui = null;                      // elementi principali
  var ret = null;                     // elemento a cui restituire il fuoco
  var uid = 0;

  var S = {
    modo: 'esplora', testo: true, riv: {}, colore: '', tipo: '', parte: 'visivo',
    comp: {}, prima: null, aperto: null, pannello: true, prova: null, esiti: {}
  };

  /* ---------- utilità ---------- */
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function $(s, r) { return (r || root).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || root).querySelectorAll(s)); }
  function low(s) { return s.charAt(0).toLowerCase() + s.slice(1); }
  function lista(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' e ' + a[a.length - 1]; }
  function tablet() { return !!(mq && mq.matches); }

  function indice() {
    if (IX) return;
    D = window.AIS_SCHEDA;
    IX = { m: {}, voci: [], termini: [] };
    D.parti.forEach(function (p) {
      IX.m[p.id] = { k: 'parte', o: p }; IX.voci.push(p.id);
      p.voci.forEach(function (v) {
        IX.m[v.id] = { k: 'voce', o: v, p: p }; IX.voci.push(v.id);
        v.serie.forEach(function (s) {
          if (s.titolo) { IX.m['s:' + s.id] = { k: 'serie', o: s, v: v, p: p }; IX.voci.push('s:' + s.id); }
          s.termini.forEach(function (t, i) {
            IX.m[t.id] = { k: 'termine', o: t, i: i, s: s, v: v, p: p }; IX.termini.push(t.id);
          });
        });
      });
    });
  }

  /* ---------- icone (24x24, tratto) ---------- */
  var IC = {
    occhio: '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    naso: '<path d="M13.5 3c-.5 4-1.5 6.5-4.5 10-1.5 1.8-1.5 4 .8 4.5 1 .2 1.7.8 2.7 1.5 1.5 1 3.5.3 3.5-1.5"/><path d="M18.5 9c1.5 1.2-1.5 2.3 0 3.5M21 5.5c1.5 1.2-1.5 2.3 0 3.5"/>',
    bocca: '<path d="M2.5 11c3-3.5 5.5-5 7.5-5 .9 0 1.5.6 2 .6s1.1-.6 2-.6c2 0 4.5 1.5 7.5 5-2.5 5-6 7-9.5 7s-7-2-9.5-7z"/><path d="M2.5 11c4 .8 6.5 1 9.5 1s5.5-.2 9.5-1"/>',
    considerazioni: '<path d="M7 3h10v5a5 5 0 0 1-10 0zM12 13v6M8 21h8"/><path d="M17 5h3c0 3-1.5 4.5-3.5 5M7 5H4c0 3 1.5 4.5 3.5 5"/>',
    calice: '<path d="M7.5 3h9c1.5 6 0 10-4.5 11-4.5-1-6-5-4.5-11zM12 14v6M8 21h8M6.8 8h10.4"/>',
    limpidezza: '<path d="M12 3l1.6 5.4L19 10l-5.4 1.6L12 17l-1.6-5.4L5 10l5.4-1.6z"/><path d="M19 16v4M17 18h4M5 16v3M3.5 17.5h3"/>',
    colore: '<path d="M12 3s6.5 7 6.5 11.5a6.5 6.5 0 0 1-13 0C5.5 10 12 3 12 3z"/><path d="M9 15a3 3 0 0 0 3 3"/>',
    consistenza: '<path d="M4 4v9a8 8 0 0 0 16 0V4"/><path d="M4 7c2 0 2 5 4 5s2-5 4-5 2 5 4 5 2-5 4-5"/>',
    bollicine: '<circle cx="8" cy="18" r="2.5"/><circle cx="15" cy="14" r="2"/><circle cx="9" cy="10" r="1.7"/><circle cx="15" cy="6.5" r="1.3"/><circle cx="10" cy="4" r=".9"/>',
    intensita: '<path d="M7 20c-3-3 3-5 0-8s3-5 0-8M12 20c-3-3 3-5 0-8s3-5 0-8M17 20c-3-3 3-5 0-8s3-5 0-8"/>',
    descrittori: '<circle cx="12" cy="12" r="2.3"/><circle cx="12" cy="6.5" r="2.7"/><circle cx="17.2" cy="10.3" r="2.7"/><circle cx="15.2" cy="16.5" r="2.7"/><circle cx="8.8" cy="16.5" r="2.7"/><circle cx="6.8" cy="10.3" r="2.7"/>',
    complessita: '<circle cx="12" cy="12" r="2.5"/><circle cx="5" cy="6" r="2"/><circle cx="19" cy="6" r="2"/><circle cx="5" cy="18" r="2"/><circle cx="19" cy="18" r="2"/><path d="M6.5 7.3l3.6 3M17.5 7.3l-3.6 3M6.5 16.7l3.6-3M17.5 16.7l-3.6-3"/>',
    qualita: '<path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1L3.2 9.4l6.1-.8z"/>',
    dolcezza: '<path d="M4 9l8-4 8 4v7l-8 4-8-4zM4 9l8 4 8-4M12 13v7"/>',
    acidita: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="6.3"/><path d="M12 12V5.7M12 12l5.5 3.2M12 12l-5.5 3.2M12 12l5.5-3.2M12 12L6.5 8.8M12 12v6.3"/>',
    alcolicita: '<path d="M12 3c1 4 5.5 5.5 5.5 11a5.5 5.5 0 0 1-11 0c0-2 1-3.5 2-4.5.3 1.5 1 2.3 1.8 2.5C10 9 10.5 5.5 12 3z"/>',
    tannicita: '<path d="M2 12l2.5-5 3 10 3-10 3 10 3-10 3 10 2.5-5"/>',
    rotondita: '<path d="M2 9c3.5-4 6.5-4 10 0s6.5 4 10 0M2 16c3.5-4 6.5-4 10 0s6.5 4 10 0"/>',
    sapidita: '<path d="M9 3h6l1.5 4h-9zM7.5 7l-1 12a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2l-1-12"/><path d="M10.5 12h.01M13.5 12h.01M12 15h.01"/>',
    struttura: '<path d="M4 20V9l8-5 8 5v11zM4 13h16M12 4v16M4 20h16"/>',
    equilibrio: '<path d="M12 3v17M7 20h10M4 7h16M4 7l-2.5 6h5zM20 7l-2.5 6h5z"/>',
    persistenza: '<circle cx="12" cy="13" r="8"/><path d="M12 8.5V13l3 2M9.5 2.5h5"/>',
    evoluzione: '<path d="M3 20h18M4 17C7 5 17 5 20 17"/><circle cx="12" cy="8" r="1.7"/>',
    armonia: '<circle cx="12" cy="8.5" r="5"/><circle cx="8.5" cy="15" r="5"/><circle cx="15.5" cy="15" r="5"/>',
    aromatico: '<circle cx="9" cy="10" r="2.5"/><circle cx="15" cy="10" r="2.5"/><circle cx="12" cy="14.5" r="2.5"/><circle cx="12" cy="19.5" r="1.8"/><path d="M12 8V3c2-1 4-.5 5 1"/>',
    varietale: '<path d="M12 21v-7M12 14c-4 2-7 .5-8.5-2.5l2-1L4 7l3.5.3L9 3.5l3 2.5 3-2.5 1.5 3.8L20 7l-1.5 3.5 2 1C19 14.5 16 16 12 14z"/>',
    fruttato: '<circle cx="8" cy="17" r="4"/><circle cx="16.5" cy="16" r="4"/><path d="M8.5 13c.5-5 3-8 7-10M16 12c-.5-4-.5-6.5-.5-9 2.5 0 4.5 1 5 3-2 .8-4 .3-5-3"/>',
    floreale: '<circle cx="12" cy="9" r="2"/><path d="M12 7c-2-4 2-4 0 0zM12 7c-1.5-3.5 0-4.5 0-4.5S13.5 3.5 12 7zM14 9c3.5-1.5 4.5 0 4.5 0S17.5 10.5 14 9zM10 9c-3.5-1.5-4.5 0-4.5 0S6.5 10.5 10 9zM12 11c-1.5 3 0 4 0 4s1.5-1 0-4zM12 15v7M12 20c2.5 0 4-1 4.5-3-2.5 0-4 1-4.5 3z"/>',
    vegetale: '<path d="M4 20C4 9 10 4 20 4c0 10-5 15-13 14M4 20c2-5 6-9 11-11"/>',
    fragrante: '<path d="M3 9h11a3 3 0 1 0-3-3M3 13h15a3 3 0 1 1-3 3M3 17h7a2.5 2.5 0 1 1-2.5 2.5"/>',
    speziato: '<path d="M12 12l-1.8-8.5L12 2l1.8 1.5zM12 12l8-3.5.6 2.2-1.6 1.6zM12 12l5 7-2 1.2-2-1zM12 12l-5 7 2 1.2 2-1zM12 12L4 8.5l-.6 2.2L5 12.3z"/>',
    pasticceria: '<path d="M3 11c0-4 4-6 9-6s9 2 9 6c0 1.5-1 2.5-2 2.5V19H5v-5.5c-1 0-2-1-2-2.5zM9 9l1.5 2.5M13.5 8.5L15 11"/>',
    empireumatico: '<path d="M4 20l16-3M4 17l16 3M12 4c.7 3 4 4 4 7.5a4 4 0 0 1-8 0c0-1.5.7-2.5 1.5-3 .2 1 .6 1.5 1.2 1.6C10.5 8 11 6 12 4z"/>',
    chiudi: '<path d="M6 6l12 12M18 6L6 18"/>', prima: '<path d="M15 5l-7 7 7 7"/>', dopo: '<path d="M9 5l7 7-7 7"/>',
    libro: '<path d="M12 6c-2-1.5-5-2-9-2v14c4 0 7 .5 9 2 2-1.5 5-2 9-2V4c-4 0-7 .5-9 2zM12 6v14"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.8v.01"/>', dado: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8.5 8.5h.01M15.5 15.5h.01M12 12h.01M15.5 8.5h.01M8.5 15.5h.01"/>',
    si: '<path d="M4.5 12.5l5 5 10-11"/>', esplora: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/>', compila: '<path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3"/>',
    prova: '<path d="M9 4h6v3H9zM9 5.5H6V21h12V5.5h-3M9 13l2 2 4-4"/>'
  };
  function ic(n, c) { return '<svg class="sc-ic ' + (c || '') + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + (IC[n] || IC.calice) + '</svg>'; }

  /* ---------- illustrazioni ---------- */
  var BOWL = 'M54 14C40 50 34 96 80 114C126 96 120 50 106 14Z';
  function svg(b, l) { return '<svg class="sc-ill" viewBox="0 0 160 190" role="img" aria-label="' + esc(l || 'Illustrazione') + '">' + b + '</svg>'; }
  function wide(b, l) { return '<svg class="sc-ill sc-ill-w" viewBox="0 0 320 150" role="img" aria-label="' + esc(l || 'Illustrazione') + '">' + b + '</svg>'; }
  function calice(liq, dentro, fuori, dietro) {
    var id = 'sc-c' + (++uid);
    return (dietro || '') + '<defs><clipPath id="' + id + '"><path d="' + BOWL + '"/></clipPath></defs>' +
      '<g clip-path="url(#' + id + ')">' + liq + (dentro || '') + '</g>' +
      '<path class="sc-gl" d="' + BOWL + '"/><path class="sc-gl" d="M80 114V172M52 176Q80 166 108 176"/>' + (fuori || '');
  }
  function liquido(tinta, o) { return '<rect x="20" y="56" width="120" height="70" fill="' + tinta + '" opacity="' + (o || 1) + '"/><ellipse cx="80" cy="56" rx="37" ry="5" fill="#fff" opacity=".35"/>'; }

  function bolle(n, dur, r, svanisce) {
    var h = '', posti = [80, 66, 95, 58, 103, 73, 88, 51, 110], passo = r > 3 ? 13 : r > 2 ? 11 : 9;
    for (var i = 0; i < n; i++) {
      var x = posti[i % 9], g = '', base = 108 - Math.abs(x - 80) * 0.45;
      for (var y = base, j = 0; y > 60; y -= passo, j++) {
        g += '<circle cx="' + x + '" cy="' + y.toFixed(1) + '" r="' + (r * (0.65 + 0.35 * Math.min(1, j / 5))).toFixed(2) + '"/>';
      }
      h += '<g class="sc-cat" style="--p:-' + passo + 'px;animation-duration:' + (dur * (1 + i % 3 * 0.12)).toFixed(2) + 's">' + g + '</g>';
    }
    return '<g class="sc-bolle' + (svanisce ? ' sc-sv' + svanisce : '') + '">' + h + '</g>';
  }

  var ILL = {
    limpidezza: function (i) {
      var tx = [0, .35, .7, .9, 1][i], d = '';
      if (i === 0) d = '<rect x="20" y="56" width="120" height="70" fill="#cfc6a8" opacity=".75"/>' + punti(26, 1.8, '#8d8466');
      if (i === 1) d = punti(7, 1.5, '#8d8466');
      if (i >= 3) d = '<path d="M58 62C54 78 58 92 68 102" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".85"/>';
      var raggi = i === 4 ? '<g class="sc-luccica"><path d="M112 40l3 9 9 3-9 3-3 9-3-9-9-3 9-3z"/><path d="M44 78l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/></g>' : '';
      return svg(calice(liquido('#ecd987', .8), '<g class="sc-righe" opacity="' + tx + '"><path d="M52 72h56M56 82h48M60 92h40"/></g>' + d, raggi), 'Calice: quanto si vedono le righe attraverso il vino');
    },
    colore: function (i, t) {
      if (!t || !t.tinta) return wide(D && IX.m.colore.o.serie.map(function (s, k) {
        return s.termini.map(function (x, j) { return '<g transform="translate(' + (30 + j * 54) + ' ' + (4 + k * 48) + ') scale(.3)"><path d="' + BOWL + '" fill="' + x.tinta + '"/><path class="sc-gl" style="stroke-width:7" d="' + BOWL + 'M80 114V140"/></g>'; }).join('');
      }).join(''), 'Le quindici tonalità della scheda, tinte indicative');
      return svg(calice('<g class="sc-incl">' + liquido(t.tinta) + '<ellipse cx="80" cy="57" rx="42" ry="7" fill="#fff" opacity=".38"/><ellipse cx="80" cy="84" rx="20" ry="13" fill="#000" opacity=".07"/></g>'), 'Calice di vino, tonalità ' + low(t.t) + ' (tinta indicativa)');
    },
    consistenza: function (i) {
      var d = [1.7, 2.9, 4.6][i], a = [9, 7, 4][i];
      return svg(calice('<g class="sc-ruota" style="--a:' + a + 'deg;animation-duration:' + d + 's">' + liquido('#a5142c', .85) + '</g>',
        '<g class="sc-arch"><path d="M46 54q5-22 10 0q5-24 11 0q6-22 12 0q6-24 12 0q5-22 11 0q5-20 10 0"/><path class="sc-lacr" d="M56 40v9M79 40v9M102 40v9"/></g>'), 'Calice in roteazione: più il vino è viscoso, più il movimento è lento');
    },
    bollicine: function (i, t, r) {
      var n = 6, d = 1.1, g = 2, s = 0, sid = r && r.s ? r.s.id : '';
      if (sid === 'numero') n = [2, 5, 9][i];
      if (sid === 'velocita') d = [.45, 1.1, 2.6][i];
      if (sid === 'grana') g = [4.2, 2.6, 1.3][i];
      if (sid === 'persistenza-bollicine') s = [1, 2, 0][i];
      if (sid === 'effervescenza-gusto') { n = [2, 4, 6, 8, 9][i]; d = [1.8, 1.4, 1, .7, .45][i]; g = [1.4, 1.8, 2.2, 2.6, 3.2][i]; }
      return svg(calice(liquido('#ecd987', .85), bolle(n, d, g, s)), 'Calice con bollicine che salgono in catenelle');
    },
    intensita: function (i) {
      var h = '';
      for (var k = 0; k <= i; k++) h += [80, 62, 98].slice(0, 1 + k).map(function (x, j) { return '<path class="sc-onda" style="animation-delay:' + (k * .4 + j * .2) + 's" d="M' + (x + (k % 2 ? 6 : -4)) + ' ' + (54 - k * 14) + 'c-7-6 7-9 0-15"/>'; }).join('');
      return svg('<g transform="translate(0 10)">' + calice(liquido('#a5142c', .85), '', h) + '</g>', 'Calice con onde di profumo: ' + (i + 1) + ' su 3');
    },
    descrittori: function (i, t) {
      if (t && IC[t.id]) return '<div class="sc-fam">' + ic(t.id) + '</div>';
      return '<div class="sc-fam sc-fam-t">' + ['aromatico', 'varietale', 'fruttato', 'floreale', 'vegetale', 'fragrante', 'speziato', 'pasticceria', 'empireumatico'].map(function (x) { return ic(x); }).join('') + '</div>';
    },
    complessita: function (i) {
      var f = ['fruttato', 'floreale', 'speziato', 'vegetale', 'pasticceria', 'empireumatico', 'aromatico', 'fragrante', 'varietale'], n = [2, 5, 9][i], h = '';
      for (var k = 0; k < n; k++) h += '<g class="sc-pop" style="animation-delay:' + k * .08 + 's"><g class="sc-ics" transform="translate(' + (160 - Math.min(5, n - Math.floor(k / 5) * 5) * 30 + 10 + k % 5 * 60) + ' ' + ((n > 5 ? 22 : 54) + Math.floor(k / 5) * 60) + ') scale(1.7)">' + IC[f[k]] + '</g></g>';
      return wide(h, n + ' riconoscimenti di famiglie diverse');
    },
    scala: function (i, t, r) {
      var n = r.s.termini.length, h = '', w = 280 / n;
      for (var k = 0; k < n; k++) h += '<rect class="' + (k <= i ? 'sc-on' : 'sc-of') + '" x="' + (20 + k * w + 4) + '" y="' + (120 - (k + 1) * (90 / n)) + '" width="' + (w - 8) + '" height="' + ((k + 1) * (90 / n)) + '" rx="4"/>';
      return wide(h + '<path class="sc-gl" d="M16 122h288"/><g class="sc-ics sc-segna" transform="translate(' + (20 + i * w + w / 2 - 12) + ' ' + (92 - (i + 1) * (90 / n)) + ')">' + IC[r.v.icona] + '</g>', 'Gradino ' + (i + 1) + ' su ' + n);
    },
    alcolicita: function (i) { return centro('alcolicita', 2.2 + i * .8, 'sc-fiamma', 'Una fiamma che cresce: grado ' + (i + 1) + ' su 5'); },
    acidita: function (i) {
      var h = ''; for (var k = 0; k <= i; k++) h += '<path class="sc-goccia" style="animation-delay:' + k * .3 + 's" d="M' + (170 + k * 28) + ' 48c7 10 9 14 9 18a9 9 0 0 1-18 0c0-4 2-8 9-18z"/>';
      return wide('<g class="sc-ics" transform="translate(40 30) scale(3.8)" style="stroke-width:1.1">' + IC.acidita + '</g>' + h, 'Salivazione crescente: ' + (i + 1) + ' su 5');
    },
    dolcezza: function (i) {
      var h = ''; for (var k = 0; k < 4; k++) h += '<g class="' + (k < i ? 'sc-on' : 'sc-vuoto') + '"><rect x="' + (34 + k * 66) + '" y="52" width="50" height="50" rx="7"/></g>';
      return wide(h + '<path class="sc-gl" d="M20 106h280"/>', i ? i + ' zollette su 4' : 'Nessuna zolletta');
    },
    tannicita: function (i) {
      var a = 5 + i * 11, p = 'M10 75'; for (var x = 10, k = 0; x < 310; x += 15, k++) p += 'L' + (x + 15) + ' ' + (75 + (k % 2 ? a : -a));
      return wide('<path class="sc-tr" d="' + p + '"/>', 'Superficie sempre più ruvida: ' + (i + 1) + ' su 5');
    },
    rotondita: function (i) {
      return wide('<path class="sc-tr sc-morb" style="stroke-width:' + (4 + i * 7) + '" d="M-150 75c25-30 50-30 75 0s50 30 75 0 50-30 75 0 50 30 75 0 50-30 75 0 50 30 75 0 50-30 75 0"/>', 'Onda sempre più avvolgente: ' + (i + 1) + ' su 5');
    },
    sapidita: function (i) {
      var h = '', n = [2, 5, 9, 14, 20][i];
      for (var k = 0; k < n; k++) h += '<rect class="sc-on" x="' + (24 + (k * 67) % 270) + '" y="' + (24 + (k * 41) % 95) + '" width="13" height="13" rx="2" transform="rotate(' + (k * 37 % 90) + ' ' + (30 + (k * 67) % 270) + ' ' + (30 + (k * 41) % 95) + ')"/>';
      return wide(h, 'Cristalli di sale: ' + (i + 1) + ' su 5');
    },
    struttura: function (i) {
      return svg(calice(liquido('#a5142c', [.35, .65, .95][i]), punti([12, 30, 60][i], 2, '#fff')), 'Calice sempre più ricco di componenti: ' + (i + 1) + ' su 3');
    },
    equilibrio: function (i) { return bil([-13, -6, 0][i]); },
    persistenza: function (i) {
      var x = function (s) { return 20 + s * 14; }, f = [8, 14, 19][i];
      return wide('<rect class="sc-of" x="20" y="58" width="280" height="24" rx="12"/><rect class="sc-on sc-tempo" x="20" y="58" width="' + (f * 14) + '" height="24" rx="12"/>' +
        '<path class="sc-gl" d="M' + x(9) + ' 50v40M' + x(10) + ' 50v40M' + x(14) + ' 50v40"/><g class="sc-lab"><text x="' + (x(9) - 5) + '" y="108" text-anchor="end">meno di 9 s</text><text x="' + x(12) + '" y="40" text-anchor="middle">10-14 s</text><text x="' + (x(14) + 5) + '" y="108">oltre 14 s</text></g>', 'Durata in secondi');
    },
    evoluzione: function (i, t) {
      return wide('<path class="sc-gl" d="M14 128h292"/><path class="sc-par" d="M20 124C90 -10 230 -10 300 124"/>' +
        '<g class="sc-lab sc-lab-m"><text x="20" y="144">acerbo</text><text x="300" y="144" text-anchor="end">vecchio</text></g>' +
        '<g class="sc-lab"><circle class="' + (t && i === 0 ? 'sc-qui' : 'sc-pt') + '" cx="86" cy="48" r="8"/><text x="70" y="40" text-anchor="end">pronto</text><circle class="' + (t && i === 1 ? 'sc-qui' : 'sc-pt') + '" cx="160" cy="24" r="8"/><text x="160" y="54" text-anchor="middle">maturo</text></g>', 'La parabola evolutiva: acerbo, pronto, maturo, vecchio');
    },
    armonia: function (i) {
      var d = [50, 28, 10][i];
      return wide('<g class="sc-cerchi"><circle cx="' + (160 - d) + '" cy="75" r="40"/><circle cx="160" cy="75" r="40"/><circle cx="' + (160 + d) + '" cy="75" r="40"/></g><g class="sc-lab"><text x="160" y="144" text-anchor="middle">vista, olfatto, gusto</text></g>', 'Tre fasi sempre più concordi: ' + (i + 1) + ' su 3');
    }
  };
  function punti(n, r, c) {
    var h = ''; for (var k = 0; k < n; k++) h += '<circle cx="' + (48 + (k * 37) % 65) + '" cy="' + (62 + (k * 23) % 48) + '" r="' + r + '" fill="' + c + '" opacity=".7"/>'; return h;
  }
  function centro(n, s, c, l) { return wide('<g transform="translate(160 142)"><g class="' + c + '"><g class="sc-ics" style="stroke-width:' + (3.5 / s).toFixed(2) + '" transform="scale(' + s + ') translate(-12 -20)">' + IC[n] + '</g></g></g>', l); }
  function bil(a) {
    return wide('<g transform="translate(160 44)"><path class="sc-gl" d="M0 0v88M-34 88h68"/><g class="sc-asta" style="transform:rotate(' + a + 'deg)"><path class="sc-tr2" d="M-100 0h200"/><circle class="sc-pt" cx="-100" cy="0" r="15"/><circle class="sc-pt" cx="100" cy="0" r="15"/></g><circle class="sc-qui" r="6"/></g>' +
      '<g class="sc-lab"><text x="52" y="128" text-anchor="middle">morbidezze</text><text x="268" y="128" text-anchor="middle">durezze</text></g>', 'Bilancia tra morbidezze e durezze');
  }
  function illustra(r) {
    if (r.k === 'parte') return '<div class="sc-fam">' + ic(r.o.icona) + '</div>';
    var v = r.k === 'voce' ? r.o : r.v, s = r.s || (r.k === 'serie' ? r.o : v.serie[0]);
    var t = r.k === 'termine' ? r.o : null, i = t ? r.i : Math.floor(s.termini.length / 2);
    if (v.id === 'stato' && !t) i = 1;
    if (v.id === 'equilibrio' && !t) i = 2;
    var f = ILL[v.icona] || ILL.scala;
    return f(i, t, { v: v, s: v.id === 'effervescenza-vista' && r.k === 'voce' ? null : s });
  }

  /* ---------- pertinenza (filtro del vino) ---------- */
  function pertinente(v, s) {
    if (v.tipo && S.tipo && v.tipo !== S.tipo) return false;
    return !(s && s.vino && S.colore && s.vino !== S.colore);
  }
  function chiave(r) { return r.v.id === 'effervescenza-vista' ? r.s.id : r.v.id; }

  /* ---------- disegno del modulo ---------- */
  function bottoneTermine(t) {
    return '<button type="button" class="sc-t" data-t="' + t.id + '"><span class="sc-cas" aria-hidden="true">' + ic('si') + '</span>' +
      (t.tinta ? '<span class="sc-tin" style="background:' + t.tinta + '" aria-hidden="true"></span>' : '') + '<span class="sc-tx">' + esc(t.t) + '</span></button>';
  }
  function htmlVoce(v) {
    var largh = v.serie.length;
    return '<section class="sc-v sc-col' + largh + ' sc-c-' + v.colore + '" data-voce="' + v.id + '" aria-label="' + esc(v.titolo) + '">' +
      '<button type="button" class="sc-vh" data-apri="' + v.id + '">' + ic(v.icona) + '<span>' + esc(v.titolo) + (v.nota ? '<small>' + esc(v.nota) + '</small>' : '') + '</span>' + ic('info', 'sc-i') + '</button>' +
      '<p class="sc-no" hidden></p><div class="sc-serie">' + v.serie.map(function (s) {
        return '<div class="sc-s" data-serie="' + s.id + '">' + (s.titolo ? '<button type="button" class="sc-sh" data-apri="s:' + s.id + '">' + esc(s.titolo) + '</button>' : '') +
          '<div class="sc-ts">' + s.termini.map(bottoneTermine).join('') + '</div></div>';
      }).join('') + '</div></section>';
  }
  function htmlModulo() {
    return '<div class="sc-mod"><header class="sc-int"><p>' + esc(D.ente) + '</p><h2><button type="button" class="sc-tit" data-apri="scheda">' + esc(D.titolo) + ic('info', 'sc-i') + '</button></h2></header>' +
      D.parti.map(function (p, i) {
        var q = D.parti[i + 1];
        return '<section class="sc-p" data-parte="' + p.id + '" aria-label="' + esc(p.titolo) + '"><h3><button type="button" class="sc-ph" data-apri="' + p.id + '">' + ic(p.icona) + '<span>' + esc(p.titolo) + '</span>' + ic('info', 'sc-i') + '</button></h3>' +
          '<div class="sc-vv">' + p.voci.map(htmlVoce).join('') + '</div>' +
          (q ? '<button type="button" class="sc-b sc-avanti" data-parte-vai="' + q.id + '">Continua: ' + esc(low(q.titolo)) + ic('dopo') + '</button>' : '') + '</section>';
      }).join('') +
      '<footer class="sc-leg"><span>Colori delle voci</span>' + D.legenda.map(function (l) { return '<span class="sc-c-' + l.colore + '"><i aria-hidden="true"></i>' + esc(l.voci) + '</span>'; }).join('') + '</footer></div>';
  }
  function chip(k, v, t) { return '<button type="button" class="sc-chip" data-f="' + k + '" data-v="' + v + '" aria-pressed="false">' + t + '</button>'; }
  function htmlTutto() {
    var brevi = { visivo: 'Vista', olfattivo: 'Olfatto', gusto: 'Gusto', finali: 'Finali' };
    return '<div class="sc"><div class="sc-barra"><div class="sc-seg" role="group" aria-label="Modalità">' +
      [['esplora', 'Esplora'], ['compila', 'Compila'], ['prova', 'Mettiti alla prova']].map(function (m) { return '<button type="button" data-modo="' + m[0] + '" aria-pressed="false">' + ic(m[0]) + '<span>' + m[1] + '</span></button>'; }).join('') + '</div>' +
      '<div class="sc-ctl"><button type="button" class="sc-sw" role="switch" data-testo aria-checked="true"><i aria-hidden="true"></i><span>Testo acceso</span></button>' +
      '<div class="sc-fil" role="group" aria-label="Tipo di vino">' + chip('colore', 'bianco', 'Bianco') + chip('colore', 'rose', 'Rosé') + chip('colore', 'rosso', 'Rosso') +
      '<span class="sc-sep" aria-hidden="true"></span>' + chip('tipo', 'fermo', 'Fermo') + chip('tipo', 'mosso', 'Spumante o frizzante') + '</div></div>' +
      '<p class="sc-stato" role="status"></p></div>' +
      '<div class="sc-corpo"><div class="sc-sx"><div class="sc-tab" role="group" aria-label="Parti della scheda">' + D.parti.map(function (p) { return '<button type="button" data-parte-vai="' + p.id + '" aria-pressed="false">' + ic(p.icona) + '<span>' + brevi[p.id] + '</span></button>'; }).join('') + '</div>' +
      htmlModulo() + '<section class="sc-rie" aria-label="Riepilogo" hidden></section></div>' +
      '<div class="sc-prova" hidden></div>' +
      '<div class="sc-velo" hidden></div><aside class="sc-pan" hidden></aside></div></div>';
  }

  /* ---------- aggiornamento ---------- */
  function visibile(id) { return S.testo || S.riv[id]; }
  function scelto(id) { var r = IX.m[id]; return (S.comp[chiave(r)] || []).indexOf(id) >= 0; }

  function aggiorna() {
    var sc = ui.sc, comp = S.modo === 'compila', prova = S.modo === 'prova';
    sc.className = 'sc sc-m-' + S.modo + (S.testo ? '' : ' sc-spento') + (ui.pan.hidden ? '' : ' sc-conpan');
    $$('[data-modo]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.modo === S.modo)); });
    $$('.sc-tab button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.parteVai === S.parte)); });
    $$('.sc-p').forEach(function (p) { p.classList.toggle('sc-qui-p', p.dataset.parte === S.parte); });
    $('.sc-ctl').hidden = prova;
    var sw = $('[data-testo]');
    sw.setAttribute('aria-checked', String(S.testo));
    sw.lastChild.textContent = S.testo ? 'Testo acceso' : 'Testo spento';
    $$('[data-f]').forEach(function (b) { b.setAttribute('aria-pressed', String(S[b.dataset.f] === b.dataset.v)); });
    $$('.sc-v').forEach(function (e) {
      var v = IX.m[e.dataset.voce].o, ok = pertinente(v), no = $('.sc-no', e);
      e.classList.toggle('sc-off', !ok);
      no.hidden = ok; no.textContent = ok ? '' : 'Non si valuta: ' + v.nota + '.';
      $$('.sc-s', e).forEach(function (se, i) { se.classList.toggle('sc-off', ok && !pertinente(v, v.serie[i])); });
    });
    $$('.sc-mod .sc-t').forEach(function (b) { statoTermine(b, comp); });
    $('.sc-sx').hidden = prova;
    ui.prova.hidden = !prova;
    var att = [S.colore && { bianco: 'bianco', rose: 'rosé', rosso: 'rosso' }[S.colore], S.tipo && (S.tipo === 'fermo' ? 'fermo' : 'spumante o frizzante')].filter(Boolean);
    $('.sc-stato').textContent = prova ? '' : (comp ? 'Tocca un termine per voce; tra i descrittori puoi sceglierne più di uno. ' : !S.testo ? 'Tocca una casella per rivelare il termine. ' : att.length ? '' : 'Tocca una parte, una voce o un termine per sapere che cos\'è. ') +
      (att.length ? 'Vino ' + att.join(', ') + ': ' + (S.tipo ? 'si valuta ' + (S.tipo === 'fermo' ? 'la consistenza' : 'l\'effervescenza, non la consistenza') + '.' : 'accesi i colori pertinenti.') : '');
    riepilogo();
  }
  function statoTermine(b, comp) {
    var id = b.dataset.t, r = IX.m[id], vis = visibile(id), on = comp && scelto(id);
    b.classList.toggle('sc-nas', !vis);
    b.classList.toggle('sc-sel', on);
    b.classList.toggle('sc-ap', !comp && S.aperto === id);
    $('.sc-tx', b).innerHTML = vis ? esc(r.o.t).replace('/', '/<wbr>') : '';
    if (vis) b.removeAttribute('aria-label');
    else b.setAttribute('aria-label', 'Termine ' + (r.i + 1) + ' di ' + r.s.termini.length + ' nascosto, ' + r.v.titolo + (r.s.titolo ? ', ' + r.s.titolo : '') + '. Tocca per rivelarlo');
    if (comp) b.setAttribute('aria-pressed', String(on)); else b.removeAttribute('aria-pressed');
    b.disabled = comp && !pertinente(r.v, r.s);
  }

  /* ---------- compilazione ---------- */
  function scegli(id) {
    var r = IX.m[id], k = chiave(r), a = S.comp[k] || [], i = a.indexOf(id);
    S.prima = null;
    if (i >= 0) a = a.filter(function (x) { return x !== id; });
    else a = r.v.multipla ? a.concat(id) : [id];
    if (a.length) S.comp[k] = a; else delete S.comp[k];
    if (i < 0) {                                  // la scelta dice già di che vino si tratta
      if (r.s.vino && !S.colore) S.colore = r.s.vino;
      if (r.v.tipo && !S.tipo) S.tipo = r.v.tipo;
      ripulisci();
    }
    aggiorna();
    if (i < 0 && tablet() && S.pannello) apri(id, { quieto: true });
  }
  function ripulisci() {
    Object.keys(S.comp).forEach(function (k) {
      var a = S.comp[k].filter(function (id) { var r = IX.m[id]; return pertinente(r.v, r.s); });
      if (a.length) S.comp[k] = a; else delete S.comp[k];
    });
  }
  function righe() {
    var n = [];
    D.parti.forEach(function (p) {
      p.voci.forEach(function (v) {
        if (v.tipo && v.tipo !== S.tipo) return;
        if (v.id === 'effervescenza-vista') v.serie.forEach(function (s) { n.push(s.id); }); else n.push(v.id);
      });
    });
    return n;
  }
  function detto(k) { return (S.comp[k] || []).map(function (id) { return IX.m[id].o.t.toLowerCase(); }); }
  function frasi() {
    var g = function (ks) { return ks.reduce(function (a, k) { return a.concat(detto(k)); }, []); }, out = [], a, b;
    a = g(['limpidezza', 'colore', 'consistenza']);
    b = [];
    if (S.comp.numero) b.push('le catenelle sono ' + detto('numero')[0]);
    if (S.comp.velocita) b.push('l\'ascesa è ' + detto('velocita')[0]);
    var boll = g(['grana', 'persistenza-bollicine']);
    if (boll.length) b.push('le bollicine sono ' + lista(boll));
    var x = lista(b);
    if (a.length || b.length) out.push(['visivo', (a.length ? 'il vino è ' + lista(a) + '. ' : '') + (x ? x.charAt(0).toUpperCase() + x.slice(1) + '.' : '')]);
    a = g(['intensita-olfattiva', 'complessita']); b = detto('descrittori');
    var q = detto('qualita-olfattiva'), t = [];
    if (a.length) t.push('il profumo è ' + lista(a) + '.');
    if (b.length) t.push((b.length > 1 ? 'Famiglie riconosciute: ' : 'Famiglia riconosciuta: ') + b.join(', ') + '.');
    if (q.length) t.push('Qualità olfattiva: ' + q[0] + '.');
    if (t.length) out.push(['olfattivo', t.join(' ')]);
    a = g(['dolcezza', 'acidita', 'alcolicita', 'tannicita', 'rotondita', 'sapidita']); t = [];
    if (a.length) t.push('il vino è ' + lista(a) + '.');
    if (S.comp['effervescenza-gusto']) t.push('Effervescenza ' + detto('effervescenza-gusto')[0] + '.');
    a = g(['intensita-gusto', 'struttura', 'equilibrio', 'persistenza']);
    if (a.length) t.push('Nell\'insieme è ' + lista(a) + '.');
    q = detto('qualita-gusto');
    if (q.length) t.push('Qualità gusto-olfattiva: ' + q[0] + '.');
    if (t.length) out.push(['gusto', t.join(' ')]);
    a = g(['stato', 'armonia']); q = detto('qualita-complessiva'); t = [];
    if (a.length) t.push('il vino è ' + lista(a) + '.');
    if (q.length) t.push('Qualità complessiva: ' + q[0] + '.');
    if (t.length) out.push(['finali', t.join(' ')]);
    return out;
  }
  function riepilogo() {
    var e = ui.rie;
    e.hidden = S.modo !== 'compila';
    if (e.hidden) return;
    var rr = righe(), n = rr.filter(function (k) { return S.comp[k]; }).length, f = frasi(), avv = [];
    if (S.tipo === 'mosso') Object.keys(S.comp).forEach(function (k) { S.comp[k].forEach(function (id) { var t = IX.m[id].o; if (t.sp && t.sp.raro) avv.push('<li><strong>' + esc(t.t) + '.</strong> ' + esc(t.sp.txt) + '</li>'); }); });
    e.innerHTML = '<h3>Riepilogo</h3><p class="sc-mut">Righe compilate: ' + n + ' su ' + rr.length + '.' + (S.tipo ? '' : ' Indica se il vino è fermo oppure spumante o frizzante per aggiungere consistenza o effervescenza.') + '</p>' +
      '<div class="sc-pro" aria-hidden="true"><i style="width:' + Math.round(100 * n / rr.length) + '%"></i></div>' +
      (f.length ? '<dl>' + f.map(function (x) { return '<dt>' + esc(IX.m[x[0]].o.titolo) + '</dt><dd>' + esc(x[1].charAt(0).toUpperCase() + x[1].slice(1)) + '</dd>'; }).join('') + '</dl>' : '<p>La descrizione del vino si compone qui, mentre scegli i termini.</p>') +
      (avv.length ? '<div class="sc-avv"><p><strong>Da ricontrollare per uno spumante o un frizzante</strong></p><ul>' + avv.join('') + '</ul></div>' : '') +
      '<div class="sc-az">' + (f.length ? '<button type="button" class="sc-b" data-azzera>Azzera la scheda</button>' : '') + (S.prima ? '<button type="button" class="sc-b" data-ripristina>Annulla l\'azzeramento</button>' : '') + '</div>';
  }

  /* ---------- pannello di spiegazione ---------- */
  function leggi(o, t) { return '<button type="button" class="sc-lnk" data-testo-vai="' + o.par + '|' + o.ch + '|' + o.u.join(',') + '">' + ic('libro') + (t || 'Leggi') + '</button>'; }
  function blocco(t, c) { return c ? '<h4>' + t + '</h4>' + c : ''; }
  function rigaTermine(t, n) {
    var v = visibile(t.id);
    return '<li><button type="button" class="sc-rt' + (v ? '' : ' sc-nas') + '" data-riga="' + t.id + '"' + (v ? '' : ' aria-label="Termine ' + n + ' nascosto. Tocca per rivelarlo"') + '><b>' + n + '</b>' +
      (t.tinta ? '<span class="sc-tin" style="background:' + t.tinta + '" aria-hidden="true"></span>' : '') + '<span><strong>' + (v ? esc(t.t) : '') + '</strong><span>' + esc(t.def) + '</span></span></button></li>';
  }
  function scala(s, tit) { return blocco(tit || 'I termini in scala', '<ol class="sc-ol">' + s.termini.map(function (t, i) { return rigaTermine(t, i + 1); }).join('') + '</ol>'); }
  function sapere(o) { return o.sapere && o.sapere.length ? blocco('Da sapere', '<ul class="sc-ul">' + o.sapere.map(function (x) { return '<li>' + esc(x.txt) + ' ' + leggi(x) + '</li>'; }).join('') + '</ul>') : ''; }

  function contenuto(id) {
    if (id === 'scheda') return { tit: D.titolo, sopra: 'La scheda', o: D, h: '<div class="sc-fam">' + ic('calice') + '</div><p class="sc-def">' + esc(D.che_cose) + '</p>' + sapere(D) +
      blocco('Le quattro parti', '<div class="sc-leghi">' + D.parti.map(function (p) { return '<button type="button" class="sc-b" data-apri="' + p.id + '">' + ic(p.icona) + esc(p.titolo) + '</button>'; }).join('') + '</div>') };
    var r = IX.m[id], o = r.o, h = '<div class="sc-fig">' + illustra(r) + '</div>', sopra;
    if (r.k === 'parte') {
      sopra = 'Parte della scheda';
      h += '<p class="sc-def">' + esc(o.che_cose) + '</p>' + blocco('Come si fa', '<p>' + esc(o.come) + '</p>') + sapere(o) +
        blocco('Le voci', '<div class="sc-leghi">' + o.voci.map(function (v) { return '<button type="button" class="sc-b" data-apri="' + v.id + '">' + ic(v.icona) + esc(v.titolo) + '</button>'; }).join('') + '</div>');
    } else if (r.k === 'voce') {
      sopra = r.p.titolo + (o.nota ? ' - ' + o.nota : '');
      h += (o.gruppo ? '<p class="sc-tag">' + (o.gruppo === 'durezza' ? 'Fa parte delle durezze' : 'Fa parte delle morbidezze') + '</p>' : '') +
        '<p class="sc-def">' + esc(o.che_cose) + '</p>' + blocco('Come si valuta', '<p>' + esc(o.come) + '</p>') +
        (o.id === 'persistenza' ? crono() : '') + (o.bilancia ? bilancia(o) : '') +
        (o.multipla ? scala({ termini: o.serie.reduce(function (a, s) { return a.concat(s.termini); }, []) }, 'Le famiglie, nell\'ordine della scheda') :
          o.serie.length === 1 ? scala(o.serie[0]) : blocco(o.id === 'colore' ? 'Le tre serie' : 'I quattro aspetti', '<div class="sc-leghi">' + o.serie.map(function (s) { return '<button type="button" class="sc-b" data-apri="s:' + s.id + '">' + esc(s.titolo) + '</button>'; }).join('') + '</div>')) +
        sapere(o) + (o.legami.length ? blocco('Si collega a', '<ul class="sc-ul sc-legami">' + o.legami.map(function (l) { var w = IX.m[l.voce]; return '<li><button type="button" class="sc-lnk" data-apri="' + l.voce + '">' + ic(w.o.icona) + esc(w.o.titolo) + '</button><span>' + esc(l.txt) + '</span></li>'; }).join('') + '</ul>') : '');
    } else if (r.k === 'serie') {
      sopra = r.p.titolo + ' - ' + r.v.titolo;
      h += '<p class="sc-def">' + esc(o.che_cose) + '</p>' + scala(o);
    } else {
      sopra = r.v.titolo + (r.s.titolo ? ' - ' + r.s.titolo : '') + ' - termine ' + (r.i + 1) + ' di ' + r.s.termini.length;
      if (r.v.multipla) sopra = 'Descrittori - ' + r.s.etichetta;
      h += '<div class="sc-passi" role="group" aria-label="Scala della voce">' + r.s.termini.map(function (t, i) { return '<button type="button" data-apri="' + t.id + '" aria-label="' + (visibile(t.id) ? esc(t.t) : 'Termine ' + (i + 1)) + '"' + (t.id === id ? ' aria-current="true"' : '') + '><i>' + (i + 1) + '</i></button>'; }).join('') + '</div>' +
        '<p class="sc-def">' + esc(o.def) + '</p>' + (o.quando ? blocco('Quando si usa', '<p>' + esc(o.quando) + '</p>') : '') +
        (o.sp ? '<div class="sc-sp">' + ic('bollicine') + '<div><h4>In frizzanti e spumanti</h4><p>' + esc(o.sp.txt) + '</p>' + leggi(o.sp) + '</div></div>' : '') +
        (o.tinta ? '<p class="sc-mut">La tinta disegnata è indicativa.</p>' : '') +
        '<p><button type="button" class="sc-lnk" data-apri="' + (r.s.titolo ? 's:' + r.s.id : r.v.id) + '">' + ic(r.v.icona) + 'Tutta la voce: ' + esc(r.v.titolo) + '</button></p>';
    }
    return { tit: r.k === 'termine' ? o.t : o.titolo, sopra: sopra, o: r.k === 'serie' && !o.u ? r.v : o, h: h, col: r.k === 'voce' ? o.colore : r.v ? r.v.colore : '' };
  }

  function apri(id, q) {
    q = q || {};
    if (id !== 'scheda' && !IX.m[id]) return;
    fermaTimer();
    if (!root.contains(document.activeElement) || !ui.pan.contains(document.activeElement)) ret = document.activeElement && root.contains(document.activeElement) ? document.activeElement : ret;
    if (id !== 'scheda' && IX.m[id].k === 'termine') S.riv[id] = 1;
    S.aperto = id; S.pannello = true;
    var c = contenuto(id), seq = id !== 'scheda' && IX.m[id].k === 'termine' ? IX.termini : IX.voci, i = seq.indexOf(id);
    var nome = function (x) { return IX.m[x].k === 'termine' ? (visibile(x) ? IX.m[x].o.t : 'Termine nascosto') : IX.m[x].o.titolo; };
    var nav = function (x, k, t) { return '<button type="button" class="sc-nv" data-apri="' + (x || '') + '" data-nav="' + k + '"' + (x ? ' aria-label="' + t + ': ' + esc(nome(x)) + '"' : ' disabled aria-label="' + t + '"') + '>' + ic(k) + '</button>'; };
    ui.pan.className = 'sc-pan' + (c.col ? ' sc-c-' + c.col : '');
    ui.pan.innerHTML = '<div class="sc-pt-h"><div><p>' + esc(c.sopra) + '</p><h3 tabindex="-1" id="sc-pan-t">' + esc(c.tit) + '</h3></div><button type="button" class="sc-x" data-chiudi aria-label="Chiudi la spiegazione">' + ic('chiudi') + '</button></div>' +
      '<div class="sc-pt-b">' + c.h + '</div>' +
      '<div class="sc-pt-f">' + nav(i > 0 ? seq[i - 1] : '', 'prima', 'Precedente') +
      '<button type="button" class="sc-b sc-b1" data-testo-vai="' + c.o.par + '|' + c.o.ch + '|' + c.o.u.join(',') + '">' + ic('libro') + 'Apri nel testo</button>' + nav(seq[i + 1], 'dopo', 'Successivo') + '</div>';
    mostraPannello(true);
    $('.sc-pt-b', ui.pan).scrollTop = 0;
    aggiorna();
    if (!q.quieto) $('#sc-pan-t', ui.pan).focus({ preventScroll: true });
  }
  function mostraPannello(on) {
    var modale = on && !tablet();
    ui.pan.hidden = !on;
    ui.velo.hidden = !modale;
    ui.sc.classList.toggle('sc-conpan', on);
    if (modale) { ui.pan.setAttribute('role', 'dialog'); ui.pan.setAttribute('aria-modal', 'true'); }
    else { ui.pan.setAttribute('role', 'region'); ui.pan.removeAttribute('aria-modal'); }
    ui.pan.setAttribute('aria-labelledby', 'sc-pan-t');
    document.documentElement.classList.toggle('sc-lock', modale);
    [$('.sc-barra'), $('.sc-sx'), ui.prova].forEach(function (e) { e.inert = modale; });
  }
  function chiudi() {
    if (!ui || ui.pan.hidden) return;
    fermaTimer();
    S.aperto = null; S.pannello = false;
    mostraPannello(false);
    aggiorna();
    if (ret && ret.isConnected) ret.focus({ preventScroll: true });
    ret = null;
  }
  function vaiTesto(s) {
    var a = s.split('|');
    if (!tablet()) chiudi();
    document.documentElement.classList.remove('sc-lock');
    if (typeof opt.openText === 'function') opt.openText({ ch: a[1], par: a[0], u: a[2].split(',') });
  }

  /* ---------- interazioni nelle spiegazioni ---------- */
  function crono() { return '<div class="sc-gioco"><h4>Prova a contare</h4><p>Avvia quando deglutisci, ferma quando l\'insieme delle sensazioni svanisce.</p><div class="sc-crono"><output class="sc-num">0</output><span>secondi</span><button type="button" class="sc-b" data-crono>Avvia</button></div><p class="sc-esito" role="status"></p></div>'; }
  function cronometro(b) {
    var out = $('.sc-num', ui.pan), es = $('.sc-esito', ui.pan), t0;
    if (b.dataset.on) {
      fermaTimer(); delete b.dataset.on; b.textContent = 'Riprova';
      var s = +out.textContent, id = s < 9 ? 'mod-persistente' : s < 10 ? '' : s <= 14 ? 'persistente' : 'molto-persistente';
      es.innerHTML = id ? 'Con ' + s + ' secondi: <strong>' + esc(low(IX.m[id].o.t)) + '</strong>.' : 'Con 9 secondi sei tra due termini: il libro indica meno di 9 secondi per moderatamente persistente e da 10 a 14 per persistente.';
      return;
    }
    b.dataset.on = 1; b.textContent = 'Ferma'; es.textContent = ''; out.textContent = '0'; t0 = Date.now();
    timers.push(setInterval(function () { out.textContent = String(Math.min(60, Math.floor((Date.now() - t0) / 1000))); }, 200));
  }
  function fermaTimer() { timers.forEach(clearInterval); timers = []; }
  function bilancia(v) {
    var g = function (k) { return IX.m.gusto.o.voci.filter(function (x) { return x.gruppo === k; }).map(function (x) { return '<button type="button" class="sc-lnk" data-apri="' + x.id + '">' + ic(x.icona) + esc(x.titolo) + '</button>'; }).join(''); };
    return '<div class="sc-gioco"><h4>Che cosa sposta la bilancia</h4><div class="sc-leghi">' + v.bilancia.map(function (b) { return '<button type="button" class="sc-chip" data-bil="' + b.id + '" aria-pressed="false">' + esc(b.t) + '</button>'; }).join('') + '</div><p class="sc-esito" role="status">Tocca una condizione e guarda da che parte pende.</p>' +
      '<div class="sc-due"><div><strong>Morbidezze</strong>' + g('morbidezza') + '</div><div><strong>Durezze</strong>' + g('durezza') + '</div></div></div>';
  }
  function pesa(b) {
    var x = IX.m.equilibrio.o.bilancia.filter(function (y) { return y.id === b.dataset.bil; })[0], on = b.getAttribute('aria-pressed') !== 'true';
    $$('[data-bil]', ui.pan).forEach(function (y) { y.setAttribute('aria-pressed', String(on && y === b)); });
    $('.sc-asta', ui.pan).style.transform = 'rotate(' + (on ? (x.lato === 'durezza' ? 11 : -11) : 0) + 'deg)';
    $('.sc-esito', ui.pan).textContent = on ? x.txt : 'Tocca una condizione e guarda da che parte pende.';
  }

  /* ---------- mettiti alla prova ---------- */
  function serieProva() {
    var a = [];
    D.parti.forEach(function (p) { p.voci.forEach(function (v) { v.serie.forEach(function (s) { a.push({ id: s.id, s: s, v: v, p: p, tit: v.titolo + (s.titolo || s.etichetta ? ', ' + low(s.titolo || s.etichetta) : '') }); }); }); });
    return a;
  }
  function mescola(a) {
    var b = a.slice(), i, j, t, giri = 0;
    do { for (i = b.length - 1; i > 0; i--) { j = Math.floor(Math.random() * (i + 1)); t = b[i]; b[i] = b[j]; b[j] = t; } } while (++giri < 20 && b.every(function (x, k) { return x === a[k]; }));
    return b;
  }
  function avviaProva(id) {
    if (id === '?') { var a = serieProva().filter(function (x) { return x.s.termini.length > 2 && (!S.prova || S.prova.id !== x.id); }); id = a[Math.floor(Math.random() * a.length)].id; }
    var e = serieProva().filter(function (x) { return x.id === id; })[0], ok = e.s.termini.map(function (t) { return t.id; });
    S.prova = { id: id, tit: e.tit, parte: e.p.titolo, col: e.v.colore, ic: e.v.icona, ok: ok, pool: mescola(ok), messi: [], riv: {}, fine: false };
    disegnaProva('h3');
  }
  function disegnaProva(fuoco) {
    var P = S.prova, h;
    if (!P) {
      h = '<h3 tabindex="-1">Rimetti i termini in ordine</h3><p>Scegli una voce: i suoi termini si mescolano e tu li rimetti nell\'ordine della scheda.</p><button type="button" class="sc-b sc-b1" data-prova="?">' + ic('dado') + 'Una voce a caso</button>' +
        D.parti.map(function (p) {
          return '<h4>' + ic(p.icona) + esc(p.titolo) + '</h4><div class="sc-pg">' + serieProva().filter(function (x) { return x.p === p; }).map(function (x) {
            var e = S.esiti[x.id];
            return '<button type="button" class="sc-pv sc-c-' + x.v.colore + '" data-prova="' + x.id + '">' + ic(x.v.icona) + '<span>' + esc(x.tit) + '<small>' + (e ? 'Ultima prova: ' + e.ok + ' su ' + e.n : x.s.termini.length + ' termini') + '</small></span></button>';
          }).join('') + '</div>';
        }).join('');
    } else {
      var n = P.ok.length, giusti = P.ok.filter(function (id, i) { return P.messi[i] === id && !P.riv[id]; }).length, nriv = Object.keys(P.riv).length;
      h = '<button type="button" class="sc-lnk" data-prova-esci>' + ic('prima') + 'Tutte le voci</button><p class="sc-mut">' + esc(P.parte) + '</p><h3 tabindex="-1">' + esc(P.tit) + '</h3>' +
        (P.fine ? '<p class="sc-punti" role="status"><strong>' + giusti + ' su ' + n + '</strong> al posto giusto' + (nriv ? ', ' + nriv + (nriv > 1 ? ' rivelati' : ' rivelato') : '') + '.</p>' : '<p>Tocca i termini nell\'ordine della scheda, dal primo all\'ultimo. Tocca una casella per toglierlo.</p>') +
        '<ol class="sc-slot">' + P.ok.map(function (ok, i) {
          var m = P.messi[i], t = m && IX.m[m].o;
          if (P.fine) {
            var k = P.riv[m] ? 'riv' : m === ok ? 'si' : 'ko';
            return '<li class="sc-r-' + k + '"><b>' + (i + 1) + '</b><span><strong>' + esc(IX.m[ok].o.t) + '</strong><em>' + (k === 'riv' ? 'Rivelato' : k === 'si' ? 'Giusto' : 'Sbagliato: avevi messo ' + low(t.t)) + '</em><span>' + esc(IX.m[ok].o.def) + '</span></span></li>';
          }
          return '<li><b>' + (i + 1) + '</b><button type="button" data-togli="' + i + '"' + (t && !P.riv[m] ? '' : ' disabled') + ' aria-label="' + (t ? esc(t.t) + (P.riv[m] ? ', rivelato' : ', tocca per togliere') : 'Casella ' + (i + 1) + ' vuota') + '">' + (t ? esc(t.t) + (P.riv[m] ? ' <em>rivelato</em>' : '') : '') + '</button></li>';
        }).join('') + '</ol>';
      if (!P.fine) h += '<div class="sc-pool" role="group" aria-label="Termini da mettere in ordine">' + P.pool.filter(function (id) { return P.messi.indexOf(id) < 0; }).map(function (id) { return '<button type="button" class="sc-b" data-metti="' + id + '">' + esc(IX.m[id].o.t) + '</button>'; }).join('') + '</div>' +
        '<div class="sc-az"><button type="button" class="sc-b sc-b1" data-verifica' + (pieno(P) ? '' : ' disabled') + '>Verifica</button><button type="button" class="sc-b" data-rivela' + (pieno(P) ? ' disabled' : '') + '>Rivela il prossimo</button></div>';
      else h += '<div class="sc-az"><button type="button" class="sc-b sc-b1" data-prova="?">Un\'altra voce a caso</button><button type="button" class="sc-b" data-prova="' + P.id + '">Riprova</button></div>';
    }
    ui.prova.innerHTML = h;
    if (fuoco) { var f = $(fuoco, ui.prova) || $('h3', ui.prova); f.focus({ preventScroll: true }); if (fuoco === 'h3') ui.sc.scrollIntoView({ block: 'start' }); }
  }
  function pieno(P) { return P.ok.every(function (x, i) { return P.messi[i]; }); }
  function posto(P) { for (var i = 0; i < P.ok.length; i++) if (!P.messi[i]) return i; return -1; }
  function rivela() {
    var P = S.prova, i = posto(P), id = P.ok[i], j = P.messi.indexOf(id);
    if (j >= 0) P.messi[j] = null;                // era già stato messo altrove: torna al suo posto
    P.messi[i] = id; P.riv[id] = 1;
    disegnaProva(pieno(P) ? '[data-verifica]' : '[data-rivela]');
  }
  function verifica() {
    var P = S.prova; P.fine = true;
    S.esiti[P.id] = { ok: P.ok.filter(function (id, i) { return P.messi[i] === id && !P.riv[id]; }).length, n: P.ok.length };
    disegnaProva('h3');
  }

  /* ---------- eventi ---------- */
  function clic(ev) {
    var b = ev.target.closest('button, .sc-velo');
    if (!b || !root.contains(b)) return;
    var d = b.dataset, P = S.prova;
    if (b.classList.contains('sc-velo') || 'chiudi' in d) return chiudi();
    if (d.testoVai) return vaiTesto(d.testoVai);
    if (d.modo) {
      if (d.modo === S.modo) return;
      S.modo = d.modo; S.aperto = null; mostraPannello(false);
      if (S.modo === 'prova') { S.prova = null; aggiorna(); disegnaProva(); }
      else if (tablet() && S.pannello) apri('scheda', { quieto: true }); else aggiorna();
      return;
    }
    if ('testo' in d) { S.testo = !S.testo; S.riv = {}; if (!S.testo && S.aperto) { var x = S.aperto; if (IX.m[x] && IX.m[x].k === 'termine') x = IX.m[x].v.id; apri(x, { quieto: true }); } else if (S.aperto) apri(S.aperto, { quieto: true }); return aggiorna(); }
    if (d.f) { S[d.f] = S[d.f] === d.v ? '' : d.v; ripulisci(); return aggiorna(); }
    if (d.parteVai) {
      S.parte = d.parteVai; aggiorna();
      if (b.classList.contains('sc-avanti')) { ui.sc.querySelector('.sc-tab').scrollIntoView({ block: 'start' }); $('.sc-tab [data-parte-vai="' + S.parte + '"]').focus({ preventScroll: true }); }
      return;
    }
    if (d.t) {
      if (!visibile(d.t)) { S.riv[d.t] = 1; return aggiorna(); }
      return S.modo === 'compila' ? scegli(d.t) : apri(d.t);
    }
    if (d.riga) { if (visibile(d.riga)) return apri(d.riga); S.riv[d.riga] = 1; aggiorna(); var r = IX.m[d.riga], n = $('b', b).textContent; b.parentNode.outerHTML = rigaTermine(r.o, n); return $('[data-riga="' + d.riga + '"]', ui.pan).focus({ preventScroll: true }); }
    if (d.apri) {
      var nav = d.nav; apri(d.apri);
      if (nav) { var nb = $('[data-nav="' + nav + '"]', ui.pan); if (nb && !nb.disabled) nb.focus({ preventScroll: true }); }
      return;
    }
    if ('crono' in d) return cronometro(b);
    if (d.bil) return pesa(b);
    if ('azzera' in d) { S.prima = { comp: S.comp, colore: S.colore, tipo: S.tipo }; S.comp = {}; S.colore = S.tipo = ''; aggiorna(); return $('[data-ripristina]').focus({ preventScroll: true }); }
    if ('ripristina' in d) { S.comp = S.prima.comp; S.colore = S.prima.colore; S.tipo = S.prima.tipo; S.prima = null; aggiorna(); return $('[data-azzera]').focus({ preventScroll: true }); }
    if (d.prova) return avviaProva(d.prova);
    if ('provaEsci' in d) { S.prova = null; return disegnaProva('h3'); }
    if (d.metti) { P.messi[posto(P)] = d.metti; return disegnaProva(pieno(P) ? '[data-verifica]' : '[data-metti]'); }
    if (d.togli) { P.messi[+d.togli] = null; return disegnaProva('[data-metti]'); }
    if ('rivela' in d) return rivela();
    if ('verifica' in d) return verifica();
  }
  function tasto(ev) {
    if (!ui || ui.pan.hidden) return;
    if (ev.key === 'Escape') { ev.preventDefault(); return chiudi(); }
    if (ev.key !== 'Tab' || tablet()) return;
    var a = $$('button:not([disabled])', ui.pan), p = a[0], u = a[a.length - 1], att = document.activeElement;
    if (!ui.pan.contains(att)) { ev.preventDefault(); p.focus(); }
    else if (ev.shiftKey && (att === p || att.tagName === 'H3')) { ev.preventDefault(); u.focus(); }
    else if (!ev.shiftKey && att === u) { ev.preventDefault(); p.focus(); }
  }
  function misura() {
    if (S.modo === 'prova') return;
    if (S.aperto === 'scheda' && !tablet()) { S.aperto = null; mostraPannello(false); return aggiorna(); }
    if (S.aperto) mostraPannello(true);
    else if (tablet() && S.pannello) apri('scheda', { quieto: true });
  }

  window.Scheda = {
    mount: function (el, o) {
      Scheda.unmount();
      if (!window.AIS_SCHEDA) { el.textContent = 'La scheda di degustazione non è disponibile.'; return; }
      indice();
      root = el; opt = o || {};
      el.innerHTML = htmlTutto();
      ui = { sc: $('.sc'), rie: $('.sc-rie'), prova: $('.sc-prova'), pan: $('.sc-pan'), velo: $('.sc-velo') };
      mq = window.matchMedia('(min-width:900px)');
      el.addEventListener('click', clic);
      document.addEventListener('keydown', tasto);
      if (mq.addEventListener) mq.addEventListener('change', misura); else mq.addListener(misura);
      S.aperto = null;
      if (S.modo === 'prova') disegnaProva();
      aggiorna();
      misura();
    },
    unmount: function () {
      if (!root) return;
      fermaTimer();
      root.removeEventListener('click', clic);
      document.removeEventListener('keydown', tasto);
      if (mq.removeEventListener) mq.removeEventListener('change', misura); else mq.removeListener(misura);
      document.documentElement.classList.remove('sc-lock');
      root.innerHTML = '';
      root = ui = mq = ret = null; opt = {}; S.aperto = null;
    },
    open: function (id) {
      if (!root || !IX) return;
      if (id !== 'scheda' && !IX.m[id]) return;
      if (S.modo === 'prova') { S.modo = 'esplora'; S.prova = null; }
      if (id !== 'scheda') S.parte = (IX.m[id].p || IX.m[id].o).id;
      apri(id);
    }
  };
})();

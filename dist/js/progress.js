/* Progress - calcolo dei progressi, e ProgressView - pagina Progressi e pannello delle Impostazioni.

   Progress.isRead(parId)     letto; un paragrafo contenitore vale letto quando lo sono tutti i sottoparagrafi
   Progress.isContainer(par)  true per i paragrafi senza testo proprio
   Progress.chapter(chId)     {id, read, pars, okq, nq, done, state}
   Progress.part(partId)      come sopra, per una parte o un recap (pars = 0 nel recap)
   Progress.overall(volId)    {read, pars, okq, nq, done, ripasso}; senza volId: tutto
   state: "da-iniziare" | "in-corso" | "completato"; Progress.label(state) dà il testo
   okq = domande con ultimo esito giusto; done = domande con almeno una risposta */
(function () {
  'use strict';
  var LABELS = { 'da-iniziare': 'Da iniziare', 'in-corso': 'In corso', 'completato': 'Completato' };
  var partMap = null;

  function isContainer(p) { return !!(p && p.study && !p.nq && p.nqt); }
  function isRead(id) {
    var p = Data.parById(id);
    if (isContainer(p)) {
      var kids = Data.parWithKids(id).filter(function (k) { return k !== id && Data.parById(k).study; });
      return kids.length > 0 && kids.every(function (k) { return isRead(k); });
    }
    return Store.isRead(id);
  }
  /* Gli id delle domande sono "<src>-NN": i conti non richiedono il file delle domande. */
  function tally(test) {
    var q = Store.state.q, r = { okq: 0, done: 0 };
    for (var id in q) {
      if (!q[id].n || !test(id.slice(0, id.lastIndexOf('-')))) continue;
      r.done++;
      if (q[id].ok) r.okq++;
    }
    return r;
  }
  function state(o) {
    if (!o.read && !o.done) return 'da-iniziare';
    return o.read >= o.pars && o.okq >= o.nq ? 'completato' : 'in-corso';
  }
  function make(id, pars, nq, test) {
    var t = tally(test), o = { id: id, read: pars.filter(isRead).length, pars: pars.length, okq: t.okq, nq: nq, done: t.done };
    o.state = state(o);
    return o;
  }
  function studyIds(ch) { return ch.pars.filter(function (p) { return p.study; }).map(function (p) { return p.id; }); }

  function chapter(id) {
    var ch = Data.chById(id);
    if (!ch) return { id: id, read: 0, pars: 0, okq: 0, nq: 0, done: 0, state: 'da-iniziare' };
    return make(id, studyIds(ch), ch.nq, function (src) { return src.slice(0, id.length + 1) === id + '_'; });
  }
  function part(id) {
    if (!partMap) {
      partMap = {};
      Data.chapters().forEach(function (c) {
        c.parts.forEach(function (p) { partMap[p.id] = p; });
        if (c.recap) partMap[c.recap.id] = c.recap;
      });
    }
    var p = partMap[id];
    if (!p) return { id: id, read: 0, pars: 0, okq: 0, nq: 0, done: 0, state: 'da-iniziare' };
    return make(id, p.pars || [], p.nq, function (src) { return src === id; });
  }
  function overall(vol) {
    var o = { read: 0, pars: 0, okq: 0, nq: 0, done: 0 };
    Data.chapters().forEach(function (c) {
      if (vol && c.vol !== vol) return;
      var x = chapter(c.id);
      for (var k in o) o[k] += x[k];
    });
    o.ripasso = Store.ripassoIds().filter(function (id) { return !vol || id.slice(0, 2) === vol; }).length;
    return o;
  }
  window.Progress = { chapter: chapter, part: part, overall: overall, isRead: isRead, isContainer: isContainer, label: function (s) { return LABELS[s] || ''; } };

  /* ---------- pagina ---------- */
  var root = null, vol = null, open = {}, timer = null;

  function n(x) { return String(x); }      /* interi senza separatore delle migliaia */
  function plural(k, one, many) { return n(k) + ' ' + (k === 1 ? one : many); }
  function pct(a, b) { return b ? Math.floor(a / b * 100) : 0; }

  /* Le due misure hanno sempre la stessa icona: libro aperto per Studio, spunte per Quiz. */
  function bar(ic, label, a, b, big) {
    var h = App.h, p = pct(a, b);
    var fill = h('span', { 'class': 'bar-f' });
    fill.style.width = (b ? a / b * 100 : 0) + '%';
    return h('div', { 'class': 'meter' + (big ? ' meter-big' : '') },
      h('div', { 'class': 'meter-t' }, h('span', { 'class': 'meter-l' }, App.icon(ic), label), h('span', { 'class': 'num', text: n(a) + ' su ' + n(b) + (big ? '' : ' - ' + p + '%') })),
      h('div', { 'class': 'bar', role: 'progressbar', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': b, 'aria-valuenow': a, 'aria-valuetext': n(a) + ' su ' + n(b) }, fill));
  }

  function partRow(ch, p, recap) {
    var h = App.h, x = part(p.id), meta = [];
    if (!recap) {
      if (p.refs.length) meta.push('Par. ' + p.refs.join(', '));
      if (p.pages) meta.push('pp. ' + p.pages);
    } else meta.push('Domande su tutto il capitolo');
    var readTxt = x.read >= x.pars ? 'Letto' : x.read ? 'Letti ' + x.read + ' su ' + x.pars : 'Da leggere';
    var quizTxt = x.done ? 'Quiz ' + x.okq + ' su ' + x.nq : 'Quiz da fare';
    return h('li', { 'class': 'part' },
      h('div', { 'class': 'part-t' },
        h('strong', { text: p.title }), h('span', { 'class': 'muted', text: meta.join(' - ') }),
        h('span', { 'class': 'tags' },
          recap ? null : h('span', { 'class': 'tag' + (x.read >= x.pars ? ' tag-ok' : '') }, x.read >= x.pars ? App.icon('check') : null, readTxt),
          h('span', { 'class': 'tag' + (x.okq >= x.nq ? ' tag-ok' : '') }, x.okq >= x.nq ? App.icon('check') : null, quizTxt))),
      h('div', { 'class': 'part-b' },
        recap ? null : h('button', { type: 'button', 'class': 'btn btn-sm', 'aria-label': 'Studia: ' + p.title, on: { click: function () { App.go('studia', { ch: ch.id, par: p.pars[0], jump: true }); } } }, App.icon('studio'), 'Studia'),
        h('button', { type: 'button', 'class': 'btn btn-sm', 'aria-label': 'Quiz: ' + p.title, on: { click: function () { App.go('quiz', { run: { src: p.id } }); } } }, App.icon('quiz'), 'Quiz')));
  }

  function card(ch) {
    var h = App.h, x = chapter(ch.id), isOpen = !!open[ch.id], np = studyIds(ch).length, meta = [];
    if (ch.parts.length) meta.push(plural(ch.parts.length, 'parte', 'parti'));
    meta.push(ch.id === 'V2_AP' ? plural(np, 'scheda', 'schede') : plural(np, 'paragrafo', 'paragrafi'));
    if (ch.pages) meta.push('pp. ' + ch.pages);
    if (ch.nq) meta.push(n(ch.nq) + ' domande');
    var bodyId = 'cb-' + ch.id;
    var head = h('button', { type: 'button', 'class': 'card-h', 'aria-expanded': String(isOpen), 'aria-controls': bodyId, on: { click: function () {
      open[ch.id] = !open[ch.id];
      head.setAttribute('aria-expanded', String(!!open[ch.id]));
      box.classList.toggle('open', !!open[ch.id]);
      body.hidden = !open[ch.id];
      if (open[ch.id] && !body.firstChild) fill();
    } } },
      App.chIcon(ch.id), h('span', { 'class': 'card-t' }, h('span', { 'class': 'card-n', text: ch.label }), h('span', { 'class': 'muted' }, meta.map(function (m, i) { return [i ? ' - ' : '', h('span', { 'class': 'nw', text: m })]; }))),
      h('span', { 'class': 'state st-' + x.state, text: LABELS[x.state] }), App.icon('down'));
    var body = h('div', { 'class': 'card-b', id: bodyId, hidden: !isOpen });
    function fill() {
      if (ch.parts.length) body.appendChild(h('ul', { 'class': 'parts' }, ch.parts.map(function (p) { return partRow(ch, p); }), ch.recap ? partRow(ch, ch.recap, true) : null));
      else body.appendChild(h('ul', { 'class': 'parts' }, ch.pars.filter(function (p) { return p.study; }).map(function (p) {
        return h('li', { 'class': 'part' }, h('div', { 'class': 'part-t' }, h('strong', { text: p.title }),
          h('span', { 'class': 'tags' }, h('span', { 'class': 'tag' + (isRead(p.id) ? ' tag-ok' : ''), text: isRead(p.id) ? 'Letto' : 'Da leggere' }))),
          h('div', { 'class': 'part-b' }, h('button', { type: 'button', 'class': 'btn btn-sm', 'aria-label': 'Studia: ' + p.title, on: { click: function () { App.go('studia', { ch: ch.id, par: p.id, jump: true }); } } }, App.icon('studio'), 'Studia')));
      })));
      body.appendChild(h('div', { 'class': 'card-btns' },
        h('button', { type: 'button', 'class': 'btn btn-main', on: { click: function () { App.go('studia', { ch: ch.id }); } } }, App.icon('studio'), 'Studia il capitolo'),
        ch.nq ? h('button', { type: 'button', 'class': 'btn', on: { click: function () { App.go('quiz', { ch: ch.id }); } } }, App.icon('quiz'), 'Quiz del capitolo') : null));
    }
    if (isOpen) fill();
    var box = h('article', { 'class': 'card' + (isOpen ? ' open' : ''), 'data-ch': ch.id }, h('h3', { 'class': 'card-hh' }, head),
      h('div', { 'class': 'card-m' }, bar('studio', 'Studio', x.read, x.pars), ch.nq ? bar('quiz', 'Quiz', x.okq, x.nq) : null), body);
    return box;
  }

  function seg(label, options, value, fn) {
    var h = App.h;
    return h('div', { 'class': 'seg', role: 'group', 'aria-label': label }, options.map(function (o) {
      return h('button', { type: 'button', 'aria-pressed': String(o[0] === value), 'data-v': o[0], text: o[1], on: { click: function () { fn(o[0]); } } });
    }));
  }

  /* Volume 1, Volume 2 e, a parte, la scheda di degustazione (che apre la propria vista). */
  function volSeg(value, fn) {
    var g = seg('Volume', Data.index().volumes.map(function (x, i) { return [x.id, 'Vol. ' + (i + 1) + ' - ' + x.title]; }), value, fn);
    if (App.hasScheda()) g.appendChild(App.h('button', { type: 'button', 'class': 'seg-go', 'data-v': 'scheda', on: { click: function () { App.go('scheda'); } } }, App.icon('scheda'), App.h('span', { text: 'Scheda di degustazione' })));
    return g;
  }

  function copyText(area) {
    function old() {
      try { area.focus(); area.select(); if (document.execCommand('copy')) { App.toast('Copia pronta negli appunti.'); return; } } catch (e) { /* sotto */ }
      App.toast('Copia non riuscita: seleziona il testo e copialo a mano.');
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(area.value).then(function () { App.toast('Copia pronta negli appunti.'); }, old);
      else old();
    } catch (e) { old(); }
  }

  function dropbox() {
    var h = App.h, box = h('div', { 'class': 'set' }, setHead('Dropbox', 'salvataggio'));
    var S = window.Sync, st = null, av = false, on = false;
    try { if (S) { av = S.available(); on = S.connected(); st = S.status(); } } catch (e) { S = null; }
    box.appendChild(h('p', { 'class': 'muted', id: 'sync-text', text: S && st ? st.text : 'La sincronizzazione non è disponibile qui. I progressi restano su questo dispositivo.' }));
    function act(name) {
      return function () {
        try { var r = S[name](); var f = function () { if (refresh) refresh(); }; if (r && r.then) r.then(f, f); else f(); } catch (e) { App.toast('Operazione non riuscita.'); }
      };
    }
    if (S && av) box.appendChild(h('div', { 'class': 'row' }, on
      ? [h('button', { type: 'button', 'class': 'btn', text: 'Sincronizza ora', on: { click: function () { App.syncAsk(); } } }), h('button', { type: 'button', 'class': 'btn', text: 'Scollega', on: { click: function () { act('disconnect')(); App.toast('Dropbox scollegato da questo dispositivo.'); } } })]
      : h('button', { type: 'button', 'class': 'btn btn-main', text: 'Collega Dropbox', on: { click: act('connect') } })));
    return box;
  }

  /* Scarica tutti i capitoli, così il service worker li conserva. */
  var dl = { run: false, i: 0, msg: '' };
  function canOffline() {
    try { return 'serviceWorker' in navigator && window.top === window.self && /^https?:$/.test(window.location.protocol) && window.isSecureContext !== false; } catch (e) { return false; }
  }
  function dlShow(msg) {
    dl.msg = msg;
    var p = document.getElementById('dl-text'), b = document.getElementById('dl-btn');
    if (p) p.textContent = msg;
    if (b) b.disabled = dl.run;
  }
  function controlled() {
    var sw = navigator.serviceWorker;
    if (sw.controller) return Promise.resolve();
    return new Promise(function (res, rej) {
      var t = setTimeout(function () { rej(new Error('sw')); }, 8000);
      sw.addEventListener('controllerchange', function () { clearTimeout(t); res(); }, { once: true });
    });
  }
  function saved(file) {
    var u = new URL(file, window.location.href).href;
    return window.caches ? caches.match(u).then(function (r) { return !!r; }) : Promise.resolve(false);
  }
  function download() {
    if (dl.run) return;
    var list = Data.chapters(), files = list.length;
    dl.run = true; dl.i = 0;
    dlShow('Preparazione...');
    function next() {
      if (dl.i >= files) return Promise.resolve();
      var c = list[dl.i];
      dlShow('Scaricamento: ' + dl.i + ' di ' + files + ' capitoli...');
      return Data.chapter(c.id).then(function () { return saved(c.file); }).then(function (y) {
        /* già in memoria da prima che la copia locale fosse attiva: si richiede il file una volta */
        return y || fetch(c.file).then(function () { return saved(c.file); });
      }).then(function (y) { if (!y) throw new Error('copia'); dl.i++; return next(); });
    }
    controlled().then(function () { return Data.questions(); }).then(next).then(function () {
      dl.run = false;
      dlShow('Tutti i ' + files + ' capitoli e i quiz sono disponibili senza rete.');
      App.toast('Scaricamento completato.');
    }).then(null, function (e) {
      dl.run = false;
      dlShow(e && e.message === 'sw' ? 'La copia locale non è attiva: ricarica la pagina e riprova.' : 'Scaricamento interrotto a ' + dl.i + ' di ' + files + ' capitoli. Controlla la connessione e lo spazio libero, poi riprova.');
    });
  }
  function offline() {
    if (!canOffline()) return null;
    var h = App.h;
    return h('div', { 'class': 'set' }, setHead('Uso senza rete', 'rete'),
      h('p', { 'class': 'muted', id: 'dl-text', role: 'status', text: dl.msg || 'Senza rete si leggono i capitoli già aperti. Per averli tutti, scaricali ora (circa 8 MB).' }),
      h('div', { 'class': 'row' }, h('button', { type: 'button', 'class': 'btn', id: 'dl-btn', disabled: dl.run, text: 'Scarica tutto per l\'uso senza rete', on: { click: download } })));
  }

  function openExport() {
    var h = App.h, area = h('textarea', { readonly: true, rows: 8, 'aria-label': 'Copia dei progressi' });
    area.value = Store.exportText();
    App.sheet('Esporta i progressi', [h('p', { text: 'Copia questo testo e conservalo in un file o in una nota. Contiene progressi, risposte, note, evidenziazioni e segnalibri.' }), area,
      h('div', { 'class': 'row' }, h('button', { type: 'button', 'class': 'btn btn-main', text: 'Copia il testo', on: { click: function () { copyText(area); } } }))]);
  }
  function openImport() {
    var h = App.h, close, area = h('textarea', { rows: 8, 'aria-label': 'Testo da importare', placeholder: 'Incolla qui il testo esportato' }), err = h('p', { 'class': 'err', role: 'alert' });
    close = App.sheet('Importa i progressi', [h('p', { text: 'Incolla il testo esportato. I progressi si uniscono a quelli presenti: per ogni voce vale la più recente.' }), area, err,
      h('div', { 'class': 'row' }, h('button', { type: 'button', 'class': 'btn btn-main', text: 'Importa', on: { click: function () {
        var r = Store.importText(area.value.trim());
        if (r.ok) { close(); App.toast('Progressi importati.'); } else err.textContent = r.error;
      } } }))], { focus: area });
  }

  /* Titolo di una sezione con la "i" che apre la voce della Guida. */
  function setHead(text, key) {
    var h = App.h;
    return h('div', { 'class': 'set-h' }, h('h3', { text: text }), h('button', { type: 'button', 'class': 'icon-btn', 'aria-label': 'Guida: ' + text, on: { click: function () { App.openGuide(key); } } }, App.icon('info')));
  }
  function openSettings() {
    var box = App.h('div'), off1, off2 = null, t = null;
    function fill() {
      var a = document.activeElement, k = box.contains(a) ? a.getAttribute('aria-label') || a.textContent : null;
      box.textContent = '';
      box.appendChild(settings());
      if (k) Array.prototype.some.call(box.querySelectorAll('button'), function (b) { if ((b.getAttribute('aria-label') || b.textContent) === k) { b.focus({ preventScroll: true }); return true; } return false; });
    }
    function soon() { clearTimeout(t); t = setTimeout(fill, 60); }
    fill();
    off1 = Store.subscribe(function (s, why) { if (why === 'prefs' || why === 'merge' || why === 'reset' || why === 'salva') soon(); });
    try { if (window.Sync && Sync.onStatus) off2 = Sync.onStatus(soon); } catch (e) { /* niente */ }
    refresh = soon;
    App.sheet('Impostazioni', box, { onClose: function () { clearTimeout(t); off1(); if (typeof off2 === 'function') off2(); refresh = null; } });
  }
  var refresh = null;

  function settings() {
    var h = App.h, det;
    det = h('div', { 'class': 'settings' },
      Store.persistent ? null : h('p', { 'class': 'err', text: 'Questo dispositivo non permette di salvare: i progressi si perdono alla chiusura. Usa "Esporta" per conservarli.' }),
      h('div', { 'class': 'set' }, h('h3', { text: 'Tema' }), seg('Tema', [['auto', 'Automatico'], ['light', 'Chiaro'], ['dark', 'Scuro']], Store.state.prefs.theme, function (v) { Store.setPref('theme', v); })),
      dropbox(),
      offline(),
      h('div', { 'class': 'set' }, setHead('Copia di sicurezza', 'salvataggio'), h('p', { 'class': 'muted', text: 'Un testo da copiare e incollare, per passare i progressi su un altro dispositivo.' }),
        h('div', { 'class': 'row' }, h('button', { type: 'button', 'class': 'btn', text: 'Esporta', on: { click: openExport } }), h('button', { type: 'button', 'class': 'btn', text: 'Importa', on: { click: openImport } }))),
      h('div', { 'class': 'set' }, h('h3', { text: 'Azzera' }), h('p', { 'class': 'muted', text: 'Cancella paragrafi letti, risposte, note, evidenziazioni e segnalibri.' }),
        h('div', { 'class': 'row' }, h('button', { type: 'button', 'class': 'btn btn-danger', text: 'Azzera i progressi', on: { click: function () {
          var all = false;
          try { all = !!(window.Sync && Sync.connected()); } catch (e) { /* niente */ }
          App.confirm('Azzerare tutti i progressi, le note, le evidenziazioni e i segnalibri? ' + (all ? 'Dropbox è collegato: l\'azzeramento vale per tutti i dispositivi collegati. ' : '') + 'L\'operazione non si può annullare.', { ok: 'Azzera', danger: true }).then(function (y) {
            if (y) { Store.reset(); App.toast('Progressi azzerati.'); }
          });
        } } }))),
      h('p', { 'class': 'set-foot' }, 'AIS Studio - versione ' + App.version, h('button', { type: 'button', 'class': 'link-btn', text: 'Apri la Guida', on: { click: function () { App.openGuide(); } } })));
    return det;
  }

  function render(el) {
    root = el || root;
    if (!root) return;
    var h = App.h, vols = Data.index().volumes, all = overall();
    if (!vol) { var l = Store.state.prefs.last; vol = l && Data.chById(l.ch) ? Data.chById(l.ch).vol : (vols[0] || {}).id; }
    var v = vols.filter(function (x) { return x.id === vol; })[0];
    var act = document.activeElement, key = act && root.contains(act) ? [act.getAttribute('aria-label') || act.textContent, act.closest('[data-ch]') && act.closest('[data-ch]').getAttribute('data-ch')] : null;
    root.textContent = '';
    root.appendChild(h('div', { 'class': 'page' },
      h('div', { 'class': 'overall' }, bar('studio', 'Studio - paragrafi letti', all.read, all.pars, true), bar('quiz', 'Quiz - risposte corrette', all.okq, all.nq, true)),
      h('button', { type: 'button', 'class': 'ripasso', disabled: !all.ripasso, on: { click: function () { App.go('quiz', { run: { ripasso: true } }); } } },
        h('span', null, h('strong', { text: 'Ripasso errori' }), ' - ' + plural(all.ripasso, 'domanda', 'domande')), all.ripasso ? App.icon('right') : null),
      h('div', { 'class': 'vol-sel' }, volSeg(vol, function (id) { vol = id; render(); })),
      v ? h('div', { 'class': 'cards' }, v.chapters.map(card)) : h('p', { text: 'Dati non disponibili.' })));
    if (key) {
      Array.prototype.some.call(root.querySelectorAll('button'), function (b) {
        var c = b.closest('[data-ch]');
        if ((b.getAttribute('aria-label') || b.textContent) === key[0] && (c ? c.getAttribute('data-ch') : null) === key[1]) { b.focus({ preventScroll: true }); return true; }
        return false;
      });
    }
  }
  function later() {
    clearTimeout(timer);
    timer = setTimeout(function () { if (window.App && App.view === 'progressi') { var y = window.scrollY; render(); window.scrollTo(0, y); } }, 60);
  }
  Store.subscribe(later);
  window.ProgressView = { render: render, openSettings: openSettings, openExport: openExport, volSeg: volSeg };
})();

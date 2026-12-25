/* Reader - sezione Studia: testo dei capitoli, lettura completa e veloce, evidenziazioni, note, ricerca, vista ingrandita.

   Reader.show(el, {ch, par, block, u, mode, jump}, scroll)   apre la sezione in el (usato da App.go)
   Reader.leave()                 salva la posizione quando si cambia sezione
   Reader.setMode(mode, persist)  "completa" | "veloce"; persist=false non cambia la preferenza
   Reader.jumpTo(elemento, {flash})   porta un elemento sotto la barra, aprendolo se è chiuso o nascosto
   Reader.keepPlace(fn, once)     esegue fn (che cambia l'impaginazione) tenendo fermo il punto di lettura;
                                  once=true: una sola correzione, per le modifiche arrivate da un altro dispositivo
   Reader.highlight(range)        -> [id] evidenzia un Range del testo (una voce per blocco)
   Reader.tool(nome)              comandi della barra in alto: evidenziatore, segnalibro, nota, note
   Reader.setMarker(bool)         evidenziatore: acceso, ogni selezione diventa subito evidenziazione
   Reader.openBookmarks()         elenco dei segnalibri di tutti i capitoli (da ogni sezione)
   Reader.zoom(elemento)          apre uno schema o una tabella nella vista ingrandita
   Reader.search(testo)           -> [{el, par, text, i, n}] risultati nel capitolo aperto
   Reader.chapter, Reader.mode    capitolo aperto e modalità in uso */
(function () {
  'use strict';
  var DWELL = 1500;
  var host = null, art = null, barEl = null, ch = null, mode = null, token = 0;
  var needScroll = false, settling = false, jumpEnd = 0, jumpId = 0;
  var ends = {}, manualOff = {}, io = null;
  var pick = null, marker = false, drag = null, mouseDown = false, lastType = 'mouse', lastCommit = 0, sheetVol = null, pop = null, pending = null, selTimer = null, posTimer = null, cache = null;

  function h() { return App.h.apply(null, arguments); }
  function $$(sel, r) { return Array.prototype.slice.call((r || art).querySelectorAll(sel)); }
  function sec(id) { return art ? $$('.par').filter(function (s) { return s.id === id; })[0] || null : null; }
  function secOf(el) { return el.closest('.par'); }
  function shown(el) { return !!(el && el.getClientRects().length); }
  function parName(p) { return (p.ref && p.ref !== 'Intro' ? p.ref + ' ' : '') + p.title; }

  /* ---------- struttura ---------- */
  /* Il testo sta nella sezione; titolo del capitolo, tipo di lettura e avvisi stanno nella barra in alto dell'app. */
  function $id(id) { return document.getElementById(id); }
  function build(el) {
    host = el;
    host.textContent = '';
    function ib(ic, label, act) {
      return h('button', { type: 'button', 'class': 'icon-btn', 'data-act': act, 'aria-label': label, title: label, 'aria-haspopup': 'dialog' }, App.icon(ic));
    }
    barEl = $id('top');
    $id('tb-ch').textContent = ''; $id('tb-mode').textContent = '';
    $id('tb-ch').appendChild(h('button', { type: 'button', 'class': 'rd-title', 'data-act': 'capitoli', 'aria-haspopup': 'dialog' }, h('span', { 'class': 'rd-i' }), h('span', { 'class': 'rd-t' }), App.icon('down')));
    $id('tb-mode').appendChild(h('div', { 'class': 'seg rd-mode', role: 'group', 'aria-label': 'Tipo di lettura' },
      h('button', { type: 'button', 'data-mode': 'completa', text: 'Lettura completa' }), h('button', { type: 'button', 'data-mode': 'veloce', text: 'Lettura veloce' })));
    $id('tb-mode').appendChild(ib('list', 'Indice del capitolo', 'indice'));
    $id('tb-mode').appendChild(ib('search', 'Cerca nel capitolo', 'cerca'));
    [$id('tb-ch'), $id('tb-mode'), $id('tb-hint')].forEach(function (x) { x.addEventListener('click', onBar); });
    host.appendChild(h('div', { 'class': 'rd-main' }));
  }
  function onBar(e) {
    var b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-mode')) { setMode(b.getAttribute('data-mode'), true); return; }
    var a = b.getAttribute('data-act');
    if (a === 'capitoli') openChapters();
    else if (a === 'pick-no') setPick(null);
    else if (!art) return;
    else if (a === 'indice') openIndex();
    else if (a === 'cerca') openSearch();
    else if (a === 'pick-par') { var s = topSection(); setPick(null); if (s) toggleBookmark(s.id, ''); }
  }
  function tool(a) {
    if (!art) return;
    if (a === 'note') openNotes();
    else if (a === 'nota' || a === 'segnalibro') setPick(pick === a ? null : a);
    else if (a === 'evidenziatore') setMarker(!marker);
  }
  function barH() { return barEl ? barEl.offsetHeight : 0; }
  function setTitle(c) {
    var t = barEl.querySelector('.rd-title'), i = t.firstChild;
    t.querySelector('.rd-t').textContent = c.label;
    t.setAttribute('aria-label', 'Capitolo: ' + c.label + '. Cambia capitolo');
    i.textContent = ''; i.appendChild(App.chIcon(c.id));
  }

  function show(el, p, scroll) {
    if (host !== el || !barEl) build(el);
    var last = Store.state.prefs.last || {}, id = p.ch || (ch && ch.id) || last.ch;
    if (!Data.chById(id)) id = (Data.chapters()[0] || {}).id;
    if (!id) { host.lastChild.textContent = 'Dati non disponibili.'; return; }
    if (p.mode) setMode(p.mode, true);
    else if (!mode) setMode(Store.state.prefs.mode === 'veloce' ? 'veloce' : 'completa', false);
    var loaded = !!(ch && ch.id === id && art);
    if (loaded && !p.par && !(p.u && p.u.length)) {
      if (scroll !== null && scroll !== undefined) settle(function () { return scroll; });
      return;
    }
    var par = p.par || (id === last.ch && !p.jump ? last.par : null);
    if (loaded) { land(par, p.u, p.block); return; }
    open(id, par, p.u, p.block);
  }

  function open(id, par, u, bl) {
    var c = Data.chById(id), my = ++token, main = host.lastChild;
    closePop(); setPick(null); teardown();
    ch = c; art = null; cache = null; manualOff = {};
    setTitle(c);
    main.textContent = '';
    main.appendChild(h('p', { 'class': 'page muted', role: 'status', text: 'Caricamento del capitolo...' }));
    window.scrollTo(0, 0);
    Data.chapter(id).then(function (d) {
      if (my !== token) return;
      render(d.html);
      if (par || (u && u.length)) land(par, u, bl); else { jumpEnd = Date.now() + 300; needScroll = true; savePos(); }
    }).then(null, function () {
      if (my !== token) return;
      main.textContent = '';
      main.appendChild(h('div', { 'class': 'page' }, h('div', { 'class': 'box-na', role: 'alert' }, h('strong', { text: 'Capitolo non disponibile' }),
        h('p', { text: 'Il testo non si è caricato. Senza rete si leggono solo i capitoli già aperti su questo dispositivo, o scaricati dalle Impostazioni.' }),
        renew() ? h('p', null, 'Se la rete c\'è, l\'accesso può essere scaduto: ', h('a', { href: './?accedi', text: 'rinnova l\'accesso' }), '.') : null,
        h('button', { type: 'button', 'class': 'btn btn-main', text: 'Riprova', on: { click: function () { open(id, par, u, bl); } } }))));
    });
  }

  function renew() { try { return window.top === window.self && window.location.protocol === 'https:' && navigator.onLine !== false; } catch (e) { return false; } }

  function render(html) {
    var main = host.lastChild, t = document.createElement('template');
    t.innerHTML = html;                       /* dati dell'app, generati e controllati (DATA.md, punto 4) */
    var a = h('article', { 'class': 'rd-art m-' + mode + (marker ? ' marking' : ''), 'data-ch': ch.id });
    a.appendChild(h('header', { 'class': 'ch-head' }, App.chIcon(ch.id), h('h1', { text: ch.label }),
      h('p', { 'class': 'muted' }, (ch.pages ? 'pp. ' + ch.pages : ch.note || '') + ' - ', h('span', { 'class': 'ch-prog' }))));
    a.appendChild(t.content);
    art = a;
    $$('.par').forEach(prepare);
    var all = Data.chapters(), i = all.indexOf(ch);
    a.appendChild(h('nav', { 'class': 'ch-nav', 'aria-label': 'Altri capitoli' },
      i > 0 ? chLink(all[i - 1], 'Precedente') : h('span'), i < all.length - 1 ? chLink(all[i + 1], 'Successivo') : null));
    a.addEventListener('click', onClick);
    a.addEventListener('keydown', function (e) {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('a.ilink')) { e.preventDefault(); follow(e.target); }
    });
    main.textContent = '';
    main.appendChild(a);
    a.addEventListener('pointerdown', dragStart);
    a.addEventListener('pointermove', dragMove);
    a.addEventListener('pointerup', dragEnd);
    a.addEventListener('pointercancel', dragStop);
    a.addEventListener('contextmenu', function (e) { if (marker && lastType !== 'mouse' && !e.target.closest('a[href]')) e.preventDefault(); });
    drawMarks(); drawNotes(); drawBookmarks(); refreshRead();
    watchEnds();
  }
  function chLink(c, label) {
    return h('button', { type: 'button', 'class': 'btn ch-link', on: { click: function () { App.clearBack(); open(c.id); } } }, h('small', { text: label }), h('span', { text: c.label }));
  }

  function prepare(s) {
    var p = Data.parById(s.id) || { id: s.id, title: '' };
    var study = !!p.study, cont = Progress.isContainer(p);
    $$('aside.integ', s).forEach(function (x) {
      var et = x.querySelector('.integ-et'), ti = x.querySelector('.integ-tit');
      var b = h('button', { type: 'button', 'class': 'integ-btn', 'aria-expanded': 'false' },
        h('span', { 'class': 'integ-lab', text: 'Integrazione - non nel libro, non oggetto d\'esame' }),
        h('span', { 'class': 'integ-nm' }, h('strong', { text: ti ? ti.textContent : 'Approfondimento' }), ' (' + (x.getAttribute('data-tipo') || 'nota') + ')'), App.icon('down'));
      if (et) x.removeChild(et);
      if (ti) x.removeChild(ti);
      x.insertBefore(b, x.firstChild);
    });
    $$('figure.wfig, div.tw', s).forEach(function (x) {
      var fig = x.matches('figure'), cap = x.querySelector('figcaption');
      var name = fig ? (cap ? cap.textContent : 'Schema') : x.getAttribute('data-cap') || 'tabella';
      name = (fig ? 'Schema: ' + name.replace(/^schema( di studio| del libro)?\s*:\s*/i, '') : 'Tabella: ' + name);
      var body = h('div', { 'class': 'fold-body' });
      var f = h('div', { 'class': 'fold', 'data-kind': fig ? 'fig' : 'tab', 'data-name': name },
        h('div', { 'class': 'fold-bar' },
          h('button', { type: 'button', 'class': 'fold-btn', 'aria-expanded': 'false' }, App.icon('right'), h('span', { text: name })),
          h('button', { type: 'button', 'class': 'fold-zoom', 'aria-label': 'Ingrandisci. ' + name }, App.icon('zoom'), h('span', { text: 'Ingrandisci' }))), body);
      x.parentNode.insertBefore(f, x);
      body.appendChild(x);
      if (!fig) {
        var cols = x.querySelector('tr') ? x.querySelector('tr').cells.length : 2;
        x.querySelector('table').style.minWidth = cols > 2 ? cols * 150 + 'px' : '';
        x.tabIndex = 0; x.setAttribute('role', 'region'); x.setAttribute('aria-label', name); }
    });
    var hasSum = !!s.querySelector('.ricorda, .fold');
    if (!study && !s.querySelector('.fold')) s.classList.add('only-full');
    if (study && !cont && !hasSum) s.appendChild(h('p', { 'class': 'quick-none', text: 'Nessuna sintesi per questo paragrafo.' }));
    if (!study) return;
    var kids = p.nqt > p.nq, foot = h('div', { 'class': 'par-foot' });
    if (!cont) {
      s.appendChild(h('div', { 'class': 'par-end', 'aria-hidden': 'true' }));
      foot.appendChild(h('button', { type: 'button', 'class': 'btn btn-sm read-btn', 'aria-pressed': 'false' }, App.icon('check'), h('span')));
    }
    foot.appendChild(h('button', { type: 'button', 'class': 'btn btn-sm full-btn', text: 'Leggi tutto' }));
    if (p.nqt) foot.appendChild(h('button', { type: 'button', 'class': 'btn btn-sm btn-soft quiz-btn', 'aria-label': 'Quiz sul paragrafo ' + parName(p) },
      App.icon('quiz'), 'Quiz sul paragrafo', h('small', { text: p.nqt + (p.nqt === 1 ? ' domanda' : ' domande') + (kids ? ', con i sottoparagrafi' : '') })));
    s.appendChild(foot);
  }

  function onClick(e) {
    var t = e.target, s = t.closest('.par'), b;
    if (!s) return;
    if (pick && !t.closest('button, .note')) {
      e.preventDefault();
      var kind = pick, bl = t.closest('.par-t') && kind === 'segnalibro' ? null : blockAt(t, s);
      if (bl || kind === 'segnalibro') {
        setPick(null);
        if (kind === 'nota') editNote(null, s.id, bl.getAttribute('data-b')); else toggleBookmark(s.id, bl ? bl.getAttribute('data-b') : '');
      }
      return;
    }
    if ((b = t.closest('.bm-mark'))) { bmMenu(b); return; }
    if (Date.now() - lastCommit < 350) return;             /* il clic che chiude la selezione non deve toglierla */
    if ((b = t.closest('a.ilink'))) { e.preventDefault(); follow(b); return; }
    if (t.closest('a')) return;
    if ((b = t.closest('.integ-btn'))) { toggleInteg(b.parentNode); return; }
    if ((b = t.closest('.fold-btn'))) { toggleFold(b.closest('.fold')); return; }
    if ((b = t.closest('.fold-zoom'))) { zoom(b.closest('.fold')); return; }
    if (t.closest('.read-btn')) {
      var on = !Store.isRead(s.id);
      manualOff[s.id] = !on;
      Store.markRead(s.id, on);
      return;
    }
    if (t.closest('.full-btn')) { setMode('completa', true, s); return; }
    if (t.closest('.quiz-btn')) { App.quizOnPar(s.id); return; }
    if ((b = t.closest('.note'))) {
      if (t.closest('[data-n="mod"]')) editNote(b.getAttribute('data-id'));
      else if (t.closest('[data-n="del"]')) dropNote(b.getAttribute('data-id'));
      return;
    }
    var sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;
    if ((b = t.closest('mark.hl'))) { if (marker) dropMark(b.getAttribute('data-hl')); else markMenu(b); return; }
    if ((b = t.closest('.wfig svg, .tw table'))) zoom(b.closest('.fold'));
  }
  function toggleInteg(x, on) {
    on = x.classList.toggle('open', on);
    x.querySelector('.integ-btn').setAttribute('aria-expanded', String(on));
  }
  function toggleFold(f, on) {
    on = f.classList.toggle('open', on);
    f.querySelector('.fold-btn').setAttribute('aria-expanded', String(on));
  }

  function follow(a) {
    var tg = Data.target(a.getAttribute('data-target'));
    if (!tg) { App.toast('Il punto indicato non è disponibile.'); return; }
    var from = ch.id, sc = secOf(a), off = sc.getBoundingClientRect().top;
    App.setBack('Torna al punto', function () {
      function back() { var s2 = sec(sc.id); if (s2) settle(function () { return window.scrollY + s2.getBoundingClientRect().top - off; }); }
      if (ch.id === from && art) back(); else { open(from, sc.id); }
    });
    if (tg.ch === ch.id) { if (tg.par) land(tg.par); else settle(function () { return 0; }); } else open(tg.ch, tg.par);
  }

  /* ---------- modalità ---------- */
  function setMode(m, persist, anchor) {
    m = m === 'veloce' ? 'veloce' : 'completa';
    var changed = m !== mode;
    if (changed && art && !anchor) anchor = topSection();
    var atTop = window.scrollY < 40;
    mode = m;
    $$('[data-mode]', barEl).forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-mode') === m)); });
    if (persist && Store.state.prefs.mode !== m) Store.setPref('mode', m);
    if (!changed || !art) return;
    closePop();
    art.classList.remove('m-completa', 'm-veloce');
    art.classList.add('m-' + m);
    if (anchor && !shown(anchor)) { var all = $$('.par'), i = all.indexOf(anchor); while (i < all.length && !shown(all[i])) i++; anchor = all[i]; }
    if (atTop) settle(function () { return 0; }); else if (anchor) jumpTo(anchor);
  }

  /* ---------- posizione e salti ---------- */
  function topSection() {
    if (!art) return null;
    var y = barH() + 40, last = null;
    $$('.par').some(function (s) {
      var r = s.getBoundingClientRect();
      if (!r.height) return false;
      if (r.top > y && last) return true;
      last = s;
      return r.bottom > y;
    });
    return last;
  }
  function savePos() {
    if (!ch || !art || App.view !== 'studia') return;
    var s = topSection(), par = s && window.scrollY > 40 ? s.id : null, l = Store.state.prefs.last;
    if (!l || l.ch !== ch.id || l.par !== par) Store.setPref('last', { ch: ch.id, par: par });
  }
  function leave() { clearTimeout(posTimer); savePos(); closePop(); setPick(null); dragStop(); jumpId++; settling = false; }

  /* Le sezioni fuori schermo hanno altezza stimata (content-visibility): si corregge finché il punto è fermo. */
  function frame(fn) {      /* dopo il prossimo disegno; a pagina nascosta i disegni si fermano, quindi c'è un limite */
    var t = setTimeout(go, 150), ok = false;
    function go() { if (!ok) { ok = true; clearTimeout(t); fn(); } }
    requestAnimationFrame(function () { setTimeout(go, 16); });
  }
  function settle(target, done) {
    var my = ++jumpId, tries = 0, still = 0, checked = false;
    needScroll = true; settling = true;
    (function step() {
      if (my !== jumpId) return;
      var max = document.documentElement.scrollHeight - window.innerHeight;
      var y = Math.max(0, Math.min(max, Math.round(target())));
      if (Math.abs(y - window.scrollY) > 1) { window.scrollTo(0, y); still = 0; } else still++;
      if (++tries < 40 && still < 3) { frame(step); return; }
      if (!checked) { checked = true; still = 1; setTimeout(step, 180); return; }      /* sezioni comparse in ritardo */
      settling = false; jumpEnd = Date.now() + 200;
      if (done) done();
    })();
  }
  function reveal(el) {
    var x = el.closest('aside.integ'), f = el.closest('.fold');
    if (mode === 'veloce') {
      if (f && !x) toggleFold(f, true);
      if (!shown(el)) setMode('completa', false);
    }
    if (x && !x.classList.contains('open') && el !== x) toggleInteg(x, true);
  }
  function jumpTo(el, opt) {
    opt = opt || {};
    reveal(el);
    var se = secOf(el);
    if (se) se.style.contentVisibility = 'visible';        /* altezza vera, non stimata: altrimenti in fondo al capitolo il salto resta corto */
    settle(function () {
      return window.scrollY + el.getBoundingClientRect().top - barH() - (opt.flash ? 40 : 10);
    }, function () { savePos(); });
    if (opt.flash) flash(el);
  }
  function flash(el) {
    $$('.flash').forEach(function (x) { x.classList.remove('flash'); });
    el.classList.add('flash');
    setTimeout(function () { el.classList.remove('flash'); }, 5000);
  }
  function land(par, u, bl) {
    var s = par ? sec(par) : null, hit = s && bl ? block(par, bl) : null;
    if (u && u.length) {
      var find = function (r) {
        return $$('[data-u]', r).filter(function (x) { return x.getAttribute('data-u').split(',').some(function (k) { return u.indexOf(k) >= 0; }); })[0];
      };
      hit = (s && find(s)) || find(art);
    }
    if (hit) jumpTo(hit, { flash: true });
    else if (s) { if (mode === 'veloce' && !shown(s)) setMode('completa', false); jumpTo(s); if (u && u.length) flash(s.querySelector('.par-t')); }
    else settle(function () { return 0; });
  }
  function keepPlace(fn, once) {
    if (!art || App.view !== 'studia') { fn(); return; }
    var y = barH() + 4, ref = null, off = 0, s = topSection();
    if (s) $$('.par-t, [data-b]', s).some(function (x) { var r = x.getBoundingClientRect(); if (r.height && r.bottom > y) { ref = x; off = r.top - barH(); return true; } return false; });
    fn();
    if (once) { if (ref && document.contains(ref)) { off = ref.getBoundingClientRect().top - barH() - off; if (Math.abs(off) > 1) window.scrollBy(0, off); } return; }
    if (ref && window.scrollY > 0) settle(function () { return window.scrollY + ref.getBoundingClientRect().top - barH() - off; });
  }

  /* ---------- paragrafo letto ---------- */
  function teardown() {
    if (io) io.disconnect();
    io = null;
    Object.keys(ends).forEach(function (k) { clearTimeout(ends[k]); });
    ends = {};
  }
  function watchEnds() {
    teardown();
    if (!window.IntersectionObserver) return;
    var nav = App.isWide() ? 0 : document.getElementById('nav').offsetHeight;
    io = new IntersectionObserver(function (list) {
      list.forEach(function (x) {
        var id = x.target.parentNode.id;
        clearTimeout(ends[id]);
        delete ends[id];
        if (x.isIntersecting) arm(id);
      });
    }, { rootMargin: '-' + barH() + 'px 0px -' + nav + 'px 0px' });
    $$('.par-end').forEach(function (x) { io.observe(x); });
  }
  function arm(id) { ends[id] = setTimeout(function () { tick(id); }, DWELL); }
  function tick(id) {
    delete ends[id];
    if (Store.isRead(id)) return;
    if (!manualOff[id] && !needScroll && mode === 'completa' && App.view === 'studia' && !App.hasLayer && document.visibilityState !== 'hidden') Store.markRead(id);
    else arm(id);
  }
  function onScroll() {
    if (!art || App.view !== 'studia') return;
    if (!settling && needScroll && Date.now() > jumpEnd) {
      needScroll = false;
      Object.keys(ends).forEach(function (k) { clearTimeout(ends[k]); arm(k); });
    }
    if (pop && pop.fixed !== true) closePop();
    clearTimeout(posTimer);
    if (!settling) posTimer = setTimeout(savePos, 1200);
  }
  function userMove() { if (settling) { jumpId++; settling = false; jumpEnd = 0; } }
  function refreshRead() {
    if (!art) return;
    $$('.read-btn').forEach(function (b) {
      var on = Store.isRead(secOf(b).id);
      b.setAttribute('aria-pressed', String(on));
      b.lastChild.textContent = on ? 'Paragrafo letto' : 'Segna come letto';
    });
    var x = Progress.chapter(ch.id);
    art.querySelector('.ch-prog').textContent = x.read + ' di ' + x.pars + (x.pars === 1 ? ' paragrafo letto' : ' paragrafi letti');
  }

  /* ---------- blocchi e offset ---------- */
  function block(par, b) {
    var s = sec(par);
    return s ? $$('[data-b]', s).filter(function (x) { return x.getAttribute('data-b') === b; })[0] || null : null;
  }
  function blockAt(t, s) {
    var b = t.closest('[data-b]');
    if (b) return b;
    var f = t.closest('.fold');
    return (f && f.querySelector('figcaption[data-b], tr[data-b]')) || s.querySelector('[data-b]');
  }
  function segments(range) {
    var out = [];
    $$('[data-b]').forEach(function (b) {
      if (!range.intersectsNode(b) || !shown(b)) return;
      var full = b.textContent, a = 0, z = full.length, r = document.createRange();
      r.selectNodeContents(b);
      if (b.contains(range.startContainer)) { r.setEnd(range.startContainer, range.startOffset); a = r.toString().length; }
      if (b.contains(range.endContainer)) { r.selectNodeContents(b); r.setEnd(range.endContainer, range.endOffset); z = r.toString().length; }
      while (a < z && /\s/.test(full[a])) a++;
      while (z > a && /\s/.test(full[z - 1])) z--;
      if (z > a) out.push({ ch: ch.id, par: secOf(b).id, block: b.getAttribute('data-b'), start: a, end: z, text: full.slice(a, z) });
    });
    return out;
  }
  function locate(o) {
    var b = block(o.par, o.block);
    if (!b) return null;
    var full = b.textContent, i;
    if (!o.text || full.slice(o.start, o.end) === o.text) return { el: b, a: o.start, z: Math.min(o.end, full.length) };
    var best = -1;
    for (i = full.indexOf(o.text); i >= 0; i = full.indexOf(o.text, i + 1)) if (best < 0 || Math.abs(i - o.start) < Math.abs(best - o.start)) best = i;
    return best < 0 ? null : { el: b, a: best, z: best + o.text.length };
  }
  function rangeOf(el, a, z) {
    var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), n, p = 0, r = document.createRange(), st = false;
    while ((n = w.nextNode())) {
      var e = p + n.length;
      if (!st && a < e) { r.setStart(n, a - p); st = true; }
      if (st && z <= e) { r.setEnd(n, z - p); return r; }
      p = e;
    }
    return null;
  }

  /* ---------- evidenziazioni ---------- */
  function wrap(o) {
    var f = locate(o);
    if (!f) return;
    var w = document.createTreeWalker(f.el, NodeFilter.SHOW_TEXT), n, p = 0, jobs = [];
    while ((n = w.nextNode())) {
      var a = Math.max(f.a, p), z = Math.min(f.z, p + n.length);
      if (a < z && n.parentNode.nodeName !== 'TR') jobs.push([n, a - p, z - p]);
      p += n.length;
    }
    jobs.forEach(function (j) {
      var t = j[0];
      if (j[2] < t.length) t.splitText(j[2]);
      if (j[1] > 0) t = t.splitText(j[1]);
      var m = h('mark', { 'class': 'hl', 'data-hl': o.id });
      t.parentNode.insertBefore(m, t);
      m.appendChild(t);
    });
  }
  function drawMarks() {
    if (!art) return;
    var dirty = [];
    $$('mark.hl').forEach(function (m) {
      var p = m.parentNode;
      while (m.firstChild) p.insertBefore(m.firstChild, m);
      p.removeChild(m);
      if (dirty.indexOf(p) < 0) dirty.push(p);
    });
    dirty.forEach(function (p) { p.normalize(); });
    Store.list('hl', ch.id).forEach(wrap);
  }
  function addSegs(segs) {
    var ids = [];
    segs.forEach(function (g) {
      Store.list('hl', g.ch).forEach(function (o) {          /* sovrapposte o attaccate: una sola voce */
        if (o.par !== g.par || o.block !== g.block) return;
        var f = locate(o);
        if (!f || f.z < g.start || f.a > g.end) return;
        g.start = Math.min(g.start, f.a); g.end = Math.max(g.end, f.z);
        g.text = f.el.textContent.slice(g.start, g.end);
        Store.remove('hl', o.id);
      });
      ids.push(Store.addHighlight(g));
    });
    return ids;
  }
  function highlight(range) { return art ? addSegs(segments(range)) : []; }

  /* Pulsanti flottanti vicino alla selezione o all'evidenziazione toccata. */
  function closePop() { if (pop && pop.el.parentNode) pop.el.parentNode.removeChild(pop.el); pop = null; pending = null; }
  function openPop(rect, buttons, cls) {
    closePop();
    var el = h('div', { 'class': 'pop ' + (cls || ''), role: 'toolbar', 'aria-label': 'Azioni sul testo' }, buttons);
    el.addEventListener('pointerdown', function (e) { e.preventDefault(); });
    el.addEventListener('mousedown', function (e) { e.preventDefault(); });
    document.getElementById('floats').appendChild(el);
    var bh = el.offsetHeight, bw = el.offsetWidth, low = window.innerHeight - (App.isWide() ? 12 : document.getElementById('nav').offsetHeight + 8);
    var y = rect.bottom + 14;                              /* sotto: sopra compare il menu del telefono */
    if (y + bh > low) y = rect.top - bh - 14;
    if (y < barH() + 4) y = low - bh;
    var m = host.getBoundingClientRect();
    var x = Math.max(m.left + 8, Math.min((rect.left + rect.right) / 2 - bw / 2, m.right - bw - 8));
    el.style.left = Math.round(x) + 'px';
    el.style.top = Math.round(y) + 'px';
    pop = { el: el, sel: cls === 'pop-sel' };
  }
  function checkSelection() {
    if (!art || App.view !== 'studia' || App.hasLayer) return;
    var s = window.getSelection();
    if (!s || !s.rangeCount || s.isCollapsed || !art.contains(s.getRangeAt(0).commonAncestorContainer)) { if (pop && pop.sel) closePop(); return; }
    if (marker) { if (!mouseDown && !drag) commit(s.getRangeAt(0)); return; }
    var r = s.getRangeAt(0), segs = segments(r);
    if (!segs.length) { if (pop && pop.sel) closePop(); return; }
    var rects = Array.prototype.filter.call(r.getClientRects(), function (q) { return q.width > 0 && q.bottom > 0 && q.top < window.innerHeight; });
    var rect = rects.length ? { left: rects[0].left, right: rects[rects.length - 1].right, top: rects[0].top, bottom: rects[rects.length - 1].bottom } : r.getBoundingClientRect();
    openPop(rect, [
      h('button', { type: 'button', 'data-act': 'evidenzia', text: 'Evidenzia', on: { click: function () {
        var g = pending || []; closePop(); window.getSelection().removeAllRanges();
        if (g.length) addSegs(g);
      } } }),
      h('button', { type: 'button', 'data-act': 'nota-sel', text: 'Nota', on: { click: function () {
        var g = (pending || [])[0]; closePop(); window.getSelection().removeAllRanges();
        if (g) editNote(null, g.par, g.block);
      } } }),
      h('button', { type: 'button', 'data-act': 'segna-sel', text: 'Segnalibro', on: { click: function () {
        var g = (pending || [])[0]; closePop(); window.getSelection().removeAllRanges();
        if (g) toggleBookmark(g.par, g.block, true);
      } } })], 'pop-sel');
    pending = segs;
  }
  /* Con l'evidenziatore al tocco si aspetta un poco di più: le maniglie della selezione si possono ancora spostare. */
  function selSoon() { clearTimeout(selTimer); selTimer = setTimeout(checkSelection, marker && lastType !== 'mouse' ? 800 : 280); }

  /* ---------- evidenziatore ---------- */
  function setMarker(on) {
    marker = !!on;
    if (marker) { setPick(null); closePop(); }
    dragStop();
    App.bar.set('evidenziatore', { pressed: marker, label: marker ? 'Evidenziatore acceso' : 'Evidenziatore' });
    document.body.classList.toggle('marker-on', marker);
    if (art) art.classList.toggle('marking', marker);
    App.toast(marker ? 'Evidenziatore acceso: seleziona il testo.' : 'Evidenziatore spento.');
  }
  function commit(range) {
    var g = segments(range);
    window.getSelection().removeAllRanges();
    if (!g.length) return;
    lastCommit = Date.now();
    addSegs(g);
  }
  function restore(kind, id) { Store.update(function (st) { var o = st[kind][id]; if (o) { o.del = false; o.t = Store.now(); } }, kind); }
  function dropMark(id) {
    Store.remove('hl', id);
    App.toast('Evidenziazione tolta.', { action: { t: 'Annulla', fn: function () { restore('hl', id); } } });
  }
  /* Dito o penna: un tratto che parte di lato evidenzia le parole attraversate; in verticale la pagina scorre
     (touch-action: pan-y in .marking). Il mouse e la pressione prolungata usano la selezione del browser. */
  function caret(x, y) {
    var p, r;
    if (document.caretPositionFromPoint) { p = document.caretPositionFromPoint(x, y); p = p && { n: p.offsetNode, o: p.offset }; }
    else if (document.caretRangeFromPoint) { r = document.caretRangeFromPoint(x, y); p = r && { n: r.startContainer, o: r.startOffset }; }
    return p && p.n.nodeType === 3 && art.contains(p.n) && p.n.parentNode.closest('[data-b]') ? p : null;
  }
  function dragRange() {
    var r = document.createRange(), a = drag.a, z = drag.z, ch1 = /[^\s.,;:!?()"]/;
    r.setStart(a.n, a.o); r.setEnd(z.n, z.o);
    if (r.collapsed) { r.setStart(z.n, z.o); r.setEnd(a.n, a.o); }
    var n = r.startContainer, i = r.startOffset, e = r.endContainer, j = r.endOffset;
    while (i > 0 && ch1.test(n.data[i - 1])) i--;
    while (j < e.length && ch1.test(e.data[j])) j++;
    r.setStart(n, i); r.setEnd(e, j);
    return r;
  }
  function preview(r) {
    try {
      if (window.Highlight && window.CSS && CSS.highlights) { if (r) CSS.highlights.set('tratto', new window.Highlight(r)); else CSS.highlights.delete('tratto'); return; }
    } catch (e) { /* sotto */ }
    var s = window.getSelection();
    s.removeAllRanges();
    if (r) s.addRange(r);
  }
  function dragStart(e) {
    if (!marker || pick || e.pointerType === 'mouse') return;
    if (drag) { dragStop(); return; }                      /* secondo dito: è uno zoom */
    if (!e.isPrimary || e.target.closest('button, a, .note')) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, a: null, z: null };
  }
  function dragMove(e) {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.a) {
      var dx = Math.abs(e.clientX - drag.x), dy = Math.abs(e.clientY - drag.y);
      if (dx < 8 && dy < 10) return;
      var sel = window.getSelection();
      drag.a = dy > dx || (sel && !sel.isCollapsed) ? null : caret(drag.x, drag.y);
      if (!drag.a) { drag = null; return; }
      drag.z = drag.a;
      try { art.setPointerCapture(e.pointerId); } catch (x) { /* niente */ }
    }
    var c = caret(e.clientX, e.clientY);
    if (c) drag.z = c;
    preview(dragRange());
  }
  function dragEnd(e) {
    if (!drag || e.pointerId !== drag.id) return;
    var r = drag.a ? dragRange() : null;
    dragStop();
    if (r) commit(r);
  }
  function dragStop() { if (drag && drag.a) preview(null); drag = null; }

  /* ---------- segnalibri ---------- */
  function findBm(par, b) { return Store.list('bm', ch.id).filter(function (o) { return o.par === par && (o.block || '') === b; })[0] || null; }
  function toggleBookmark(par, b, keep) {
    var old = findBm(par, b), el = b ? block(par, b) : null, t = el ? flat(el).replace(/\s+/g, ' ') : '';
    if (old && keep) { App.toast('Qui c\'è già un segnalibro.'); return; }
    if (old) { dropBm(old.id); return; }
    Store.addBookmark({ ch: ch.id, par: par, block: b, label: t.length > 110 ? t.slice(0, 110) + '...' : t || parName(Data.parById(par) || { title: '' }) });
    App.toast('Segnalibro aggiunto.', { action: { t: 'Elenco', fn: openBookmarks } });
  }
  function dropBm(id) {
    Store.remove('bm', id);
    App.toast('Segnalibro tolto.', { action: { t: 'Annulla', fn: function () { restore('bm', id); } } });
  }
  function drawBookmarks() {
    if (!art) return;
    $$('.bm-mark').forEach(function (x) { x.parentNode.removeChild(x); });
    Store.list('bm', ch.id).forEach(function (o) {
      var s = sec(o.par), b = o.block ? block(o.par, o.block) : null;
      if (!s) return;
      var f = b && b.closest('.fold'), at = f ? f.querySelector('.fold-bar') : b || s.querySelector('.par-t');
      if (f && at.querySelector('.bm-mark')) return;        /* un solo contrassegno per schema o tabella */
      at.insertBefore(h('button', { type: 'button', 'class': 'bm-mark', 'data-bm': o.id, 'aria-label': 'Segnalibro: ' + o.label.slice(0, 60), 'aria-haspopup': 'true' }, App.icon('segnalibro')), at.firstChild);
    });
  }
  function bmMenu(m) {
    var id = m.getAttribute('data-bm');
    openPop(m.getBoundingClientRect(), [
      h('button', { type: 'button', 'data-act': 'togli-bm', text: 'Togli segnalibro', on: { click: function () { closePop(); dropBm(id); } } }),
      h('button', { type: 'button', text: 'Elenco', on: { click: function () { closePop(); openBookmarks(); } } })], 'pop-mark');
  }
  function openBookmarks() {
    var close, box = h('div', { 'class': 'bm-list' });
    function fill() {
      var n = 0;
      box.textContent = '';
      Data.chapters().forEach(function (c) {
        var idx = {}, l = Store.list('bm', c.id);
        if (!l.length) return;
        n += l.length;
        c.pars.forEach(function (p, i) { idx[p.id] = i; });
        l.sort(function (a, b) { return (idx[a.par] - idx[b.par]) || (a.block ? 1 : 0) - (b.block ? 1 : 0) || a.t - b.t; });
        box.appendChild(h('h3', { 'class': 'bm-ch' }, App.chIcon(c.id), h('span', { text: (c.vol === 'V1' ? 'Vol. 1' : 'Vol. 2') + ' - ' + c.label })));
        box.appendChild(h('ul', { 'class': 'rows rows-n' }, l.map(function (o) {
          var name = parName(Data.parById(o.par) || { title: '' });
          return h('li', null, h('button', { type: 'button', 'data-bm': o.id, on: { click: function () { close(); App.clearBack(); App.go('studia', { ch: o.ch, par: o.par, block: o.block, jump: true }); } } },
            h('span', null, h('small', { text: name }), o.label && o.label !== name ? h('span', { text: o.label }) : 'Inizio del paragrafo')),
          h('button', { type: 'button', 'class': 'icon-btn', 'aria-label': 'Togli il segnalibro: ' + name, on: { click: function () { dropBm(o.id); } } }, App.icon('x')));
        })));
      });
      if (!n) box.appendChild(h('p', { text: 'Nessun segnalibro. In Studia tocca "Metti un segnalibro", poi il punto del testo da ritrovare.' }));
    }
    fill();
    var off = Store.subscribe(function (s, why) { if (why === 'bm' || why === 'merge' || why === 'reset') fill(); });
    close = App.sheet('Segnalibri', box, { onClose: off });
  }
  function markMenu(m) {
    var id = m.getAttribute('data-hl'), b = m.closest('[data-b]'), par = secOf(m).id;
    openPop(m.getBoundingClientRect(), [
      h('button', { type: 'button', 'data-act': 'togli', text: 'Togli evidenziazione', on: { click: function () { closePop(); Store.remove('hl', id); } } }),
      h('button', { type: 'button', text: 'Nota', on: { click: function () { closePop(); editNote(null, par, b.getAttribute('data-b')); } } })], 'pop-mark');
  }

  /* ---------- note ---------- */
  /* Attesa del tocco sul testo: "nota", "segnalibro" o null. */
  function setPick(kind) {
    pick = kind || null;
    if (!barEl) return;
    if (pick && marker) setMarker(false);
    var x = $id('tb-hint');
    x.textContent = '';
    if (pick) {
      x.appendChild(h('span', { text: pick === 'nota' ? 'Tocca il punto del testo a cui agganciare la nota.' : 'Tocca il punto del testo da ritrovare.' }));
      if (pick === 'segnalibro') x.appendChild(h('button', { type: 'button', 'class': 'btn btn-sm', 'data-act': 'pick-par', text: 'Paragrafo attuale' }));
      x.appendChild(h('button', { type: 'button', 'class': 'btn btn-sm', 'data-act': 'pick-no', text: 'Annulla' }));
      closePop();
    }
    x.hidden = !pick;
    App.bar.set('nota', { pressed: pick === 'nota' });
    App.bar.set('segnalibro', { pressed: pick === 'segnalibro' });
    if (art) art.classList.toggle('noting', !!pick);
  }
  function drawNotes() {
    if (!art) return;
    $$('.note').forEach(function (x) { x.parentNode.removeChild(x); });
    Store.list('notes', ch.id).sort(function (a, b) { return a.id < b.id ? -1 : 1; }).forEach(function (o) {
      var b = block(o.par, o.block), s = sec(o.par);
      if (!s) return;
      var at = b ? b.closest('.fold') || b : s.querySelector('.par-t'), li = at.nodeName === 'LI';
      while (at.nextElementSibling && at.nextElementSibling.classList.contains('note')) at = at.nextElementSibling;
      var box = h(li ? 'li' : 'div', { 'class': 'note', 'data-id': o.id }, h('span', { 'class': 'note-l', text: 'Nota' }), h('div', { 'class': 'note-x', text: o.text }),
        h('div', { 'class': 'note-b' }, h('button', { type: 'button', 'class': 'link-btn', 'data-n': 'mod', text: 'Modifica' }), h('button', { type: 'button', 'class': 'link-btn', 'data-n': 'del', text: 'Cancella' })));
      at.parentNode.insertBefore(box, at.nextSibling);
    });
  }
  function editNote(id, par, b) {
    var cur = id ? Store.state.notes[id] : null, close, chId = ch.id;
    var area = h('textarea', { rows: 6, 'aria-label': 'Testo della nota', placeholder: 'Scrivi la nota' });
    area.value = cur ? cur.text : '';
    var bl = cur ? null : block(par, b), quote = bl ? flat(bl) : '';
    close = App.sheet(cur ? 'Modifica la nota' : 'Nuova nota', [
      quote ? h('p', { 'class': 'quote', text: quote.length > 160 ? quote.slice(0, 160) + '...' : quote }) : null, area,
      h('div', { 'class': 'row' },
        h('button', { type: 'button', 'class': 'btn btn-main', 'data-act': 'salva-nota', text: 'Salva', on: { click: function () {
          var t = area.value.trim();
          if (!t) { App.toast('Scrivi il testo della nota.'); area.focus(); return; }
          close();
          if (cur) Store.editNote(id, t); else Store.addNote({ ch: chId, par: par, block: b, text: t });
        } } }),
        h('button', { type: 'button', 'class': 'btn', text: 'Annulla', on: { click: function () { close(); } } }))], { focus: area });
  }
  function flat(b) { return b.nodeName === 'TR' ? Array.prototype.map.call(b.cells, function (c) { return c.textContent.trim(); }).join(' - ') : b.textContent.trim(); }
  function dropNote(id, then) {
    App.confirm('Cancellare questa nota?', { ok: 'Cancella', danger: true }).then(function (y) { if (y) { Store.remove('notes', id); if (then) then(); } });
  }

  /* ---------- elenchi ---------- */
  function openChapters() {
    var close, box = h('div', { 'class': 'ch-pick' });
    if (!sheetVol || ch) sheetVol = ch ? ch.vol : (Data.index().volumes[0] || {}).id;
    function fill() {
      var here = null;
      box.textContent = '';
      box.appendChild(App.volSeg(sheetVol, function (id) { sheetVol = id; fill(); var p = box.querySelector('[aria-pressed="true"]'); if (p) p.focus(); }));
      Data.index().volumes.forEach(function (v) {
        if (v.id !== sheetVol) return;
        box.appendChild(h('ul', { 'class': 'rows rows-c' }, v.chapters.map(function (c) {
          var x = Progress.chapter(c.id), b = h('button', { type: 'button', 'data-ch': c.id, 'aria-current': ch && ch.id === c.id ? 'true' : null, on: { click: function () {
            close();
            if (!ch || c.id !== ch.id || !art) { App.clearBack(); open(c.id); }
          } } }, App.chIcon(c.id), h('span', { text: c.label }), h('small', { text: x.read + ' su ' + x.pars, 'aria-label': 'letti ' + x.read + ' paragrafi su ' + x.pars }));
          if (ch && ch.id === c.id) here = b;
          return h('li', null, b);
        })));
      });
      return here;
    }
    var h0 = fill();
    close = App.sheet('Capitoli', box, { focus: h0 });
    if (h0) h0.scrollIntoView({ block: 'nearest' });
  }
  function openIndex() {
    var close, top = topSection(), here = null;
    var list = h('ul', { 'class': 'rows' }, ch.pars.map(function (p) {
      var read = p.study && Progress.isRead(p.id);
      var b = h('button', { type: 'button', 'class': 'lv' + p.level + (p.study ? '' : ' app'), 'aria-current': top && top.id === p.id ? 'true' : null, on: { click: function () { close(); land(p.id); } } },
        h('span', { text: parName(p) }), read ? h('small', { 'class': 'ok' }, App.icon('check'), 'Letto') : null);
      if (top && top.id === p.id) here = b;
      return h('li', null, b);
    }));
    close = App.sheet('Indice del capitolo', list, { focus: here });
    if (here) here.scrollIntoView({ block: 'center' });
  }

  function fold1(s) {      /* minuscole senza accenti, stessa lunghezza */
    var o = '';
    for (var i = 0; i < s.length; i++) { var c = s[i].normalize('NFD')[0].toLowerCase(); o += c.length === 1 ? (c === '\u2019' ? '\'' : c) : s[i]; }
    return o;
  }
  function search(q) {
    q = fold1(String(q || '').trim().replace(/\s+/g, ' '));
    if (!art || q.length < 2) return [];
    if (!cache) cache = $$('.par-t, [data-b]:not(tr), tr[data-b] > *, .integ-nm').map(function (el) { return { el: el, par: secOf(el).id, text: el.textContent, f: fold1(el.textContent) }; });
    return cache.filter(function (x) { return x.f.indexOf(q) >= 0; }).map(function (x) { return { el: x.el, par: x.par, text: x.text, i: x.f.indexOf(q), n: q.length }; });
  }
  function openSearch() {
    var close, out = h('div', { 'class': 'res' }), info = h('p', { 'class': 'muted', role: 'status', text: 'Scrivi almeno due lettere.' }), t = null;
    var inp = h('input', { type: 'search', 'aria-label': 'Cerca nel capitolo', placeholder: 'Parola o frase', enterkeyhint: 'search', autocomplete: 'off' });
    function run() {
      var r = search(inp.value);
      out.textContent = '';
      info.textContent = inp.value.trim().length < 2 ? 'Scrivi almeno due lettere.' : !r.length ? 'Nessun risultato.' :
        (r.length === 1 ? '1 risultato' : r.length + ' risultati') + (r.length > 100 ? ', mostrati i primi 100' : '');
      out.appendChild(h('ul', { 'class': 'rows' }, r.slice(0, 100).map(function (x) {
        var a = Math.max(0, x.i - 45), z = Math.min(x.text.length, x.i + x.n + 70);
        return h('li', null, h('button', { type: 'button', on: { click: function () { close(); jumpTo(x.el, { flash: true }); found(x); } } },
          h('span', null, h('small', { text: parName(Data.parById(x.par)) }), h('span', { 'class': 'snip' }, (a ? '...' : '') + x.text.slice(a, x.i), h('b', { text: x.text.slice(x.i, x.i + x.n) }), x.text.slice(x.i + x.n, z) + (z < x.text.length ? '...' : '')))));
      })));
    }
    inp.addEventListener('input', function () { clearTimeout(t); t = setTimeout(run, 160); });
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { run(); inp.blur(); } });
    close = App.sheet('Cerca nel capitolo', [inp, info, out], { focus: inp });
  }
  function found(x) {
    try {
      if (!window.Highlight || !window.CSS || !CSS.highlights) return;
      var r = rangeOf(x.el, x.i, x.i + x.n);
      if (r) { CSS.highlights.set('trovato', new window.Highlight(r)); setTimeout(function () { CSS.highlights.delete('trovato'); }, 6000); }
    } catch (e) { /* solo estetica */ }
  }

  function openNotes() {
    var close, order = {}, k = 0, box = h('div');
    $$('[data-b]').forEach(function (b) { order[secOf(b).id + '|' + b.getAttribute('data-b')] = ++k; });
    function pos(o) { return (order[o.par + '|' + o.block] || 1e9) + (o.start || 0) / 1e6; }
    function fill() {
      box.textContent = '';
      var all = Store.list('notes', ch.id).map(function (o) { o.k = 'notes'; return o; }).concat(Store.list('hl', ch.id).map(function (o) { o.k = 'hl'; return o; }));
      all.sort(function (a, b) { return pos(a) - pos(b); });
      if (!all.length) { box.appendChild(h('p', { text: 'Nessuna nota in questo capitolo. Seleziona un testo per evidenziarlo, oppure usa "Nota" e tocca il punto che ti interessa.' })); return; }
      box.appendChild(h('ul', { 'class': 'rows rows-n' }, all.map(function (o) {
        var p = Data.parById(o.par) || { title: '' }, note = o.k === 'notes';
        return h('li', null, h('button', { type: 'button', on: { click: function () { close(); goTo(o); } } },
          h('span', null, h('small', { text: (note ? 'Nota' : 'Evidenziazione') + ' - ' + parName(p) }), h('span', { 'class': note ? 'li-note' : 'li-hl', text: o.text.length > 220 ? o.text.slice(0, 220) + '...' : o.text }))),
        h('button', { type: 'button', 'class': 'icon-btn', 'aria-label': note ? 'Cancella la nota' : 'Togli l\'evidenziazione', on: { click: function () {
          if (note) dropNote(o.id, fill); else { Store.remove('hl', o.id); fill(); }
        } } }, App.icon('x')));
      })));
    }
    fill();
    close = App.sheet('Le mie note', box);
  }
  function goTo(o) {
    var el = o.k === 'hl' ? $$('mark.hl').filter(function (m) { return m.getAttribute('data-hl') === o.id; })[0] : null;
    el = el ? el.closest('[data-b]') : block(o.par, o.block);
    if (el) jumpTo(el, { flash: true }); else land(o.par);
  }

  /* ---------- vista ingrandita ---------- */
  function zoom(src) {
    var f = src.closest('.fold') || src, svg = f.querySelector('.wfig svg'), table = f.querySelector('.tw table');
    var node = (svg || table).cloneNode(true), name = f.getAttribute('data-name') || '';
    if (table) node.style.minWidth = '';
    var scale = 1, base, min, max, close, pinch = null;
    var stage = h('div', { 'class': 'z-stage', tabindex: 0, role: 'region', 'aria-label': name }), inner = h('div', { 'class': 'z-inner' }, node), pc = h('span', { 'class': 'z-pc num', 'aria-live': 'polite' });
    function set(s, cx, cy) {
      s = Math.max(min, Math.min(max, s));
      var r = stage.getBoundingClientRect();
      if (cx === undefined) { cx = r.width / 2; cy = r.height / 2; }
      var fx = (stage.scrollLeft + cx) / scale, fy = (stage.scrollTop + cy) / scale;
      scale = s;
      inner.style.width = Math.round(base * s) + 'px';
      if (table) inner.style.fontSize = (15 * s) + 'px';
      stage.scrollLeft = fx * s - cx; stage.scrollTop = fy * s - cy;
      pc.textContent = Math.round(s * 100) + '%';
      minus.disabled = s <= min + 0.001; plus.disabled = s >= max - 0.001;
    }
    function zb(label, txt, fn) { return h('button', { type: 'button', 'class': 'btn btn-sm', 'aria-label': label, title: label, on: { click: fn } }, txt); }
    function fit() {
      var r = stage.getBoundingClientRect(), w = (r.width - 24) / base;
      if (svg) { var vb = svg.viewBox.baseVal; w = Math.min(w, (r.height - 24) / (base * vb.height / vb.width)); }
      return Math.min(w, max);
    }
    var minus = zb('Riduci', '-', function () { set(scale / 1.25); }), plus = zb('Aumenta', '+', function () { set(scale * 1.25); });
    var x = h('button', { type: 'button', 'class': 'btn btn-sm z-close', on: { click: function () { close(); } } }, App.icon('x'), 'Chiudi');
    close = App.layer(h('div', { 'class': 'zoom', role: 'dialog', 'aria-modal': 'true', 'aria-label': name },
      h('div', { 'class': 'z-top' }, h('strong', { text: name }), h('div', { 'class': 'z-btns' }, minus, pc, plus, zb('Adatta allo schermo', 'Adatta', function () { set(fit()); }), x)), stage), { cls: 'layer-zoom', focus: x, sticky: true });
    stage.appendChild(inner);
    var W = stage.clientWidth;
    if (svg) base = svg.viewBox.baseVal.width || 760;
    else base = Math.max(Math.min(W - 24, 1000), Math.min(1100, (table.rows[0] ? table.rows[0].cells.length : 3) * 150));
    max = 4; min = 0.3;
    min = Math.max(0.15, Math.min(1, fit()));
    if (svg) { scale = 1; set(Math.max(1, Math.min(1.8, fit()))); } else set(1);
    stage.scrollLeft = 0; stage.scrollTop = 0;

    function dist(t) { return Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY); }
    stage.addEventListener('touchstart', function (e) { if (e.touches.length === 2) { pinch = { d: dist(e.touches), s: scale }; e.preventDefault(); } }, { passive: false });
    stage.addEventListener('touchmove', function (e) {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      var r = stage.getBoundingClientRect(), t = e.touches;
      set(pinch.s * dist(t) / pinch.d, (t[0].clientX + t[1].clientX) / 2 - r.left, (t[0].clientY + t[1].clientY) / 2 - r.top);
    }, { passive: false });
    stage.addEventListener('touchend', function (e) { if (e.touches.length < 2) pinch = null; });
    stage.addEventListener('wheel', function (e) {
      if (!e.ctrlKey) return;
      e.preventDefault();
      var r = stage.getBoundingClientRect();
      set(scale * Math.exp(-e.deltaY / 300), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
  }

  /* ---------- eventi ---------- */
  document.addEventListener('selectionchange', selSoon);
  document.addEventListener('pointerdown', function (e) { lastType = e.pointerType || 'mouse'; mouseDown = lastType === 'mouse'; }, true);
  document.addEventListener('pointerup', function () {
    mouseDown = false;
    if (marker && lastType === 'mouse') setTimeout(checkSelection, 0); else selSoon();
  });
  document.addEventListener('pointercancel', function () { mouseDown = false; });
  document.addEventListener('touchend', function () { if (marker) selSoon(); }, { passive: true });
  document.addEventListener('pointerdown', function (e) { if (pop && !pop.sel && !pop.el.contains(e.target)) closePop(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !App.hasLayer) { if (pop) closePop(); else if (pick) setPick(null); else if (marker && App.view === 'studia') setMarker(false); }
    if (!e.defaultPrevented && /^(Arrow(Up|Down)|Page(Up|Down)|Home|End)$/.test(e.key)) userMove();
  });
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('wheel', userMove, { passive: true });
  window.addEventListener('touchmove', userMove, { passive: true });
  var rsz = null;
  window.addEventListener('resize', function () { clearTimeout(rsz); rsz = setTimeout(function () { if (art) watchEnds(); }, 200); });
  Store.subscribe(function (s, why) {
    if (!art) return;
    if (why === 'read' || why === 'merge' || why === 'reset') refreshRead();
    if (why === 'hl') drawMarks();
    if (why === 'notes') drawNotes();
    if (why === 'bm') drawBookmarks();
    if (why === 'merge' || why === 'reset') keepPlace(function () { drawMarks(); drawNotes(); drawBookmarks(); }, true);
    if (why === 'reset') manualOff = {};
  });

  window.Reader = {
    show: show, leave: leave, setMode: setMode, jumpTo: jumpTo, keepPlace: keepPlace, highlight: highlight, zoom: zoom, search: search,
    tool: tool, setMarker: setMarker, openBookmarks: openBookmarks, get marker() { return marker; },
    get chapter() { return ch ? ch.id : null; }, get mode() { return mode; }
  };
})();

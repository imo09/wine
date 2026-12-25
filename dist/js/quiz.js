/* Quiz - sezione dei quiz: raccolta per capitolo, scelta dei paragrafi, test casuale, ripasso errori,
   sessione di domande, risultato. Usa Store e Data; App.openText e App.toast solo se presenti.

   API:
     Quiz.mount(el, params)      params: niente = home; {ch:"V1_C11"} = home con il capitolo aperto;
                                 {run:{pars:[..]}} | {run:{src:"V1_C11_P1"}} | {run:{ch:"V1_C11"}} | {run:{ripasso:true}}
     Quiz.mountPanel(el, {pars, onClose, header})   test sui paragrafi in un pannello stretto (header:false = senza titolo e Chiudi)
     Quiz.unmount([el])          smonta tutto (o solo ciò che sta in el); il test in corso resta riprendibile
     Quiz.running()              true se nella sezione è aperta una domanda (non nel pannello)
   Durante un test nella sezione, <body> ha la classe "quiz-running" e window riceve l'evento
   "quiz:running" con detail.on = true|false (e App.setTest(on), se c'è): serve a nascondere la barra di navigazione. */
(function () {
  'use strict';

  var SKEY = 'ais-quiz-';
  var LET = ['A', 'B', 'C', 'D', 'E', 'F'];
  var TIPI = { vf: 'Vero o falso', mc: 'Scelta multipla', as: 'Associazione' };
  var insts = { main: null, panel: null };
  var sessions = {};
  var ui = { vol: 'V1', open: {}, rnd: { n: 20, scope: 'tutte', chs: {}, t: { vf: true, mc: true, as: true } }, pick: {} };
  var seq = 0;

  /* ---------- utilità ---------- */

  function h(tag, attrs, kids) {
    var el = document.createElement(tag), k;
    for (k in (attrs || {})) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'checked' || k === 'disabled' || k === 'value') el[k] = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    add(el, kids);
    return el;
  }
  function add(el, kids) {
    if (kids === null || kids === undefined || kids === false) return;
    if (Array.isArray(kids)) { kids.forEach(function (c) { add(el, c); }); return; }
    el.appendChild(typeof kids === 'object' ? kids : document.createTextNode(String(kids)));
  }
  function btn(cls, text, fn, attrs) {
    var a = { type: 'button', 'class': 'qz-btn ' + cls, onclick: fn };
    for (var k in (attrs || {})) a[k] = attrs[k];
    return h('button', a, text);
  }
  function shuffle(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)), x = a[i];
      a[i] = a[j]; a[j] = x;
    }
    return a;
  }
  function range(n) { var a = []; for (var i = 0; i < n; i++) a.push(i); return a; }
  function nDom(n) { return n === 1 ? '1 domanda' : n + ' domande'; }
  function pct(ok, n) { return (n ? ok / n * 100 : 0).toFixed(2).replace('.', ',') + '%'; }
  function pp(s) { return s ? (/^p/.test(s) ? s : (/[-,]/.test(s) ? 'pp. ' : 'p. ') + s) : ''; }
  function join(a) { return a.filter(Boolean).join(' - '); }
  function chapters() {
    return Data.index().volumes.reduce(function (a, v) { return a.concat(v.chapters); }, [])
      .filter(function (c) { return c.nq > 0; });
  }
  function chLabel(id) { var c = Data.chById(id); return c ? (c.label || c.title) : id; }
  function rec(qid) { return Store.state.q[qid] || null; }
  function srcOf(qid) { return qid.slice(0, qid.lastIndexOf('-')); }

  /* Ultimi esiti per quiz e per capitolo, ricavati dallo Store. */
  function tally() {
    var out = {};
    Object.keys(Store.state.q).forEach(function (id) {
      var r = Store.state.q[id];
      if (!r || !r.n) return;
      var src = srcOf(id);
      [src, src.slice(0, 6)].forEach(function (k) {
        var t = out[k] || (out[k] = { done: 0, ok: 0 });
        t.done++; if (r.ok) t.ok++;
      });
    });
    return out;
  }
  function ripasso() {
    return Store.ripassoIds().filter(function (id) {
      return window.AIS_Q ? !!Data.qById(id) : true;
    });
  }

  /* Estrae fino a n domande a caso senza due domande con un'unità in comune. */
  function pickApart(pool, n) {
    var used = {}, out = [];
    var mix = shuffle(pool);
    for (var i = 0; i < mix.length && out.length < n; i++) {
      var u = mix[i].u || [];
      if (u.some(function (x) { return used['$' + x]; })) continue;
      u.forEach(function (x) { used['$' + x] = 1; });
      out.push(mix[i]);
    }
    return out;
  }
  function bookOrder(qs) {
    var pos = {}, k = 0;
    chapters().forEach(function (c) { c.pars.forEach(function (p) { pos[p.id] = k++; }); });
    var idx = {};
    qs.forEach(function (q, i) { idx[q.id] = i; });
    return qs.slice().sort(function (a, b) { return (pos[a.pars[0]] - pos[b.pars[0]]) || (idx[a.id] - idx[b.id]); });
  }

  /* ---------- sessioni (memoria + sessionStorage) ---------- */

  function saveS(slot) {
    try {
      if (sessions[slot]) window.sessionStorage.setItem(SKEY + slot, JSON.stringify(sessions[slot]));
      else window.sessionStorage.removeItem(SKEY + slot);
    } catch (e) { /* resta in memoria */ }
  }
  function getS(slot) {
    if (sessions[slot] === undefined) {
      sessions[slot] = null;
      try {
        var s = JSON.parse(window.sessionStorage.getItem(SKEY + slot) || 'null');
        if (s && Array.isArray(s.qs) && s.qs.length && s.ans && s.ord && s.i >= 0 && s.i < s.qs.length) sessions[slot] = s;
      } catch (e) { /* nessuna sessione salvata */ }
    }
    return sessions[slot];
  }
  function newS(spec) {
    return { sig: spec.sig, kind: spec.kind, label: spec.label, ripasso: !!spec.ripasso, note: spec.note || '',
      qs: spec.qs, i: 0, ord: {}, ans: {}, draft: null, done: false };
  }
  function nAns(s) { return Object.keys(s.ans).length; }
  function nOk(s) { return Object.keys(s.ans).filter(function (k) { return s.ans[k].ok; }).length; }
  function active(slot) { var s = getS(slot); return s && !s.done ? s : null; }

  function specFor(run) {
    var qs, ch, ids;
    if (run.ripasso) {
      ids = ripasso();
      return { sig: 'ripasso', kind: 'ripasso', label: 'Ripasso errori', ripasso: true, qs: shuffle(ids) };
    }
    if (run.src) {
      qs = Data.questionsFor({ src: run.src });
      ch = Data.chById(run.src.slice(0, 6));
      var part = ch && ch.parts.filter(function (p) { return p.id === run.src; })[0];
      return { sig: 'src:' + run.src, kind: part ? 'parte' : 'recap',
        label: part ? part.title : (ch && ch.recap ? ch.recap.title : run.src), qs: ids_(qs) };
    }
    if (run.ch) {
      qs = Data.questionsFor({ ch: run.ch });
      return { sig: 'ch:' + run.ch, kind: 'capitolo', label: chLabel(run.ch) + ' - tutte le domande', qs: ids_(qs) };
    }
    var pars = [].concat(run.pars || []);
    qs = Data.questionsFor({ pars: pars, deep: true });
    return { sig: 'pars:' + pars.join(','), kind: 'paragrafi', label: parsLabel(pars), qs: ids_(bookOrder(qs)) };
  }
  function ids_(qs) { return qs.map(function (q) { return q.id; }); }
  function parsLabel(pars) {
    var ps = pars.map(Data.parById).filter(Boolean);
    if (!ps.length) return 'Quiz sui paragrafi';
    if (ps.length === 1) return (/^\d/.test(ps[0].ref) ? ps[0].ref + ' ' : '') + ps[0].title;
    var names = ps.map(function (p) { return p.ref || p.title; });
    return chLabel(ps[0].ch) + ' - paragrafi ' + (names.length > 5 ? names.slice(0, 4).join(', ') + ' e altri ' + (names.length - 4) : names.join(', '));
  }

  /* ---------- testi delle risposte ---------- */

  function answerText(q, v) {
    if (v === null || v === undefined) return 'nessuna risposta';
    if (q.t === 'vf') return v ? 'Vero' : 'Falso';
    if (q.t === 'mc') return q.o[v];
    return q.p.map(function (p, i) { return p[0] + ' = ' + (q.p[v[i]] ? q.p[v[i]][1] : 'nessuna'); }).join('; ');
  }
  function rightValue(q) { return q.t === 'as' ? range(q.p.length) : q.a; }
  function isRight(q, v) {
    if (q.t === 'as') return Array.isArray(v) && q.p.every(function (p, i) { return v[i] === i; });
    return v === q.a;
  }
  function complete(q, v) {
    if (v === null || v === undefined) return false;
    return q.t !== 'as' || q.p.every(function (p, i) { return typeof v[i] === 'number'; });
  }
  function openText(inst, q) {
    if (window.App && typeof App.openText === 'function') {
      /* dal test si va al testo: al ritorno nella sezione si riapre la stessa domanda (o il risultato) */
      ui.back = inst.slot === 'main' && (inst.view === 'session' || inst.view === 'report');
      App.openText({ ch: q.ch, par: q.pars[0], u: q.u });
    } else inst.toast('Il testo non è disponibile da qui. Dove rileggere: ' + q.w);
  }

  /* ---------- istanza ---------- */

  function Inst(el, slot, opt) {
    this.el = el; this.slot = slot; this.opt = opt || {}; this.dead = false;
    this.view = ''; this.dlg = null;
    el.textContent = '';
    this.root = h('div', { 'class': 'qz' + (slot === 'panel' ? ' qz--panel' : '') });
    /* niente seconda intestazione se il pannello dell'app ha già titolo e "Chiudi" */
    var bare = this.opt.header === false || !!(el.parentElement && el.parentElement.querySelector('.qp-top'));
    this.head = slot === 'panel' && !bare ? h('div', { 'class': 'qz-phead' }, [
      h('span', { 'class': 'qz-phead-t', text: 'Quiz sul paragrafo' }),
      btn('qz-btn--ghost qz-close', 'Chiudi', this.close.bind(this))]) : null;
    this.box = h('div', { 'class': 'qz-box' });
    add(this.root, [this.head, this.box]);
    el.appendChild(this.root);
    var self = this;
    this.onsize = function () { self.layout(); };
    window.addEventListener('resize', this.onsize);
    this.unsub = Store.subscribe(function (st, why) {
      if ((why === 'merge' || why === 'reset') && self.view === 'home') self.home(true);
    });
  }
  var P = Inst.prototype;

  P.destroy = function () {
    if (this.dead) return;
    this.dead = true;
    window.removeEventListener('resize', this.onsize);
    this.unsub();
    if (this.dlg) this.dlg.remove();
    if (this.slot === 'main') setRunning(false);
    if (this.root.parentNode) this.root.parentNode.removeChild(this.root);
  };
  P.close = function () {
    var cb = this.opt.onClose;
    if (insts.panel === this) insts.panel = null;
    this.destroy();
    if (typeof cb === 'function') cb();
  };

  function setRunning(on) {
    if (window.App && typeof App.setTest === 'function') App.setTest(on);
    if (!document.body || document.body.classList.contains('quiz-running') === on) return;
    document.body.classList.toggle('quiz-running', on);
    try { window.dispatchEvent(new CustomEvent('quiz:running', { detail: { on: on } })); } catch (e) { /* facoltativo */ }
  }

  P.show = function (view, kids, keep) {
    this.view = view;
    if (this.slot === 'main') setRunning(view === 'session');
    this.box.textContent = '';
    this.box.className = 'qz-box qz-v-' + view;
    add(this.box, kids);
    this.layout();
    if (!keep) this.toTop();
  };
  P.scroller = function () {
    for (var n = this.root; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      if (/(auto|scroll)/.test(getComputedStyle(n).overflowY)) return n;
    }
    return document.scrollingElement || document.documentElement;
  };
  P.toTop = function () {
    var s = this.scroller();
    if (this.slot === 'panel' && s === (document.scrollingElement || document.documentElement)) return;
    s.scrollTop = 0;
  };
  /* Domanda e pulsanti riempiono lo schermo: i pulsanti restano in basso anche se la domanda è corta. */
  P.layout = function () {
    if (this.dead) return;
    this.box.style.minHeight = this.box.style.marginBottom = '';
    this.root.style.setProperty('--qz-nav', this.slot === 'main' ? this.navHeight() + 'px' : '0px');
    if (this.view !== 'session' || this.slot === 'panel') return;
    if (window.innerWidth >= 900) return;
    var s = this.scroller(), root = s === document.scrollingElement || s === document.documentElement;
    var top = this.box.getBoundingClientRect().top + s.scrollTop - (root ? 0 : s.getBoundingClientRect().top);
    var view = root ? window.innerHeight : s.clientHeight;
    var want = Math.max(0, Math.floor(view - top));
    this.box.style.minHeight = want + 'px';
    /* recupera lo spazio lasciato sotto dal contenitore (posto della barra di navigazione, nascosta) */
    var under = s.scrollHeight - Math.round(top + this.box.offsetHeight);
    if (under > 0 && under <= 200) this.box.style.marginBottom = -under + 'px';
  };
  /* Altezza della barra di navigazione dell'app fissata in basso, se copre la sezione. */
  P.navHeight = function () {
    if (!document.elementFromPoint) return 0;
    var n = document.elementFromPoint(Math.floor(window.innerWidth / 2), window.innerHeight - 4);
    for (; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      if (this.root.contains(n) || (this.dlg && this.dlg.contains(n))) return 0;
      if (getComputedStyle(n).position === 'fixed') {
        var r = n.getBoundingClientRect();
        return r.height < 160 ? Math.max(0, Math.round(window.innerHeight - r.top)) : 0;
      }
    }
    return 0;
  };
  P.reveal = function (el) {
    var s = this.scroller(), root = s === document.scrollingElement || s === document.documentElement;
    var bar = this.box.querySelector('.qz-bar');
    var low = root ? window.innerHeight : s.getBoundingClientRect().bottom;
    if (bar) low = Math.min(low, bar.getBoundingClientRect().top);
    var tb = document.getElementById('top');                /* barra fissa in alto dell'app, se c'è */
    var high = (root ? (tb ? tb.offsetHeight : 0) : s.getBoundingClientRect().top) + 90;
    var r = el.getBoundingClientRect();
    var d = Math.min(r.bottom + 12 - low, r.top - high);
    if (d > 0) s.scrollTop += d;
  };
  P.toast = function (msg) {
    if (window.App && typeof App.toast === 'function') { App.toast(msg); return; }
    var old = this.root.querySelector('.qz-toast');
    if (old) old.remove();
    var t = h('div', { 'class': 'qz-toast', role: 'status', text: msg });
    this.root.appendChild(t);
    setTimeout(function () { t.remove(); }, 3500);
  };
  /* Dialogo in pagina: acts = [{t, cls, fn}]; Esc o tocco fuori = nessuna azione. */
  P.dialog = function (title, text, acts) {
    var self = this, before = document.activeElement, id = 'qz-d' + (++seq);
    if (this.dlg) this.dlg.remove();
    function shut(fn) {
      if (self.dlg) self.dlg.remove();
      self.dlg = null;
      if (fn) fn();
      else if (before && before.focus) { try { before.focus(); } catch (e) { /* elemento sparito */ } }
    }
    var bs = acts.map(function (a) { return btn(a.cls || '', a.t, function () { shut(a.fn); }); });
    var card = h('div', { 'class': 'qz-dlg-c', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': id, 'aria-describedby': id + 'p' }, [
      h('h2', { id: id, text: title }), h('p', { id: id + 'p', text: text }), h('div', { 'class': 'qz-dlg-b' }, bs)]);
    this.dlg = h('div', { 'class': 'qz qz-dlg', onclick: function (e) { if (e.target === self.dlg) shut(); },
      onkeydown: function (e) {
        if (e.key === 'Escape') { e.stopPropagation(); shut(); return; }
        if (e.key !== 'Tab') return;
        var a = document.activeElement;
        if (e.shiftKey && a === bs[0]) { e.preventDefault(); bs[bs.length - 1].focus(); }
        else if (!e.shiftKey && a === bs[bs.length - 1]) { e.preventDefault(); bs[0].focus(); }
      } }, card);
    document.body.appendChild(this.dlg);
    bs[0].focus();
  };
  /* Esegue fn quando le domande sono caricate. */
  P.ready = function (fn) {
    var self = this;
    if (window.AIS_Q) { fn(); return; }
    this.show('wait', h('p', { 'class': 'qz-wait', role: 'status', text: 'Caricamento delle domande...' }));
    Data.questions().then(function () { if (!self.dead) fn(); }, function () {
      if (self.dead) return;
      self.show('wait', h('div', { 'class': 'qz-card' }, [
        h('p', { role: 'alert', text: 'Non è stato possibile caricare le domande.' }),
        btn('qz-btn--pri', 'Riprova', function () { self.ready(fn); })]));
    });
  };

  /* ---------- avvio di una sessione ---------- */

  /* auto: chiamata dall'app con {run}: se lo stesso test è già in corso lo si riprende senza chiedere. */
  P.start = function (make, auto) {
    var self = this;
    this.ready(function () {
      var spec = make(), cur = active(self.slot);
      if (!spec.qs.length) {
        if (spec.kind === 'ripasso') { self.ripassoView(); return; }
        if (self.slot === 'panel') {
          self.show('wait', h('p', { 'class': 'qz-wait', text: 'Non ci sono domande per questo paragrafo.' }));
          return;
        }
        if (!self.view || self.view === 'wait') self.home();
        self.toast('Non ci sono domande per questa scelta.');
        return;
      }
      function go() { sessions[self.slot] = newS(spec); saveS(self.slot); self.session(); }
      if (!cur || !(nAns(cur) || cur.draft)) { go(); return; }
      if (auto && cur.sig === spec.sig) { self.resume(); return; }
      if (self.slot === 'panel') { go(); return; }
      if (!self.view || self.view === 'wait') self.home();
      var same = cur.sig === spec.sig;
      self.dialog('C\'è già un test in corso', cur.label + ': ' + nAns(cur) + ' risposte su ' + cur.qs.length +
        '. Le risposte già date restano salvate nei progressi.', [
        { t: 'Riprendi il test in corso', cls: 'qz-btn--pri', fn: function () { self.resume(); } },
        { t: same ? 'Ricomincia da capo' : 'Inizia il nuovo test', fn: go }]);
    });
  };
  P.resume = function () {
    var self = this;
    this.ready(function () {
      var s = getS(self.slot);
      if (!s || s.qs.some(function (id) { return !Data.qById(id); })) {
        sessions[self.slot] = null; saveS(self.slot); self.home(); return;
      }
      if (s.done) self.report(); else self.session();
    });
  };

  /* ---------- home ---------- */

  P.home = function (keep) {
    var self = this, s = getS('main'), t = tally(), rip = ripasso().length, kids = [];
    kids.push(h('h1', { 'class': 'qz-h1', text: 'Quiz' }));
    if (s && !s.done && (nAns(s) || s.draft)) {
      kids.push(h('div', { 'class': 'qz-card qz-resume' }, [
        h('div', { 'class': 'qz-grow' }, [h('strong', { text: 'Test in corso' }),
          h('div', { 'class': 'qz-sub', text: s.label + ' - ' + nAns(s) + ' risposte su ' + s.qs.length })]),
        btn('qz-btn--pri', 'Riprendi il test in corso', function () { self.resume(); })]));
    } else if (s && s.done) {
      kids.push(h('div', { 'class': 'qz-card qz-resume' }, [
        h('div', { 'class': 'qz-grow' }, [h('strong', { text: 'Ultimo risultato: ' + nOk(s) + ' su ' + nAns(s) }),
          h('div', { 'class': 'qz-sub', text: s.label })]),
        btn('', 'Rivedi il risultato', function () { self.resume(); })]));
    }
    var tot = chapters().reduce(function (a, c) { return a + c.nq; }, 0);
    kids.push(h('div', { 'class': 'qz-duo' }, [
      h('button', { type: 'button', 'class': 'qz-tile', 'data-act': 'casuale', onclick: function () { self.random(); } }, [
        h('strong', { text: 'Test casuale' }), h('span', { 'class': 'qz-sub', text: 'A caso tra ' + tot + ' domande, quante ne vuoi' })]),
      h('button', { type: 'button', 'class': 'qz-tile', 'data-act': 'ripasso', onclick: function () { self.ripassoView(); } }, [
        h('strong', { text: 'Ripasso errori' }),
        h('span', { 'class': 'qz-sub', text: rip ? nDom(rip) + ' da rifare' : 'Nessuna domanda da rifare' })])]));
    kids.push(h('div', { 'class': 'qz-hrow' }, [h('h2', { 'class': 'qz-h2', text: 'Per capitolo' }),
      h('div', { 'class': 'qz-seg', role: 'group', 'aria-label': 'Volume' }, Data.index().volumes.map(function (v) {
        return h('button', { type: 'button', 'aria-pressed': String(ui.vol === v.id), 'data-vol': v.id, onclick: function () {
          ui.vol = v.id; self.home(true); self.refocus('[data-vol="' + v.id + '"]');
        } }, 'Vol. ' + v.id.slice(1));
      }))]));
    var vol = Data.index().volumes.filter(function (v) { return v.id === ui.vol; })[0];
    if (vol) kids.push(h('div', { 'class': 'qz-chs' }, vol.chapters.filter(function (c) { return c.nq > 0; })
      .map(function (c) { return self.chCard(c, t); })));
    this.show('home', kids, keep);
  };
  P.refocus = function (sel) { var e = this.box.querySelector(sel); if (e) e.focus({ preventScroll: true }); };

  function outcome(t, n) {
    if (!t || !t.done) return h('span', { 'class': 'qz-tag', text: 'da fare' });
    var full = t.done >= n;
    return h('span', { 'class': 'qz-tag' + (t.ok === n ? ' qz-tag--ok' : ' qz-tag--mid') },
      t.ok + ' su ' + n + (full ? '' : ' (' + (n - t.done) + ' da fare)'));
  }

  /* Icona del capitolo (js/icons.js; senza quel file non si mostra nulla). */
  function chIcon(id) {
    if (!window.Icons) return null;
    var i = h('span', { 'class': 'qz-chi', 'aria-hidden': 'true' });
    i.innerHTML = window.Icons.chapter(id);
    return i;
  }
  P.chCard = function (c, t) {
    var self = this, open = !!ui.open[c.id], bid = 'qz-c-' + c.id, tc = t[c.id] || { done: 0, ok: 0 };
    var nquiz = c.parts.length + (c.recap ? 1 : 0);
    var body = h('div', { 'class': 'qz-chb', id: bid, hidden: !open });
    function row(id, title, sub, tag, fn, cls) {
      return h('button', { type: 'button', 'class': 'qz-row ' + (cls || ''), 'data-run': id, onclick: fn }, [
        h('span', { 'class': 'qz-grow' }, [h('strong', { text: title }), h('span', { 'class': 'qz-sub', text: sub })]), tag]);
    }
    function fill() {
      if (body.firstChild) return;
      add(body, h('h4', { 'class': 'qz-h4', text: 'Quiz parziali' }));
      c.parts.forEach(function (p, i) {
        add(body, row(p.id, 'Parte ' + (i + 1) + '. ' + p.title,
          join([(p.refs.length > 1 ? 'Paragrafi ' : 'Paragrafo ') + p.refs.join(', '), pp(p.pages), nDom(p.nq)]),
          outcome(t[p.id], p.nq), function () { self.start(function () { return specFor({ src: p.id }); }); }));
      });
      add(body, h('h4', { 'class': 'qz-h4', text: 'Quiz totali' }));
      if (c.recap) add(body, row(c.recap.id, 'Recap del capitolo', 'Tutto il capitolo - ' + nDom(c.recap.nq),
        outcome(t[c.recap.id], c.recap.nq), function () { self.start(function () { return specFor({ src: c.recap.id }); }); }));
      add(body, row(c.id, 'Tutte le domande del capitolo', 'Parti e recap di seguito - ' + nDom(c.nq),
        outcome(t[c.id], c.nq), function () { self.start(function () { return specFor({ ch: c.id }); }); }));
      add(body, h('h4', { 'class': 'qz-h4', text: 'Su misura' }));
      add(body, row('pick-' + c.id, 'Scegli i paragrafi', 'Solo le domande dei paragrafi che hai studiato',
        h('span', { 'class': 'qz-chev', 'aria-hidden': 'true', text: '›' }), function () { self.picker(c.id); }));
    }
    if (open) fill();
    var head = h('button', { type: 'button', 'class': 'qz-chh', 'aria-expanded': String(open), 'aria-controls': bid, 'data-ch': c.id,
      onclick: function () {
        open = !open; ui.open[c.id] = open;
        fill(); body.hidden = !open; head.setAttribute('aria-expanded', String(open));
      } }, [
      chIcon(c.id), h('span', { 'class': 'qz-grow' }, [h('span', { 'class': 'qz-cht', text: c.label || c.title }),
        h('span', { 'class': 'qz-sub', text: nquiz + ' quiz - ' + nDom(c.nq) + ' - ' + (tc.done ? tc.ok + ' giuste' : 'da fare') }),
        h('span', { 'class': 'qz-pb', 'aria-hidden': 'true' }, bar(tc.ok, c.nq))]),
      h('span', { 'class': 'qz-chev', 'aria-hidden': 'true', text: '›' })]);
    return h('div', { 'class': 'qz-card qz-ch' }, [h('h3', { 'class': 'qz-chw' }, head), body]);
  };
  function bar(a, n) { var i = h('i'); i.style.width = (n ? a / n * 100 : 0) + '%'; return i; }

  P.backHead = function (title, sub) {
    var self = this;
    return [btn('qz-btn--ghost qz-back', '‹ Quiz', function () { self.home(); }),
      h('h1', { 'class': 'qz-h1', text: title }), sub ? h('p', { 'class': 'qz-lead', text: sub }) : null];
  };

  /* Campo numerico con meno e più, di 5 in 5. */
  function stepper(get, set, max, label) {
    var inp = h('input', { type: 'number', inputmode: 'numeric', min: 1, max: max, value: get(), 'aria-label': label,
      oninput: function () { var v = parseInt(inp.value, 10); if (v >= 1) set(Math.min(v, max)); },
      onchange: function () { inp.value = get(); } });
    function to(v) { set(Math.max(1, Math.min(v, max))); inp.value = get(); }
    return h('div', { 'class': 'qz-step' }, [
      btn('', '-5', function () { to(Math.max(5, Math.ceil(get() / 5) * 5 - 5)); }, { 'aria-label': 'Cinque domande in meno' }), inp,
      btn('', '+5', function () { to(Math.max(get(), Math.min(100, Math.floor(get() / 5) * 5 + 5))); }, { 'aria-label': 'Cinque domande in più' })]);
  }
  function seg(label, opts, get, set) {
    var g = h('div', { 'class': 'qz-seg qz-seg--wrap', role: 'group', 'aria-label': label }, opts.map(function (o) {
      return h('button', { type: 'button', 'data-v': o[0], 'aria-pressed': String(get() === o[0]), onclick: function () {
        set(o[0]);
        [].forEach.call(g.children, function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-v') === get())); });
      } }, o[1]);
    }));
    return g;
  }

  /* ---------- scelta dei paragrafi ---------- */

  P.picker = function (chId) {
    var self = this;
    this.ready(function () {
      var c = Data.chById(chId), pars = c.pars.filter(function (p) { return p.study && p.nqt > 0; });
      var st = ui.pick[chId] || (ui.pick[chId] = { sel: {}, all: 'tutte', n: 10, order: 'libro' });
      var boxes = {}, total = 0;
      function kids(id) { return Data.parWithKids(id).filter(function (x) { return x !== id && boxes[x]; }); }
      function pool() {
        return Data.questionsFor({ pars: pars.filter(function (p) { return st.sel[p.id]; }).map(function (p) { return p.id; }) });
      }
      function setAll(fn) { pars.forEach(function (p) { st.sel[p.id] = fn(p); }); sync(); }
      var info = h('span', { 'class': 'qz-grow', 'aria-live': 'polite' });
      var go = btn('qz-btn--pri', 'Avvia il test', function () {
        self.start(function () {
          var qs = pool(), ids = pars.filter(function (p) { return st.sel[p.id]; }).map(function (p) { return p.id; });
          if (st.all !== 'tutte' && st.n < qs.length) {
            var some = pickApart(qs, st.n);
            if (some.length < st.n) {
              some = some.concat(shuffle(qs.filter(function (q) { return some.indexOf(q) < 0; })).slice(0, st.n - some.length));
            }
            var keep = {};
            some.forEach(function (q) { keep[q.id] = 1; });
            qs = qs.filter(function (q) { return keep[q.id]; });
          }
          qs = st.order === 'libro' ? bookOrder(qs) : shuffle(qs);
          /* nell'etichetta il gruppo intero conta come il solo paragrafo padre */
          var top = ids.filter(function (id) { var p = Data.parById(id); return !(p.parent && st.sel[p.parent]); });
          return { sig: 'scelta:' + (++seq) + Date.now(), kind: 'paragrafi',
            label: top.length === 1 ? parsLabel(top) : (ids.length === pars.length ? chLabel(chId) + ' - tutti i paragrafi' : parsLabel(top)),
            qs: ids_(qs) };
        });
      });
      function sync() {
        pars.forEach(function (p) {
          var k = kids(p.id), own = !!st.sel[p.id], on = k.filter(function (x) { return st.sel[x]; }).length;
          if (!p.nq && k.length) own = st.sel[p.id] = on === k.length;
          boxes[p.id].checked = own && on === k.length;
          boxes[p.id].indeterminate = !boxes[p.id].checked && (own || on > 0);
        });
        total = pool().length;
        var n = st.all === 'tutte' ? total : Math.min(st.n, total);
        info.textContent = total ? (n === total ? nDom(n) : n + ' domande su ' + total) : 'Scegli almeno un paragrafo';
        go.disabled = !total;
      }
      var list = h('ul', { 'class': 'qz-list' }, pars.map(function (p) {
        var k = Data.parWithKids(p.id).length > 1;
        boxes[p.id] = h('input', { type: 'checkbox', 'data-par': p.id, onchange: function () {
          var on = boxes[p.id].checked;
          st.sel[p.id] = on;
          kids(p.id).forEach(function (x) { st.sel[x] = on; });
          sync();
        } });
        return h('li', { 'class': 'qz-l' + p.level }, h('label', { 'class': 'qz-check' }, [boxes[p.id],
          h('span', { 'class': 'qz-grow' }, [(/^\d/.test(p.ref) ? p.ref + ' ' : '') + p.title,
            h('span', { 'class': 'qz-sub', text: join([p.pages, Store.isRead(p.id) ? 'letto' : '']) })]),
          h('span', { 'class': 'qz-num' }, [nDom(p.nqt), k ? h('span', { 'class': 'qz-sub', text: 'con i sottoparagrafi' }) : null])]));
      }));
      var step = h('div', { hidden: st.all === 'tutte' }, stepper(function () { return st.n; }, function (v) { st.n = v; sync(); }, 500, 'Numero di domande'));
      self.show('pick', self.backHead('Scegli i paragrafi', chLabel(chId)).concat([
        h('div', { 'class': 'qz-tools' }, [
          btn('qz-btn--s', 'Tutti', function () { setAll(function () { return true; }); }),
          btn('qz-btn--s', 'Nessuno', function () { setAll(function () { return false; }); }),
          btn('qz-btn--s', 'Solo i letti', function () { setAll(function (p) { return Store.isRead(p.id); }); })]),
        h('div', { 'class': 'qz-card qz-card--flush' }, list),
        h('div', { 'class': 'qz-card qz-form' }, [
          h('h2', { 'class': 'qz-h4', text: 'Quante domande' }),
          seg('Quante domande', [['tutte', 'Tutte'], ['numero', 'Un numero']], function () { return st.all; }, function (v) { st.all = v; step.hidden = v === 'tutte'; sync(); }),
          step,
          h('h2', { 'class': 'qz-h4', text: 'Ordine' }),
          seg('Ordine', [['libro', 'Del libro'], ['caso', 'Casuale']], function () { return st.order; }, function (v) { st.order = v; })]),
        h('div', { 'class': 'qz-bar qz-bar--row' }, [info, go])]));
      sync();
    });
  };

  /* ---------- test casuale ---------- */

  P.random = function () {
    var self = this, r = ui.rnd;
    this.ready(function () {
      var chs = chapters();
      function studied() {
        return chs.filter(function (c) { return c.pars.some(function (p) { return p.study && Store.isRead(p.id); }); }).map(function (c) { return c.id; });
      }
      function pool() {
        var f = { t: Object.keys(r.t).filter(function (k) { return r.t[k]; }) };
        if (r.scope === 'V1' || r.scope === 'V2') f.vol = r.scope;
        if (r.scope === 'studiati') f.ch = studied();
        if (r.scope === 'scelti') f.ch = Object.keys(r.chs).filter(function (k) { return r.chs[k]; });
        return Data.questionsFor(f);
      }
      var info = h('span', { 'class': 'qz-grow', 'aria-live': 'polite' });
      var hint = h('p', { 'class': 'qz-sub' });
      var go = btn('qz-btn--pri', 'Avvia il test', function () {
        self.start(function () {
          var qs = pickApart(pool(), r.n);
          var names = { tutte: 'tutte le domande', V1: 'Vol. 1', V2: 'Vol. 2', studiati: 'capitoli studiati', scelti: 'capitoli scelti' };
          return { sig: 'casuale:' + (++seq) + Date.now(), kind: 'casuale', label: 'Test casuale - ' + names[r.scope], qs: ids_(qs),
            note: qs.length < r.n ? 'Le domande senza contenuti ripetuti sono ' + qs.length + ' invece di ' + r.n + '.' : '' };
        });
      });
      function sync() {
        var n = pool().length;
        list.hidden = r.scope !== 'scelti';
        hint.textContent = r.scope === 'studiati' ? (studied().length ? 'Capitoli con almeno un paragrafo letto: ' + studied().length + '.' : 'Nessun capitolo studiato: qui contano i capitoli con almeno un paragrafo letto.') : '';
        hint.hidden = !hint.textContent;
        info.textContent = n ? Math.min(n, r.n) + ' domande a caso su ' + n : 'Nessuna domanda con queste scelte';
        go.disabled = !n;
      }
      var list = h('ul', { 'class': 'qz-list qz-list--in' }, chs.map(function (c) {
        return h('li', {}, h('label', { 'class': 'qz-check' }, [
          h('input', { type: 'checkbox', 'data-ch': c.id, checked: !!r.chs[c.id], onchange: function (e) { r.chs[c.id] = e.target.checked; sync(); } }),
          h('span', { 'class': 'qz-grow' }, [c.label, h('span', { 'class': 'qz-sub', text: 'Vol. ' + c.vol.slice(1) })]),
          h('span', { 'class': 'qz-num', text: nDom(c.nq) })]));
      }));
      self.show('random', self.backHead('Test casuale', 'Domande prese a caso, senza due domande sullo stesso contenuto.').concat([
        h('div', { 'class': 'qz-card qz-form' }, [
          h('h2', { 'class': 'qz-h4', text: 'Quante domande' }),
          stepper(function () { return r.n; }, function (v) { r.n = v; sync(); }, 2080, 'Numero di domande'),
          h('h2', { 'class': 'qz-h4', text: 'Da dove' }),
          seg('Da dove', [['tutte', 'Tutte'], ['V1', 'Vol. 1'], ['V2', 'Vol. 2'], ['studiati', 'Capitoli studiati'], ['scelti', 'Capitoli scelti']],
            function () { return r.scope; }, function (v) { r.scope = v; sync(); }),
          hint, list,
          h('h2', { 'class': 'qz-h4', text: 'Tipi di domanda' }),
          h('div', { 'class': 'qz-types' }, Object.keys(TIPI).map(function (k) {
            return h('label', { 'class': 'qz-check' }, [h('input', { type: 'checkbox', 'data-t': k, checked: r.t[k],
              onchange: function (e) { r.t[k] = e.target.checked; sync(); } }), h('span', { text: TIPI[k] })]);
          }))]),
        h('div', { 'class': 'qz-bar qz-bar--row' }, [info, go])]));
      sync();
    });
  };

  /* ---------- ripasso errori ---------- */

  P.ripassoView = function (keep) {
    var self = this;
    this.ready(function () {
      var ids = ripasso().sort(function (a, b) { return (rec(b).t || 0) - (rec(a).t || 0); });
      var cur = active('main');
      var kids = self.backHead('Ripasso errori', 'Le domande sbagliate o segnate "Da rivedere". Una domanda esce dall\'elenco alla prima risposta giusta data nel ripasso.');
      if (!ids.length) {
        kids.push(h('div', { 'class': 'qz-card' }, h('p', { text: 'Nessuna domanda da rifare. Le domande che sbagli nei quiz compaiono qui.' })));
        self.show('ripasso', kids, keep); return;
      }
      function run(n) {
        return function () { self.start(function () { var sp = specFor({ ripasso: true }); sp.qs = sp.qs.slice(0, n); return sp; }); };
      }
      var acts = [btn('qz-btn--pri', 'Ripassa tutte (' + ids.length + ')', run(ids.length), { 'data-act': 'avvia-ripasso' })];
      if (ids.length > 20) acts.push(btn('', '20 a caso', run(20)));
      if (ids.length > 10) acts.push(btn('', '10 a caso', run(10)));
      if (cur && cur.kind === 'ripasso' && nAns(cur)) acts.unshift(btn('', 'Riprendi il test in corso', function () { self.resume(); }));
      kids.push(h('div', { 'class': 'qz-tools' }, acts));
      kids.push(h('h2', { 'class': 'qz-h2', text: 'Elenco' }));
      kids.push(h('div', { 'class': 'qz-items' }, ids.map(function (id) {
        var q = Data.qById(id), r = rec(id);
        var why = [r.rip && !r.ok ? 'Sbagliata' : '', r.flag ? 'Da rivedere' : ''].filter(Boolean).join(', ') || 'Da rifare';
        return h('details', { 'class': 'qz-card qz-item', 'data-q': id }, [
          h('summary', {}, [h('span', { 'class': 'qz-grow' }, [h('span', { 'class': 'qz-iq', text: q.q }),
            h('span', { 'class': 'qz-sub', text: chLabel(q.ch) + ' - ' + why })]), h('span', { 'class': 'qz-chev', 'aria-hidden': 'true', text: '›' })]),
          h('div', { 'class': 'qz-itemb' }, [
            solution(q), h('p', { text: q.e }), h('p', { 'class': 'qz-w', text: 'Dove rileggere: ' + q.w }),
            h('div', { 'class': 'qz-tools' }, [
              btn('qz-btn--s', 'Apri il passaggio nel testo', function () { openText(self, q); }),
              btn('qz-btn--s', 'Togli dal ripasso', function () { Store.dropRipasso(id); self.ripassoView(true); self.toast('Domanda tolta dal ripasso.'); }, { 'data-act': 'togli' })])])]);
      })));
      self.show('ripasso', kids, keep);
    });
  };

  function solution(q) {
    if (q.t !== 'as') return h('p', { 'class': 'qz-right' }, [h('strong', { text: 'Risposta corretta: ' }), answerText(q, q.a)]);
    return h('div', { 'class': 'qz-right' }, [h('strong', { text: 'Abbinamenti corretti:' }),
      h('ul', {}, q.p.map(function (p) { return h('li', { text: p[0] + ' = ' + p[1] }); }))]);
  }

  /* ---------- sessione ---------- */

  P.session = function () {
    var self = this, s = getS(this.slot), qid = s.qs[s.i], q = Data.qById(qid);
    var a = s.ans[qid] || null, multi = s.kind === 'casuale' || s.kind === 'ripasso' || s.kind === 'sbagliate';
    var from = this.slot === 'main' && /^(?:src|ch):((V\d)_C\d\d)/.exec(s.sig);
    if (from) { ui.vol = from[2]; ui.open[from[1]] = true; } /* al ritorno la raccolta è aperta su quel capitolo */
    var nq = q.t === 'mc' ? q.o.length : q.t === 'as' ? q.p.length : 2;
    if (!s.ord[qid] || s.ord[qid].length !== nq) { s.ord[qid] = q.t === 'vf' ? [0, 1] : shuffle(range(nq)); saveS(this.slot); }

    var count = h('span', { text: (s.i + 1) + ' di ' + s.qs.length });
    var okn = h('span', { text: 'Giuste: ' + nOk(s) + ' su ' + nAns(s) });
    var pb = h('div', { 'class': 'qz-pb', role: 'progressbar', 'aria-label': 'Avanzamento del test', 'aria-valuemin': 0, 'aria-valuemax': s.qs.length, 'aria-valuenow': nAns(s) }, bar(nAns(s), s.qs.length));
    var title = h('h2', { 'class': 'qz-q', tabindex: '-1', text: q.q });
    var body = h('div', { 'class': 'qz-body' });
    var out = h('div', { 'class': 'qz-outw', 'aria-live': 'polite' });
    var acts = h('div', { 'class': 'qz-bar' });
    var ok = btn('qz-btn--pri', 'Conferma', confirm);

    function paint() {
      body.textContent = '';
      add(body, q.t === 'as' ? self.assoc(q, s, a, changed) : self.choices(q, s, a, changed));
      ok.disabled = !complete(q, s.draft);
    }
    function changed(v, sel) { s.draft = v; saveS(self.slot); paint(); if (sel) self.refocus(sel); }
    function next() {
      s.draft = null;
      if (s.i + 1 >= s.qs.length) { self.finish(); return; }
      s.i++; saveS(self.slot); self.session();
      var t = self.box.querySelector('.qz-q');
      if (t) t.focus({ preventScroll: true });
    }
    function confirm() {
      if (a || !complete(q, s.draft)) return;
      a = s.ans[qid] = { v: s.draft, ok: isRight(q, s.draft) };
      s.draft = null; saveS(self.slot);
      Store.answer(qid, a.ok, { ripasso: s.ripasso });
      paint(); result();
      okn.textContent = 'Giuste: ' + nOk(s) + ' su ' + nAns(s);
      pb.setAttribute('aria-valuenow', nAns(s)); pb.firstChild.style.width = (nAns(s) / s.qs.length * 100) + '%';
      var head = out.querySelector('.qz-out-t');
      head.focus({ preventScroll: true });
      self.reveal(out);
    }
    function result() {
      out.textContent = '';
      var r = rec(qid) || {};
      add(out, h('div', { 'class': 'qz-out ' + (a.ok ? 'qz-out--ok' : 'qz-out--no') }, [
        h('p', { 'class': 'qz-out-t', tabindex: '-1', text: a.ok ? 'Giusto' : 'Sbagliato' }),
        q.t !== 'as' && !a.ok ? solution(q) : null,
        h('p', { text: q.e }),
        h('p', { 'class': 'qz-w', text: 'Dove rileggere: ' + q.w }),
        btn('qz-btn--s qz-open', 'Apri il passaggio nel testo', function () { openText(self, q); }),
        h('label', { 'class': 'qz-check qz-flag' }, [h('input', { type: 'checkbox', checked: !!r.flag,
          onchange: function (e) { Store.setFlag(qid, e.target.checked); } }), h('span', { text: 'Da rivedere' })])]));
      acts.textContent = '';
      add(acts, btn('qz-btn--pri', s.i + 1 < s.qs.length ? 'Avanti' : 'Vedi il risultato', next));
    }
    add(acts, ok);
    paint();
    if (a) result();
    this.show('session', [
      h('div', { 'class': 'qz-sh' }, [
        h('div', { 'class': 'qz-sh1' }, [h('span', { 'class': 'qz-slabel', text: s.label }),
          btn('qz-btn--ghost', this.slot === 'panel' ? 'Termina' : 'Esci', function () { self.exit(); })]),
        h('div', { 'class': 'qz-sh2' }, [count, okn]), pb]),
      s.note && s.i === 0 ? h('p', { 'class': 'qz-note', text: s.note }) : null,
      h('p', { 'class': 'qz-kind', text: TIPI[q.t] + (multi ? ' - ' + chLabel(q.ch) : '') }),
      title, body, out, acts]);
  };

  P.exit = function () {
    var self = this, s = getS(this.slot), n = nAns(s), acts = [{ t: 'Continua il test', cls: 'qz-btn--pri' }];
    if (this.slot === 'main') acts.push({ t: 'Esci e riprendi dopo', fn: function () {
      if (!n && !s.draft) { sessions.main = null; saveS('main'); }
      self.home();
    } });
    if (n) acts.push({ t: 'Termina e vedi il risultato', fn: function () { self.finish(); } });
    this.dialog('Vuoi uscire dal test?', n ? 'Hai risposto a ' + n + ' domande su ' + s.qs.length + '. Le risposte date sono già salvate nei progressi.' : 'Non hai ancora risposto a nessuna domanda.', acts);
  };

  P.choices = function (q, s, a, changed) {
    var val = a ? a.v : s.draft;
    var opts = q.t === 'vf' ? [[true, 'Vero'], [false, 'Falso']] : s.ord[q.id].map(function (i) { return [i, q.o[i]]; });
    return h('div', { 'class': 'qz-opts' + (q.t === 'vf' ? ' qz-opts--vf' : ''), role: 'group', 'aria-label': 'Risposte' }, opts.map(function (o, k) {
      var mine = val === o[0], right = o[0] === q.a, cls = '', tag = null;
      if (a) {
        if (right) { cls = ' qz-opt--ok'; tag = mine ? 'La tua risposta, corretta' : 'Risposta corretta'; }
        else if (mine) { cls = ' qz-opt--no'; tag = 'La tua risposta, sbagliata'; }
        else cls = ' qz-opt--off';
      }
      return h('button', { type: 'button', 'class': 'qz-opt' + cls, 'data-k': k, 'data-v': String(o[0]), 'aria-pressed': String(mine), disabled: !!a,
        onclick: function () { changed(o[0], '.qz-opt[data-k="' + k + '"]'); } }, [
        q.t === 'mc' ? h('span', { 'class': 'qz-let', 'aria-hidden': 'true', text: LET[k] }) : null,
        h('span', { 'class': 'qz-optx' }, [h('span', { text: o[1] }), tag ? h('span', { 'class': 'qz-optt', text: tag }) : null])]);
    }));
  };

  /* Associazione: le voci di destra hanno una lettera; per ogni voce di sinistra si tocca la lettera. */
  P.assoc = function (q, s, a, changed) {
    var ord = s.ord[q.id], v = a ? a.v : (s.draft || q.p.map(function () { return null; }));
    function letter(i) { return LET[ord.indexOf(i)]; }
    if (a) return h('ul', { 'class': 'qz-pairs' }, q.p.map(function (p, i) {
      var good = v[i] === i;
      return h('li', { 'class': good ? 'qz-pair--ok' : 'qz-pair--no' }, [
        h('strong', { text: p[0] }),
        h('span', { 'class': 'qz-optt', text: good ? 'Abbinamento giusto' : 'Abbinamento sbagliato' }),
        h('span', { text: 'La tua scelta: ' + q.p[v[i]][1] }),
        h('span', { text: 'Corretta: ' + p[1] })]);
    }));
    return [
      h('ol', { 'class': 'qz-rights', 'aria-label': 'Voci da abbinare' }, ord.map(function (i, k) {
        return h('li', { 'class': v.indexOf(i) >= 0 ? 'qz-used' : '' }, [h('span', { 'class': 'qz-let', text: LET[k] }), h('span', { text: q.p[i][1] })]);
      })),
      h('p', { 'class': 'qz-sub qz-hint', text: 'Tocca la lettera giusta per ogni voce.' }),
      h('div', { 'class': 'qz-lefts' }, q.p.map(function (p, i) {
        return h('div', { 'class': 'qz-left', role: 'group', 'aria-label': p[0] }, [
          h('span', { 'class': 'qz-leftt', text: p[0] }),
          h('span', { 'class': 'qz-letters' }, ord.map(function (j, k) {
            var mine = v[i] === j, used = !mine && v.indexOf(j) >= 0;
            return h('button', { type: 'button', 'class': 'qz-lb' + (used ? ' qz-lb--used' : ''), 'aria-pressed': String(mine), 'data-l': i, 'data-r': j,
              'aria-label': LET[k] + ', ' + q.p[j][1] + (used ? ' (già usata: la sposta qui)' : ''),
              onclick: function () {
                var nv = v.map(function (x) { return x === j ? null : x; });
                if (!mine) nv[i] = j;
                changed(nv, '.qz-lb[data-l="' + i + '"][data-r="' + j + '"]');
              } }, LET[k]);
          }))]);
      }))];
  };

  /* ---------- risultato ---------- */

  P.finish = function () {
    var s = getS(this.slot);
    if (!s.done) {
      s.done = true; s.draft = null; s.end = Date.now(); saveS(this.slot);
      Store.logSession({ kind: s.kind, label: s.label, n: nAns(s), ok: nOk(s) });
    }
    this.report();
    var t = this.box.querySelector('.qz-score');
    if (t) t.focus({ preventScroll: true });
  };
  function toReview(s) {
    return s.qs.filter(function (id) { var a = s.ans[id], r = rec(id); return a && (!a.ok || (r && r.flag)); });
  }
  function reportText(s) {
    var n = nAns(s), d = new Date(s.end || Date.now()), L = [];
    function z(x) { return (x < 10 ? '0' : '') + x; }
    L.push('Report del quiz', s.label, 'Data: ' + z(d.getDate()) + '/' + z(d.getMonth() + 1) + '/' + d.getFullYear(),
      'Punteggio: ' + nOk(s) + ' su ' + n + ' (' + pct(nOk(s), n) + ')');
    if (n < s.qs.length) L.push('Domande senza risposta: ' + (s.qs.length - n));
    var list = toReview(s);
    L.push('', list.length ? 'Domande sbagliate o da rivedere' : 'Nessuna domanda sbagliata o da rivedere.');
    list.forEach(function (id, i) {
      var q = Data.qById(id), a = s.ans[id];
      L.push('', (i + 1) + '. ' + q.q, 'Capitolo: ' + chLabel(q.ch) + ' (domanda ' + id + ')',
        'Esito: ' + (a.ok ? 'giusta, da rivedere' : 'sbagliata'),
        'Risposta data: ' + answerText(q, a.v), 'Risposta corretta: ' + answerText(q, rightValue(q)),
        'Spiegazione: ' + q.e, 'Dove rileggere: ' + q.w);
    });
    return L.join('\n');
  }
  function canPrint() {
    try { return window.self === window.top && typeof window.print === 'function'; } catch (e) { return false; }
  }

  P.report = function () {
    var self = this, s = getS(this.slot), n = nAns(s), ok = nOk(s), list = toReview(s);
    var wrong = s.qs.filter(function (id) { return s.ans[id] && !s.ans[id].ok; }), rip = ripasso().length;
    var copyBox = h('div', { 'class': 'qz-copy' });
    function again(ids, kind, label) {
      return function () { sessions[self.slot] = newS({ sig: s.sig + '*', kind: kind, label: label, ripasso: s.ripasso, qs: ids }); saveS(self.slot); self.session(); };
    }
    function copy() {
      var txt = reportText(s);
      function fallback() {
        var ta = h('textarea', { readonly: true, rows: 8, 'aria-label': 'Testo del report' });
        ta.value = txt;
        copyBox.textContent = '';
        add(copyBox, [h('p', { 'class': 'qz-sub', text: 'Copia automatica non disponibile: seleziona e copia il testo qui sotto.' }), ta]);
        ta.focus(); ta.select();
      }
      function done() { copyBox.textContent = ''; add(copyBox, h('p', { 'class': 'qz-sub', role: 'status', text: 'Report copiato negli appunti.' })); }
      try { navigator.clipboard.writeText(txt).then(done, fallback); } catch (e) { fallback(); }
    }
    function print() {
      var de = document.documentElement;
      function off() { de.classList.remove('qz-printing'); window.removeEventListener('afterprint', off); }
      try { de.classList.add('qz-printing'); window.addEventListener('afterprint', off); window.print(); } catch (e) { off(); }
    }
    var base = s.label.replace(/^Sbagliate: /, '');
    var acts = [
      wrong.length ? btn('qz-btn--pri', 'Ripeti le sbagliate (' + wrong.length + ')', again(wrong, 'sbagliate', 'Sbagliate: ' + base)) : null,
      s.kind !== 'ripasso' ? btn('', 'Rifai il test', again(s.kind === 'casuale' ? shuffle(s.qs) : s.qs, s.kind, s.label)) : null,
      btn('', 'Copia il report', copy),
      canPrint() ? btn('', 'Stampa', print) : null,
      this.slot === 'main' ? btn('', 'Torna ai quiz', function () { self.home(); }) : null];
    this.show('report', h('div', { 'class': 'qz-report' }, [
      h('div', { 'class': 'qz-card qz-res' }, [
        h('p', { 'class': 'qz-slabel', text: s.label }),
        h('h1', { 'class': 'qz-score', tabindex: '-1' }, [h('span', { 'class': 'qz-score-n', text: pct(ok, n) }), ' ', h('span', { 'class': 'qz-score-s', text: ok + ' giuste su ' + n })]),
        h('div', { 'class': 'qz-pb', 'aria-hidden': 'true' }, bar(ok, n)),
        n < s.qs.length ? h('p', { 'class': 'qz-sub', text: 'Test interrotto: ' + (s.qs.length - n) + ' domande senza risposta, non contate nel punteggio.' }) : null,
        h('p', { 'class': 'qz-sub', text: rip ? 'Nel ripasso errori: ' + nDom(rip) + '.' : 'Il ripasso errori è vuoto.' }),
        h('div', { 'class': 'qz-tools qz-noprint' }, acts), copyBox]),
      h('h2', { 'class': 'qz-h2', text: list.length ? 'Sbagliate o da rivedere (' + list.length + ')' : 'Nessuna domanda sbagliata o da rivedere' }),
      list.map(function (id) {
        var q = Data.qById(id), a = s.ans[id];
        return h('article', { 'class': 'qz-card qz-rev', 'data-q': id }, [
          h('p', { 'class': 'qz-kind' }, [h('span', { 'class': 'qz-tag ' + (a.ok ? 'qz-tag--mid' : 'qz-tag--no'), text: a.ok ? 'Giusta, da rivedere' : 'Sbagliata' }), ' ' + chLabel(q.ch)]),
          h('h3', { 'class': 'qz-iq', text: q.q }),
          q.t === 'as' ? self.assoc(q, s, a) : [
            h('p', {}, [h('strong', { text: 'Risposta data: ' }), answerText(q, a.v)]),
            h('p', {}, [h('strong', { text: 'Risposta corretta: ' }), answerText(q, q.a)])],
          h('p', { text: q.e }),
          h('p', { 'class': 'qz-w', text: 'Dove rileggere: ' + q.w }),
          btn('qz-btn--s qz-noprint', 'Apri il passaggio nel testo', function () { openText(self, q); })]);
      })]));
  };

  /* ---------- API ---------- */

  var Quiz = {
    mount: function (el, params) {
      params = params || {};
      if (insts.main) insts.main.destroy();
      var it = insts.main = new Inst(el, 'main');
      var back = ui.back && !params.run && !params.ch && getS('main');
      ui.back = false;
      if (back) { it.resume(); return; }
      if (params.run) { it.start(function () { return specFor(params.run); }, true); return; }
      if (params.ch && Data.chById(params.ch)) { ui.vol = params.ch.slice(0, 2); ui.open[params.ch] = true; }
      it.home();
      if (params.ch) {
        var c = it.box.querySelector('[data-ch="' + params.ch + '"]');
        if (c) c.scrollIntoView({ block: 'center' });
      }
      Data.questions().then(null, function () { /* si riprova all'avvio di un test */ });
    },
    mountPanel: function (el, o) {
      o = o || {};
      if (insts.panel) insts.panel.destroy();
      insts.panel = new Inst(el, 'panel', { onClose: o.onClose });
      insts.panel.start(function () { return specFor({ pars: o.pars || [] }); }, true);
    },
    unmount: function (el) {
      ['main', 'panel'].forEach(function (k) {
        if (insts[k] && (!el || insts[k].el === el)) { insts[k].destroy(); insts[k] = null; }
      });
    },
    running: function () { return !!(insts.main && insts.main.view === 'session'); },
    _pickApart: pickApart
  };
  window.Quiz = Quiz;
})();

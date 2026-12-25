/* Store - stato dell'app (progressi, note, evidenziazioni), salvato sul dispositivo.
   Unico punto di lettura e scrittura dello stato. Gli altri moduli NON usano localStorage per questi dati.

   Forma dello stato:
   {
     v: 1,
     updated: <ms>,
     read:  { "<parId>": { t:<ms>, on:true|false } },                    paragrafi letti
     q:     { "<qid>":   { n:<tentativi>, ok:true|false, t:<ms>, flag:bool, rip:bool } },
     hl:    { "<id>":    { ch, par, block, start, end, text, t, del?:true } },   evidenziazioni
     notes: { "<id>":    { ch, par, block, text, t, del?:true } },                note
     bm:    { "<id>":    { ch, par, block, label, t, del?:true } },               segnalibri
     sessions: [ { id, t, kind, label, n, ok } ],                                 ultime 60
     prefs: { mode:"completa"|"veloce", theme:"auto"|"light"|"dark", last:{ch,par}, t:<ms> }
   }
   Unione tra dispositivi (merge): per ogni chiave vince la voce con t più recente; le cancellazioni
   restano come voci con del:true (o on:false) così si propagano.

   API:
     Store.state                         stato corrente (non modificarlo a mano)
     Store.update(fn)                    fn(state) modifica lo stato; poi salva e avvisa gli iscritti
     Store.subscribe(fn) -> annulla()    fn(state, motivo) a ogni modifica
     Store.now()
     Store.markRead(parId, on=true)
     Store.isRead(parId)
     Store.answer(qid, ok, {ripasso:false})   registra una risposta (regole del ripasso incluse)
     Store.setFlag(qid, bool)            segno "Da rivedere"
     Store.dropRipasso(qid)              toglie a mano una domanda dal ripasso errori
     Store.ripassoIds() -> [qid]
     Store.addHighlight({ch,par,block,start,end,text}) -> id
     Store.addNote({ch,par,block,text}) -> id
     Store.editNote(id, text)
     Store.addBookmark({ch,par,block,label}) -> id   segnalibro sul blocco (block = data-b, o "" per l'inizio del paragrafo)
     Store.remove("hl"|"notes"|"bm", id)
     Store.list("hl"|"notes"|"bm", ch) -> [{id,...}] non cancellate, del capitolo (o tutte se ch manca)
     Store.logSession({kind,label,n,ok})
     Store.setPref(key, value)
     Store.exportText() -> string JSON
     Store.importText(txt) -> {ok, error}   unisce (merge) il contenuto importato
     Store.merge(remote) -> stato unito (salvato)
     Store.reset()
     Store.persistent                    false se il dispositivo non permette di salvare
*/
(function () {
  'use strict';
  var KEY = 'ais-studio-v1';
  var subs = [];
  var mem = null;

  function blank() {
    return { v: 1, updated: 0, read: {}, q: {}, hl: {}, notes: {}, bm: {}, sessions: [], prefs: { mode: 'completa', theme: 'auto', last: null, t: 0 } };
  }
  function normalize(s) {
    var b = blank();
    if (!s || typeof s !== 'object') return b;
    ['read', 'q', 'hl', 'notes', 'bm'].forEach(function (k) { if (s[k] && typeof s[k] === 'object') b[k] = s[k]; });
    if (Array.isArray(s.sessions)) b.sessions = s.sessions;
    if (s.prefs && typeof s.prefs === 'object') { for (var k in s.prefs) b.prefs[k] = s.prefs[k]; }
    b.updated = +s.updated || 0;
    return b;
  }
  var persistent = true;
  function load() {
    try {
      var raw = window.localStorage.getItem(KEY);
      return normalize(raw ? JSON.parse(raw) : null);
    } catch (e) { persistent = false; return blank(); }
  }
  function save() {
    try { window.localStorage.setItem(KEY, JSON.stringify(mem)); persistent = true; }
    catch (e) { persistent = false; }
  }
  function emit(why) {
    subs.slice().forEach(function (fn) { try { fn(mem, why || 'update'); } catch (e) { /* un iscritto non blocca gli altri */ } });
  }
  function now() { return Date.now(); }
  function uid(p) { return p + now().toString(36) + Math.random().toString(36).slice(2, 7); }

  function mergeMap(a, b) {
    var out = {}, k;
    for (k in a) out[k] = a[k];
    for (k in b) {
      if (!out[k] || (+b[k].t || 0) > (+out[k].t || 0)) out[k] = b[k];
    }
    return out;
  }
  function mergeStates(a, b) {
    a = normalize(a); b = normalize(b);
    var out = blank();
    ['read', 'q', 'hl', 'notes', 'bm'].forEach(function (k) { out[k] = mergeMap(a[k], b[k]); });
    var seen = {};
    out.sessions = a.sessions.concat(b.sessions).filter(function (s) {
      if (!s || !s.id || seen[s.id]) return false; seen[s.id] = 1; return true;
    }).sort(function (x, y) { return (x.t || 0) - (y.t || 0); }).slice(-60);
    out.prefs = (+b.prefs.t || 0) > (+a.prefs.t || 0) ? b.prefs : a.prefs;
    out.updated = Math.max(a.updated, b.updated);
    return out;
  }

  var Store = {
    get state() { return mem; },
    get persistent() { return persistent; },
    now: now,
    update: function (fn, why) {
      fn(mem);
      mem.updated = now();
      save();
      emit(why);
    },
    subscribe: function (fn) {
      subs.push(fn);
      return function () { subs = subs.filter(function (f) { return f !== fn; }); };
    },
    markRead: function (parId, on) {
      on = on !== false;
      var cur = mem.read[parId];
      if (cur && !!cur.on === on) return;
      Store.update(function (s) { s.read[parId] = { t: now(), on: on }; }, 'read');
    },
    isRead: function (parId) { var r = mem.read[parId]; return !!(r && r.on); },
    answer: function (qid, ok, opt) {
      opt = opt || {};
      Store.update(function (s) {
        var r = s.q[qid] || { n: 0, ok: false, t: 0, flag: false, rip: false };
        r = { n: (r.n || 0) + 1, ok: !!ok, t: now(), flag: !!r.flag, rip: !!r.rip };
        if (!ok) r.rip = true;
        else if (opt.ripasso) { r.rip = false; r.flag = false; }
        s.q[qid] = r;
      }, 'answer');
    },
    setFlag: function (qid, on) {
      Store.update(function (s) {
        var r = s.q[qid] || { n: 0, ok: false, t: 0, flag: false, rip: false };
        s.q[qid] = { n: r.n || 0, ok: !!r.ok, t: now(), flag: !!on, rip: on ? true : !!r.rip && !r.ok };
      }, 'flag');
    },
    dropRipasso: function (qid) {
      Store.update(function (s) {
        var r = s.q[qid]; if (!r) return;
        s.q[qid] = { n: r.n || 0, ok: !!r.ok, t: now(), flag: false, rip: false };
      }, 'ripasso');
    },
    ripassoIds: function () {
      return Object.keys(mem.q).filter(function (k) { return mem.q[k].rip || mem.q[k].flag; });
    },
    addHighlight: function (o) {
      var id = uid('h');
      Store.update(function (s) { s.hl[id] = { ch: o.ch, par: o.par, block: o.block, start: o.start, end: o.end, text: o.text || '', t: now() }; }, 'hl');
      return id;
    },
    addNote: function (o) {
      var id = uid('n');
      Store.update(function (s) { s.notes[id] = { ch: o.ch, par: o.par, block: o.block, text: o.text || '', t: now() }; }, 'notes');
      return id;
    },
    addBookmark: function (o) {
      var id = uid('b');
      Store.update(function (s) { s.bm[id] = { ch: o.ch, par: o.par, block: o.block || '', label: o.label || '', t: now() }; }, 'bm');
      return id;
    },
    editNote: function (id, text) {
      Store.update(function (s) { var n = s.notes[id]; if (n) { n.text = text; n.t = now(); } }, 'notes');
    },
    remove: function (kind, id) {
      Store.update(function (s) { var x = s[kind] && s[kind][id]; if (x) { x.del = true; x.t = now(); } }, kind);
    },
    list: function (kind, ch) {
      var m = mem[kind] || {};
      return Object.keys(m).filter(function (id) { return !m[id].del && (!ch || m[id].ch === ch); })
        .map(function (id) { var o = { id: id }; for (var k in m[id]) o[k] = m[id][k]; return o; });
    },
    logSession: function (o) {
      Store.update(function (s) {
        s.sessions.push({ id: uid('s'), t: now(), kind: o.kind, label: o.label, n: o.n, ok: o.ok });
        s.sessions = s.sessions.slice(-60);
      }, 'session');
    },
    setPref: function (key, value) {
      Store.update(function (s) { s.prefs[key] = value; s.prefs.t = now(); }, 'prefs');
    },
    exportText: function () { return JSON.stringify(mem); },
    importText: function (txt) {
      try {
        var obj = JSON.parse(txt);
        if (!obj || typeof obj !== 'object' || !obj.q || !obj.read) return { ok: false, error: 'Il testo non contiene una copia dei progressi.' };
        Store.merge(obj);
        return { ok: true };
      } catch (e) { return { ok: false, error: 'Il testo non è una copia valida.' }; }
    },
    merge: function (remote) {
      mem = mergeStates(mem, remote);
      save();
      emit('merge');
      return mem;
    },
    reset: function () { mem = blank(); mem.updated = now(); save(); emit('reset'); }
  };

  mem = load();
  window.Store = Store;
})();

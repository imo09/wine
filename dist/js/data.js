/* Data - accesso ai dati di studio (indice, capitoli, domande). Vedi DATA.md.
   Richiede data/index.js già caricato. Capitoli e domande si caricano al bisogno con <script src>. */
(function () {
  'use strict';

  var pending = {};      // file -> Promise (uno script si inietta una volta sola)
  var chMap = null, parMap = null, qMap = null;

  function index() { return window.AIS_INDEX || { built: '', version: '', volumes: [] }; }

  function maps() {
    if (chMap) return;
    var c = {}, p = {};
    index().volumes.forEach(function (v) {
      v.chapters.forEach(function (ch) {
        c[ch.id] = ch;
        ch.pars.forEach(function (par) { p[par.id] = par; });
      });
    });
    if (window.AIS_INDEX) { chMap = c; parMap = p; }
  }

  function get(map, id) {
    return map && Object.prototype.hasOwnProperty.call(map, id) ? map[id] : null;
  }

  /* Inietta lo script; ready() restituisce il valore atteso o null. In caso di errore si può riprovare. */
  function load(file, ready) {
    var now = ready();
    if (now) return Promise.resolve(now);
    if (pending[file]) return pending[file];
    pending[file] = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      function fail() {
        delete pending[file];
        if (s.parentNode) s.parentNode.removeChild(s);
        reject(new Error('Dati non disponibili: ' + file));
      }
      s.src = file;
      s.async = true;
      s.onload = function () {
        var v = ready();
        if (v) resolve(v); else fail();
      };
      s.onerror = fail;
      (document.head || document.documentElement).appendChild(s);
    });
    return pending[file];
  }

  function chapters() {
    return index().volumes.reduce(function (a, v) { return a.concat(v.chapters); }, []);
  }

  function chById(id) { maps(); return get(chMap, id); }

  function parById(id) { maps(); return get(parMap, id); }

  function chapter(id) {
    var ch = chById(id);
    if (!ch) return Promise.reject(new Error('Capitolo sconosciuto: ' + id));
    return load(ch.file, function () { return get(window.AIS_CH, id); });
  }

  function questions() {
    return load('data/questions.js', function () { return window.AIS_Q || null; });
  }

  function qById(id) {
    if (!qMap) {
      if (!window.AIS_Q) return null;
      qMap = {};
      window.AIS_Q.forEach(function (q) { qMap[q.id] = q; });
    }
    return get(qMap, id);
  }

  /* Paragrafo + tutti i suoi sottoparagrafi, in ordine di testo. */
  function parWithKids(id) {
    var par = parById(id);
    if (!par) return [];
    var inside = {};
    inside[id] = true;
    return chById(par.ch).pars.filter(function (p) {
      if (p.parent && inside[p.parent]) inside[p.id] = true;
      return inside[p.id] === true;
    }).map(function (p) { return p.id; });
  }

  /* Destinazione di un a.ilink: paragrafo ("v1-p11-1") o capitolo intero ("v1-c10"). */
  function target(id) {
    var par = parById(id);
    if (par) return { ch: par.ch, par: par.id };
    var ch = chById(String(id || '').toUpperCase().replace('-', '_'));
    return ch ? { ch: ch.id, par: null } : null;
  }

  function list(v) { return v === undefined || v === null ? null : (Array.isArray(v) ? v : [v]); }

  /* Filtro sincrono: chiamarlo dopo che questions() si è risolta (prima restituisce []).
     Ogni criterio accetta un valore o un elenco; criteri diversi si sommano (E logico).
     deep:true estende pars ai sottoparagrafi. */
  function questionsFor(f) {
    f = f || {};
    var vol = list(f.vol), ch = list(f.ch), src = list(f.src), pars = list(f.pars), kind = list(f.kind), t = list(f.t);
    if (pars && f.deep) {
      pars = pars.reduce(function (a, id) { return a.concat(parWithKids(id)); }, []);
    }
    var set = null;
    if (pars) { set = {}; pars.forEach(function (id) { set[id] = true; }); }
    return (window.AIS_Q || []).filter(function (q) {
      return (!vol || vol.indexOf(q.ch.slice(0, 2)) >= 0) &&
        (!ch || ch.indexOf(q.ch) >= 0) &&
        (!src || src.indexOf(q.src) >= 0) &&
        (!kind || kind.indexOf(q.kind) >= 0) &&
        (!t || t.indexOf(q.t) >= 0) &&
        (!set || q.pars.some(function (id) { return set[id] === true; }));
    });
  }

  window.Data = {
    index: index, chapters: chapters, chapter: chapter, questions: questions,
    chById: chById, parById: parById, qById: qById,
    parWithKids: parWithKids, target: target, questionsFor: questionsFor
  };
})();

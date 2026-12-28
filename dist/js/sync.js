/* Sync - progressi su Dropbox (facoltativo) e registrazione del service worker.

   API:
     Sync.available()       true se c'è la chiave in AIS_CONFIG e l'ambiente è adatto
                            (https: o localhost, non dentro un riquadro)
     Sync.connected()       true se questo dispositivo è collegato a Dropbox
     Sync.connect()         -> Promise<status>: porta alla pagina di autorizzazione di Dropbox
     Sync.disconnect()      -> status: dimentica il collegamento su questo dispositivo (i progressi restano)
     Sync.syncNow()         -> Promise<status>: non viene mai rifiutata, l'esito è nello stato
     Sync.status()          -> { state, text, lastSync, error }
          state:    "non-disponibile" | "scollegato" | "collegato" | "in-corso" | "offline" | "errore"
          text:     frase pronta da mostrare
          pending:  true se ci sono modifiche non ancora inviate
          lastSync: ms dell'ultima sincronizzazione riuscita, oppure null
          error:    frase in italiano, oppure null
     Sync.opening           "ritorno" se si torna da Dropbox, "apertura" se all'avvio parte un giro, altrimenti null
     Sync.onStatus(fn)      -> annulla(): fn(status) a ogni cambiamento

   Unione: scarica il file, Store.merge(remoto), ricarica il risultato se contiene novità.
   Azzeramento: il file porta anche "reset" (ms dell'ultimo azzeramento). Le voci precedenti a quel momento
   vengono scartate su tutti i dispositivi, altrimenti l'unione riporterebbe i progressi azzerati. */
(function () {
  'use strict';

  var AUTH_URL = 'https://www.dropbox.com/oauth2/authorize';
  var TOKEN_URL = 'https://api.dropboxapi.com/oauth2/token';
  var DOWN_URL = 'https://content.dropboxapi.com/2/files/download';
  var UP_URL = 'https://content.dropboxapi.com/2/files/upload';
  var K_TOKENS = 'ais-sync-tokens';
  var K_PKCE = 'ais-sync-pkce';
  var K_STATE = 'ais-sync-stato';
  var DELAY = 5000;            /* attesa dopo una modifica */
  var TIMEOUT = 30000;         /* attesa massima di una risposta */
  var RETRY_MIN = 60000;       /* primo nuovo tentativo dopo un guasto temporaneo */
  var RETRY_MAX = 900000;
  var STALE = 60000;           /* tornando sull'app, risincronizza se è passato almeno un minuto */
  var MAPS = ['read', 'q', 'hl', 'notes'];

  /* ---------- memoria del dispositivo ---------- */

  function lsGet(k) {
    try { var r = window.localStorage.getItem(k); return r ? JSON.parse(r) : null; } catch (e) { return null; }
  }
  function lsSet(k, v) {
    try { window.localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; }
  }
  function lsDel(k) {
    try { window.localStorage.removeItem(k); } catch (e) { /* niente da fare */ }
  }

  /* ---------- ambiente ---------- */

  function cfg() { return window.AIS_CONFIG || {}; }
  function appKey() { return String(cfg().dropboxAppKey || '').trim(); }
  function filePath() {
    var p = String(cfg().syncFile || '/ais-studio-progressi.json');
    return p.charAt(0) === '/' ? p : '/' + p;
  }
  function envOk() {
    try {
      if (window.top !== window.self) return false;
      var l = window.location;
      return l.protocol === 'https:' || (l.protocol === 'http:' && (l.hostname === 'localhost' || l.hostname === '127.0.0.1'));
    } catch (e) { return false; }
  }
  function available() {
    try {
      return !!(appKey() && envOk() && window.Store && window.fetch && window.crypto && window.crypto.subtle);
    } catch (e) { return false; }
  }

  /* ---------- stato ---------- */

  var tokens = lsGet(K_TOKENS);
  var info = lsGet(K_STATE) || {};     /* { lastSync, reset } */
  var phase = 'collegato';
  var error = null;
  var listeners = [];
  var gen = 0;                         /* cambia a ogni collegamento o scollegamento: ferma i lavori vecchi */
  var running = null;
  var dirty = false;
  var timer = null, timerIsRetry = false;
  var retryWait = 0;
  var opening = null;
  var own = false;                     /* true mentre è Sync a toccare lo Store */

  function saveInfo() { lsSet(K_STATE, info); }
  function connected() {
    return !!(available() && tokens && tokens.key === appKey() && (tokens.refresh || tokens.access));
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function when(ms) {
    var d = new Date(ms), t = new Date();
    var h = pad(d.getHours()) + ':' + pad(d.getMinutes());
    if (d.toDateString() === t.toDateString()) return 'oggi alle ' + h;
    return 'il ' + pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear() + ' alle ' + h;
  }
  function status() {
    var last = +info.lastSync || null, st, tx;
    if (!available()) { st = 'non-disponibile'; tx = 'La sincronizzazione non è disponibile qui. I progressi restano su questo dispositivo.'; }
    else if (!connected()) {
      st = error ? 'errore' : 'scollegato';
      tx = error || 'Dropbox non è collegato. I progressi restano su questo dispositivo.';
      last = null;
    }
    else if (phase === 'in-corso') { st = phase; tx = 'Sincronizzazione in corso...'; }
    else if (phase === 'offline') { st = phase; tx = 'Sei senza rete: i progressi sono salvati qui e saranno inviati al ritorno della connessione.'; }
    else if (phase === 'errore') { st = phase; tx = error; }
    else { st = 'collegato'; tx = last ? 'Collegato a Dropbox. Ultima sincronizzazione: ' + when(last) + '.' : 'Collegato a Dropbox.'; }
    return { state: st, text: tx, pending: connected() && dirty, lastSync: last, error: st === 'errore' ? error : null };
  }
  function set(p, err) {
    phase = p; error = err || null;
    var s = status();
    listeners.slice().forEach(function (fn) { try { fn(s); } catch (e) { /* un iscritto non blocca gli altri */ } });
    return s;
  }
  function onStatus(fn) {
    listeners.push(fn);
    return function () { listeners = listeners.filter(function (f) { return f !== fn; }); };
  }

  /* ---------- rete ---------- */

  function Fail(kind, msg, wait) { this.kind = kind; this.msg = msg; this.wait = wait || 0; }
  var MSG_AGAIN = 'Il collegamento con Dropbox non è più valido. Collega di nuovo Dropbox.';

  function send(url, opt) {
    var ctl = window.AbortController ? new AbortController() : null;
    var to = ctl && setTimeout(function () { ctl.abort(); }, TIMEOUT);
    opt.method = 'POST';
    opt.cache = 'no-store';
    opt.credentials = 'omit';
    if (ctl) opt.signal = ctl.signal;
    return window.fetch(url, opt).then(function (r) {
      return r.text().then(function (t) {
        return { status: r.status, ok: r.ok, text: t, wait: (+r.headers.get('Retry-After') || 0) * 1000 };
      });
    }).then(function (r) { clearTimeout(to); return r; }, function () {
      clearTimeout(to);
      throw new Fail('offline', '');
    });
  }
  function parse(t) { try { return JSON.parse(t); } catch (e) { return null; } }
  function form(o) {
    return Object.keys(o).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(o[k]); }).join('&');
  }
  function tokenCall(params) {
    return send(TOKEN_URL, { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form(params) });
  }
  function checkTemporary(r) {
    if (r.status === 429 || r.status >= 500) {
      throw new Fail('temporaneo', 'Dropbox non risponde in questo momento. Riprovo tra poco.', r.wait);
    }
  }
  /* argomenti nell'header: solo ASCII, il resto come \uXXXX */
  function headerJson(o) {
    return JSON.stringify(o).replace(/[\u007f-\uffff]/g, function (c) {
      return '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4);
    });
  }

  function refresh(g) {
    if (!tokens || !tokens.refresh) return Promise.reject(new Fail('scaduto', MSG_AGAIN));
    return tokenCall({ grant_type: 'refresh_token', refresh_token: tokens.refresh, client_id: appKey() }).then(function (r) {
      if (g !== gen) throw new Fail('annullato', '');
      checkTemporary(r);
      var j = parse(r.text);
      if (r.status === 400 || r.status === 401) throw new Fail('scaduto', MSG_AGAIN);
      if (!r.ok || !j || !j.access_token) throw new Fail('errore', 'Dropbox ha dato una risposta inattesa (' + r.status + ').');
      keepTokens(j, tokens.refresh);
    });
  }
  function keepTokens(j, oldRefresh) {
    tokens = {
      key: appKey(),
      access: j.access_token,
      refresh: j.refresh_token || oldRefresh || null,
      exp: Date.now() + (+j.expires_in || 14400) * 1000
    };
    lsSet(K_TOKENS, tokens);
  }
  /* chiamata ai file con rinnovo del token (prima, se è in scadenza; dopo, se la risposta è 401) */
  function api(url, arg, body, g) {
    function go() {
      if (g !== gen) throw new Fail('annullato', '');
      var h = { 'Authorization': 'Bearer ' + tokens.access, 'Dropbox-API-Arg': headerJson(arg) };
      var opt = { headers: h };
      if (body !== undefined) { h['Content-Type'] = 'application/octet-stream'; opt.body = body; }
      return send(url, opt);
    }
    var first = tokens.refresh && (!tokens.access || tokens.exp - 60000 < Date.now()) ? refresh(g) : Promise.resolve();
    return first.then(go).then(function (r) {
      if (r.status !== 401 || /missing_scope/.test(r.text)) return r;
      return refresh(g).then(go);
    }).then(function (r) {
      if (g !== gen) throw new Fail('annullato', '');
      checkTemporary(r);
      if (r.status === 401) {
        if (/missing_scope/.test(r.text)) {
          throw new Fail('errore', 'L\'app Dropbox non ha i permessi per leggere e scrivere il file. Attivali, poi scollega e ricollega.');
        }
        throw new Fail('scaduto', MSG_AGAIN);
      }
      return r;
    });
  }

  /* ---------- dati ---------- */

  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  /* copia pulita, senza voci malformate né precedenti all'azzeramento */
  function prune(s, reset) {
    var out = { v: 1, updated: +s.updated || 0, read: {}, q: {}, hl: {}, notes: {}, sessions: [], prefs: isObj(s.prefs) ? s.prefs : {} };
    MAPS.forEach(function (m) {
      var src = isObj(s[m]) ? s[m] : {};
      Object.keys(src).forEach(function (k) {
        if (isObj(src[k]) && (!reset || (+src[k].t || 0) > reset)) out[m][k] = src[k];
      });
    });
    out.sessions = (Array.isArray(s.sessions) ? s.sessions : []).filter(function (x) {
      return isObj(x) && x.id && (!reset || (+x.t || 0) > reset);
    });
    return out;
  }
  /* "other" contiene qualcosa che manca a "base", con le stesse regole dell'unione? */
  function hasNews(base, other) {
    var ids = {};
    base.sessions.forEach(function (x) { ids[x.id] = 1; });
    return MAPS.some(function (m) {
      return Object.keys(other[m]).some(function (k) {
        return !base[m][k] || (+other[m][k].t || 0) > (+base[m][k].t || 0);
      });
    }) || other.sessions.some(function (x) { return !ids[x.id]; }) ||
      (+other.prefs.t || 0) > (+base.prefs.t || 0);
  }
  function local() { return prune(JSON.parse(window.Store.exportText()), 0); }
  function touchStore(fn) {
    own = true;
    try { fn(); } finally { own = false; }
  }

  function download(g) {
    return api(DOWN_URL, { path: filePath() }, undefined, g).then(function (r) {
      if (r.status === 409) {
        var j = parse(r.text);
        if (j && /^path\/not_found/.test(String(j.error_summary || ''))) return null;
      }
      if (!r.ok) throw new Fail('errore', 'Non riesco a leggere il file dei progressi su Dropbox (' + r.status + ').');
      if (!r.text.trim()) return null;
      var o = parse(r.text);
      if (!isObj(o) || !isObj(o.q) || !isObj(o.read)) {
        throw new Fail('errore', 'Il file dei progressi su Dropbox non è leggibile. Non l\'ho modificato: rinominalo o eliminalo su Dropbox, poi riprova.');
      }
      return o;
    });
  }

  function exchange(g) {
    return download(g).then(function (raw) {
      var remoteReset = raw ? +raw.reset || 0 : 0;
      /* primo incontro con il file: si adotta la sua data di azzeramento senza toccare i progressi locali */
      var mine = info.reset == null ? remoteReset : +info.reset;
      var reset = Math.max(mine, remoteReset);
      var remote = raw ? prune(raw, mine > remoteReset ? mine : 0) : null;

      if (remoteReset > mine) {
        var kept = prune(local(), remoteReset);
        touchStore(function () { window.Store.reset(); window.Store.merge(kept); });
      }
      if (info.reset !== reset) { info.reset = reset; saveInfo(); }
      if (remote && hasNews(local(), remote)) touchStore(function () { window.Store.merge(remote); });

      var now = local();
      if (remote && remoteReset === reset && !hasNews(remote, now)) return;
      dirty = false;                   /* da qui in poi ogni modifica richiede un altro invio */
      now.reset = reset;
      return api(UP_URL, { path: filePath(), mode: 'overwrite', autorename: false, mute: true }, JSON.stringify(now), g).then(function (r) {
        if (r.ok) return;
        if (/insufficient_space/.test(r.text)) throw new Fail('errore', 'Lo spazio su Dropbox è esaurito.');
        throw new Fail('errore', 'Non riesco a salvare il file dei progressi su Dropbox (' + r.status + ').');
      });
    });
  }

  /* ---------- sincronizzazione ---------- */

  function clearTimer() { clearTimeout(timer); timer = null; timerIsRetry = false; }
  function plan(ms, isRetry) {
    clearTimer();
    timerIsRetry = !!isRetry;
    timer = setTimeout(function () { clearTimer(); syncNow(); }, ms);
  }

  function syncNow() {
    if (!connected()) return Promise.resolve(status());
    if (running) return running;
    clearTimer();
    if (navigator.onLine === false) return Promise.resolve(set('offline'));
    var g = gen;
    dirty = false;
    set('in-corso');
    var p = exchange(g).then(function () {
      if (g !== gen) return status();
      retryWait = 0;
      info.lastSync = Date.now();
      saveInfo();
      return set('collegato');
    }).catch(function (e) {
      if (g !== gen || (e && e.kind === 'annullato')) return status();
      if (e && e.kind === 'scaduto') { forget(); return set('errore', e.msg); }
      if (e && (e.kind === 'offline' || e.kind === 'temporaneo')) {
        retryWait = Math.min(RETRY_MAX, retryWait ? retryWait * 2 : RETRY_MIN);
        plan(Math.max(retryWait, e.wait), true);
        return e.kind === 'offline' ? set('offline') : set('errore', e.msg);
      }
      return set('errore', e instanceof Fail ? e.msg : 'La sincronizzazione non è riuscita. Riprova.');
    }).then(function (s) {
      if (running === p) running = null;
      if (g === gen && dirty && !timer) plan(DELAY);
      return s;
    });
    running = p;
    return p;
  }

  function forget() {
    gen++;
    running = null;
    clearTimer();
    tokens = null; info = {}; dirty = false; retryWait = 0;
    lsDel(K_TOKENS); lsDel(K_STATE); lsDel(K_PKCE);
  }
  function disconnect() { forget(); return set('scollegato'); }

  /* ---------- collegamento (codice + PKCE) ---------- */

  function b64url(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function random(n) { return b64url(window.crypto.getRandomValues(new Uint8Array(n))); }
  function redirectUri() { return window.location.origin + window.location.pathname; }

  function connect() {
    if (!available()) return Promise.resolve(status());
    if (navigator.onLine === false) return Promise.resolve(set('errore', 'Serve la rete per collegare Dropbox.'));
    var verifier = random(48);         /* 64 caratteri */
    var state = random(24);
    return window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)).then(function (d) {
      var saved = lsSet(K_PKCE, { verifier: verifier, state: state, redirect: redirectUri(), hash: window.location.hash || '' });
      if (!saved) return set('errore', 'Questo browser non permette di salvare il collegamento a Dropbox.');
      window.location.assign(AUTH_URL + '?' + form({
        client_id: appKey(),
        response_type: 'code',
        code_challenge: b64url(new Uint8Array(d)),
        code_challenge_method: 'S256',
        token_access_type: 'offline',
        scope: 'files.content.read files.content.write',
        redirect_uri: redirectUri(),
        state: state
      }));
      return status();
    }).catch(function () { return set('errore', 'Il collegamento a Dropbox non è riuscito. Riprova.'); });
  }

  /* ritorno da Dropbox: true se l'indirizzo conteneva una risposta */
  function handleReturn() {
    var q = new URLSearchParams(window.location.search);
    if (!q.has('state') || !(q.has('code') || q.has('error'))) return false;
    var pk = lsGet(K_PKCE), code = q.get('code'), state = q.get('state'), refused = q.get('error');
    var good = !!(pk && pk.state === state);
    lsDel(K_PKCE);
    ['code', 'state', 'error', 'error_description'].forEach(function (k) { q.delete(k); });
    var rest = q.toString();
    try {
      window.history.replaceState(null, '', window.location.pathname + (rest ? '?' + rest : '') + (window.location.hash || (good && pk.hash) || ''));
    } catch (e) { /* l'indirizzo resta com'è */ }
    if (!good) { if (!connected()) set('errore', 'Il collegamento a Dropbox non è stato completato. Riprova.'); return !connected(); }
    if (!code) {
      set('errore', refused === 'access_denied' ? 'Collegamento a Dropbox annullato.' : 'Dropbox non ha autorizzato il collegamento. Riprova.');
      return true;
    }
    var g = ++gen;
    tokenCall({ grant_type: 'authorization_code', code: code, code_verifier: pk.verifier, client_id: appKey(), redirect_uri: pk.redirect }).then(function (r) {
      if (g !== gen) return;
      checkTemporary(r);
      var j = parse(r.text);
      if (!r.ok || !j || !j.access_token) throw new Fail('errore', '');
      info = {}; saveInfo();
      keepTokens(j, null);
      return syncNow();
    }).catch(function (e) {
      if (g !== gen) return;
      set('errore', e && e.kind === 'offline' ? 'La rete è mancata durante il collegamento a Dropbox. Riprova.' : 'Il collegamento a Dropbox non è riuscito. Riprova.');
    });
    return true;
  }

  /* ---------- avvio ---------- */

  function start() {
    if (!available()) return;
    window.Store.subscribe(function (s, why) {
      if (own || !connected()) return;
      if (why === 'reset') { info.reset = Date.now(); saveInfo(); }
      dirty = true;
      if (!running) set(phase, error); /* l'icona dice che c'è qualcosa da inviare */
      if (running) return;             /* alla fine del giro in corso ne parte un altro */
      if (timerIsRetry) return;        /* c'è già un nuovo tentativo in programma */
      plan(DELAY);
    });
    window.addEventListener('online', function () { retryWait = 0; syncNow(); });
    window.addEventListener('offline', function () { if (connected() && !running) set('offline'); });
    document.addEventListener('visibilitychange', function () {
      if (!connected()) return;
      if (document.visibilityState === 'hidden') { if (dirty && !timerIsRetry) syncNow(); }
      else if (!timerIsRetry && Date.now() - (+info.lastSync || 0) > STALE) syncNow();
    });
    if (handleReturn()) opening = 'ritorno';
    else if (connected()) { opening = 'apertura'; syncNow(); }
  }

  /* ---------- service worker ---------- */

  function registerServiceWorker() {
    try {
      if (!envOk() || !('serviceWorker' in navigator)) return;
      var go = function () {
        try {
          navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(function () { /* l'app funziona anche senza */ });
        } catch (e) { /* idem */ }
      };
      if (document.readyState === 'complete') go();
      else window.addEventListener('load', go);
    } catch (e) { /* idem */ }
  }

  window.Sync = {
    available: available,
    connected: connected,
    connect: connect,
    disconnect: disconnect,
    syncNow: syncNow,
    status: status,
    get opening() { return opening; },
    onStatus: onStatus
  };

  try { start(); } catch (e) { /* la sincronizzazione non deve mai fermare l'app */ }
  registerServiceWorker();
})();

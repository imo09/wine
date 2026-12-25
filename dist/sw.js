/* Service worker: fa funzionare l'app senza rete.
   A ogni nuova pubblicazione cambia VERSION: l'ossatura viene riscaricata e le cache vecchie eliminate. */
var VERSION = '2';
var PREFIX = 'ais-studio-';
var CACHE = PREFIX + VERSION;

var SHELL = [
  './', 'index.html',
  'css/app.css', 'css/quiz.css', 'css/scheda.css',
  'js/config.js', 'js/store.js', 'js/data.js', 'js/icons.js', 'js/reader.js', 'js/progress.js', 'js/quiz.js', 'js/scheda.js', 'js/sync.js', 'js/app.js',
  'data/index.js', 'data/questions.js', 'data/scheda.js',
  'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'
];

/* Si conservano solo risposte buone: mai pagine di accesso o di errore al posto di uno script. */
function usable(req, res) {
  if (!res || res.status !== 200 || res.type === 'opaque' || res.type === 'opaqueredirect') return false;
  if (new URL(res.url).origin !== self.location.origin) return false;
  var html = /text\/html/i.test(res.headers.get('Content-Type') || '');
  return !(html && /\.(js|css|png|webmanifest)$/.test(new URL(req.url).pathname));
}
/* Una risposta arrivata da un reindirizzamento non può servire una navigazione: se ne fa una copia pulita. */
function clean(res) {
  if (!res.redirected) return Promise.resolve(res);
  return res.blob().then(function (b) { return new Response(b, { status: 200, headers: { 'Content-Type': res.headers.get('Content-Type') || '' } }); });
}
/* key: richiesta con cui salvare. Dà la risposta di rete, salvandone una copia se è buona. */
function fromNetwork(key, mode) {
  return fetch(new Request(key.url, { cache: mode, credentials: 'same-origin' })).then(function (res) {
    if (!usable(key, res)) return res;
    return clean(res).then(function (c) {
      var copy = c.clone();
      return caches.open(CACHE).then(function (k) { return k.put(key, copy); }).catch(function () {}).then(function () { return c; });
    });
  });
}

self.addEventListener('install', function (e) {
  e.waitUntil(Promise.all(SHELL.map(function (u) {
    return fromNetwork(new Request(new URL(u, self.registration.scope).href), 'reload').catch(function () { /* un file mancante non ferma l'installazione */ });
  })).then(function () { return self.skipWaiting(); }));
});

/* I capitoli già aperti passano nella cache nuova, così restano leggibili senza rete. */
function keepChapters(oldName) {
  return Promise.all([caches.open(oldName), caches.open(CACHE)]).then(function (c) {
    return c[0].keys().then(function (reqs) {
      return Promise.all(reqs.filter(function (r) { return /\/data\/ch-[^\/]+\.js$/.test(new URL(r.url).pathname); }).map(function (r) {
        return c[1].match(r).then(function (hit) {
          return hit || c[0].match(r).then(function (res) { return res && c[1].put(r, res); });
        });
      }));
    });
  }).catch(function () {});
}
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (names) {
    return Promise.all(names.filter(function (n) { return n.indexOf(PREFIX) === 0 && n !== CACHE; }).map(function (n) {
      return keepChapters(n).then(function () { return caches.delete(n); });
    }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  var url = new URL(req.url), scope = self.registration.scope;
  if (url.origin !== self.location.origin || url.href.indexOf(scope) !== 0) return;   /* altri host: mai toccati */
  if (url.pathname.indexOf('/cdn-cgi/') === 0 || /\/sw\.js$/.test(url.pathname)) return;
  if (url.searchParams.has('accedi')) return;                      /* "?accedi": passa dalla rete per rifare l'accesso */

  var rel = url.pathname.slice(new URL(scope).pathname.length);
  var key;
  if (req.mode === 'navigate') {
    if (rel !== '' && rel !== 'index.html') return;
    key = new Request(scope);                                      /* sempre la stessa pagina, senza parametri */
  } else {
    key = new Request(url.origin + url.pathname);
  }
  e.respondWith(caches.open(CACHE).then(function (c) { return c.match(key); }).catch(function () {}).then(function (hit) {
    if (!hit) return req.mode === 'navigate' ? fetch(req) : fromNetwork(key, 'default');
    e.waitUntil(fromNetwork(key, 'no-cache').catch(function () { /* senza rete vale la copia salvata */ }));
    return hit;
  }));
});

/* App - avvio, navigazione, tema, strati (finestre, elenchi, avvisi), pannello del quiz.

   App.go(view, params)          view: "progressi" | "studia" | "quiz" | "scheda"
        studia: {ch, par, block, mode}   quiz: {run:{pars|src|ch|ripasso}} (passati a Quiz.mount)
   App.openText({ch, par, u})    apre Studia sul passaggio e lo evidenzia per qualche secondo
   App.quizOnPar(parId)          quiz sul paragrafo: pannello (>= 900 px) o sezione Quiz (telefono)
   App.closePanel()              chiude il pannello del quiz
   App.setTest(bool)             nasconde la barra in basso durante un test (telefono)
   App.isWide()                  true se la finestra è larga almeno 900 px
   App.toast(msg, {action:{t, fn}})   avviso breve in basso; con un'azione (es. Annulla) resta 6 secondi
   App.confirm(msg, {ok, no, danger}) -> Promise<boolean>
   App.layer(el, {onClose, focus, cls}) -> close()   strato modale: Esc, fuoco, sfondo inerte
   App.sheet(title, body, {onClose, focus}) -> close()
   App.h(tag, attrs, ...figli)   crea un elemento
   App.icon(nome), App.chIcon(chId)   icone (js/icons.js) come elementi
   App.bar.set(id, {pressed, icon, label}), App.bar.fit()   comandi della barra in alto
   App.syncAsk()                 un giro con Dropbox chiesto da chi usa l'app: dice com'è andata
   App.openGuide(voce), App.openState()   Guida e stato del salvataggio
   App.hasScheda()               true se il modulo della scheda di degustazione è presente
   App.view                      sezione corrente */
(function () {
  'use strict';
  var VERSION = '5';      /* uguale a VERSION in sw.js (lo controlla test_app.py) */
  var VIEWS = ['progressi', 'studia', 'quiz', 'scheda'];
  var TITLES = { progressi: 'Progressi', studia: 'Studia', quiz: 'Quiz', scheda: 'Scheda di degustazione' };
  var cur = null, scrolls = {}, stack = [], panelOpen = false, quizOn = false, backBtn = null, toastTimer = null;

  function $(id) { return document.getElementById(id); }

  function h(tag, attrs) {
    var el = document.createElement(tag), k, i;
    for (k in attrs || {}) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === 'on') { for (var ev in v) el.addEventListener(ev, v[ev]); }
      else if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'html') el.innerHTML = v;       /* solo testo fisso dell'app */
      else el.setAttribute(k, v === true ? '' : v);
    }
    function add(c) {
      if (c === null || c === undefined || c === false) return;
      if (Array.isArray(c)) c.forEach(add);
      else el.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
    }
    for (i = 2; i < arguments.length; i++) add(arguments[i]);
    return el;
  }

  function isWide() { return window.innerWidth >= 900; }

  /* ---------- tema ---------- */
  function applyTheme() {
    var t = Store.state.prefs.theme, r = document.documentElement;
    if (t === 'light' || t === 'dark') r.setAttribute('data-theme', t); else r.removeAttribute('data-theme');
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', getComputedStyle(r).getPropertyValue('--surface').trim() || '#ffffff');
    if (tool('tema').el) setTool('tema', isDark() ? { icon: 'sole', label: 'Passa al tema chiaro' } : { icon: 'luna', label: 'Passa al tema scuro' });
  }
  function isDark() {
    var t = Store.state.prefs.theme;
    if (t === 'light' || t === 'dark') return t === 'dark';
    try { return window.matchMedia('(prefers-color-scheme:dark)').matches; } catch (e) { return false; }
  }

  /* ---------- strati ---------- */
  function refreshInert() {
    $('app').inert = stack.length > 0;
    stack.forEach(function (l, i) { l.el.inert = i < stack.length - 1; });
    document.documentElement.classList.toggle('has-layer', stack.length > 0);
  }
  function layer(content, opt) {
    opt = opt || {};
    var prev = document.activeElement, closed = false;
    var el = h('div', { 'class': 'layer ' + (opt.cls || '') }, content);
    var item = { el: el, close: close };
    function close(result) {
      if (closed) return;
      closed = true;
      stack = stack.filter(function (x) { return x !== item; });
      if (el.parentNode) el.parentNode.removeChild(el);
      refreshInert();
      if (prev && prev.focus && document.contains(prev)) { try { prev.focus({ preventScroll: true }); } catch (e) { /* niente */ } }
      if (opt.onClose) opt.onClose(result);
    }
    el.addEventListener('click', function (e) { if (e.target === el && !opt.sticky) close(); });
    $('layers').appendChild(el);
    stack.push(item);
    refreshInert();
    var f = opt.focus || el.querySelector('button, input, textarea, a[href], [tabindex]');
    if (f) { try { f.focus({ preventScroll: true }); } catch (e) { /* niente */ } }
    return close;
  }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && stack.length) { e.preventDefault(); e.stopPropagation(); stack[stack.length - 1].close(); }
  });

  var uidN = 0;
  function sheet(title, body, opt) {
    opt = opt || {};
    var close, id = 'sh' + (++uidN);
    var x = h('button', { 'class': 'icon-btn', type: 'button', 'aria-label': 'Chiudi', on: { click: function () { close(); } } }, icon('x'));
    var box = h('div', { 'class': 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': id },
      h('div', { 'class': 'sheet-top' }, h('h2', { id: id, text: title }), x),
      h('div', { 'class': 'sheet-body' }, body));
    close = layer(box, { cls: 'layer-sheet', focus: opt.focus || x, onClose: opt.onClose });
    return close;
  }

  function confirmBox(msg, opt) {
    opt = opt || {};
    return new Promise(function (resolve) {
      var close, id = 'cf' + (++uidN);
      var no = h('button', { 'class': 'btn', type: 'button', text: opt.no || 'Annulla', on: { click: function () { close(false); } } });
      var ok = h('button', { 'class': 'btn ' + (opt.danger ? 'btn-danger' : 'btn-main'), type: 'button', text: opt.ok || 'Conferma', on: { click: function () { close(true); } } });
      close = layer(h('div', { 'class': 'dialog', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': id },
        h('p', { id: id, text: msg }), h('div', { 'class': 'dialog-btns' }, no, ok)),
      { cls: 'layer-dialog', focus: opt.danger ? no : ok, onClose: function (r) { resolve(r === true); } });
    });
  }

  function toast(msg, opt) {
    var t = $('toast'), a = opt && opt.action;
    t.textContent = '';
    t.appendChild(h('span', { text: msg }));
    if (a) t.appendChild(h('button', { type: 'button', text: a.t, on: { click: function () { t.classList.remove('on'); a.fn(); } } }));
    t.classList.toggle('act', !!a);
    t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('on'); }, a || (opt && opt.long) ? 6000 : 3200);
  }

  function svgEl(txt) { var d = document.createElement('div'); d.innerHTML = txt; return d.firstChild; }
  function icon(name) { return svgEl(Icons.get(name)) || document.createTextNode(''); }
  function chIcon(id) { return h('span', { 'class': 'ch-ic', 'aria-hidden': 'true' }, svgEl(Icons.chapter(id))); }

  /* ---------- barra in alto ---------- */
  function hasScheda() { return !!(window.Scheda && typeof window.Scheda.mount === 'function'); }
  /* pr: ordine di precedenza quando lo spazio non basta (gli altri vanno in "Altro") */
  var TOOLS = [
    { id: 'evidenziatore', icon: 'evidenziatore', label: 'Evidenziatore', pr: 2, view: 'studia', pressed: false },
    { id: 'segnalibro', icon: 'segnalibro-piu', label: 'Metti un segnalibro', pr: 3, view: 'studia', pressed: false },
    { id: 'nota', icon: 'note', label: 'Nota', pr: 4, view: 'studia', pressed: false },
    { id: 'note', icon: 'quaderno', label: 'Le mie note', pr: 5, view: 'studia' },
    { id: 'segnalibri', icon: 'segnalibri', label: 'Elenco dei segnalibri', pr: 6 },
    { id: 'scheda', icon: 'scheda', label: 'Scheda di degustazione', pr: 7 },
    { id: 'stato', icon: 'salvato', label: 'Salvataggio', pr: 9 },
    { id: 'tema', icon: 'luna', label: 'Passa al tema scuro', pr: 10 },
    { id: 'guida', icon: 'info', label: 'Guida', pr: 8 },
    { id: 'sincro', ciclo: 'spenta', label: 'Sincronizzazione', pr: 1.2 },
    { id: 'altro', icon: 'altro', label: 'Altro', pr: 0 },
    { id: 'impostazioni', icon: 'ingranaggio', label: 'Impostazioni', pr: 1 }
  ];
  var hiddenTools = [];
  function tool(id) { return TOOLS.filter(function (t) { return t.id === id; })[0]; }
  function runTool(id) {
    if (id === 'impostazioni') ProgressView.openSettings();
    else if (id === 'guida') openGuide();
    else if (id === 'tema') Store.setPref('theme', isDark() ? 'light' : 'dark');
    else if (id === 'stato') openState();
    else if (id === 'sincro') tapSync();
    else if (id === 'segnalibri') Reader.openBookmarks();
    else if (id === 'scheda') go('scheda');
    else if (id === 'altro') openMore();
    else Reader.tool(id);
  }
  function buildBar() {
    TOOLS.forEach(function (t) {
      if (t.id === 'segnalibri') $('tb-tools').appendChild(h('span', { 'class': 'tb-sep', 'aria-hidden': 'true' }));
      t.el = h('button', { type: 'button', 'class': 'icon-btn', 'data-act': t.id, 'aria-haspopup': /^(altro|impostazioni|guida|stato|segnalibri|note)$/.test(t.id) ? 'dialog' : null, on: { click: function () { runTool(t.id); } } });
      $('tb-tools').appendChild(t.el);
      paint(t);
    });
    Array.prototype.forEach.call(document.querySelectorAll('#nav [data-ic]'), function (i) { i.parentNode.replaceChild(icon(i.getAttribute('data-ic')), i); });
  }
  function toolIcon(t) { return t.ciclo ? svgEl(Icons.ciclo(t.ciclo)) : icon(t.icon); }
  function paint(t) {
    t.el.textContent = '';
    t.el.appendChild(toolIcon(t));
    t.el.setAttribute('aria-label', t.label);
    t.el.title = t.label;
    if (t.pressed !== undefined) t.el.setAttribute('aria-pressed', String(!!t.pressed));
    if (t.bad) t.el.setAttribute('data-bad', ''); else t.el.removeAttribute('data-bad');
  }
  function setTool(id, o) {
    var t = tool(id), diff = false, k;
    for (k in o) if (t[k] !== o[k]) { t[k] = o[k]; diff = true; }
    if (diff && t.el) paint(t);
    return diff;
  }
  function fit() {
    var row = document.querySelector('.tb-row'), st = getComputedStyle(row), wide1 = window.innerWidth >= 700;
    var free = row.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight) - 8;
    if (!row.clientWidth) return;
    if (cur === 'studia') free -= wide1 ? $('tb-mode').offsetWidth + 24 + 170 : 150;
    else free -= Math.min(free * 0.55, $('tb-h').firstChild.getBoundingClientRect().width + 8);
    var list = TOOLS.filter(function (t) { return t.id !== 'altro' && (!t.view || t.view === cur) && (t.id !== 'scheda' || hasScheda()) && (t.id !== 'sincro' || canSync()); });
    var bw = $('tb-tools').lastChild.offsetWidth || 44, n = Math.max(3, Math.floor((free - 9) / bw));
    var ord = list.slice().sort(function (a, b) { return (a.bad ? 0.5 : a.pr) - (b.bad ? 0.5 : b.pr); });
    var keep = list.length <= n ? ord : ord.slice(0, n - 1);
    hiddenTools = list.filter(function (t) { return keep.indexOf(t) < 0; });
    TOOLS.forEach(function (t) { t.el.hidden = t.id === 'altro' ? !hiddenTools.length : keep.indexOf(t) < 0; });
    var sep = document.querySelector('.tb-sep');
    sep.hidden = cur !== 'studia' || !keep.some(function (t) { return !t.view && t.id !== 'impostazioni'; });
  }
  function canSync() { try { return !!(window.Sync && Sync.available()); } catch (e) { return false; } }
  function openMore() {
    var close, list = hiddenTools.slice();
    close = sheet('Altro', h('ul', { 'class': 'rows rows-i' }, list.map(function (t) {
      return h('li', null, h('button', { type: 'button', 'data-act': t.id, 'aria-pressed': t.pressed === undefined ? null : String(!!t.pressed), on: { click: function () { close(); runTool(t.id); } } },
        toolIcon(t), h('span', { text: t.label }), t.pressed ? h('small', { text: 'attivo' }) : null));
    })));
  }

  /* ---------- salvataggio: esito dichiarato ---------- */
  var NOT_SAVED = 'Questo dispositivo non permette di salvare: le modifiche restano solo finché l\'app è aperta. Esporta una copia per non perderle.';
  function saveState() {
    if (!Store.persistent) return { icon: 'errore', bad: true, label: 'Non salvato', text: NOT_SAVED };
    var s = null, here = 'I progressi sono salvati su questo dispositivo.';
    try { s = window.Sync ? Sync.status() : null; } catch (e) { s = null; }
    var k = s ? s.state : '';
    if (k === 'offline') return { icon: 'salvato', label: 'Salvato su questo dispositivo', text: s.text };
    if (k === 'collegato' || k === 'in-corso' || k === 'errore') return { icon: 'salvato', label: 'Salvato su questo dispositivo', text: here + ' ' + s.text };
    return { icon: 'salvato', label: 'Salvato su questo dispositivo', text: here + (k === 'scollegato' ? ' Dropbox non è collegato: puoi collegarlo dalle Impostazioni.' : ' La sincronizzazione con Dropbox non è disponibile qui.') };
  }
  /* ---------- icona della sincronizzazione ---------- */
  function syncIcon() {
    var s = Sync.status(), k = s.state;
    if (k === 'collegato') return s.pending ? ['attesa', 'modifiche in partenza fra poco'] : ['ok', s.text];
    return [{ 'in-corso': 'giro', offline: 'rete', errore: 'errore' }[k] || 'spenta', s.text];
  }
  function refreshSync() {
    if (!canSync()) return false;
    var s = syncIcon();
    return setTool('sincro', { ciclo: s[0], label: 'Sincronizzazione: ' + s[1] });
  }
  function tapSync() {
    if (Sync.connected()) { syncAsk(); return; }
    ProgressView.openSettings();
    var p = $('sync-text');
    if (p) p.parentNode.scrollIntoView({ block: 'center' });
    toast(Sync.status().state === 'errore' ? Sync.status().text : 'Dropbox non è ancora collegato: puoi collegarlo da qui.');
  }
  function tellSync(s) {
    if (s.state === 'collegato') toast('Progressi allineati con Dropbox.');
    else if (s.state === 'offline') toast('Sei senza rete: i progressi partono quando torna.');
    else if (s.state === 'errore') toast(s.text, { long: true });
  }
  function syncAsk() {
    if (navigator.onLine !== false) toast('Allineo i progressi con Dropbox...', { long: true });
    return Sync.syncNow().then(function (s) { tellSync(s); return s; });
  }
  /* All'apertura si dice una volta com'è andato il primo giro; tornando da Dropbox anche che il collegamento è fatto. */
  function firstSync() {
    var how = Sync.opening, off = null;
    if (!how) return;
    function look(s) {
      if (!how || s.state === 'in-corso' || s.state === 'scollegato') return;
      var h0 = how; how = null;
      if (off) off();
      if (s.state === 'collegato') toast(h0 === 'ritorno' ? 'Dropbox collegato: progressi allineati.' : 'Progressi allineati con Dropbox.');
      else if (h0 === 'ritorno' || s.state === 'errore') tellSync(s);
    }
    off = Sync.onStatus(look);
    look(Sync.status());
  }
  var stripOff = false;
  function retrySave() { Store.update(function () {}, 'salva'); toast(Store.persistent ? 'Salvato.' : 'Salvataggio ancora non riuscito.'); }
  function refreshState() {
    var s = saveState(), diff = setTool('stato', { icon: s.icon, label: s.label, bad: !!s.bad });
    if (refreshSync()) diff = true;
    var on = !Store.persistent && !stripOff, x = $('tb-strip');
    if (Store.persistent) stripOff = false;
    if (on !== !x.hidden) {
      x.textContent = '';
      if (on) {
        x.appendChild(h('span', { text: 'Non salvato: esporta una copia.' }));
        x.appendChild(h('button', { type: 'button', 'class': 'link-btn', text: 'Esporta', on: { click: function () { ProgressView.openExport(); } } }));
        x.appendChild(h('button', { type: 'button', 'class': 'link-btn', text: 'Riprova', on: { click: retrySave } }));
        x.appendChild(h('button', { type: 'button', 'class': 'icon-btn', 'aria-label': 'Nascondi l\'avviso', on: { click: function () { stripOff = true; refreshState(); } } }, icon('x')));
      }
      x.hidden = !on;
      document.body.classList.toggle('has-strip', on);
    }
    if (diff) fit();
  }
  function openState() {
    var s = saveState(), close, up = Store.state.updated, on = false, d = new Date(up);
    try { on = !!(window.Sync && Sync.connected()); } catch (e) { /* niente */ }
    function two(n) { return (n < 10 ? '0' : '') + n; }
    close = sheet('Salvataggio', [
      h('p', { 'class': 'st-line' + (s.bad ? ' err' : '') }, icon(s.icon), h('strong', { text: s.label })), h('p', { text: s.text }),
      up && Store.persistent ? h('p', { 'class': 'muted', text: 'Ultima modifica salvata: ' + two(d.getDate()) + '/' + two(d.getMonth() + 1) + '/' + d.getFullYear() + ' alle ' + two(d.getHours()) + ':' + two(d.getMinutes()) + '.' }) : null,
      h('div', { 'class': 'row' },
        Store.persistent ? null : h('button', { type: 'button', 'class': 'btn btn-main', text: 'Riprova', on: { click: function () { close(); retrySave(); } } }),
        on ? h('button', { type: 'button', 'class': 'btn', text: 'Sincronizza ora', on: { click: function () { close(); syncAsk(); } } }) : null,
        h('button', { type: 'button', 'class': 'btn', text: 'Esporta una copia', on: { click: function () { close(); ProgressView.openExport(); } } }),
        h('button', { type: 'button', 'class': 'btn', text: 'Impostazioni', on: { click: function () { close(); ProgressView.openSettings(); } } }))]);
  }

  /* ---------- Guida: una voce per argomento, unica fonte anche per le "i" delle Impostazioni ---------- */
  var GUIDA = [
    ['inizio', 'studio', 'Da dove cominciare', ['Le sezioni sono tre: Progressi dice a che punto sei, Studia contiene il testo dei due volumi, Quiz raccoglie le domande.', 'La barra in alto è sempre visibile: a destra ci sono i comandi, e quelli che non entrano sullo schermo stanno in "Altro".']],
    ['progressi', 'progressi', 'Progressi', ['Ogni capitolo ha due misure. Studio conta i paragrafi letti, Quiz conta le domande con l\'ultima risposta giusta.', 'Tocca la scheda di un capitolo per vedere le sue parti e aprire il testo o le domande.']],
    ['lettura', 'studio', 'Lettura completa e veloce', ['La completa mostra tutto il capitolo. La veloce tiene solo la priorità, i punti da ricordare e le righe chiuse di schemi e tabelle.', 'Nella completa un paragrafo diventa "letto" quando ne raggiungi la fine e ci resti un momento. Il segno si può togliere o mettere a mano.', 'Le integrazioni nei riquadri tratteggiati non sono nel libro e non sono oggetto d\'esame.']],
    ['evidenziatore', 'evidenziatore', 'Evidenziatore', ['Con l\'evidenziatore acceso ogni testo selezionato resta evidenziato, senza conferma. Sul telefono fai scorrere il dito di lato sulle parole: in verticale la pagina scorre come sempre. Se tieni premuto su una parola, si evidenzia dopo un istante.', 'Per togliere un\'evidenziazione toccala con l\'evidenziatore acceso; "Annulla" la rimette. Per spegnerlo tocca di nuovo il comando o premi Esc.', 'Con l\'evidenziatore spento, seleziona il testo e scegli Evidenzia, Nota o Segnalibro.']],
    ['note', 'note', 'Note', ['Tocca Nota, poi il punto del testo: la nota compare lì sotto. "Le mie note" elenca note ed evidenziazioni del capitolo e porta al punto.']],
    ['segnalibri', 'segnalibri', 'Segnalibri', ['Tocca "Metti un segnalibro", poi il punto da ritrovare: a margine compare un contrassegno. Toccando lo stesso punto il segnalibro si toglie.', 'L\'elenco dei segnalibri raccoglie quelli di tutti i capitoli e si apre da ogni sezione.']],
    ['schemi', 'zoom', 'Schemi e tabelle', ['Toccali per ingrandirli a tutto schermo. Con due dita, o con i pulsanti più e meno, cambi la misura.']],
    ['quiz', 'quiz', 'Quiz', ['Per capitolo trovi i quiz di ogni parte, il recap e la scelta dei singoli paragrafi. Il test casuale pesca dalle domande che vuoi, nel numero che vuoi.', 'Dopo ogni risposta puoi aprire il passaggio nel testo. Per ogni domanda conta l\'ultimo esito.']],
    ['ripasso', 'quiz', 'Ripasso errori', ['Raccoglie le domande sbagliate e quelle segnate "Da rivedere". Una domanda esce quando rispondi bene durante un ripasso, o se la togli dall\'elenco.']],
    ['scheda', 'scheda', 'Scheda di degustazione', ['È una sezione a parte rispetto ai due volumi: mostra la scheda e spiega le sue voci quando le tocchi.']],
    ['salvataggio', 'salvato', 'Salvataggio e Dropbox', ['Ogni modifica si salva subito su questo dispositivo. L\'icona del telefono con la spunta dice che è salvato.', 'Le due frecce in cerchio dicono lo stato di Dropbox: spunta se tutto è allineato, anello se ci sono modifiche in partenza, trattino senza rete, punto esclamativo se qualcosa non va, più se non è collegato. Un tocco allinea subito.', 'Con Dropbox collegato i progressi si uniscono tra i dispositivi: per ogni voce vale la più recente. Senza, puoi spostarli con Esporta e Importa.', 'Se un salvataggio non riesce compare un avviso sotto la barra: esporta una copia prima di chiudere.']],
    ['rete', 'nuvola-no', 'Uso senza rete', ['Se l\'app ha un indirizzo proprio, i capitoli già aperti si leggono anche senza rete. Dalle Impostazioni puoi scaricarli tutti.']]
  ];
  function openGuide(key) {
    var here = null, body = GUIDA.filter(function (g) { return g[0] !== 'scheda' || hasScheda(); }).map(function (g) {
      var sm = h('summary', null, icon(g[1]), h('span', { text: g[2] }), icon('down'));
      if (g[0] === key) here = sm;
      return h('details', { 'class': 'gd', 'data-g': g[0], open: g[0] === (key || 'inizio') }, sm, g[3].map(function (p) { return h('p', { text: p }); }));
    });
    sheet('Guida', body, { focus: here });
    if (here) here.scrollIntoView({ block: 'center' });
  }

  /* ---------- quiz (modulo esterno: può mancare o fallire) ---------- */
  function unavailable(el, extra) {
    el.textContent = '';
    el.appendChild(h('div', { 'class': 'page' }, h('div', { 'class': 'box-na', role: 'status' },
      h('strong', { text: 'Sezione non disponibile' }), h('p', { text: 'I quiz non si sono caricati. Il testo e i progressi restano utilizzabili.' }), extra)));
  }
  function callQuiz(name, el, arg) {
    function bad() { unavailable(el); }
    try {
      if (!window.Quiz || typeof window.Quiz[name] !== 'function') { bad(); return; }
      quizOn = true;
      var r = window.Quiz[name](el, arg);
      if (r && typeof r.then === 'function') r.then(null, bad);
    } catch (e) { bad(); }
  }
  function unmountQuiz() {
    setTest(false);
    if (!quizOn) return;
    quizOn = false;
    try { if (window.Quiz && window.Quiz.unmount) window.Quiz.unmount(); } catch (e) { /* niente */ }
  }
  function setTest(on) { document.body.classList.toggle('in-test', !!on); }

  function openPanel(parId) {
    var par = Data.parById(parId), p = $('qpanel');
    unmountQuiz();
    clearBack();
    p.textContent = '';
    var body = h('div', { 'class': 'qp-body' });
    var x = h('button', { 'class': 'btn btn-sm', type: 'button', 'data-act': 'chiudi-quiz', on: { click: function () { closePanel(); } } }, icon('x'), 'Chiudi');
    p.appendChild(h('div', { 'class': 'qp-top' }, h('h2', null, icon('quiz'), 'Quiz ' + (par && par.ref ? 'su ' + par.ref : 'sul paragrafo')), x));
    p.appendChild(body);
    if (!panelOpen) {
      Reader.keepPlace(function () { p.hidden = false; panelOpen = true; document.body.classList.add('panel-open'); });
    }
    callQuiz('mountPanel', body, { pars: [parId], onClose: closePanel });
    var own = body.querySelector('.qz-phead');              /* il quiz disegna la propria testata con Chiudi */
    p.classList.toggle('own-head', !!own);
    try { (own ? own.querySelector('button') : x).focus({ preventScroll: true }); } catch (e) { /* niente */ }
  }
  function closePanel() {
    if (!panelOpen) return;
    panelOpen = false;
    unmountQuiz();
    var had = $('qpanel').contains(document.activeElement);
    Reader.keepPlace(function () {
      $('qpanel').hidden = true; $('qpanel').textContent = '';
      document.body.classList.remove('panel-open');
    });
    if (had) { var b = document.querySelector('.rd-title'); if (b) b.focus({ preventScroll: true }); }
  }
  function quizOnPar(parId) {
    if (isWide() && cur === 'studia') openPanel(parId);
    else go('quiz', { run: { pars: [parId] } });
  }

  /* ---------- ritorno al punto di partenza ---------- */
  function setBack(label, fn) {
    clearBack();
    backBtn = h('div', { 'class': 'back-pill' },
      h('button', { type: 'button', 'class': 'bp-go', on: { click: function () { clearBack(); fn(); } } }, icon('back'), label),
      h('button', { type: 'button', 'class': 'bp-x', 'aria-label': 'Nascondi il pulsante per tornare', on: { click: clearBack } }, icon('x')));
    $('floats').appendChild(backBtn);
  }
  function clearBack() { if (backBtn && backBtn.parentNode) backBtn.parentNode.removeChild(backBtn); backBtn = null; }

  /* ---------- navigazione ---------- */
  function go(view, params) {
    if (VIEWS.indexOf(view) < 0 || (view === 'scheda' && !hasScheda())) view = 'progressi';
    var prev = cur, same = prev === view;
    while (stack.length) stack[stack.length - 1].close();
    if (prev && !same) scrolls[prev] = window.scrollY;
    if (!same) {
      if (panelOpen) closePanel();
      if (prev === 'studia') Reader.leave();
    }
    if (prev === 'quiz') unmountQuiz();
    if (prev === 'scheda') { try { Scheda.unmount(); } catch (e) { /* niente */ } $('v-scheda').textContent = ''; }
    if (view !== 'studia') clearBack();
    cur = view;
    document.body.setAttribute('data-view', view);
    VIEWS.forEach(function (v) { $('v-' + v).hidden = v !== view; });
    Array.prototype.forEach.call(document.querySelectorAll('#nav a'), function (a) {
      if (a.getAttribute('data-view') === view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    $('tb-h').firstChild.textContent = TITLES[view];
    if (view === 'scheda') tool('scheda').el.setAttribute('aria-current', 'page'); else tool('scheda').el.removeAttribute('aria-current');
    if (window.location.hash !== '#' + view) {
      try { window.location.hash = view; } catch (e) { /* riquadro isolato */ }
    }
    if (view === 'progressi') { ProgressView.render($('v-progressi')); window.scrollTo(0, same ? 0 : scrolls.progressi || 0); }
    if (view === 'quiz') {
      var box = h('div', { 'class': 'quiz-page' });
      $('v-quiz').textContent = '';
      $('v-quiz').appendChild(box);
      window.scrollTo(0, 0);
      callQuiz('mount', box, params || {});
    }
    if (view === 'scheda') {
      var sb = h('div', { 'class': 'scheda-page' });
      $('v-scheda').appendChild(sb);
      window.scrollTo(0, 0);
      try { Scheda.mount(sb, { openText: openText }); } catch (e) {
        sb.textContent = '';
        sb.appendChild(h('div', { 'class': 'page' }, h('div', { 'class': 'box-na', role: 'status' }, h('strong', { text: 'Sezione non disponibile' }), h('p', { text: 'La scheda di degustazione non si è caricata. Il resto dell\'app funziona.' }))));
      }
      if (!same && scrolls.scheda) window.scrollTo(0, scrolls.scheda);
    }
    if (view === 'studia') Reader.show($('v-studia'), params || {}, same ? null : scrolls.studia);
    fit();
  }

  function openText(o) {
    o = o || {};
    var ch = o.ch || (o.par && Data.parById(o.par) ? Data.parById(o.par).ch : null);
    var from = cur;
    go('studia', { ch: ch, par: o.par, u: o.u || [], jump: true });
    if (from === 'quiz') setBack('Torna al quiz', function () { go('quiz'); });
    if (from === 'scheda') setBack('Torna alla scheda', function () { go('scheda'); });
  }

  var App = {
    h: h, icon: icon, chIcon: chIcon, version: VERSION, hasScheda: hasScheda, openGuide: openGuide, openState: openState,
    bar: { set: setTool, fit: fit }, volSeg: function (v, fn) { return ProgressView.volSeg(v, fn); }, go: go, openText: openText, quizOnPar: quizOnPar, closePanel: closePanel, setTest: setTest,
    setBack: setBack, clearBack: clearBack,
    isWide: isWide, toast: toast, syncAsk: syncAsk, confirm: confirmBox, layer: layer, sheet: sheet, applyTheme: applyTheme,
    get view() { return cur; }, get panelOpen() { return panelOpen; }, get hasLayer() { return stack.length > 0; }
  };
  window.App = App;

  function fromHash() { var v = (window.location.hash || '').replace('#', ''); return VIEWS.indexOf(v) >= 0 ? v : null; }

  buildBar();
  applyTheme();
  refreshState();
  Store.subscribe(function (s, why) { refreshState(); if (why === 'prefs' || why === 'merge' || why === 'reset') applyTheme(); });
  try { window.matchMedia('(prefers-color-scheme:dark)').addEventListener('change', applyTheme); } catch (e) { /* niente */ }
  try { if (window.Sync && Sync.onStatus) Sync.onStatus(refreshState); } catch (e) { /* niente */ }
  window.addEventListener('resize', fit);
  $('nav').addEventListener('click', function (e) {
    var a = e.target.closest('a[data-view]');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    go(a.getAttribute('data-view'));
  });
  window.addEventListener('hashchange', function () { var v = fromHash(); if (v && v !== cur) go(v); });
  if ('scrollRestoration' in window.history) { try { window.history.scrollRestoration = 'manual'; } catch (e) { /* niente */ } }
  go(fromHash() || 'progressi');
  if (canSync()) firstSync();
})();

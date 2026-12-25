# Note del ruolo SYNC

## Richieste agli altri ruoli

1. APP, `index.html`: usare `<link rel="manifest" href="manifest.webmanifest" crossorigin="use-credentials">`. Senza l'attributo il browser chiede il manifest senza cookie e, dietro l'accesso protetto, l'installazione fallisce ([MDN](https://developer.mozilla.org/it/docs/Web/HTML/Attributes/crossorigin)). Aggiungere anche `<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">` e `<meta name="theme-color" content="#7a1f3d">`.
2. APP, Impostazioni: mostrare `Sync.status().text`; con `available()` falso nascondere i pulsanti; altrimenti "Collega Dropbox" se `connected()` è falso, "Sincronizza ora" e "Scollega" se è vero. Aggiornare con `Sync.onStatus`. `connect()` lascia la pagina.
3. APP: a ogni unione con novità lo Store emette `merge` (dopo un azzeramento fatto altrove, `reset` e poi `merge`): ridisegnare senza perdere posizione di lettura o quiz in corso.
4. APP, azzera progressi: se `Sync.connected()`, avvisare nella conferma che l'azzeramento vale per tutti i dispositivi collegati.
5. APP/DATI: se un capitolo non si carica, spiegare che senza rete servono i capitoli già aperti e che, se l'accesso è scaduto, va aperto l'indirizzo `./?accedi`.
6. REGIA: a ogni pubblicazione aumentare `VERSION` in `sw.js`.
7. REGIA, da decidere: per contratto i capitoli si salvano solo alla prima apertura. Un comando "Scarica tutto per l'uso senza rete" sarebbe un'aggiunta piccola.

## Scelte

1. Azzeramento: il file remoto ha un campo in più, `reset` (ms). Senza, l'unione riporterebbe i progressi appena azzerati. Le voci più vecchie sono scartate su ogni dispositivo già collegato; un dispositivo collegato per la prima volta mantiene invece i propri progressi.
2. Il file si riscrive solo se ci sono novità. File remoto illeggibile: errore, nessuna sovrascrittura.
3. Modalità `overwrite` come da contratto: se due dispositivi scrivono nello stesso istante l'ultimo prevale, ma le voci dell'altro restano sul suo dispositivo e tornano nel file alla sua sincronizzazione successiva.
4. Guasti temporanei: nuovo tentativo dopo 1 minuto, poi a intervalli doppi fino a 15, rispettando `Retry-After` se leggibile. Sincronizza anche quando l'app va in secondo piano con modifiche in sospeso e quando ci torna dopo almeno un minuto.
5. "Scollega" cancella i token dal dispositivo ma non li revoca presso Dropbox.

## Verificato sulla documentazione Dropbox

1. Parametri di autorizzazione, scambio e rinnovo senza segreto; il rinnovo non restituisce un nuovo refresh token ([autorizzazione](https://docs.dropboxapi.com/dropbox-api/docs/get-started/authorization)).
2. Scambio del codice possibile direttamente dal browser ([PKCE](https://dropbox.tech/developers/pkce--what-and-why-)).
3. Escape `\uXXXX` da 0x7F in su ([codifica](https://www.dropbox.com/developers/reference/json-encoding)).
4. `error_summary` da confrontare per prefisso, 429 con `Retry-After` ([errori](https://docs.dropboxapi.com/dropbox-api/docs/error-handling)).

## Attenzione

La [guida OAuth](https://docs.dropboxapi.com/dropbox-api/docs/oauth) consiglia alle app solo JavaScript token brevi, senza refresh token. Qui il refresh token è usato come da contratto, per non dover rifare l'accesso ogni 4 ore: sta in `localStorage`, quindi chi usa quel browser sbloccato può leggerlo. Il danno possibile è limitato alla cartella dell'app.

## Non verificato

1. Nessuna chiamata al Dropbox reale: la rete dell'ambiente di lavoro la blocca. Prove fatte solo con risposte simulate.
2. Risposte CORS reali degli endpoint dei file e leggibilità di `Retry-After` dal browser (se manca, vale l'attesa predefinita).
3. Corpo esatto del 409 di download: il codice cerca il prefisso `path/not_found` in `error_summary`.
4. Ritorno da Dropbox nell'app installata su iPhone/iPad; comportamento di Safari in genere (prove solo con Chrome).
5. Comportamento del service worker dietro un accesso protetto reale.

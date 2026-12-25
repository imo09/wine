# Pubblicare, collegare a Dropbox e installare l'app

Si pubblica solo la cartella `dist/`. È un sito statico: nessun server, nessuna compilazione.

## 1. Riservatezza, prima di tutto

1. I testi derivano da volumi protetti da diritto d'autore e sono per uso personale: l'indirizzo va protetto con un accesso.
2. Un indirizzo difficile da indovinare non è una protezione.
3. Attiva l'accesso subito dopo il primo caricamento e controllalo da una finestra anonima (punto 3.4).
4. Su Dropbox finiscono solo progressi, risposte, note ed evidenziazioni (comprese le parole evidenziate), non i capitoli.

## 2. Pubblicare: i requisiti, con qualunque servizio

1. Indirizzo in HTTPS: senza, non funzionano né l'uso senza rete né Dropbox.
2. Il contenuto di `dist/` nella radice del sito, così che `index.html` si apra dall'indirizzo base.
3. Un accesso (posta, account o password) davanti a tutto il sito, dati compresi: `data/` contiene i testi.
4. Un indirizzo stabile: se cambia, i progressi salvati nel browser non seguono e l'indirizzo va corretto anche su Dropbox.

## 3. Esempio: Cloudflare Pages + Access

La documentazione di Cloudflare consiglia ormai Workers Static Assets per i siti nuovi; Pages resta disponibile e permette il caricamento trascinando la cartella.

### 3.1 Un accorgimento per non esporre i testi

Al primo caricamento il sito è pubblico finché non attivi l'accesso. Per evitarlo, carica prima una cartella con un `index.html` vuoto, completa i punti 3.3 e 3.4, poi carica `dist/`.

### 3.2 Caricare il sito

1. Nel pannello Cloudflare apri **Workers & Pages**.
2. **Create application** > **Get started** > **Drag and drop your files**.
3. Scegli il nome del progetto: l'indirizzo sarà `https://NOME.pages.dev`.
4. Trascina la cartella (o uno zip) e conferma con **Deploy site** / **Save and Deploy**. Limiti: 1.000 file, 25 MiB per file.

### 3.3 Proteggerlo

Il pulsante delle impostazioni protegge da solo le anteprime, NON l'indirizzo principale. Servono entrambi i passaggi:

1. Nel progetto: **Settings** > **Enable access policy**.
2. **Manage** sulla regola appena creata, poi **Access** > **Applications**, scegli il progetto e **Configure**.
3. In **Public hostname**, campo **Subdomain**, elimina l'asterisco (`*`) e salva. Se compare un errore, cambia il nome dell'applicazione. Ora è protetto `NOME.pages.dev`.
4. Torna a **Settings** > **General** e scegli di nuovo **Enable access policy**: protegge le anteprime (`*.NOME.pages.dev`).
5. Controlla che le regole siano due, entrambe con azione **Allow** limitata al tuo indirizzo di posta. Mai "Everyone", e mai il solo "Login Methods: One-time PIN": farebbero entrare chiunque.
6. Modo di accesso: gli account nuovi usano l'account Cloudflare. Per ricevere invece un codice per posta: **Zero Trust** > **Integrations** > **Identity providers** > **Add new identity provider** > **One-time PIN**.
7. Durata dell'accesso: **Zero Trust** > **Access controls** > **Applications** > l'applicazione > **Edit** > **Session Duration**. Predefinita 24 ore, massimo un mese: per lo studio conviene un mese. Allunga allo stesso modo la durata generale in **Access settings**.
8. Con un dominio proprio serve una regola Access anche per quel dominio.

### 3.4 Controllo

Da una finestra anonima apri `https://NOME.pages.dev/` e `https://NOME.pages.dev/data/questions.js`: in entrambi i casi deve comparire la richiesta di accesso.

### 3.5 Pubblicare una nuova versione

1. In `dist/sw.js` aumenta `VERSION` (per esempio da `'1'` a `'2'`).
2. Nel progetto: **Create a new deployment**, ambiente di produzione, e trascina di nuovo `dist/`.
3. L'app installata si aggiorna da sola: la novità si vede di solito alla seconda apertura.

### 3.6 Quando l'accesso scade

L'app installata continua ad aprirsi dalla copia salvata, ma non si aggiorna e non carica i capitoli mai aperti. Per rifare l'accesso apri `https://NOME.pages.dev/?accedi`: questo indirizzo passa sempre dalla rete. La sincronizzazione con Dropbox non dipende da questo accesso.

## 4. Collegare Dropbox

### 4.1 Registrare l'app (una volta sola)

1. Apri la Developer Console di Dropbox (`https://www.dropbox.com/developers/apps`) e scegli **Create app**.
2. **Scoped access**, poi **App folder**: l'app vedrà solo la propria cartella.
3. Dai un nome e conferma.
4. Scheda **Permissions**: attiva `files.content.read` e `files.content.write`, poi salva. Fallo prima di collegare i dispositivi: chi è già collegato deve scollegarsi e ricollegarsi.
5. Scheda **Settings**, sezione **OAuth 2**, **Redirect URIs**: aggiungi l'indirizzo esatto dell'app, barra finale compresa, per esempio `https://NOME.pages.dev/`. Apri sempre l'app da lì, senza `index.html` in fondo.
6. Nella stessa sezione lascia attiva la voce **Allow public clients**: serve al collegamento senza segreto.
7. Copia **App key**. **App secret** non serve: non copiarlo da nessuna parte.

### 4.2 Inserire la chiave

In `dist/js/config.js`:

    dropboxAppKey: "la-tua-app-key",

Poi pubblica di nuovo (punto 3.5). La chiave non è un segreto; vuota, spegne la sincronizzazione.

### 4.3 Usarla

1. Su ogni dispositivo: Impostazioni dell'app, collega Dropbox, autorizza.
2. I progressi si uniscono all'avvio, pochi secondi dopo ogni modifica e al ritorno della rete.
3. Azzerare i progressi su un dispositivo collegato li azzera su tutti.
4. "Scollega" vale solo per quel dispositivo. Se lo perdi, revoca l'app dalle impostazioni del tuo account Dropbox, tra le app collegate.

## 5. Installare su telefono e tablet

1. iPhone e iPad: apri l'indirizzo in Safari, fai l'accesso, poi Condividi > **Aggiungi alla schermata Home**. Se compare "Apri come app web", lascialo attivo.
2. Android: apri l'indirizzo in Chrome, fai l'accesso, poi menu con i tre puntini > **Installa app** (o **Aggiungi a schermata Home**).
3. Su iPhone e iPad l'app installata può avere una memoria separata da Safari: rifai lì l'accesso e collega lì Dropbox.
4. Senza rete funzionano l'app, tutti i quiz e i capitoli già aperti almeno una volta su quel dispositivo. Prima di un viaggio, apri con la rete i capitoli che ti servono.

## 6. Che cosa è stato verificato

1. Verificato sulla documentazione ufficiale (25/12/2026): i passi Cloudflare dei punti 3.2, 3.3 e 3.5, i limiti e le durate; per Dropbox tipo di app, permessi, indirizzo di ritorno e "Allow public clients".
2. Non provato dal vivo: nessun passo è stato eseguito su account reali; i nomi delle voci possono cambiare.
3. Non verificato: se il piano gratuito di Cloudflare basta per Access; il ritorno da Dropbox dentro l'app installata su iPhone e iPad. Se lì non torna all'app, usa la copia di sicurezza (esporta/importa).

Fonti: [caricamento diretto](https://developers.cloudflare.com/pages/get-started/direct-upload/), [Access su pages.dev](https://developers.cloudflare.com/pages/platform/known-issues/), [regole Access](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/), [codice per posta](https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/one-time-pin/), [durata](https://developers.cloudflare.com/cloudflare-one/access-controls/access-settings/session-management/), [avvio Dropbox](https://docs.dropboxapi.com/dropbox-api/docs/get-started/quick-start), [autorizzazione Dropbox](https://docs.dropboxapi.com/dropbox-api/docs/get-started/authorization), [OAuth Dropbox](https://docs.dropboxapi.com/dropbox-api/docs/oauth).

## Nota sulle versioni

A ogni pubblicazione la costante `VERSION` va aumentata sia in `dist/sw.js` sia in `dist/js/app.js`: i due valori devono coincidere.

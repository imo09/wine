# Scheda di degustazione: note

File: `dist/js/scheda.js`, `dist/css/scheda.css`, `dist/data/scheda.js` (generato da `python3 tools/scheda_dati.py`), prove `python3 test/test_scheda.py`.

## API

- `Scheda.mount(el, {openText})`: `openText({ch, par, u:[...]})` come `App.openText`. Su telefono il foglio si chiude prima della chiamata.
- `Scheda.unmount()`; `Scheda.open(id)` apre la spiegazione di una parte, voce, serie (`s:<id>`) o termine; `Scheda.open('scheda')` quella generale.
- Compilazione, filtro, testo acceso/spento ed esiti delle prove restano in memoria finché la pagina è aperta. Lo Store non è usato.

## Per chi integra (ruolo APP2)

1. In `index.html`: `css/scheda.css` dopo `css/app.css`; `data/scheda.js` e poi `js/scheda.js`. Aggiungere i tre file a `sw.js`.
2. Se la barra fissa in alto non è alta circa 60 px, impostare `--sc-top` su `.sc` o su `:root` (altezza della barra + margine, 72 px se manca): serve al pannello laterale che resta fermo durante lo scorrimento.
3. Il foglio su telefono usa `position:fixed` e `z-index` 60-61. Il contenitore non deve avere `transform`, `filter`, `contain` o un proprio `z-index` inferiore a quello delle barre.
4. `Scheda` gestisce Esc quando una spiegazione è aperta (`preventDefault`).

## Che cosa viene dalle fonti

Parti, voci, note "solo vini fermi" e "solo spumanti e frizzanti", termini e loro ordine, tre colonne dei descrittori, colori delle intestazioni delle voci: `V2_AP` (scheda 1), controllati in automatico. Ogni spiegazione cita unità e paragrafo.

## Che cosa è ricostruito o incerto (le scansioni non erano disponibili)

1. Disposizione dei riquadri nella pagina, larghezze, bordi, caratteri: scelti qui. Le fonti danno solo l'ordine delle voci e le tre colonne dei descrittori.
2. Colore affiancato in tre colonne (bianchi, rosé, rossi) ed effervescenza in quattro riquadri: raggruppamento dalle fonti, posizione scelta qui.
3. Tonalità esatte dei colori delle intestazioni: le fonti dicono solo rosa, rosso, viola, verde, grigio.
4. Colore dei titoli delle quattro parti: non indicato, quindi neutro.
5. Caselle accanto ai termini: non descritte dalle fonti per questa scheda; servono alla compilazione.
6. Intestazione: le fonti dicono solo che il modulo porta quella dell'Associazione. Nessun logo riprodotto. Campi come degustatore, data o annata non sono stati aggiunti: le fonti li danno solo per la scheda a punti.
7. "Consid. finali" è scritto per esteso, "Considerazioni finali" (come nel paragrafo 1.3).
8. Icone, illustrazioni e animazioni sono aggiunte didattiche. I campioni di colore sono indicativi, vicini a quelli degli schemi del testo.
9. La persistenza di 9 secondi esatti non è coperta dalle fonti ("inferiore ai 9", "da 10 a 14"): il cronometro lo dice.
10. Dove le fonti non danno esempi di vini il termine ha solo la definizione.
11. I collegamenti "Si collega a" riuniscono frasi dei testi; l'elenco non è nel libro in questa forma.
12. La scheda per frizzanti e spumanti (scheda 2: spuma, corona) è solo citata, non ricreata.

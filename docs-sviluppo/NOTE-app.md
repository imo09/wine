# Note del ruolo APP

## API

1. `App`: `go(view, params)`, `openText({ch, par, u})`, `quizOnPar(parId)`, `closePanel()`, `setTest(bool)`, `isWide()`, `toast(msg)`, `confirm(msg, {ok, no, danger}) -> Promise<boolean>`, `sheet(titolo, corpo, {onClose, focus}) -> close()`, `layer(...)`, `h(...)`. Dettagli in testa a `js/app.js`.
2. `Reader`: `show`, `leave`, `setMode(mode, persist)`, `jumpTo(el, {flash})`, `keepPlace(fn, once)`, `highlight(range)`, `zoom(el)`, `search(testo)`, `chapter`, `mode`.
3. `Progress`: `chapter(id)`, `part(id)` (anche recap), `overall(volId)`, `isRead(parId)`, `isContainer(par)`, `label(state)`.

## Scelte

1. "Letto" automatico: la fine del paragrafo resta visibile 1,5 secondi. Dopo un salto serve prima uno scorrimento dell'utente. Un segno tolto a mano non torna da solo finché il capitolo resta aperto.
2. I 5 paragrafi contenitore non hanno il segno proprio: valgono letti quando lo sono i sottoparagrafi.
3. "Completato" = tutti i paragrafi letti e tutte le domande con ultimo esito giusto.
4. Lettura veloce: le sezioni di apparato si vedono solo se hanno schemi ("Il capitolo in uno schema", "Mappa mentale"), chiusi. "Il capitolo in breve" è solo nella completa.
5. `openText` su un passaggio nascosto nella veloce mostra la completa, senza cambiare la preferenza salvata.
6. Il pannello ha la testata dell'app (`.qp-top`) con "Chiudi"; se il quiz disegna la propria (`.qz-phead`), quella dell'app si nasconde.
7. "Scarica tutto" usa `fetch` solo per un file già in memoria ma non ancora nella copia locale.

## Richieste

1. DATI: alcune didascalie ricavate (`data-cap`) suonano male, es. "Di tempo le tappe della storia geologica dei suoli italiani" (V1_C07, 7.2.1).

# Seconda tornata (sezione 8.1)

1. Barra: `#top`, fissa. Altezza in CSS (`--top-h`, su `body`): 54 px, più 50 px in Studia sotto i 700 px, più 48 px con la striscia "Non salvato". Elenco dei comandi e precedenze in `TOOLS` (`js/app.js`); `App.bar.fit()` sposta in "Altro" ciò che non entra.
2. `js/icons.js`: `Icons.chapter(id)`, `Icons.get(nome)`. Senza quel file l'app non parte: va sempre pubblicato.
3. Evidenziatore: mouse = al rilascio; dito o penna = tratto che parte di lato (in verticale si scorre); pressione prolungata = 0,8 secondi dopo l'ultimo movimento della selezione. Nelle tabelle più larghe dello schermo il tratto di lato scorre la tabella: lì vale la pressione prolungata.
4. Segnalibri: `block` vuoto = inizio del paragrafo. Uno schema o una tabella mostra un solo contrassegno, anche con più segnalibri dentro.
5. Versione: `VERSION` in `js/app.js` (mostrata nelle Impostazioni) deve essere uguale a `VERSION` in `sw.js`; `test_app.py` lo controlla.
6. `App.toast(msg, {action:{t, fn}})`: avviso con un'azione. Evidenziazioni e segnalibri tolti si rimettono con "Annulla".
7. `test_sync.py` presuppone la versione corrente di `sw.js`: aggiornata da 1 a 2.

# wine

AIS Studio: app di studio per telefono e tablet sui testi dei due volumi del corso (Il Sommelier, La Degustazione), con quiz, progressi, note, segnalibri e scheda di degustazione interattiva.

Versione 2 - 25/12/2026.

## Cosa c'è

| Pezzo | Cartella o file | Note |
|---|---|---|
| App (sito statico) | `dist/` | nessuna dipendenza, nessun passo di build; funziona anche senza rete dopo la prima apertura |
| Pagina di ingresso | `index.html` | rimanda a `dist/` |
| Fonti dei dati | `src_in/` | testi, 90 quiz (2080 domande), strutturazione dei "Da ricordare" |
| Generatori | `tools/` | `build_data.py`, `scheda_dati.py`, `ricorda_estrai.py`, `ricorda_verifica.py`, `make_icons.py` |
| Prove | `test/` | Playwright (Python) e controllo dei dati (Node) |
| Documenti di sviluppo | `docs-sviluppo/` | contratto tra i moduli, struttura dei dati, pubblicazione, note |

## Rigenerare i dati

```
python3 tools/build_data.py --pars principali
python3 tools/scheda_dati.py
node test/check_data.js
python3 tools/ricorda_verifica.py
```

## Prove

```
python3 test/test_app.py --quiz-vero
python3 test/test_quiz.py
python3 test/test_scheda.py
python3 test/test_sync.py
```

Servono Python 3 con Playwright e Chrome in `/usr/bin/google-chrome`.

## Pubblicazione

1. A ogni pubblicazione aumentare `VERSION` in `dist/sw.js` e in `dist/js/app.js` (devono coincidere).
2. Dropbox: acceso dalla versione 4, con la chiave in `dist/js/config.js`; l'icona con le due frecce in barra ne dice lo stato (prova: `test/test_ciclo.py`). Per rifare la chiave: registrare l'app e incollare la chiave in `dist/js/config.js`; URI di reindirizzamento = indirizzo esatto dell'app (con `dist/` finale). Dettagli in `docs-sviluppo/HOSTING.md`.
3. I testi sono per uso personale: l'indirizzo andrebbe protetto da accesso.

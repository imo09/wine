# Note del ruolo QUIZ

## API

- `Quiz.mount(el, params)`: niente = home; `{ch}` = home con il capitolo aperto; `{run:{pars|src|ch|ripasso}}` = avvia. `run.pars` comprende i sottoparagrafi; `run.ch` avvia tutte le domande del capitolo (il recap è `run.src = "..._R"`). Il contenitore deve avere il proprio margine interno (`#v-quiz` lo ha).
- `Quiz.mountPanel(el, {pars, onClose, header})`: senza titolo e "Chiudi" propri se il contenitore accanto ha già `.qp-top`, o con `header:false`.
- `Quiz.unmount([el])`, `Quiz.running()`. `Quiz._pickApart(domande, n)` è interna, usata dalle prove.
- Durante un test chiama `App.setTest(true|false)`, mette `quiz-running` su `<body>` ed emette l'evento `quiz:running`.

## Scelte

1. Associazione: le voci di destra hanno una lettera e per ogni voce di sinistra si tocca la lettera. Con testi fino a 86 caratteri un menu a tendina li taglierebbe.
2. Stesso test già in corso avviato dall'app: riprende. Test diverso in corso: finestra "Riprendi" / "Inizia il nuovo test".
3. Dopo "Apri il passaggio nel testo", al ritorno in Quiz si riapre la stessa domanda; negli altri casi la home mostra "Riprendi il test in corso".
4. "Ripeti le sbagliate" di un quiz normale non toglie le domande dal ripasso: le toglie solo una sessione di ripasso, come da contratto.
5. Test interrotto: il punteggio conta solo le domande con risposta.
6. La sessione in corso sta in `sessionStorage`: chiudendo del tutto l'app si perde, le risposte date restano nello Store.

## Prove

`python3 test/test_quiz.py` (avvia e spegne da sé il server; schermate `test/shots/quiz-*`, `pannello-*`, `tablet-*`, `scuro-*`).

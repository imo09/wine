# Richieste del ruolo DATI sul contratto

1. `Q.pars`: proposta di usare solo i paragrafi in cui l'argomento è trattato (`Q.pmain`).
   Il contratto chiede tutti i paragrafi che contengono le unità, e così è fatto. In 54 domande però l'unità ritorna in una tabella riassuntiva di un altro paragrafo: per esempio "Quiz sul paragrafo" su 7.3.14 Molise proporrebbe 17 domande in più che riguardano Toscana, Marche, Umbria e altre regioni del Centro; lo stesso succede per 5.4.6, 7.3.20 e 10.8.2.
   In tutte le 54 il "Dove rileggere" della domanda è d'accordo con `pmain`.
   Per adottarla basta `python3 tools/build_data.py --pars principali`: `pars`, `nq` e `nqt` si aggiornano insieme, senza altre modifiche al codice.

2. Ancoraggio di note ed evidenziazioni: usare `data-b` al posto di "primo id del `data-u`".
   Il primo id si ripete in 1058 blocchi della stessa sezione (prosa e riga di tabella), quindi non basta a ritrovare il punto. `data-b` è univoco nella sezione e coincide con il primo id quando non è ripetuto.

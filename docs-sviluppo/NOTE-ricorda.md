# Note del ruolo RICORDA

1. Tutti i 176 riquadri "Da ricordare" sono a elenco: 879 punti. Nessuno è rimasto nel formato a paragrafo.
2. Il testo non è stato riscritto: ogni punto è un intervallo di posizioni dell'originale, fatto di frasi intere consecutive. L'unica aggiunta è la parola chiave (1-3 parole).
3. Punteggiatura della chiave: punto se aggiunta ("Origine."), due punti se era già un'etichetta del testo ("Cru:"). Con il punto, la frase dopo l'etichetta comincerebbe in minuscolo.
4. Etichette più lunghe di tre parole, o che valgono solo per una parte della frase ("Marza: ...; portainnesto: ..."), restano nel testo e il punto ha una chiave propria ("Marza e portainnesto").
5. Le frasi lunghe con più voci separate da punto e virgola non sono state spezzate: il punto più lungo è "Riconoscimento" in 8.5.5 (606 caratteri).
6. Per APP2: evidenziazioni e note salvate in precedenza sul vecchio paragrafo del riquadro (`n16`) ora puntano al solo titolo `p.ric-t`; le altre ancore della sezione non cambiano. Le evidenziazioni il cui testo non corrisponde più vanno ignorate senza errore.
7. I dati sono cambiati: alla pubblicazione va aumentata `VERSION` in `dist/sw.js` (file di APP2).
8. `build_data.py` scrive anche `dist/data/report.json`, che l'app non usa: è stato tolto da `dist` come nella consegna precedente.

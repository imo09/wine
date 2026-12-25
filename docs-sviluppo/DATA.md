# Dati dell'app (ruolo DATI)

Rigenerare: `python3 tools/build_data.py` (serve `lxml`). Verificare: `node test/check_data.js`.
I file in `dist/data/` sono generati: non modificarli a mano. Sono riproducibili (stessi ingressi, stesso contenuto, salvo la data `built`).
I campi non previsti da SPEC.md sono aggiunte e sono segnati con (+).

## 1. File

| File | Globale | Peso |
|---|---|---|
| `dist/data/index.js` | `window.AIS_INDEX` | 107 KB |
| `dist/data/ch-<ID>.js` (22) | `window.AIS_CH["<ID>"]` | da 8 a 670 KB, 8,2 MB in tutto |
| `dist/data/questions.js` | `window.AIS_Q` | 1,3 MB |
| `dist/data/report.json` | solo controllo, l'app non lo carica | 14 KB |

ID dei capitoli: `V1_C01`...`V1_C13`, `V2_C01`...`V2_C07`, `V2_AP` (Appendici finali), `V2_GL` (Glossario).

## 2. Indice

`AIS_INDEX = { built:"2026-12-25", version:"<hash>", volumes:[ {id, title, chapters:[CH]} ] }`. `version` (+) cambia solo se cambiano i dati: utile come versione della cache.

**CH** = `{ id, vol, n, title, label, pages, file, nq, pars, parts, recap }`

- `n`: numero, oppure **`null`** per `V2_AP` e `V2_GL`. Per il titolo a schermo usare `label` (+): "11. I liquori", "Appendici finali".
- `pages`: "405-421" senza "pp."; vuoto per `V2_AP`, che ha invece `note` (+): "Tre schede fuori testo, senza numero di pagina."
- `nq`: tutte le domande del capitolo, parti + recap (la somma dei 22 capitoli fa 2080).
- `recap`: `{ id, title, nq }` o `null` (solo `V2_AP`, `V2_GL`). `title` comincia già con "Recap - ".

**PAR**, un oggetto per ogni sezione, nello stesso ordine dell'HTML:

```json
{"id":"v1-p11-1","ch":"V1_C11","ref":"11.1","title":"La storia della liquoristica","pages":"pp. 405-406","level":2,"parent":null,"study":true,"pri":"fuori programma ma utile.","nq":8,"nqt":8,"ric":true,"fig":1,"tab":1,"integ":3}
```

- `ref`: "11.1", "3.2.1.2"; **"Intro"** per l'introduzione del capitolo; "" per tutte le altre sezioni.
- `title`: senza numero e senza pagine. `pages`: con "p." o "pp."; vuoto per 43 paragrafi (quasi tutti sottoparagrafi) di cui i sorgenti non danno le pagine.
- `level`: 2, 3 o 4. `parent`: id del paragrafo che lo contiene, o `null`.
- `study`: vedi il punto 3.
- `pri`: testo della Priorità senza l'etichetta, minuscolo; "" in 88 paragrafi `study:true` (di solito sottoparagrafi: vale quella del `parent`).
- `nq`: domande che hanno il paragrafo in `Q.pars` (solo il paragrafo, senza i figli). `nqt` (+): domande distinte del paragrafo **e dei suoi sottoparagrafi**.
- `ric`, `fig`, `tab`, `integ` (+): se ha il riquadro "Da ricordare"; numero di schemi, tabelle, integrazioni propri (figli esclusi).

**PART** = `{ id, title, refs, pars, pages, nq }`

```json
{"id":"V1_C11_P1","title":"Liquori: storia, legge, tecniche e classificazione","refs":["11.1","11.2","11.3","11.4"],"pars":["v1-p11-1","v1-p11-2","v1-p11-3","v1-p11-4"],"pages":"405-409","nq":20}
```

- `pages` senza "pp."; può avere più intervalli: "11-12, 21-28".
- `refs`: i riferimenti scritti nel quiz. `pars`: i paragrafi veri, **sottoparagrafi compresi** anche se il quiz cita solo il padre (es. ref 9.1 porta 9.1, 9.1.1, ... 9.1.4).
- Ogni paragrafo `study:true` dei capitoli con quiz sta in una sola parte, tranne `v1-p10-8`, che sta in `V1_C10_P3` e `V1_C10_P4`: per i conti del capitolo usare `CH.pars`, non la somma delle parti.
- Le parti sono quelle dei file dei quiz (70 parti, 20 recap). `piano_lotti.csv` serve solo per le pagine, quando mancano nei paragrafi.

## 3. Quali sezioni contano per lo studio (`study:true`: 297 su 410)

1. I paragrafi numerati (id `vN-p...`).
2. Le introduzioni (`ref:"Intro"`, id come `v1-c01-s4`), presenti in 15 capitoli. Mancano in V1_C06, V1_C07, V1_C11, V1_C12, V1_C13.
3. Le altre sezioni con contenuto del libro (hanno `data-u`): `v1-c07-s29` "Le DOCG e le DOC di tutte le regioni" (level 3, sotto `v1-p7-3`, compresa nella parte `V1_C07_P4`), le tre schede di `V2_AP` e il Glossario `v2-gl-s1`. Hanno `ref:""`.

`study:false`: "Come studiarlo", "Il capitolo in breve", "Tre parole da fissare subito", "Rimandi", "Il capitolo in uno schema", "Mappa mentale". Non hanno domande né `data-u` (hanno `data-r`).

Cinque paragrafi `study:true` sono solo contenitori, con titolo e Priorità e tutto il testo nei figli: `v1-p7-2`, `v1-p8-5`, `v1-p10-8`, `v1-p10-9`, `v1-p10-10`. Hanno `nq:0` ma `nqt > 0`.
`V2_AP` e `V2_GL` hanno `nq:0`: evitare divisioni per zero nella misura Quiz.

## 4. HTML dei capitoli

`AIS_CH["V1_C11"] = { id, html }`. `html` è una **sequenza piatta** di sezioni: i sottoparagrafi NON sono annidati, seguono il padre nell'ordine di lettura e lo indicano con `data-parent`. Quindi `section.querySelectorAll(...)` trova solo il contenuto proprio di quel paragrafo e la fine della sezione è la fine del suo testo. Non ci sono contenitori esterni, `<h1>`, riga delle pagine del capitolo, sommario, pulsanti.

```html
<section class="par" id="v1-p11-2" data-level="2" data-ref="11.2" data-study="1">
  <h2 class="par-t"><span class="par-n">11.2</span> La normativa: bevande spiritose e liquori <span class="par-pg">(pp. 406-407)</span></h2>
  <p class="pri" data-b="n1"><strong>Priorità:</strong> da sapere a memoria.</p>
  <p data-u="V1.11.2-036,V1.11.2-037,V1.11.2-038" data-b="V1.11.2-036"><strong>La definizione generale.</strong> Se si lascia da parte...</p>
  <ul><li data-u="V1.11.2-007" data-b="V1.11.2-007">...</li></ul>
  <aside class="integ" data-tipo="termine">
    <p class="integ-et" data-b="n2"><strong>Integrazione - non nel libro, non oggetto d'esame</strong><span class="integ-tipo">termine</span></p>
    <p class="integ-tit" data-b="n3">Voluttuario</p>
    <p data-b="n4">Si dice voluttuario ciò che...</p>
    <p class="integ-fonte" data-b="n5">Fonte: <a href="https://..." target="_blank" rel="noopener noreferrer">...</a></p>
  </aside>
  <figure class="wfig" data-fam="studio"><svg viewBox="0 0 760 330" role="img" aria-label="...">...</svg><figcaption data-b="n6">Schema di studio: ...</figcaption></figure>
  <div class="tw" data-cap="Le soglie di zucchero a confronto"><table><thead><tr data-b="n15"><th>Prodotto</th>...</tr></thead>
    <tbody><tr data-u="V1.11.2-017" data-b="V1.11.2-017~2"><td>...</td></tr></tbody></table></div>
  <div class="ricorda" data-r="V1.11.2-001,V1.11.2-006"><p class="ric-t" data-b="n16"><strong>Da ricordare</strong></p>
    <ul class="ric-l"><li data-b="n16-1"><strong class="ric-k">Norma di riferimento:</strong> regolamento UE 2019/787...</li>
      <li data-b="n16-3"><strong class="ric-k">Edulcoranti.</strong> Tenore minimo di edulcoranti...</li></ul></div>
</section>
<section class="par" id="v1-p1-3-1" data-level="3" data-ref="1.3.1" data-parent="v1-p1-3" data-study="1">
  <h3 class="par-t">...</h3>
  ...
</section>
```

(Esempio con a capo aggiunti e testi abbreviati. Nel file non ci sono a capo tra i blocchi.)

Regole:

1. Attributi della sezione: `id` (quello originale dell'intestazione), `data-level`, `data-ref`; `data-parent` e `data-study="1"` solo quando servono. Titolo in `h2`, `h3` o `h4` secondo il livello, sempre primo figlio.
2. Figli diretti possibili, dopo il titolo: `p`, `p.pri`, `ul`, `ol`, `div.tw`, `figure.wfig`, `aside.integ`, `div.ricorda`. Le liste non sono mai annidate.
3. `data-u`: solo su `p`, `li`, `tr`; elenco separato da virgole senza spazi. La stessa unità può comparire in più elementi (prosa e riga di tabella, 2951 casi) e, per 116 unità, in due paragrafi. Per "Apri il passaggio" cercare dentro la sezione `Q.pmain[0]` il primo elemento con una delle unità: di solito è la prosa. Confrontare l'elenco diviso per virgola, non la sottostringa.
4. `data-b` (+): ancora **univoca nella sezione**, su ogni `p`, `li`, `tr`, `figcaption`. È la prima unità di `data-u`, con `~2`, `~3` se ripetuta nella sezione (1058 blocchi: la sola prima unità NON basta a distinguerli), oppure `n1`, `n2`... se il blocco non ha unità; i punti dei "Da ricordare" hanno `n16-1`, `n16-2`... (punto 8 bis). Usarla come `block` di note ed evidenziazioni.
5. `data-r`: unità richiamate, su `p` e `li` degli apparati e su `div.ricorda`. Non identifica il passaggio: non usarlo per le domande.
6. `aside.integ[data-tipo]`: tipo dell'integrazione, ripetuto in `span.integ-tipo`; titolo in `p.integ-tit`; ultimo paragrafo `p.integ-fonte`.
7. `figure.wfig[data-fam]`: `studio` (304) o `libro` (53, ridisegnate dal libro). SVG identici al sorgente, senza `id`, `href` o stili interni; usano `--cds-text-primary`, `--cds-text-secondary`, `--cds-chart-axis`, `--cds-chart-grid`, `--cds-chart-reference-tint`, `--cds-chart-categorical-1..8`, `--cds-chart-status-good|critical|warning` **e anche `--surface` e `--aggiunta`**: vanno definite tutte, in chiaro e in scuro (valori in `:root` di `src_in/testi.html`). Il sorgente imposta `figure.wfig svg{width:100%;height:auto;display:block;font-family:system-ui,sans-serif}`.
8. `div.tw[data-cap]` (+): didascalia della tabella, senza la parola "Tabella", per la riga chiusa della lettura veloce ("Tabella: ..."). È ricavata dalla frase che precede la tabella o, in mancanza, dalle intestazioni di colonna. Le tabelle nel testo non hanno altra didascalia.
8 bis. `div.ricorda` contiene sempre `p.ric-t` (titolo) e `ul.ric-l > li > strong.ric-k` (parola chiave) + testo. La parola chiave finisce con il **punto** se è aggiunta, con i **due punti** se è un'etichetta già presente nel testo del riquadro. Il titolo conserva il `data-b` del vecchio paragrafo (`n16`), i punti hanno `n16-1`, `n16-2`...: così la numerazione degli altri blocchi della sezione non cambia e note ed evidenziazioni già salvate altrove restano valide. Se per un riquadro mancano i punti resta il vecchio formato, `div.ricorda > p` (oggi nessuno; elenco in `report.json`, voce `ricorda_formato_vecchio`).
9. `a.ilink`: `<a class="ilink" data-target="v1-p1-5" role="link" tabindex="0">1.5</a>`, senza `href`. L'app gestisce clic e Invio con `Data.target(id)`. 266 puntano a una sezione, 4 a un **capitolo intero** (`v1-c10`, `v2-c03`, `v2-c04`, `v2-c07`), che non esiste come `id` nell'HTML; possono puntare a un altro capitolo.
10. Collegamenti esterni: solo `https:`, solo nelle fonti delle integrazioni.
11. Nessuno script, `on*`, `<details>`, `<summary>`, stile in linea, immagine.

Lettura veloce: per ogni sezione `data-study="1"` bastano `.par-t`, `p.pri`, `div.ricorda`, `figure.wfig`, `div.tw`. In 121 paragrafi manca "Da ricordare" (`ric:false`): di solito quello del gruppo sta nell'ultimo sottoparagrafo. L'elenco è in `report.json`.

## 5. Domande

`AIS_Q` = elenco di 2080 oggetti: 726 `vf`, 1010 `mc`, 344 `as`. Ordine: per file (parti, poi recap), poi per posizione. `id` = `<src>-<NN>`, NN da 01.

```json
{"id":"V1_C11_P1-03","ch":"V1_C11","src":"V1_C11_P1","kind":"parte","t":"mc","q":"Quale liquore, creato da un frate certosino...?","a":1,"o":["Bénédictine","Chartreuse Verte","Alchermes","Petrus"],"e":"Jérôme Maubec dà vita alla Chartreuse Verte...","w":"11.1, La Chartreuse Verte","u":["V1.11.1-021","V1.11.1-022"],"pars":["v1-p11-1"],"pmain":["v1-p11-1"]}
```

| `t` | Campi propri |
|---|---|
| `vf` | `a`: `true` o `false` |
| `mc` | `o`: 4 opzioni, `a`: indice da 0 della giusta |
| `as` | `p`: 3 o 4 coppie `[sinistra, destra]` già giuste (da mescolare); voci tutte diverse; niente `a` né `o` |

- I campi che non servono al tipo **mancano** (non sono `null`).
- `q`, `o`, `p`, `e`, `w` sono testo semplice, non HTML: scriverli con `textContent` (4 domande contengono `&`, `<` o `>`).
- `kind`: `"parte"` o `"recap"`.
- `pars`: tutti i paragrafi `study:true` che contengono almeno una delle unità `u`, in ordine di testo. Mai vuoto.
- `pmain` (+): solo i paragrafi in cui quelle unità sono **trattate**, secondo il numero dell'unità (`V1.5.4.1-031` è di 5.4.1). È diverso da `pars` in 54 domande, dove l'unità ritorna in una tabella riassuntiva di un altro paragrafo. Vedi `NOTE-DATI.md`.
- `w` ("Dove rileggere") può citare più punti separati da " - ".

## 6. API `Data` (`dist/js/data.js`)

```
Data.index()              AIS_INDEX
Data.chapters() (+)       i 22 CH in ordine
Data.chById(id)           CH o null
Data.parById(id)          PAR o null (PAR.ch dà il capitolo)
Data.parWithKids(id) (+)  [id, ...sottoparagrafi]
Data.target(id) (+)       {ch, par} per un ilink; par = null se è un capitolo intero; null se ignoto
Data.chapter(id)          Promise<{id, html}>; inietta lo script una sola volta; se fallisce si può riprovare
Data.questions()          Promise<Q[]>
Data.qById(id)            Q o null    (sincrona: solo dopo che questions() si è risolta)
Data.questionsFor(f)      Q[]         (sincrona: solo dopo che questions() si è risolta, prima dà [])
```

`questionsFor({vol, ch, src, pars, kind, t, deep})`: ogni criterio è un valore o un elenco e tutti devono valere. `pars` confronta con `Q.pars`; `deep:true` include i sottoparagrafi. Per un paragrafo con figli: `nq` corrisponde a `{pars:[id]}`, `nqt` a `{pars:[id], deep:true}`.

## 7. Riepilogo dei controlli

- 22 capitoli, 410 sezioni, 297 paragrafi di studio, 70 parti, 20 recap, 2080 domande.
- 10724 unità distinte nel testo, come atteso. 0 domande con unità non trovate; 0 domande per cui è servito `w`.
- 357 SVG, 252 tabelle, 536 integrazioni, 270 collegamenti interni, 608 esterni.
- Testo e SVG di ogni capitolo confrontati con il sorgente: identici.
- 9 paragrafi `study:true` con `nq:0`: i 5 contenitori del punto 3, le 3 schede di `V2_AP` e il Glossario.
- Pagine delle parti: calcolate dai paragrafi; diverse dal piano dei lotti in 4 casi (il piano aveva margini). Dettagli in `report.json`, voce `note`.

## 8. "Da ricordare" a elenco

176 riquadri, 879 punti (182 con etichetta già nel testo, 697 con parola chiave aggiunta). Ingressi in `src_in/ricorda/`:

- `origine.json`: riquadri originali, generato da `python3 tools/ricorda_estrai.py` (con `--stampa V1_C11` mostra le frasi numerate);
- `<CAP>.json` (21 file, manca `V2_GL` che non ha riquadri): `{ "<parId>": [ {"k": "Parola chiave", "da": 0, "a": 105, "etichetta": false} ] }`. `da` e `a` sono posizioni nel `testo` di `origine.json`: il testo dei punti è sempre ricavato dall'originale. Con `etichetta: true` la chiave è la parte del testo prima dei due punti.

Per cambiare una parola chiave: modificare `k`, poi `python3 tools/build_data.py --pars principali`, `python3 tools/ricorda_verifica.py`, `node test/check_data.js`. Se cambia `testi.html`: rieseguire prima `ricorda_estrai.py` e rivedere le posizioni dei riquadri toccati.

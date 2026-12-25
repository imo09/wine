#!/usr/bin/env python3
"""Verifica i punti dei "Da ricordare": python3 tools/ricorda_verifica.py [--elenco]

1. origine.json corrisponde a src_in/testi.html; ogni riquadro ha i suoi punti.
2. I punti coprono tutto il testo in ordine, senza buchi né sovrapposizioni, e cominciano e finiscono a fine frase.
3. Parole chiave: 1-3 parole; cifre e nomi propri solo se presenti nel punto; ogni parola è del punto o termine neutro.
4. Nessun U+2014 o U+00B7 aggiunto.
5. dist/data: tolte le parole chiave aggiunte, il testo e i marcatori di ogni riquadro sono quelli originali.
--elenco stampa le parole chiave con parole neutre, per il controllo a vista.
"""
import json, re, sys, unicodedata
from lxml import html
import ricorda_estrai as R

NEUTRI = set("""definizione norma eccezione eccezioni numeri confronto origine originario metodo nascita inizio nome etimologia esempi
esempio tipi classificazione suddivisione composizione condizioni durata energia effetti cause vettori sigle termini scala
livelli fasi sequenza ordine evoluzione valutazione valore importanza limite limitare misura calcolo compilazione peso
intervallo rimedi separazione riferimento riferimenti fattori interazioni contributo differenza corrispondenza dieci
tre due quattro cinque sei uso altre altri senza niente nessuna produzione servizio disposizione linguaggio consumo
colore materiali protezione clima malattie equilibrio etichetta competenze tabella origini energia commercio
piramide elementi apporto resa condizioni temperatura temperature durata scelta memoria stesso grafia paesi riduzione altitudine contenuti percorso pausa esclusi calice""".split())
VUOTE = set("il lo la i gli le l un uno una di del dello della dei degli delle dell d a al allo alla ai agli alle all da dal in nel "
            "per con su sui e ed o sotto".split())
err = {}


def ko(sid, m):
    err.setdefault(sid, []).append(m)


def piatto(t):
    return "".join(c for c in unicodedata.normalize("NFD", t.lower()) if not unicodedata.combining(c))


def parole(t):
    return re.findall(r"[^\W_]+", piatto(t))


def nota(w, nel_punto):
    r = w[:max(5, len(w) - 5)] if len(w) > 5 else w[:-1]          # stessa radice: raffreddamento / raffredda, vino / vini
    return any(x == w or x.startswith(r) or (len(x) >= 5 and w.startswith(x[:-1])) for x in nel_punto)


orig = json.loads((R.DIR / "origine.json").read_text(encoding="utf-8"))
src, P = R.sorgente(), R.punti()
neutre, n_punti = [], 0
for sid in set(P) - set(src):
    ko(sid, "punti senza riquadro")
if list(orig) != list(src):
    ko("origine.json", "elenco dei riquadri diverso dal sorgente")
TR = {}
for sid, (cap, div) in src.items():
    TR[sid] = tr = R.tratti(div)
    t = R.testo(tr)
    if orig.get(sid, {}).get("testo") != t:
        ko(sid, "origine.json non aggiornato")
    if sid not in P:
        ko(sid, "mancano i punti")
        continue
    pos, tagli = 0, R.frasi(t)
    inizi, fini = {a for a, _ in tagli}, {b for _, b in tagli}
    for p in P[sid]:
        n_punti += 1
        k, da, a = p["k"], p["da"], p["a"]
        corpo = t[da:a]
        if da < pos or t[pos:da].strip():
            ko(sid, "buco o sovrapposizione prima di «%s»" % k)
        if da not in inizi or a not in fini or a <= da:
            ko(sid, "taglio dentro una frase in «%s»" % k)
        pos = a
        if not 1 <= len(k.split()) <= 3 or k != k.strip() or k[-1:] in ".:":
            ko(sid, "lunghezza o forma della chiave «%s»" % k)
        if re.search("[\u2014\u00b7]", k):
            ko(sid, "carattere vietato in «%s»" % k)
        if p["etichetta"]:
            if not corpo.startswith(k + ": "):
                ko(sid, "etichetta non nel testo «%s»" % k)
            continue
        for d in re.findall(r"\d+(?:[.,]\d+)*", k):
            if not re.search(r"(?<![\d.,])%s(?![\d]|[.,]\d)" % re.escape(d), corpo):
                ko(sid, "cifra assente dal punto: %s" % k)
        for m in re.finditer(r"[^\W\d_]+", k):
            w = m.group(0)
            if w[0].isupper() and m.start() and w not in re.findall(r"[^\W\d_]+", corpo):
                ko(sid, "nome con maiuscola assente dal punto: %s" % k)
        nel = parole(corpo)
        for w in parole(k):
            if w in VUOTE or nota(w, nel):
                continue
            (neutre.append((sid, k)) if w in NEUTRI else ko(sid, "parola né del punto né neutra: %s (%s)" % (w, k)))
    if t[pos:].strip():
        ko(sid, "testo finale non coperto")

# dati generati
dist, forma = 0, re.compile(r"<(/?)(em|strong)>")
for f in sorted((R.ROOT / "dist" / "data").glob("ch-*.js")):
    s = f.read_text(encoding="utf-8")
    h = json.loads(s[s.index("] = ") + 4:].rstrip().rstrip(";"))["html"]
    for sec in html.fragments_fromstring(re.sub(r"<svg\b.*?</svg>", "", h, flags=re.S)):
        sid = sec.get("id")
        for div in sec.xpath('./div[@class="ricorda"]'):
            dist += 1
            if div.get("data-r") != src[sid][1].get("data-r"):
                ko(sid, "dist: data-r diverso")
            if [x.get("class") for x in div] != ["ric-t", "ric-l"]:
                ko(sid, "dist: formato vecchio")
                continue
            if div[0].text_content() != "Da ricordare" or len(div[1]) != len(P[sid]):
                ko(sid, "dist: titolo o numero di punti")
            pezzi = []
            for li, p in zip(div[1], P[sid]):
                b = li[0]
                if b.tag != "strong" or b.get("class") != "ric-k" or (li.text or ""):
                    ko(sid, "dist: chiave mancante")
                x = re.sub(r"^<li[^>]*>|</li>$", "", html.tostring(li, encoding="unicode", with_tail=False))
                if p["etichetta"]:
                    x = re.sub(r'^<strong class="ric-k">(.*?)</strong>', r"\1", x)
                else:
                    testa = '<strong class="ric-k">%s.</strong> ' % R.esc(p["k"])
                    if not x.startswith(testa):
                        ko(sid, "dist: chiave diversa")
                    x = x[len(testa):]
                pezzi.append(x)
            t = R.testo(TR[sid])
            if " ".join(pezzi) != R.fetta(TR[sid], 0, len(t.rstrip())):
                ko(sid, "dist: testo o marcatori diversi dall'originale")
if dist != len(src):
    ko("dist", "riquadri %d invece di %d" % (dist, len(src)))

for sid, l in err.items():
    print(sid, *l, sep="\n   ")
if "--elenco" in sys.argv:
    for x in neutre:
        print(*x)
buoni = sum(sid not in err for sid in src)
print("riquadri corretti: %d su %d; punti: %d (etichette del testo: %d); riquadri in dist: %d; errori: %d" % (
    buoni, len(src), n_punti, sum(p["etichetta"] for l in P.values() for p in l), dist, sum(map(len, err.values()))))
sys.exit(bool(err))

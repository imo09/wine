#!/usr/bin/env python3
"""Estrae i riquadri "Da ricordare" da src_in/testi.html in src_in/ricorda/origine.json.

Uso:  python3 tools/ricorda_estrai.py [--stampa CAPITOLO ...]

Ogni voce: id del paragrafo -> {cap, html (interno originale), testo (semplice, senza "Da ricordare."), frasi}.
`frasi` elenca [inizio, fine) delle frasi nel testo semplice: serve solo a chi scrive i punti.
Il modulo è usato anche da ricorda_verifica.py e build_data.py.
"""
import json, pathlib, re, sys
from lxml import html

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIR = ROOT / "src_in" / "ricorda"
TITOLO = "Da ricordare."
ABBR = re.compile(r"(?:(?<![\w°/.])(?:es|ecc|art|artt|n|nn|pp?|cap|ca|[Rr]egg?|lett|lgs|d|D|L|cfr|[A-Z])|C\.M)\.$")
LEGGE = re.compile(r"(?:(?<![\w°/])l|d\.m|d\.p\.r)\. $")          # "l. 164/92", "d.m. 20 ottobre"


def tratti(div):
    """riquadro -> [(testo, corsivo)] del solo contenuto, senza il titolo; errore se la struttura è diversa"""
    ps = list(div)
    if len(ps) != 1 or ps[0].tag != "p" or norm(div.text or "") or norm(ps[0].tail or ""):
        raise ValueError("struttura inattesa")
    p = ps[0]
    if norm(p.text or "") or not len(p) or p[0].tag != "strong" or norm(p[0].text_content()) != TITOLO:
        raise ValueError("titolo inatteso")
    out = [(p[0].tail or "", None)]
    for e in p[1:]:
        if e.tag not in ("em", "strong") or len(e) or e.attrib:
            raise ValueError("marcatore inatteso: " + e.tag)
        out += [(e.text or "", e.tag), (e.tail or "", None)]
    out[0] = (out[0][0].lstrip(), None)
    return [x for x in out if x[0]]


def norm(t):
    return re.sub(r"\s+", " ", t).strip()


def testo(tr):
    return "".join(t for t, _ in tr)


def esc(t):
    return t.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def fetta(tr, da, a):
    """HTML dei caratteri [da, a) del testo semplice, con i marcatori interni conservati"""
    out, pos = "", 0
    for t, tag in tr:
        s = t[max(0, da - pos):max(0, a - pos)]
        pos += len(t)
        if s:
            out += "<%s>%s</%s>" % (tag, esc(s), tag) if tag else esc(s)
    return out


def frasi(t):
    out, da = [], 0
    for m in re.finditer(r"[.!?][)\"»”]*\s+(?=[\"«“(]?[A-ZÀ-Ý0-9])", t):
        if ABBR.search(t[:m.start() + 1]) or (t[m.end()].isdigit() and LEGGE.search(t[:m.end()])
                                              and not re.search(r"\d l\. $", t[:m.end()])):
            continue
        out.append([da, len(t[:m.end()].rstrip())])
        da = m.end()
    return out + [[da, len(t.rstrip())]]


def voci(tr, punti):
    """punti -> [HTML interno di ogni <li>]: "<strong class=ric-k>Chiave.</strong> testo".
    Con etichetta=True la chiave è già nel testo: si mette in grassetto dov'è, con i suoi due punti."""
    t, out = testo(tr), []
    for p in punti:
        da, a = p["da"], p["a"]
        if p["etichetta"]:
            m = da + len(p["k"]) + 1
            if t[da:m] != p["k"] + ":":
                raise ValueError("etichetta diversa dal testo: " + p["k"])
            out.append('<strong class="ric-k">%s</strong>%s' % (fetta(tr, da, m), fetta(tr, m, a)))
        else:
            out.append('<strong class="ric-k">%s.</strong> %s' % (esc(p["k"]), fetta(tr, da, a)))
    return out


def punti():
    """id del paragrafo -> punti, da tutti i file di capitolo"""
    out = {}
    for f in sorted(DIR.glob("V*.json")):
        out.update(json.loads(f.read_text(encoding="utf-8")))
    return out


def sorgente():
    """id del paragrafo -> riquadro, in ordine di testo"""
    raw = (ROOT / "src_in" / "testi.html").read_text(encoding="utf-8")
    doc = html.fromstring(re.sub(r"<svg\b.*?</svg>", "", raw, flags=re.S))
    out = {}
    for d in doc.xpath('//div[@class="ricorda"]'):
        sid = d.xpath('ancestor::details[1]/summary/*[@id]')[0].get("id")
        if sid in out:
            raise ValueError("due riquadri in " + sid)
        cap = d.xpath('ancestor::section[contains(@class,"panel")]')[0].get("id").upper().replace("-", "_")
        out[sid] = (cap, d)
    return out


def main():
    o = {}
    for sid, (cap, d) in sorgente().items():
        tr = tratti(d)
        t = testo(tr)
        d.tail = None
        inner = "".join(html.tostring(x, encoding="unicode") for x in d)
        o[sid] = {"cap": cap, "html": inner, "testo": t, "frasi": frasi(t)}
    DIR.mkdir(parents=True, exist_ok=True)
    (DIR / "origine.json").write_text(json.dumps(o, ensure_ascii=False, indent=1), encoding="utf-8")
    print("riquadri: %d, frasi: %d, caratteri: %d" % (
        len(o), sum(len(x["frasi"]) for x in o.values()), sum(len(x["testo"]) for x in o.values())))
    if "--stampa" in sys.argv:
        caps = sys.argv[sys.argv.index("--stampa") + 1:]
        for sid, x in o.items():
            if x["cap"] in caps:
                print("\n#", sid)
                for i, (a, b) in enumerate(x["frasi"]):
                    print(i, x["testo"][a:b])


if __name__ == "__main__":
    main()

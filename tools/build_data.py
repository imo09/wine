#!/usr/bin/env python3
"""Costruisce i dati dell'app di studio (vedi SPEC.md sezione 1 e DATA.md).

Uso:  python3 tools/build_data.py [--pars tutti|principali]

  --pars tutti        (predefinito, come da contratto) Q.pars = tutti i paragrafi che contengono le unità u
  --pars principali   Q.pars = solo i paragrafi in cui le unità u sono trattate (uguale a Q.pmain)
"""
import argparse, collections, copy, csv, datetime, hashlib, json, pathlib, re, sys
from lxml import html
import ricorda_estrai as ricorda

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC, OUT = ROOT / "src_in", ROOT / "dist" / "data"
VOL = {"V1": "Il Sommelier", "V2": "La Degustazione"}
TAGS = {"p", "ul", "ol", "li", "strong", "em", "div", "aside", "span", "a", "figure", "figcaption",
        "table", "thead", "tbody", "tr", "th", "td", "i"}
ATTRS = {"class", "data-u", "data-r", "data-fam", "data-tipo", "data-svg", "data-b"}
SVG_TAGS = {"svg", "g", "text", "tspan", "path", "circle", "ellipse", "rect", "line", "polygon"}

ap = argparse.ArgumentParser()
ap.add_argument("--pars", choices=["tutti", "principali"], default="tutti")
OPT = ap.parse_args()

anomalie = []      # problemi veri
note = []          # scelte e fatti da sapere


def norm(t):
    return re.sub(r"\s+", " ", t).strip()


def js(o):
    s = json.dumps(o, ensure_ascii=False, separators=(",", ":"))
    return (s.replace("</script", "<\\/script").replace("</SCRIPT", "<\\/SCRIPT").replace("<!--", "\\u003c!--")
             .replace("\u2028", "\\u2028").replace("\u2029", "\\u2029"))


def split_pages(t):
    """'Titolo (pp. 1-2)' -> ('Titolo', 'pp. 1-2')"""
    m = re.match(r"^(.*?)\s*\((pp?\. [\d, -]+)\)$", t)
    return (m.group(1), m.group(2)) if m else (t, "")


def ranges(pages):
    out = []
    for a, b in re.findall(r"(\d+)(?:-(\d+))?", pages or ""):
        out.append((int(a), int(b or a)))
    return out


def join_ranges(rs, gap=3):
    res = []
    for a, b in sorted(rs):
        if res and a <= res[-1][1] + gap:
            res[-1][1] = max(res[-1][1], b)
        else:
            res.append([a, b])
    return ", ".join(str(a) if a == b else "%d-%d" % (a, b) for a, b in res)


def table_caption(tw):
    heads = " / ".join(x for x in (norm(t.text_content()) for t in tw.xpath(".//th")) if x)
    p = tw.getprevious()
    if p is None or p.tag != "p" or p.get("class"):
        return heads
    b = p.find("strong")
    if b is not None and not norm(p.text or ""):
        return norm(b.text_content()).rstrip(".:")
    t = norm(p.text_content())
    if t.endswith(":") and len(t) <= 80:
        return t.rstrip(":")
    m = re.match(r"^La tabella (?:del libro )?(mette a confronto|confronta|mette in ordine|riassume|riepiloga|riporta|"
                 r"riunisce|raccoglie|elenca|affianca|abbina) (.*)$", t)
    if m:
        x = re.split(r"[;:.](?:\s|$)", m.group(2))[0].strip()
        if len(x) <= 90:
            x = x[0].upper() + x[1:]
            if m.group(1) in ("mette a confronto", "confronta") and len(x) <= 50 and "," not in x:
                x += " a confronto"
            return x
    return heads


# ---------------------------------------------------------------- testi
raw = (SRC / "testi.html").read_text(encoding="utf-8")
svgs = []


def hold(m):
    svgs.append(m.group(0))
    return '<i data-svg="%d"></i>' % (len(svgs) - 1)


doc = html.fromstring(re.sub(r"<svg\b.*?</svg>", hold, raw, flags=re.S))
for s in svgs:
    bad = set(re.findall(r"<([a-zA-Z]+)", s)) - SVG_TAGS
    if bad or re.search(r"\s(on\w+|href|xlink:href|style)\s*=", s):
        sys.exit("SVG non sicuro: %s" % bad)

RIC = ricorda.punti()                         # punti dei "Da ricordare" (src_in/ricorda/<CAP>.json)
ric_vecchi = []                               # riquadri lasciati nel formato a paragrafo


def struttura_ricorda(sid, div):
    """div.ricorda > p  ->  p.ric-t + ul.ric-l > li; i data-b sono n5 (titolo, come il vecchio paragrafo), n5-1, n5-2..."""
    if sid not in RIC:
        ric_vecchi.append(sid)
        return
    p = div[0]
    k = p.get("data-b")
    new = '<p class="ric-t" data-b="%s"><strong>Da ricordare</strong></p><ul class="ric-l">%s</ul>' % (
        k, "".join('<li data-b="%s-%d">%s</li>' % (k, i, v)
                   for i, v in enumerate(ricorda.voci(ricorda.tratti(div), RIC[sid]), 1)))
    div.remove(p)
    for e in html.fragments_fromstring(new):
        div.append(e)
    tot["ricorda_a_elenco"] += 1
    tot["ricorda_punti"] += len(RIC[sid])


chapters, blobs, secinfo = [], {}, {}
unit_secs = collections.defaultdict(list)    # unità -> [id sezione] in ordine di testo
all_units = set()
order = {}                                    # id sezione -> posizione
tot = collections.Counter()

for panel in doc.xpath('//section[contains(@class,"panel")]'):
    pid = panel.get("id")                      # v1-c11, v2-ap, v2-gl
    v, c = pid.split("-")
    cid = "%s_%s" % (v.upper(), c.upper())
    tit = norm(panel.get("data-tit"))
    m = re.match(r"^(\d+)\. (.*)$", tit)
    n, title = (int(m.group(1)), m.group(2)) if m else (None, tit)
    intro_p = norm(panel.xpath("./p")[0].text_content())
    mp = re.match(r"^Pagine ([\d, -]+)\.$", intro_p)
    ch = {"id": cid, "vol": v.upper(), "n": n, "title": title, "label": tit, "pages": mp.group(1) if mp else "",
          "file": "data/ch-%s.js" % cid, "nq": 0, "pars": [], "parts": [], "recap": None}
    if not mp:
        ch["note"] = intro_p
    frags = []

    def walk(det, parent):
        lvl = int(det.get("class")[1:])
        h = det.xpath("./summary/*[@id]")[0]
        body = det.xpath('./div[@class="sb"]')[0]
        sid = h.get("id")
        text = norm(h.text_content())
        t, pages = split_pages(text)
        m = re.match(r"^(\d+(?:\.\d+)+) (.*)$", t)
        ref, t = (m.group(1), m.group(2)) if m else ("", t)
        if not ref and re.match(r"^Introduzione\b", t):
            ref = "Intro"
        kids = [x for x in body if x.tag == "details"]
        own = [x for x in body if x.tag != "details"]
        units = []
        for b in own:
            for e in b.xpath("descendant-or-self::*[@data-u]"):
                units += e.get("data-u").split(",")
        numbered = bool(re.match(r"^v\d-p[\d-]+$", sid))
        study = numbered or bool(units)
        pri = [norm(p.text_content()) for p in own if p.tag == "p" and p.get("class") == "pri"]
        par = {"id": sid, "ch": cid, "ref": ref, "title": t, "pages": pages, "level": lvl, "parent": parent,
               "study": study, "pri": re.sub(r"^Priorità:\s*", "", pri[0]) if pri else "", "nq": 0, "nqt": 0,
               "ric": any(x.get("class") == "ricorda" for x in own),
               "fig": sum(x.get("class") == "wfig" for x in own), "tab": sum(x.get("class") == "tw" for x in own),
               "integ": sum(x.get("class") == "integ" for x in own)}
        order[sid] = len(order)
        secinfo[sid] = par
        ch["pars"].append(par)
        tot["unita_occorrenze"] += len(units)
        for u in units:
            all_units.add(u)
            if sid not in unit_secs[u]:
                unit_secs[u].append(sid)
        # sezione in uscita
        head = ('<section class="par" id="%s" data-level="%d" data-ref="%s"%s%s><h%d class="par-t">%s%s%s</h%d>' % (
            sid, lvl, ref, ' data-parent="%s"' % parent if parent else "", ' data-study="1"' if study else "", lvl,
            '<span class="par-n">%s</span> ' % ref if re.match(r"\d", ref) else "", html_escape(t),
            ' <span class="par-pg">(%s)</span>' % pages if pages else "", lvl))
        # data-b: ancora univoca del blocco nella sezione (prima unità, con ~2, ~3... se ripetuta; n1, n2... senza unità)
        seen, plain = collections.Counter(), 0
        for b in own:
            for e in b.xpath("descendant-or-self::*[self::p or self::li or self::tr or self::figcaption]"):
                if e.get("data-u"):
                    k = e.get("data-u").split(",")[0]
                    seen[k] += 1
                    if seen[k] > 1:
                        tot["blocchi_con_prima_unita_ripetuta"] += 1
                    e.set("data-b", k if seen[k] == 1 else "%s~%d" % (k, seen[k]))
                else:
                    plain += 1
                    e.set("data-b", "n%d" % plain)
        for b in own:
            if b.get("class") == "ricorda":
                struttura_ricorda(sid, b)
        frags.append(head + "".join(clean(b) for b in own) + "</section>")
        tot["figure"] += par["fig"]; tot["tabelle"] += par["tab"]; tot["integrazioni"] += par["integ"]
        for k in kids:
            walk(k, sid)

    def html_escape(t):
        return t.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")

    def clean(b):
        b = copy.deepcopy(b)
        b.tail = None
        for e in b.iter():
            if e.tag not in TAGS:
                sys.exit("Elemento inatteso nel testo: %r in %s" % (e.tag, cid))
            if e.tag == "div" and e.get("class") == "tw":
                e.set("data-cap", caps[id_of(e)])
            for k in list(e.attrib):
                if e.tag == "a":
                    continue
                if k not in ATTRS and k != "data-cap":
                    del e.attrib[k]
            if e.tag == "a":
                href, cls = e.get("href", ""), e.get("class")
                for k in list(e.attrib):
                    del e.attrib[k]
                if cls == "ilink" and href.startswith("#"):
                    e.set("class", "ilink"); e.set("data-target", href[1:])
                    e.set("role", "link"); e.set("tabindex", "0")
                    targets.append((cid, href[1:]))
                elif href.startswith("https://"):
                    e.set("href", href); e.set("target", "_blank"); e.set("rel", "noopener noreferrer")
                    tot["link_esterni"] += 1
                else:
                    sys.exit("Collegamento non ammesso: " + href)
        s = html.tostring(b, encoding="unicode").replace("\n", " ").strip()
        return re.sub(r'<i data-svg="(\d+)"></i>', lambda m: svgs[int(m.group(1))], s)

    # didascalie delle tabelle, calcolate prima di copiare i blocchi (servono i fratelli)
    def id_of(e):
        return e.get("data-tmp")
    caps = {}
    for i, tw in enumerate(panel.xpath('.//div[@class="tw"]')):
        caps[str(i)] = table_caption(tw)
        tw.set("data-tmp", str(i))
    if cid == "V1_C01":
        targets = []
    for det in panel.xpath('./details[@class="s2"]'):
        walk(det, None)
    chapters.append(ch)
    blobs[cid] = "".join(frags)

panels = {c["id"].lower().replace("_", "-") for c in chapters}    # alcuni rimandi puntano a un capitolo intero (v1-c10)
for cid, t in targets:
    if t not in secinfo and t not in panels:
        anomalie.append("Collegamento interno senza destinazione: %s -> %s" % (cid, t))
tot["link_interni"] = len(targets)
tot["link_interni_a_capitolo"] = sum(t in panels for _, t in targets)
CH = {c["id"]: c for c in chapters}
kids_of = collections.defaultdict(list)
for p in secinfo.values():
    if p["parent"]:
        kids_of[p["parent"]].append(p["id"])


def descend(sid):
    out = [sid]
    for k in kids_of[sid]:
        out += descend(k)
    return out


# ---------------------------------------------------------------- domande
def home(u):
    """paragrafo in cui l'unità è trattata: quello del suo numero (V1.5.4.1-031 -> 5.4.1), se la contiene davvero"""
    secs = unit_secs.get(u, [])
    a, b = u.split("-")[0].split(".", 1)
    sid = "%s-p%s" % (a.lower(), b.replace(".", "-"))
    if sid in secs:
        return [sid]
    # introduzioni (V1.4.0-...) e sezioni senza numero dentro un paragrafo (V1.7.3-... in v1-c07-s29)
    return ([x for x in secs if secinfo[x]["ref"] == "Intro" and b.endswith(".0")]
            or [x for x in secs if secinfo[x]["ref"] == "" and secinfo[x]["parent"] == sid] or secs)


qs, notfound, ambig, by_w = [], [], [], []
quiz = {}
for f in sorted((SRC / "quiz").glob("*.json")):
    d = json.loads(f.read_text(encoding="utf-8"))
    src = f.stem
    cid = src.rsplit("_", 1)[0]
    kind = "recap" if src.endswith("_R") else "parte"
    quiz[src] = d
    for i, q in enumerate(d["domande"], 1):
        qid = "%s-%02d" % (src, i)
        miss = [u for u in q["u"] if u not in unit_secs]
        if miss:
            notfound.append({"id": qid, "u": miss})
        full = sorted({s for u in q["u"] for s in unit_secs.get(u, [])}, key=order.get)
        main = sorted({s for u in q["u"] for s in home(u)}, key=order.get)
        if not full:                              # ripiego: ricava da w
            refs = re.findall(r"(?:^| - )(Intro|\d+(?:\.\d+)+)", q["w"])
            full = main = [p["id"] for p in CH[cid]["pars"] if p["ref"] in refs and p["study"]]
            by_w.append(qid)
        if not full:
            anomalie.append("Domanda senza paragrafi: " + qid)
        for s in full:
            if secinfo[s]["ch"] != cid:
                anomalie.append("Domanda %s cita un paragrafo di un altro capitolo: %s" % (qid, s))
        if full != main:
            ambig.append({"id": qid, "pars": full, "pmain": main})
        t = q["t"]
        ok = (t == "vf" and isinstance(q["a"], bool)) or \
             (t == "mc" and len(q["o"]) == 4 and len(set(q["o"])) == 4 and q["a"] in range(4)) or \
             (t == "as" and len(q["p"]) >= 2 and all(len(x) == 2 for x in q["p"])
              and len({x[0] for x in q["p"]}) == len(q["p"]) == len({x[1] for x in q["p"]}))
        if not ok:
            anomalie.append("Domanda malformata: " + qid)
        o = {"id": qid, "ch": cid, "src": src, "kind": kind, "t": t, "q": q["q"]}
        for k in ("a", "o", "p"):
            if k in q:
                o[k] = q[k]
        o.update(e=q["e"], w=q["w"], u=q["u"], pars=full if OPT.pars == "tutti" else main, pmain=main)
        qs.append(o)

for q in qs:
    CH[q["ch"]]["nq"] += 1
    for s in q["pars"]:
        secinfo[s]["nq"] += 1
desc_set = {s: set(descend(s)) for s in secinfo}
for s, p in secinfo.items():
    p["nqt"] = sum(1 for q in qs if q["ch"] == p["ch"] and desc_set[s] & set(q["pars"]))

# ---------------------------------------------------------------- parti
piano = {}
with open(SRC / "piano_lotti.csv", encoding="utf-8-sig", newline="") as fh:
    for r in csv.DictReader(fh, delimiter=";"):
        piano[r["lotto"]] = r


def find_par(cid, a):
    """argomento del quiz -> id del paragrafo"""
    c = [p for p in CH[cid]["pars"] if p["study"] and (p["ref"] == a["ref"])]
    same = [p for p in CH[cid]["pars"] if p["study"] and p["title"] == a["titolo"]]
    if same and (not c or c[0]["title"] != a["titolo"]) and len(same) == 1 and same[0]["ref"] in ("", a["ref"]):
        return same[0]["id"]                     # es. ref 7.3 "Le DOCG e le DOC di tutte le regioni"
    return c[0]["id"] if c else None


for cid, ch in CH.items():
    srcs = [s for s in quiz if s.rsplit("_", 1)[0] == cid]
    if not srcs:
        continue
    # pagine mancanti nelle intestazioni: prese dagli argomenti dei quiz
    for s in srcs:
        for a in quiz[s]["argomenti"]:
            sid = find_par(cid, a)
            if not sid:
                anomalie.append("Argomento %s di %s senza paragrafo nel testo" % (a["ref"], s))
            elif not secinfo[sid]["pages"]:
                secinfo[sid]["pages"] = a["pagine"]
            elif secinfo[sid]["pages"] != a["pagine"]:
                anomalie.append("Pagine diverse per %s: testo %s, quiz %s %s" % (sid, secinfo[sid]["pages"], s, a["pagine"]))
    parts = [s for s in srcs if not s.endswith("_R")]
    expl = {s: list(dict.fromkeys(find_par(cid, a) for a in quiz[s]["argomenti"])) for s in parts}
    owner_expl = {x for l in expl.values() for x in l}
    hits = {s: collections.Counter(x for q in qs if q["src"] == s for x in q["pmain"]) for s in parts}
    final = {}
    for s in parts:
        got = set(expl[s])
        for x in expl[s]:
            got |= {y for y in descend(x) if y not in owner_expl and secinfo[y]["study"]}
        final[s] = got
    for x in sorted({y for g in final.values() for y in g} - owner_expl, key=order.get):   # sottoparagrafi contesi: li tiene la parte che li interroga
        own = [s for s in parts if x in final[s]]
        if len(own) > 1:
            best = max(own, key=lambda s: hits[s][x])
            note.append("Sottoparagrafo %s conteso tra %s: assegnato a %s (domande: %s)" % (
                x, ", ".join(own), best, ", ".join("%s=%d" % (s, hits[s][x]) for s in own)))
            for s in own:
                if s != best:
                    final[s].discard(x)
    for s in parts:
        d = quiz[s]
        ps = sorted(final[s], key=order.get)
        leaves = [x for x in ps if not kids_of[x]]
        extra = [x for x in ps if kids_of[x] and all(k not in final[s] for k in kids_of[x])]
        rows = [r for k, r in piano.items() if re.fullmatch(re.escape(s) + r"[a-z]?", k)]
        pl = join_ranges([x for r in rows for x in ranges(r["pagine_libro"])])
        if all(secinfo[x]["pages"] for x in leaves + extra):
            rs = [y for x in leaves + extra for y in ranges(secinfo[x]["pages"])]
            for x in ps:                              # paragrafo con sottoparagrafi: tutto, o fino al primo sottoparagrafo
                k = [y for y in kids_of[x] if y in final[s]]
                if k and secinfo[x]["pages"] and k[0] == kids_of[x][0]:
                    a, b = ranges(secinfo[x]["pages"])[0]
                    rs.append((a, b if len(k) == len(kids_of[x]) else ranges(secinfo[k[0]]["pages"])[0][0]))
            pages = join_ranges(rs)
        else:
            pages = pl
        if pages != pl:
            note.append("Pagine della parte %s: %s (dai paragrafi) invece di %s (piano dei lotti)" % (s, pages, pl))
        for x, k in hits[s].items():
            if x not in final[s]:
                anomalie.append("La parte %s ha %d domande su %s, fuori dai suoi paragrafi" % (s, k, x))
        ch["parts"].append({"id": s, "title": d["titolo"], "refs": list(dict.fromkeys(a["ref"] for a in d["argomenti"])),
                            "pars": ps, "pages": pages, "nq": len(d["domande"])})
    miss = [p["id"] for p in ch["pars"] if p["study"] and p["id"] not in {x for g in final.values() for x in g}]
    if miss:
        anomalie.append("Paragrafi non coperti da nessuna parte: " + ", ".join(miss))
    r = cid + "_R"
    if r in quiz:
        ch["recap"] = {"id": r, "title": quiz[r]["titolo"], "nq": len(quiz[r]["domande"])}

# ---------------------------------------------------------------- scrittura
OUT.mkdir(parents=True, exist_ok=True)
for f in OUT.glob("*"):
    if f.is_file() and re.fullmatch(r"(index|questions|ch-\w+)\.js|report\.json", f.name):
        f.unlink()
files = {}
for cid, h in blobs.items():
    for pat in (r"<script", r"<details", r"<summary", r"\son\w+\s*=\s*[\"']", r"javascript:", r"data-tmp"):
        if re.search(pat, h, re.I):
            anomalie.append("Contenuto vietato in %s: %s" % (cid, pat))
    files["ch-%s.js" % cid] = '(window.AIS_CH = window.AIS_CH || {})["%s"] = %s;\n' % (cid, js({"id": cid, "html": h}))
files["questions.js"] = "window.AIS_Q = %s;\n" % js(qs)
vols = [{"id": v, "title": t, "chapters": [c for c in chapters if c["vol"] == v]} for v, t in VOL.items()]
ver = hashlib.sha256("".join(files[k] for k in sorted(files)).encode() + js(vols).encode()).hexdigest()[:12]
files["index.js"] = "window.AIS_INDEX = %s;\n" % js(
    {"built": datetime.date.today().isoformat(), "version": ver, "volumes": vols})
for name, s in files.items():
    (OUT / name).write_text(s, encoding="utf-8")

study = [p for p in secinfo.values() if p["study"]]
tot.update({"capitoli": len(chapters), "sezioni": len(secinfo), "paragrafi_studio": len(study),
            "parti": sum(len(c["parts"]) for c in chapters), "recap": sum(bool(c["recap"]) for c in chapters),
            "domande": len(qs), "unita_distinte": len(all_units), "svg": len(svgs)})
for k, n in collections.Counter(q["t"] for q in qs).items():
    tot["domande_" + k] = n
report = {
    "versione": ver, "conteggi": dict(sorted(tot.items())),
    "modalita_pars": OPT.pars,
    "domande_con_unita_non_trovate": notfound, "domande_con_pars_da_w": by_w,
    "domande_con_pars_diverso_da_pmain": ambig,
    "paragrafi_studio_senza_da_ricordare": [p["id"] for p in study if not p["ric"]],
    "ricorda_formato_vecchio": ric_vecchi,
    "paragrafi_studio_senza_priorita": [p["id"] for p in study if not p["pri"]],
    "paragrafi_studio_senza_domande": [p["id"] for p in study if not p["nq"]],
    "paragrafi_studio_senza_unita_proprie": [p["id"] for p in study if not any(p["id"] in s for s in unit_secs.values())],
    "paragrafi_studio_senza_pagine": [p["id"] for p in study if not p["pages"]],
    "unita_in_piu_paragrafi": sum(len(s) > 1 for s in unit_secs.values()),
    "caratteri_vietati_nei_sorgenti": {"U+2014": raw.count("\u2014"), "U+00B7": raw.count("\u00b7")},
    "note": note, "anomalie": anomalie,
    "dimensioni_file": {n: (OUT / n).stat().st_size for n in sorted(files)},
}
(OUT / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
print(json.dumps(report["conteggi"], ensure_ascii=False, indent=1))
print("NOTE", *note, sep="\n ")
print("ANOMALIE", *(anomalie or ["nessuna"]), sep="\n ")

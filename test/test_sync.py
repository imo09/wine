#!/usr/bin/env python3
"""Prove di sync.js e sw.js con un Dropbox simulato. Uso: python3 test/test_sync.py"""
import re, base64, hashlib, json, os, shutil, socket, subprocess, sys, tempfile, time, traceback, urllib.request
from urllib.parse import parse_qs, urlparse
from playwright.sync_api import sync_playwright

DIST = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "dist")
PAGE = """<!doctype html><html lang="it"><meta charset="utf-8"><title>Prova</title>
<link rel="icon" href="data:,"><link rel="manifest" href="manifest.webmanifest"><body>
<script src="js/config.js"></script><script src="js/store.js"></script><script src="js/sync.js"></script></body></html>"""
FILE = "/progressi-è\U0001F377.json"
KEY = "chiave123"
CORS = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization,content-type,dropbox-api-arg"}


class Dropbox:
    """Un file, un token valido, un codice di autorizzazione."""
    def __init__(self):
        self.file, self.calls, self.valid = None, [], "tok-1"
        self.refresh_ok, self.challenge, self.redirect = True, None, None
        self.fail_next = None      # (codice, corpo) per la prossima chiamata ai file

    def names(self):
        return [c[0] for c in self.calls]

    def handle(self, route):
        rq = route.request
        u = urlparse(rq.url)

        def out(code, body):
            route.fulfill(status=code, headers=CORS, content_type="application/json",
                          body=body if isinstance(body, str) else json.dumps(body))
        if rq.method == "OPTIONS":
            return out(200, "")
        if u.path == "/oauth2/authorize":
            q = {k: v[0] for k, v in parse_qs(u.query).items()}
            self.calls.append(("authorize", q))
            self.challenge, self.redirect = q["code_challenge"], q["redirect_uri"]
            return route.fulfill(status=302, headers={"Location": q["redirect_uri"] + "?code=COD&state=" + q["state"]})
        if u.path == "/oauth2/token":
            f = {k: v[0] for k, v in parse_qs(rq.post_data).items()}
            self.calls.append((f["grant_type"], f))
            if f["client_id"] != KEY or "client_secret" in f:
                return out(400, {"error": "invalid_client"})
            if f["grant_type"] == "refresh_token":
                if not self.refresh_ok or f["refresh_token"] != "ref-1":
                    return out(400, {"error": "invalid_grant"})
                self.valid = "tok-2"
                return out(200, {"access_token": "tok-2", "expires_in": 14400, "token_type": "bearer"})
            ch = base64.urlsafe_b64encode(hashlib.sha256(f["code_verifier"].encode()).digest()).decode().rstrip("=")
            if f["code"] != "COD" or ch != self.challenge or f["redirect_uri"] != self.redirect:
                return out(400, {"error": "invalid_grant"})
            return out(200, {"access_token": "tok-1", "refresh_token": "ref-1", "expires_in": 14400, "token_type": "bearer"})
        raw = rq.headers["dropbox-api-arg"]
        assert raw.isascii(), raw
        arg = json.loads(raw)
        assert arg["path"] == FILE, arg
        kind = u.path.rsplit("/", 1)[1]
        self.calls.append((kind, arg))
        if self.fail_next:
            f, self.fail_next = self.fail_next, None
            return out(*f)
        if rq.headers["authorization"] != "Bearer " + self.valid:
            return out(401, {"error_summary": "expired_access_token/", "error": {".tag": "expired_access_token"}})
        if kind == "download":
            return out(200, self.file) if self.file is not None else out(409, {"error_summary": "path/not_found/..", "error": {}})
        assert arg["mode"] == "overwrite", arg
        self.file = rq.post_data
        return out(200, {"rev": "1"})


class Env:
    def __init__(self, browser, base, key=KEY, tokens=None, page=True, sw="block"):
        self.dbx, self.logs, self.outside = Dropbox(), [], []
        self.ctx = browser.new_context(service_workers=sw)
        self.ctx.route("**/js/config.js", lambda r: r.fulfill(content_type="text/javascript", body="window.AIS_CONFIG=" + json.dumps({"dropboxAppKey": key, "syncFile": FILE})))
        self.ctx.route(lambda u: "dropbox" in urlparse(u).hostname, self.dbx.handle)
        self.ctx.on("request", lambda r: self.outside.append(r.url) if not r.url.startswith((base, "data:")) else None)
        if tokens:
            # solo al primo caricamento, altrimenti a ogni ricarica tornerebbero i valori iniziali
            self.ctx.add_init_script("try{if(!localStorage.prova){localStorage.prova=1;localStorage.setItem('ais-sync-tokens',JSON.stringify(%s));}}catch(e){}" % json.dumps(tokens))
        self.page = self.ctx.new_page()
        self.page.on("console", lambda m: self.logs.append(m.text) if m.type == "error" else None)
        self.page.on("pageerror", lambda e: self.logs.append(str(e)))
        self.base = base
        if page:
            self.page.goto(base)

    def js(self, code):
        return self.page.evaluate(code)

    def wait(self, state="collegato"):
        self.page.wait_for_function("s => window.Sync && Sync.status().state === s", arg=state, timeout=8000)

    def remote(self):
        return json.loads(self.dbx.file)


def tok(exp=14400):
    return {"key": KEY, "access": "tok-1", "refresh": "ref-1", "exp": int((time.time() + exp) * 1000)}


def state(**k):
    return json.dumps({"v": 1, "updated": 1, "read": {}, "q": {}, "hl": {}, "notes": {}, "sessions": [], "prefs": {"t": 0}, **k})


def q(t, ok=True):
    return {"n": 1, "ok": ok, "t": t, "flag": False, "rip": not ok}


def senza_chiave(b, base):
    e = Env(b, base, key="")
    assert e.js("Sync.available()") is False and e.js("Sync.connected()") is False
    e.js("Store.answer('Q1', true)")
    s = e.js("Sync.syncNow()")
    assert e.js("Sync.connect()")["state"] == s["state"] == "non-disponibile" and s["error"] is None, s
    e.page.wait_for_timeout(5600)
    assert e.outside == [] and e.logs == [], (e.outside, e.logs)


def dentro_iframe(b, base):
    e = Env(b, base, tokens=tok(), page=False, sw="allow")
    e.ctx.route("**/cornice.html", lambda r: r.fulfill(content_type="text/html", body='<iframe src="./"></iframe><iframe src="./" sandbox="allow-scripts"></iframe>'))
    e.page.goto(base + "cornice.html")
    e.page.wait_for_timeout(800)
    frames = e.page.frames[1:]
    assert len(frames) == 2 and all(f.evaluate("Sync.available()") is False for f in frames)
    assert e.outside == [] and e.logs == [], (e.outside, e.logs)


def codice_e_primo_caricamento(b, base):
    e = Env(b, base)
    assert e.js("Sync.status()")["state"] == "scollegato" and e.outside == []
    e.js("Store.answer('Q1', true); location.hash = 'studia'; Sync.connect(); 0")
    e.page.wait_for_url(base + "#studia")
    e.wait()
    a = e.dbx.calls[0][1]
    assert (a["response_type"], a["code_challenge_method"], a["token_access_type"], a["redirect_uri"]) == ("code", "S256", "offline", base), a
    assert 43 <= len(e.dbx.calls[1][1]["code_verifier"]) <= 128
    assert e.dbx.names() == ["authorize", "authorization_code", "download", "upload"], e.dbx.names()
    assert e.remote()["q"]["Q1"]["ok"] is True
    assert e.js("localStorage.getItem('ais-sync-pkce')") is None
    e.page.reload(); e.wait()
    assert e.dbx.names()[4:] == ["download"], "alla ricarica nessun nuovo scambio né invio inutile"


def ritorno_non_valido(b, base):
    e = Env(b, base, page=False)
    e.page.goto(base + "?code=COD&state=falso")
    s = e.js("Sync.status()")
    assert s["state"] == "errore" and e.page.url == base and e.dbx.calls == [], (s, e.page.url)


def unione_remoto_recente(b, base):
    e = Env(b, base, tokens=tok(), page=False)
    now = int(time.time() * 1000)
    e.dbx.file = state(q={"Q1": q(now + 9000, False), "Q2": q(now), "Q3": q(5)}, read={"v1-p1": {"t": now, "on": True}})
    e.ctx.add_init_script("if(!localStorage.getItem('ais-studio-v1'))localStorage.setItem('ais-studio-v1',%s)" % json.dumps(state(q={"Q1": q(now), "Q3": q(now), "Q4": q(now)})))
    e.page.goto(base); e.wait()
    for s in (json.loads(e.js("Store.exportText()")), e.remote()):
        assert sorted(s["q"]) == ["Q1", "Q2", "Q3", "Q4"] and s["q"]["Q1"]["ok"] is False and s["q"]["Q3"]["t"] == now and s["read"]["v1-p1"]["on"], s
    assert e.dbx.names() == ["download", "upload"]
    e.page.wait_for_timeout(5600)
    assert len(e.dbx.calls) == 2, "l'unione non deve innescare un altro giro"
    e.js("Store.answer('Q5', true); Store.answer('Q6', true)")
    e.page.wait_for_timeout(2500)
    assert len(e.dbx.calls) == 2, "l'invio deve attendere circa 5 secondi"
    e.page.wait_for_timeout(3500); e.wait()
    assert e.dbx.names()[2:] == ["download", "upload"] and "Q6" in e.remote()["q"]


def rinnovo_su_401(b, base):
    e = Env(b, base, tokens=tok(), page=False)
    e.dbx.valid = "altro"
    e.page.goto(base); e.wait()
    assert e.dbx.names() == ["download", "refresh_token", "download", "upload"], e.dbx.names()
    t = json.loads(e.js("localStorage.getItem('ais-sync-tokens')"))
    assert t["access"] == "tok-2" and t["refresh"] == "ref-1"


def rinnovo_alla_scadenza(b, base):
    e = Env(b, base, tokens=tok(-10)); e.wait()
    assert e.dbx.names()[0] == "refresh_token"


def rinnovo_rifiutato(b, base):
    e = Env(b, base, tokens=tok(), page=False)
    e.dbx.valid, e.dbx.refresh_ok = "altro", False
    e.page.goto(base); e.wait("errore")
    assert e.js("Sync.connected()") is False and "Collega di nuovo" in e.js("Sync.status()")["error"]


def senza_rete_e_ritorno(b, base):
    e = Env(b, base, tokens=tok()); e.wait()
    n = len(e.dbx.calls)
    e.ctx.set_offline(True)
    e.js("Store.answer('Q9', true)")
    assert e.js("Sync.syncNow()")["state"] == "offline" and len(e.dbx.calls) == n
    e.ctx.set_offline(False); e.wait()
    assert "Q9" in e.remote()["q"]


def azzeramento_non_risorge(b, base):
    e = Env(b, base, tokens=tok(), page=False)
    now = int(time.time() * 1000)
    e.dbx.file = state(q={"Q1": q(now - 1000)})
    e.page.goto(base); e.wait()
    assert e.js("Store.ripassoIds().length") == 0 and "Q1" in e.js("Store.state.q")
    e.js("Store.reset()")
    e.js("Sync.syncNow()")
    assert e.js("Object.keys(Store.state.q).length") == 0 and e.remote()["q"] == {} and e.remote()["reset"] >= now
    # secondo dispositivo, già sincronizzato in passato, con una voce vecchia e una nuova
    d = Env(b, base, tokens=tok(), page=False)
    d.dbx.file = e.dbx.file
    d.ctx.add_init_script("if(!localStorage.getItem('ais-studio-v1')){localStorage.setItem('ais-studio-v1',%s);localStorage.setItem('ais-sync-stato','{\"reset\":0}')}" % json.dumps(state(q={"Q1": q(now - 1000), "Q2": q(now + 99999)})))
    d.page.goto(base); d.wait()
    assert list(d.js("Store.state.q")) == ["Q2"] and list(d.remote()["q"]) == ["Q2"]


def guasti(b, base):
    e = Env(b, base, tokens=tok()); e.wait()
    e.dbx.fail_next = (503, "guasto")
    s = e.js("Sync.syncNow()"); assert s["state"] == "errore" and "Riprovo" in s["error"], s
    e.dbx.fail_next = (401, {"error_summary": "missing_scope/", "error": {".tag": "missing_scope"}})
    s = e.js("Sync.syncNow()"); assert "permessi" in s["error"] and e.js("Sync.connected()"), s
    e.dbx.file = "{rotto"
    s = e.js("Sync.syncNow()"); assert "non è leggibile" in s["error"] and e.dbx.file == "{rotto", s
    assert e.js("Sync.disconnect()")["state"] == "scollegato"
    assert e.js("Object.keys(localStorage).filter(k => k.startsWith('ais-sync')).length") == 0


def service_worker(b, base, root):
    ctx = b.new_context(); p = ctx.new_page()
    p.goto(base)
    p.wait_for_function("navigator.serviceWorker.controller !== null", timeout=8000)
    chap = "new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'data/ch-%s.js'; s.onload = () => ok(1); s.onerror = () => ok(0); document.head.append(s); })"
    assert p.evaluate(chap % "V1_C01") == 1
    keys = "caches.open('ais-studio-%s').then(c => c.keys()).then(k => k.map(r => new URL(r.url).pathname))"
    sw = os.path.join(root, "sw.js"); t = open(sw).read(); ora = re.search(r"VERSION = '(\d+)'", t).group(1); poi = str(int(ora) + 1)
    k = p.evaluate(keys % ora)
    assert "/" in k and "/js/sync.js" in k and "/icons/calice-512.png" in k and "/data/ch-V1_C01.js" in k and "/js/quiz.js" not in k, k
    # senza rete: pagina (anche con parametri) e capitolo già aperto sì, capitolo mai aperto no
    ctx.set_offline(True)
    p.goto(base + "?code=x")
    assert p.evaluate("!!window.Store") and p.evaluate(chap % "V1_C01") == 1 and p.evaluate(chap % "V1_C02") == 0
    ctx.set_offline(False)
    # aggiornamento in background di un file
    with open(os.path.join(root, "data", "ch-V1_C01.js"), "w") as f: f.write("window.CAP = 2;")
    # (il browser può riusare per un giro la copia dello script che ha in memoria: si ricarica finché arriva la nuova)
    for giro in range(1, 16):
        p.goto(base); p.evaluate(chap % "V1_C01")
        if p.evaluate("window.CAP") == 2: break
        p.wait_for_timeout(500)
    assert p.evaluate("window.CAP") == 2
    print("       file aggiornato visibile alla visita", giro)
    # nuova versione: cache vecchia eliminata, capitoli conservati
    open(sw, "w").write(t.replace("VERSION = '%s'" % ora, "VERSION = '%s'" % poi))
    p.evaluate("navigator.serviceWorker.getRegistration().then(r => r.update()).then(() => 0)")
    for _ in range(40):
        if p.evaluate("caches.keys()") == ["ais-studio-" + poi]: break
        p.wait_for_timeout(200)
    assert p.evaluate("caches.keys()") == ["ais-studio-" + poi]
    assert "/data/ch-V1_C01.js" in p.evaluate(keys % poi)


def main():
    root = tempfile.mkdtemp(prefix="ais-prova-")
    for n in ("js/config.js", "js/store.js", "js/sync.js", "sw.js", "manifest.webmanifest"):
        os.makedirs(os.path.dirname(os.path.join(root, n)), exist_ok=True)
        shutil.copy(os.path.join(DIST, n), os.path.join(root, n))
    shutil.copytree(os.path.join(DIST, "icons"), os.path.join(root, "icons"))
    os.makedirs(os.path.join(root, "data"))
    for n in ("V1_C01", "V1_C02"):
        open(os.path.join(root, "data", "ch-%s.js" % n), "w").write("window.CAP = 1;")
    open(os.path.join(root, "index.html"), "w", encoding="utf-8").write(PAGE)
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]
    srv = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1", "-d", root], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    base, bad = "http://localhost:%d/" % port, 0
    tests = [senza_chiave, dentro_iframe, codice_e_primo_caricamento, ritorno_non_valido, unione_remoto_recente, rinnovo_su_401,
             rinnovo_alla_scadenza, rinnovo_rifiutato, senza_rete_e_ritorno, azzeramento_non_risorge, guasti]
    try:
        for _ in range(50):
            try: urllib.request.build_opener(urllib.request.ProxyHandler({})).open(base); break
            except OSError: time.sleep(.1)
        with sync_playwright() as pw:
            b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-proxy-server"])
            for t in tests + [lambda b, u: service_worker(b, u, root)]:
                name = t.__name__ if t in tests else "service_worker"
                try: t(b, base); print("OK    ", name)
                except Exception: bad += 1; print("ERRORE", name); traceback.print_exc()
            b.close()
    finally:
        srv.terminate(); srv.wait(); shutil.rmtree(root)
    print("Prove fallite: %d su %d" % (bad, len(tests) + 1))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())

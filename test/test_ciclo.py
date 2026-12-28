"""Icona della sincronizzazione nella barra, avvisi e Impostazioni, sull'app intera e con un Dropbox finto.
Uso: python3 test/test_ciclo.py [cartella per le immagini]"""
import functools, http.server, os, sys, threading
from playwright.sync_api import sync_playwright
from test_sync import DIST, Env, tok

IMG = sys.argv[1] if len(sys.argv) > 1 else None


class Quieto(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


def main():
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quieto, directory=DIST))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = "http://localhost:%d/" % srv.server_address[1]
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-proxy-server"])
        for w, h, tema in ((320, 640, "light"), (390, 844, "dark"), (1280, 800, "light")):
            e = Env(b, base, page=False)
            p = e.page
            p.set_viewport_size({"width": w, "height": h}); p.emulate_media(color_scheme=tema)
            stato = lambda s: p.wait_for_function("s => { const x = document.querySelector('#top [data-act=sincro] svg'); return x && x.dataset.ciclo === s; }", arg=s, timeout=9000)
            detto = lambda t: p.wait_for_function("t => { const x = document.getElementById('toast'); return x.classList.contains('on') && x.textContent.includes(t); }", arg=t, timeout=9000)
            foto = lambda n: IMG and p.screenshot(path=os.path.join(IMG, "wine-%s-%d.png" % (n, w)))
            p.goto(base); p.wait_for_function("window.App && App.view")
            stato("spenta")
            for v in ("progressi", "studia", "quiz"):
                p.evaluate("v => App.go(v)", v); p.wait_for_timeout(300)
                r = p.eval_on_selector("#top [data-act=sincro]", "x => { const a = x.getBoundingClientRect(), g = document.querySelector('#top [data-act=impostazioni]').getBoundingClientRect(); return [a.width >= 44, a.right <= g.left + 1, g.right <= innerWidth, document.documentElement.scrollWidth <= innerWidth]; }")
                assert r == [True] * 4, (w, v, r)
            p.evaluate("App.go('progressi')")
            p.click("#top [data-act=sincro]"); detto("non è ancora collegato"); foto("da-collegare")
            p.get_by_role("button", name="Collega Dropbox").click()
            detto("Dropbox collegato"); stato("ok"); foto("collegato")
            n = len(e.dbx.calls)
            p.click("#top [data-act=sincro]"); detto("Progressi allineati"); assert len(e.dbx.calls) > n
            e.js("Store.answer('Q9', true)"); stato("attesa"); stato("ok")
            p.reload(); detto("Progressi allineati"); stato("ok")
            e.ctx.set_offline(True); stato("rete"); p.click("#top [data-act=sincro]"); detto("senza rete")
            e.ctx.set_offline(False); stato("ok")
            e.dbx.fail_next = (400, {"error_summary": "altro"})
            p.click("#top [data-act=sincro]"); stato("errore"); detto("Non riesco"); foto("errore")
            p.click("#top [data-act=impostazioni]"); p.get_by_role("button", name="Sincronizza ora").click(); detto("Progressi allineati")
            p.get_by_role("button", name="Scollega").click(); detto("scollegato"); stato("spenta")
            errori = [x for x in e.logs if "Failed to load resource" not in x and "ERR_" not in x]
            assert errori == [], errori
            print("OK    ", w, tema)
        b.close()
    srv.shutdown()


if __name__ == "__main__":
    main()

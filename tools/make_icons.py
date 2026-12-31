#!/usr/bin/env python3
"""Genera le icone PNG dell'app: un calice di rosso su fondo vinaccia.
Il disegno sta qui sotto, su una tela di 64 x 64. Serve Playwright, come per le prove.
Uso: python3 tools/make_icons.py"""
import os
from playwright.sync_api import sync_playwright

FONDO, CHIARO, ROSSO = "#7A1F3D", "#FAF8F5", "#C22B4E"
CALICE = f"""<path d="M19 11h26c2.2 11-1.2 24.5-13 24.5S16.8 22 19 11z" fill="{CHIARO}"/>
<path d="M20.8 21.5c3.8-2 7.4-1.6 11.2 0s7.4 2 11.2 0c-.7 6.5-4.2 11-11.2 11s-10.5-4.5-11.2-11z" fill="{ROSSO}"/>
<path d="M32 35v16M23 52.5h18" stroke="{CHIARO}" stroke-width="3.6" stroke-linecap="round" fill="none"/>"""
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "dist", "icons")
# nome, lato, scala del calice (la maskable resta nella zona sicura).
# Se il disegno cambia, cambia anche i nomi: i telefoni aggiornano l'icona installata solo se cambia l'indirizzo.
ICONS = [("calice-192.png", 192, 1), ("calice-512.png", 512, 1),
         ("calice-maskable-512.png", 512, .88), ("calice-180.png", 180, 1)]

if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"))
        for name, side, scale in ICONS:
            page = browser.new_page(viewport={"width": side, "height": side})
            page.set_content(f"""<style>*{{margin:0}}svg{{display:block}}</style>
<svg xmlns="http://www.w3.org/2000/svg" width="{side}" height="{side}" viewBox="0 0 64 64">
<rect width="64" height="64" fill="{FONDO}"/>
<g transform="translate(32 32) scale({scale}) translate(-32 -32.6)">{CALICE}</g></svg>""")
            path = os.path.normpath(os.path.join(OUT, name))
            page.screenshot(path=path)
            page.close()
            print(path)
        browser.close()

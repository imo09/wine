#!/usr/bin/env python3
"""Prove della scheda di degustazione: python3 test/test_scheda.py"""
import functools, http.server, json, os, re, threading
from lxml import html as LH
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'test', 'shots')
os.makedirs(SHOTS, exist_ok=True)
fails, count = [], 0


def check(cond, msg):
    global count
    count += 1
    print(('ok    ' if cond else 'ERRORE ') + msg)
    if not cond:
        fails.append(msg)


def leggi(f):
    return open(os.path.join(ROOT, 'dist', f), encoding='utf8').read()


# ------------------------------------------------ dati: confronto con V2_AP, tabella per tabella
S = json.loads(re.search(r'^window\.AIS_SCHEDA = (\{.*\});$', leggi('data/scheda.js'), re.M).group(1))
ap = json.loads(re.search(r'\]\s*=\s*(\{.*\})\s*;?\s*$', leggi('data/ch-V2_AP.js'), re.S).group(1))['html']
sez = LH.fromstring('<div>' + ap + '</div>').find('section')
attesi = [[(r[0].text_content().strip(), [x.strip() for x in r[1].text_content().split(',')]) for r in t.iter('tr') if r[0].tag == 'td'] for t in sez.iter('table')]
check(len(attesi) == 4 == len(S['parti']), 'dati: quattro parti')
tot = 0
for p, tab in zip(S['parti'], attesi):
    serie = [(v, s) for v in p['voci'] for s in v['serie']]
    check(len(serie) == len(tab), 'dati: %s, %d righe come in V2_AP' % (p['titolo'], len(tab)))
    for (v, s), (nome, termini) in zip(serie, tab):
        tot += len(termini)
        ok = [t['t'] for t in s['termini']] == termini and nome.lower().startswith(v['titolo'].lower()) and (not v.get('nota') or v['nota'] in nome) \
            and all(x in nome.lower() for x in [s['titolo'].lower(), s.get('etichetta', '')])
        check(ok, 'dati: %s = %s' % (nome, ', '.join(termini)))
colori = {v['id']: v['colore'] for p in S['parti'] for v in p['voci']}
check([k for k, c in colori.items() if c == 'rosa'] == ['equilibrio', 'armonia'] and sum(c == 'rosso' for c in colori.values()) == 3 and
      [k for k, c in colori.items() if c == 'viola'] == ['consistenza'] and sum(c == 'verde' for c in colori.values()) == 2, 'dati: colori delle intestazioni')
for f in ('data/scheda.js', 'js/scheda.js', 'css/scheda.css'):
    check(not re.search('[\u2014\u00b7]', leggi(f)), 'caratteri vietati assenti in ' + f)


class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = 'http://127.0.0.1:%d/test/scheda_harness.html' % srv.server_port
SCALA = [t['id'] for t in S['parti'][0]['voci'][0]['serie'][0]['termini']]


def prova(b, nome, w, h, tel):
    pg = b.new_page(viewport={'width': w, 'height': h})
    err = []
    pg.on('pageerror', lambda e: err.append(str(e)))
    pg.on('console', lambda m: err.append(m.text) if m.type in ('error', 'warning') else None)
    c = lambda x, m: check(x, nome + ': ' + m)
    shot = lambda n, **k: (pg.wait_for_timeout(350), pg.screenshot(path=os.path.join(SHOTS, 'scheda-%s-%s.png' % (nome, n)), **k))
    vai = lambda p: pg.click('.sc-tab [data-parte-vai="%s"]' % p) if tel else None
    pan = '.sc-pan'
    pg.goto(URL)
    c(pg.locator('.sc-mod .sc-t').count() == tot, 'modulo montato con %d termini' % tot)
    c(pg.evaluate('document.documentElement.scrollWidth<=innerWidth'), 'nessuno scorrimento orizzontale')
    shot('esplora', full_page=True)

    # ogni parte, voce, serie e termine, con un clic vero
    vuoti, rifer, n, piccoli, larghi, coperti = [], [], 0, [], [], []
    for p in S['parti']:
        vai(p['id'])
        for el in pg.locator('.sc-p[data-parte="%s"] button:visible' % p['id']).all():
            att = el.evaluate('e=>e.dataset.apri||e.dataset.t||""')
            bb = el.bounding_box()
            if bb['height'] < 44 or bb['width'] < 44:
                piccoli.append(att)
            if el.evaluate("e=>[e,...e.querySelectorAll('span')].some(x=>x.scrollWidth>x.clientWidth+1&&getComputedStyle(x).display!='inline')"):
                larghi.append(att)
            if not att:
                continue
            el.click()
            n += 1
            t = pg.inner_text(pan + ' h3')
            d = pg.inner_text(pan + ' .sc-def')
            exp = pg.evaluate("i=>{for(const p of AIS_SCHEDA.parti){if(p.id==i)return p.titolo;for(const v of p.voci){if(v.id==i)return v.titolo;for(const s of v.serie){if('s:'+s.id==i)return s.titolo;for(const t of s.termini)if(t.id==i)return t.t}}}}", att)
            if t != exp or len(d) < 15 or not pg.locator(pan + ' .sc-fig svg').count():
                vuoti.append(att)
            pg.evaluate('chiamate.length=0')
            pg.click(pan + ' .sc-pt-f [data-testo-vai]')
            r = pg.evaluate("()=>{const o=chiamate[0];const c=AIS_INDEX.volumes.flatMap(v=>v.chapters).find(c=>c.id==o.ch);return !!c&&c.pars.some(p=>p.id==o.par)&&o.u.length>0&&chiamate.length==1}")
            if not r:
                rifer.append(att)
            if tel and pg.locator(pan).is_visible():
                coperti.append(att)
    c(n == 4 + 23 + 7 + tot, 'aperte %d spiegazioni (4 parti, 23 voci, 7 serie, %d termini)' % (n, tot))
    c(not vuoti, 'titolo, definizione e illustrazione presenti ovunque %s' % vuoti)
    c(not rifer, '"Apri nel testo" rimanda sempre a un paragrafo di AIS_INDEX %s' % rifer)
    c(not piccoli, 'bersagli di almeno 44 px %s' % piccoli)
    c(not larghi, 'nessun testo tagliato nel modulo %s' % larghi)
    if tel:
        c(not coperti, 'dopo "Apri nel testo" il foglio si chiude')

    # sovrimpressione: fuoco, Esc, precedente e successivo
    vai('visivo')
    pg.click('[data-t="velato"]')
    c(pg.evaluate("document.activeElement.id") == 'sc-pan-t', 'il fuoco passa al titolo')
    c(pg.get_attribute(pan, 'role') == ('dialog' if tel else 'region'), 'ruolo del pannello')
    pg.click(pan + ' [data-nav="dopo"]')
    c(pg.inner_text(pan + ' h3') == 'Abbastanza limpido', 'successivo')
    pg.click(pan + ' [data-nav="prima"]')
    c(pg.inner_text(pan + ' h3') == 'Velato', 'precedente')
    if tel:
        for _ in range(25):
            pg.keyboard.press('Tab')
        c(pg.evaluate("document.querySelector('.sc-pan').contains(document.activeElement)"), 'il fuoco resta nel foglio')
    pg.keyboard.press('Escape')
    c(not pg.locator(pan).is_visible() and pg.evaluate("document.activeElement.dataset.t") == 'velato', 'Esc chiude e restituisce il fuoco')
    if tel:
        pg.click('[data-t="limpido"]')
        pg.mouse.click(200, 20)
        c(not pg.locator(pan).is_visible(), 'il tocco fuori chiude')
    pg.click('[data-apri="consistenza"]')
    shot('consistenza')
    pg.keyboard.press('Escape')

    # interazioni
    vai('gusto')
    pg.click('[data-apri="equilibrio"]')
    pg.click('[data-bil="caldo"]')
    c('morbidezze' in pg.inner_text(pan + ' .sc-esito') and '-11' in pg.locator('.sc-asta').get_attribute('style'), 'bilancia: il caldo pesa sulle morbidezze')
    shot('equilibrio')
    pg.keyboard.press('Escape')
    pg.click('[data-apri="persistenza"]')
    pg.click('[data-crono]')
    pg.wait_for_timeout(1300)
    pg.click('[data-crono]')
    c('moderatamente persistente' in pg.inner_text(pan + ' .sc-esito'), 'cronometro: pochi secondi')
    pg.keyboard.press('Escape')

    # testo spento
    vai('visivo')
    pg.click('[data-testo]')
    c(pg.evaluate("[...document.querySelectorAll('.sc-mod .sc-tx')].every(e=>!e.textContent)") and pg.locator('.sc-vh:visible').count() > 0, 'testo spento: caselle vuote, titoli presenti')
    c(pg.evaluate("[...document.querySelectorAll('.sc-mod .sc-t')].every(e=>/nascosto/.test(e.getAttribute('aria-label')))"), 'caselle nascoste etichettate')
    shot('spento')
    pg.click('.sc-mod [data-t="brillante"]')
    c(pg.inner_text('.sc-mod [data-t="brillante"]') == 'Brillante' and pg.inner_text('.sc-mod [data-t="velato"]') == '', 'il tocco rivela solo quel termine')
    pg.click('[data-apri="limpidezza"]')
    c(pg.locator(pan + ' .sc-rt.sc-nas').count() == 4, 'anche nella spiegazione i termini restano nascosti')
    pg.click(pan + ' [data-riga="velato"]')
    c('Velato' in pg.inner_text(pan + ' [data-riga="velato"]'), 'si rivela anche dalla spiegazione')
    pg.keyboard.press('Escape')
    pg.click('[data-testo]')
    c(pg.inner_text('.sc-mod [data-t="limpido"]') == 'Limpido', 'testo riacceso')

    # filtro
    off = lambda s: pg.locator(s + '.sc-off').count() == 1
    pg.click('[data-v="bianco"]')
    pg.click('[data-v="fermo"]')
    c(not off('[data-serie="bianchi"]') and off('[data-serie="rose"]') and off('[data-serie="rossi"]'), 'filtro bianco')
    c(not off('[data-voce="consistenza"]') and off('[data-voce="effervescenza-vista"]') and off('[data-voce="effervescenza-gusto"]'), 'filtro fermo')
    pg.click('[data-v="mosso"]')
    c(off('[data-voce="consistenza"]') and not off('[data-voce="effervescenza-vista"]') and not off('[data-voce="effervescenza-gusto"]'), 'filtro spumante o frizzante')
    pg.click('[data-v="rosso"]')
    c(off('[data-serie="bianchi"]') and not off('[data-serie="rossi"]'), 'filtro rosso')
    shot('filtro', full_page=True)
    pg.click('[data-v="rosso"]')
    pg.click('[data-v="mosso"]')
    c(pg.locator('.sc-mod .sc-off').count() == 0, 'filtro tolto')

    # compilazione
    pg.click('[data-modo="compila"]')
    scelte = [('visivo', ['cristallino', 'paglierino', 'num-numerose', 'vel-lenta', 'gra-fini', 'per-persistenti']), ('olfattivo', ['oi-intenso', 'fruttato', 'pasticceria', 'co-complesso', 'qo-ottimo']),
              ('gusto', ['secco', 'fresco', 'tenace', 'sapido', 'vivace', 'medio-corpo', 'equilibrato', 'persistente']), ('finali', ['pronto', 'armonico', 'qc-ottimo'])]
    for p, ids in scelte:
        vai(p)
        for i in ids:
            pg.click('.sc-mod [data-t="%s"]' % i)
    rie = pg.inner_text('.sc-rie')
    for x in ('Righe compilate: 21 su 25', 'Il vino è cristallino e paglierino. Le catenelle sono numerose, l\'ascesa è lenta e le bollicine sono fini e persistenti.', 'Famiglie riconosciute: fruttato, pasticceria/panificazione',
              'Effervescenza vivace', 'Qualità complessiva: ottimo', 'riscontrabile solo in altre tipologie'):
        c(x in rie, 'riepilogo: ' + x)
    shot('compila', full_page=True)
    vai('visivo')
    pg.click('.sc-mod [data-t="limpido"]')
    c(pg.locator('.sc-v[data-voce="limpidezza"] .sc-sel').count() == 1, 'un solo termine per voce')
    c(pg.locator('.sc-mod [data-t="viscoso"]').is_disabled(), 'consistenza non selezionabile con uno spumante')
    pg.click('[data-azzera]')
    c('Righe compilate: 0' in pg.inner_text('.sc-rie') and pg.locator('.sc-sel').count() == 0, 'azzera')
    pg.click('[data-ripristina]')
    c('Righe compilate: 21' in pg.inner_text('.sc-rie'), 'annulla l\'azzeramento')
    pg.evaluate("()=>{Scheda.unmount();Scheda.mount(document.getElementById('s'),{openText:o=>chiamate.push(o)})}")
    c('Righe compilate: 21' in pg.inner_text('.sc-rie'), 'la compilazione resta in memoria dopo aver cambiato vista')

    # mettiti alla prova
    pg.click('[data-modo="prova"]')
    shot('prova-scelta')
    pg.click('[data-prova="limpidezza"]')
    for i in [SCALA[1], SCALA[0]] + SCALA[2:]:
        pg.click('[data-metti="%s"]' % i)
    shot('prova')
    pg.click('[data-verifica]')
    c('3 su 5' in pg.inner_text('.sc-punti') and pg.locator('.sc-r-ko').count() == 2, 'prova con due errori: 3 su 5')
    shot('prova-esito')
    pg.click('.sc-prova .sc-az [data-prova="limpidezza"]')
    pg.click('[data-metti="%s"]' % SCALA[2])
    pg.click('[data-togli="0"]')
    pg.click('[data-metti="%s"]' % SCALA[0])
    pg.click('[data-rivela]')
    for i in SCALA[2:]:
        pg.click('[data-metti="%s"]' % i)
    pg.click('[data-verifica]')
    c('4 su 5' in pg.inner_text('.sc-punti') and '1 rivelato' in pg.inner_text('.sc-punti'), 'prova con un termine rivelato: 4 su 5')
    pg.click('[data-prova-esci]')
    c('4 su 5' in pg.inner_text('.sc-pv[data-prova="limpidezza"]'), 'esito ricordato nell\'elenco')

    # tema scuro, movimento ridotto, smontaggio
    pg.click('[data-modo="esplora"]')
    pg.emulate_media(color_scheme='dark', reduced_motion='reduce')
    pg.evaluate("Scheda.open('velocita');Scheda.open('vel-lenta')")
    c(pg.evaluate("[...document.querySelectorAll('.sc-cat')].length>0&&[...document.querySelectorAll('.sc-cat')].every(e=>getComputedStyle(e).animationName=='none')"), 'animazioni ferme con movimento ridotto')
    shot('scuro')
    pg.evaluate('Scheda.unmount()')
    pg.keyboard.press('Escape')
    c(pg.evaluate("!document.getElementById('s').innerHTML&&!document.documentElement.classList.contains('sc-lock')"), 'smontaggio pulito')
    c(not err, 'nessun errore in console %s' % err)
    pg.close()


try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        prova(b, 'telefono', 390, 844, True)
        prova(b, 'tablet', 1180, 820, False)
        for w in (360, 768, 960):
            g = b.new_page(viewport={'width': w, 'height': 900})
            g.goto(URL)
            check(g.evaluate("document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll('.sc-mod button')].every(e=>e.scrollWidth<=e.clientWidth+1)"), 'larghezza %d: niente fuori dai bordi' % w)
            g.screenshot(path=os.path.join(SHOTS, 'scheda-%d.png' % w))
            g.close()
        b.close()
finally:
    srv.shutdown()
print('\n%d controlli, %d errori' % (count, len(fails)))
raise SystemExit(1 if fails else 0)

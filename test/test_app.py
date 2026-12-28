#!/usr/bin/env python3
"""Prova della parte APP: Progressi, Studia, strumenti sul testo, navigazione, pannello.
Uso: python3 test/test_app.py [--quiz-vero]   (senza opzione il modulo quiz è sostituito da uno stub di prova)"""
import os, subprocess, sys, socket, time, urllib.request
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
DIST = os.path.join(HERE, '..', 'dist')
SHOTS = os.path.join(HERE, 'shots')
REAL = '--quiz-vero' in sys.argv
os.makedirs(SHOTS, exist_ok=True)
STUB = """window.__quiz=[];window.Quiz={
 mount(el,p){__quiz.push(['mount',JSON.stringify(p)]);el.innerHTML='<div class="page"><h1>Quiz di prova</h1></div>';},
 mountPanel(el,o){__quiz.push(['mountPanel',JSON.stringify(o.pars)]);window.__onClose=o.onClose;el.innerHTML='<div style="padding:16px">Domanda di prova</div>';},
 unmount(){__quiz.push(['unmount'])}};"""
SCHEDA = """window.__sch=[];window.Scheda={mount(el,o){__sch.push('mount');window.__open=o.openText;el.innerHTML='<h2>Scheda di prova</h2>'},unmount(){__sch.push('unmount')}};"""
fails = []
n = 0

def ok(cond, name):
    global n
    n += 1
    print(('OK   ' if cond else 'ERR  ') + name, flush=True)
    if not cond:
        fails.append(name)

def sect(pid):
    return f'document.getElementById("{pid}")'

SELECT = """([par, i, a, j, z]) => {
  const bs=[...document.getElementById(par).querySelectorAll('[data-u]')];
  const at=(b,k)=>{const w=document.createTreeWalker(b,4);let n;while(n=w.nextNode()){if(k<=n.length)return [n,k];k-=n.length}};
  bs[i].scrollIntoView({block:'center'});
  const r=document.createRange(); r.setStart(...at(bs[i],a)); r.setEnd(...at(bs[j],z));
  const s=getSelection(); s.removeAllRanges(); s.addRange(r); return r.toString(); }"""

def run(p, name, w, h, touch, base):
    print(f'--- {name} {w}x{h}')
    wide = w >= 900
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox', '--disable-background-networking', '--disable-component-update', '--disable-sync'])
    cx = b.new_context(viewport={'width': w, 'height': h}, has_touch=touch, is_mobile=touch and not wide, device_scale_factor=2 if not wide else 1, service_workers='block')
    pg = cx.new_page()
    pg.set_default_timeout(8000)
    errs = []
    # il modulo della scheda di degustazione è sostituito da uno stub (il modulo vero si prova in scheda_vera)
    pg.route('**/js/scheda.js', lambda r: r.fulfill(body=SCHEDA, content_type='text/javascript'))
    pg.route('**/css/scheda.css', lambda r: r.fulfill(body='', content_type='text/css'))
    pg.route('**/data/scheda.js', lambda r: r.fulfill(body='', content_type='text/javascript'))
    pg.on('pageerror', lambda e: errs.append(str(e)))
    # l'avviso sul service worker nasce dal blocco impostato in questa prova, non dall'app
    pg.on('console', lambda m: errs.append(m.text + ' ' + str(m.location)) if m.type in ('error', 'warning') and 'blocked by Playwright' not in m.text else None)
    if not REAL:
        pg.route('**/js/quiz.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
        pg.route('**/css/quiz.css', lambda r: r.fulfill(body='', content_type='text/css'))
    shot = lambda s: pg.screenshot(path=os.path.join(SHOTS, f'app-{name}-{s}.png'))
    ev = pg.evaluate
    press = (lambda l: l.tap()) if touch else (lambda l: l.click())
    shot2 = lambda s: pg.screenshot(path=os.path.join(SHOTS, f'app2-{name}-{s}.png'))
    def tool(act):
        l = pg.locator(f'#top [data-act={act}]')
        if not l.is_visible():
            press(pg.locator('#top [data-act=altro]')); l = pg.locator(f'.sheet [data-act={act}]')
        press(l)

    # durante un test vero la barra è nascosta sul telefono: si passa dall'API
    nav = lambda v: pg.locator(f'#nav a[data-view={v}]').click() if wide or not REAL else ev(f"App.go('{v}')")
    pg.goto(base)
    pg.wait_for_selector('.card')
    ok(ev('App.view') == 'progressi', 'pagina iniziale Progressi')
    ok(pg.locator('.vol-sel button').count() == 3 and pg.locator('.card').count() == 13, '2 volumi e la scheda a parte, 13 capitoli nel Vol. 1')
    ok('su 2080' in pg.locator('.overall').inner_text() and '297' in pg.locator('.overall').inner_text(), 'misure generali su 297 paragrafi e 2080 domande, senza separatore')
    shot('progressi')
    press(pg.locator('.vol-sel button').nth(1))
    ok(pg.locator('.card').count() == 9, '9 schede nel Vol. 2')
    ok(pg.locator('.card[data-ch=V2_GL] .meter').count() == 1, 'Glossario senza barra Quiz')
    press(pg.locator('.vol-sel button').nth(0))
    press(pg.locator('.card[data-ch=V1_C11] .card-h'))
    ok(pg.locator('.card[data-ch=V1_C11] .part').count() == 4, 'scheda aperta: 3 parti e recap')
    pg.locator('.card[data-ch=V1_C11]').scroll_into_view_if_needed()
    ev("document.querySelector('.card[data-ch=V1_C11]').scrollIntoView()")
    shot('scheda')
    press(pg.locator('.card[data-ch=V1_C11] .part').nth(0).get_by_role('button', name='Quiz'))
    if not REAL:
        ok(ev('__quiz.at(-1)[1]') == '{"run":{"src":"V1_C11_P1"}}', 'quiz della parte: parametri')
    nav('progressi')
    press(pg.get_by_role('button', name='Quiz del capitolo')); pg.wait_for_timeout(500)
    if REAL:
        ok(pg.locator('#v-quiz').get_by_text('Scegli i paragrafi').count() > 0 and pg.locator('#nav').is_visible(), 'quiz del capitolo: raccolta aperta sul capitolo')
        shot('quiz-capitolo')
    else:
        ok(ev('__quiz.at(-1)[1]') == '{"ch":"V1_C11"}', 'quiz del capitolo: parametri')
    nav('progressi')
    press(pg.locator('.card[data-ch=V1_C11] .part').nth(3).get_by_role('button', name='Quiz')); pg.wait_for_timeout(500)
    if REAL:
        ok(ev('Quiz.running()') and pg.locator('#nav').is_visible() == wide, 'recap avviato, barra in basso nascosta sul telefono')
        shot('quiz-recap')
    else:
        ok(ev('__quiz.at(-1)[1]') == '{"run":{"src":"V1_C11_R"}}', 'recap: parametri')
    nav('progressi')
    press(pg.get_by_role('button', name='Studia il capitolo'))
    pg.wait_for_selector('.rd-art[data-ch=V1_C11]')
    ok(ev('location.hash') == '#studia', 'apertura di V1_C11 in Studia')
    pg.wait_for_timeout(300)
    shot('studia-inizio')
    ok(ev("document.documentElement.scrollWidth <= innerWidth"), 'nessuno scorrimento orizzontale della pagina')

    barra(pg, ev, ok, shot2, tool, press, wide, nav)

    # modalità
    P = 'v1-p11-1'
    ev(f"Reader.jumpTo({sect(P)})"); pg.wait_for_timeout(1200)
    top = ev(f"{sect(P)}.getBoundingClientRect().top - document.getElementById('top').offsetHeight")
    ok(abs(top - 10) < 4, f'salto al paragrafo sotto la barra ({top:.0f})')
    shot('completa')
    ev(f"Reader.jumpTo({sect(P)}.querySelector('.fold'))"); pg.wait_for_timeout(700)
    shot('completa-schema')
    ev(f"Reader.jumpTo({sect(P)}.querySelector('.fold[data-kind=tab]'))"); pg.wait_for_timeout(700)
    shot('completa-tabella')
    vis = f"[...{sect(P)}.children].filter(x=>x.getClientRects().length).map(x=>x.className.split(' ')[0]||x.nodeName)"
    ok(ev(f"{sect(P)}.querySelector('.wfig svg').getClientRects().length") == 1, 'completa: schema aperto')
    press(pg.get_by_role('button', name='Lettura veloce')); pg.wait_for_timeout(900)
    v = ev(vis)
    ok(set(v) <= {'par-t', 'pri', 'ricorda', 'fold', 'par-foot'} and 'ricorda' in v, f'veloce: solo sintesi {v}')
    ok(ev(f"{sect(P)}.querySelector('.wfig svg').getClientRects().length") == 0, 'veloce: schema chiuso')
    ok(ev(f"{sect(P)}.getBoundingClientRect().top < innerHeight && {sect(P)}.getBoundingClientRect().bottom > 0"), 'cambio modalità: resta sul paragrafo')
    shot('veloce')
    press(pg.locator(f'#{P} .fold-btn').first)
    ok(ev(f"{sect(P)}.querySelector('.wfig svg').getClientRects().length") == 1, 'veloce: schema espanso')
    press(pg.locator(f'#{P} .fold-btn').first)

    # vista ingrandita
    press(pg.locator(f'#{P} .fold[data-kind=fig] .fold-zoom').first)
    pg.wait_for_selector('.zoom svg')
    w0 = ev("document.querySelector('.z-inner').offsetWidth")
    shot('zoom-schema')
    press(pg.get_by_role('button', name='Aumenta')); w1 = ev("document.querySelector('.z-inner').offsetWidth")
    ok(w1 > w0, f'zoom schema + ({w0} -> {w1})')
    press(pg.get_by_role('button', name='Riduci')); press(pg.get_by_role('button', name='Riduci'))
    ok(ev("document.querySelector('.z-inner').offsetWidth") < w0 or wide, 'zoom schema -')
    ok(ev("(()=>{const s=document.querySelector('.z-stage');s.scrollTo(50,50);return document.getElementById('app').inert})()"), 'sfondo inerte')
    pg.keyboard.press('Escape')
    ok(pg.locator('.zoom').count() == 0 and ev("document.activeElement.className") == 'fold-zoom', 'Esc chiude e rende il fuoco')
    press(pg.locator(f'#{P} .fold[data-kind=tab] .fold-zoom').first)
    pg.wait_for_selector('.zoom table')
    shot('zoom-tabella')
    press(pg.locator('.z-close'))
    ok(pg.locator('.zoom').count() == 0, 'tabella ingrandita e chiusa con il pulsante')
    press(pg.locator(f'#{P} .full-btn')); pg.wait_for_timeout(900)
    ok(ev('Reader.mode') == 'completa', '"Leggi tutto" torna alla completa')

    # evidenziazione
    txt = ev(f"{sect(P)}.textContent.length")
    sel = ev(SELECT, [P, 0, 4, 0, 60]); pg.wait_for_selector('.pop [data-act=evidenzia]')
    shot('selezione')
    box = pg.locator('.pop').bounding_box()
    ok(box['x'] >= 0 and box['x'] + box['width'] <= w and box['y'] > 0 and box['y'] + box['height'] <= h, 'pulsante flottante dentro lo schermo')
    press(pg.locator('.pop [data-act=evidenzia]'))
    j = "[...document.querySelectorAll('mark.hl')].map(m=>m.textContent).join('')"
    ok(ev(j) == sel.strip(), 'evidenziazione in un blocco')
    ev(SELECT, [P, 2, 10, 4, 25]); pg.wait_for_selector('.pop [data-act=evidenzia]')
    press(pg.locator('.pop [data-act=evidenzia]'))
    cnt = ev("Store.list('hl','V1_C11').length")
    ok(cnt >= 4, f'selezione su più blocchi: una voce per blocco ({cnt} in tutto)')
    ev(SELECT, [P, 0, 30, 0, 90]); pg.wait_for_selector('.pop [data-act=evidenzia]')
    press(pg.locator('.pop [data-act=evidenzia]'))
    ok(ev("Store.list('hl','V1_C11').length") == cnt, 'sovrapposizione: voci unite')
    ok(ev(f"{sect(P)}.textContent.length") == txt, 'testo invariato dopo le evidenziazioni')
    shot('evidenziato')
    before = ev(j)
    ev("Store.update(s=>{const k=Object.keys(s.hl).find(k=>!s.hl[k].del);s.hl[k].start+=7;s.hl[k].end+=7})")

    # note
    tool('nota')
    b2 = pg.locator(f'#{P} [data-u]').nth(1); b2.scroll_into_view_if_needed()
    ev(f"{sect(P)}.querySelectorAll('[data-u]')[1].scrollIntoView({{block:'center'}})"); pg.wait_for_timeout(200)
    shot('modo-nota')
    press(b2)
    pg.locator('.sheet textarea').fill('Prima nota\nseconda riga')
    shot('nota-editor')
    press(pg.locator('[data-act=salva-nota]'))
    ok(pg.locator(f'#{P} .note-x').inner_text() == 'Prima nota\nseconda riga', 'nota aggiunta sotto il blocco')
    press(pg.locator('.note [data-n=mod]')); pg.locator('.sheet textarea').fill('Nota corretta'); press(pg.locator('[data-act=salva-nota]'))
    ok(pg.locator('.note-x').inner_text() == 'Nota corretta', 'nota modificata')
    shot('nota')
    pg.reload(); pg.wait_for_selector('.rd-art[data-ch=V1_C11] mark.hl', state='attached'); pg.wait_for_timeout(900)
    ok(ev(j) == before, 'evidenziazioni ritrovate dopo la ricarica (anche con offset spostato)')
    ok(pg.locator('.note-x').inner_text() == 'Nota corretta', 'nota ritrovata dopo la ricarica')
    ok(ev(f"(()=>{{const r={sect(P)}.getBoundingClientRect();return r.top<innerHeight&&r.bottom>0}})()"), 'riapre l\'ultimo punto')
    tool('note')
    ok(pg.locator('.rows-n li').count() == cnt + 1, 'Le mie note: elenco')
    shot('mie-note')
    press(pg.locator('.rows-n li button').first); pg.wait_for_timeout(700)
    ok(pg.locator('.sheet').count() == 0 and pg.locator('.flash').count() == 1, 'salto dalla nota al punto')
    ev("document.querySelector('.note').scrollIntoView({block:'center'})"); pg.wait_for_timeout(200)
    press(pg.locator('.note [data-n=del]')); shot('conferma'); press(pg.locator('.dialog .btn-danger'))
    pg.wait_for_timeout(100)
    ok(pg.locator('.note').count() == 0 and ev("Store.list('notes').length") == 0, 'nota cancellata con conferma')
    ev("document.querySelector('mark.hl').scrollIntoView({block:'center'})"); pg.wait_for_timeout(200)
    press(pg.locator('mark.hl').first); press(pg.locator('.pop [data-act=togli]'))
    ok(ev("Store.list('hl','V1_C11').length") == cnt - 1, 'evidenziazione tolta')

    # letto automatico
    ev("Store.update(s=>{s.read={}},'reset')")
    ev(f"Reader.jumpTo({sect('v1-p11-3')})"); pg.wait_for_timeout(2600)
    ok(ev("Object.keys(Store.state.read).length") == 0, 'il salto non segna paragrafi')
    pg.mouse.move(w / 2, h / 2)
    for _ in range(12):
        pg.mouse.wheel(0, 900); pg.wait_for_timeout(60)
    ok(ev("Object.keys(Store.state.read).length") == 0, 'lo scorrimento veloce non segna paragrafi')
    ev(f"document.querySelector('#v1-p11-2 .par-end').scrollIntoView({{block:'center'}})"); pg.wait_for_timeout(1900)
    if not ev("Store.isRead('v1-p11-2')"):
        pg.mouse.wheel(0, 5); pg.wait_for_timeout(1900)
    ok(ev("Store.isRead('v1-p11-2')"), 'paragrafo letto in automatico alla fine')
    ev(f"document.querySelector('#v1-p11-2 .par-end').scrollIntoView({{block:'center'}})"); pg.wait_for_timeout(200)
    shot('letto')
    press(pg.locator('#v1-p11-2 .read-btn')); pg.wait_for_timeout(2000)
    ok(not ev("Store.isRead('v1-p11-2')"), 'segno tolto a mano, non rimesso da solo')
    press(pg.locator('#v1-p11-2 .read-btn'))
    ok(ev("Store.isRead('v1-p11-2')") and pg.locator('#v1-p11-2 .read-btn').inner_text() == 'Paragrafo letto', 'segno messo a mano')

    marcatore(pg, ev, ok, shot2, tool, press, wide, touch, P)
    segnalibri(pg, ev, ok, shot2, tool, press, wide, nav, P)

    # integrazioni, ricerca, indice, collegamenti
    g = pg.locator(f'#{P} .integ').first
    press(g.locator('.integ-btn')); ok(g.locator('.integ-fonte').is_visible(), 'integrazione aperta')
    shot('integrazione')
    tool('cerca'); pg.locator('.sheet input').fill('benedictine'); pg.wait_for_timeout(400)
    r = pg.locator('.res li').count()
    ok(r > 2, f'ricerca senza accenti: {r} risultati'); shot('ricerca')
    press(pg.locator('.res li button').nth(1)); pg.wait_for_timeout(900)
    ok(ev("(()=>{const r=document.querySelector('.flash').getBoundingClientRect();return r.top>0&&r.top<innerHeight})()"), 'salto al risultato')
    tool('indice'); shot('indice')
    ok(pg.locator('.sheet .rows li').count() == 14, 'indice del capitolo')
    pg.keyboard.press('Escape')
    press(pg.locator('.rd-title')); shot('capitoli'); press(pg.locator('.sheet [data-ch=V1_C10]'))
    pg.wait_for_selector('.rd-art[data-ch=V1_C10]')
    link = ev("(()=>{for(const a of document.querySelectorAll('a.ilink')){const t=Data.target(a.dataset.target);if(t&&t.ch!=='V1_C10'&&t.par){a.id='LK';return t}}})()")
    if link:
        ev("document.getElementById('LK').scrollIntoView({block:'center'})"); pg.wait_for_timeout(300)
        press(pg.locator('#LK')); pg.wait_for_selector(f".rd-art[data-ch={link['ch']}]"); pg.wait_for_timeout(1000)
        ok(ev(f"Math.abs({sect(link['par'])}.getBoundingClientRect().top - document.getElementById('top').offsetHeight - 10) < 4"), f"collegamento verso {link['ch']}")
        shot('ritorno')
        press(pg.locator('.bp-go')); pg.wait_for_selector('.rd-art[data-ch=V1_C10]'); ok(True, 'Torna al punto')
    ok(ev("(()=>{const c=Data.parById('v1-p10-8');Data.parWithKids('v1-p10-8').slice(1).forEach(k=>Store.markRead(k));return Progress.isRead('v1-p10-8')&&Progress.chapter('V1_C10').read>=3})()"), 'paragrafo contenitore letto con i figli')

    # openText da Quiz
    nav('quiz')
    ev("App.openText({ch:'V1_C11', par:'v1-p11-1', u:['V1.11.1-021']})")
    pg.wait_for_selector('.flash'); pg.wait_for_timeout(900)
    ok(ev("(()=>{const f=document.querySelector('.flash'),r=f.getBoundingClientRect();return f.dataset.u.split(',').includes('V1.11.1-021')&&f.closest('.par').id==='v1-p11-1'&&r.top>=document.getElementById('top').offsetHeight&&r.top<innerHeight*.6})()"), 'openText porta al blocco giusto')
    shot('opentext')
    ok('quiz' in pg.locator('.bp-go').inner_text(), 'pulsante "Torna al quiz"')
    ev("App.go('studia',{mode:'veloce'})")
    ev("App.openText({ch:'V1_C11', par:'v1-p11-1', u:['V1.11.1-021']})"); pg.wait_for_timeout(900)
    ok(ev("document.querySelector('.flash').getClientRects().length>0 && Store.state.prefs.mode==='veloce'"), 'openText dalla veloce mostra il passaggio')
    ev("Reader.setMode('completa', true)")

    # unione da un altro dispositivo: posizione e contenuto
    ev("document.querySelector('#v1-p11-5').scrollIntoView()"); pg.wait_for_timeout(500)
    k = ev("""async()=>{const el=document.querySelector('#v1-p11-5 [data-u]'),y=el.getBoundingClientRect().top;
      Store.merge({read:{'v1-p11-2':{t:Date.now()+9,on:true}},q:{},hl:{},notes:{nx:{ch:'V1_C11',par:'v1-p11-1',block:'V1.11.1-001',text:'Da un altro dispositivo\\n\\n\\nriga',t:Date.now()+9}}});
      await new Promise(r=>setTimeout(r,300));return [Math.abs(el.getBoundingClientRect().top-y),document.querySelectorAll('.note').length]}""")
    ok(k[0] < 3 and k[1] == 1, f'unione: nota comparsa, posizione ferma {k}')

    # quiz sul paragrafo
    ev("document.querySelector('#v1-p11-1 .quiz-btn').scrollIntoView({block:'center'})"); pg.wait_for_timeout(300)
    w0 = ev("document.querySelector('.rd-art').offsetWidth"); m0 = ev("document.getElementById('v-studia').offsetWidth")
    press(pg.locator('#v1-p11-1 .quiz-btn')); pg.wait_for_timeout(700)
    if wide:
        ok(pg.locator('#qpanel').is_visible() and ev("document.getElementById('v-studia').offsetWidth") < m0, 'pannello quiz aperto a destra')
        if not REAL:
            ok(ev("__quiz.at(-1).join()") == 'mountPanel,["v1-p11-1"]', 'pannello: parametri')
        shot('pannello')
        ev("App.openText({ch:'V1_C11', par:'v1-p11-1', u:['V1.11.1-021']})"); pg.wait_for_timeout(900)
        ok(pg.locator('#qpanel').is_visible() and pg.locator('.flash').count() == 1, 'openText col pannello aperto')
        press(pg.locator('#qpanel button:visible', has_text='Chiudi').first); pg.wait_for_timeout(500)
        if REAL and pg.locator('.dialog').count():
            press(pg.locator('.dialog .btn-main, .dialog .btn-danger').last); pg.wait_for_timeout(500)
        ok(not pg.locator('#qpanel').is_visible() and ev("document.querySelector('.rd-art').offsetWidth") == w0, 'pannello chiuso, testo a tutta larghezza')
    else:
        ok(ev('App.view') == 'quiz', 'telefono: quiz a tutto schermo')
        if not REAL:
            ok(ev('__quiz.at(-1)[1]') == '{"run":{"pars":["v1-p11-1"]}}', 'telefono: parametri')

    # impostazioni, tema scuro, importazione, azzeramento
    nav('progressi')
    ev("(()=>{Store.answer('V1_C11_P1-01',true);Store.answer('V1_C11_P1-02',false)})()"); pg.wait_for_timeout(200)
    ok('1 domanda' in pg.locator('.ripasso').inner_text(), 'riga Ripasso errori')
    x = ev("[Progress.part('V1_C11_P1').okq,Progress.part('V1_C11_P1').done,Progress.chapter('V1_C11').okq,Progress.overall().okq,Progress.chapter('V1_C11').state]")
    ok(x == [1, 2, 1, 1, 'in-corso'], f'conteggi quiz {x}')
    ok(pg.locator('#v-progressi .settings').count() == 0, 'impostazioni non più in fondo a Progressi')
    tool('impostazioni'); press(pg.locator('.settings [data-v=dark]')); pg.wait_for_timeout(150)
    ok(pg.locator('.settings [data-v=dark]').get_attribute('aria-pressed') == 'true', 'scelta del tema mostrata nelle Impostazioni')
    ok(ev("document.documentElement.dataset.theme") == 'dark', 'tema scuro'); ev("document.querySelector('.settings').scrollIntoView()"); pg.wait_for_timeout(200)
    shot('impostazioni-scuro'); shot2('impostazioni-scuro')
    pg.keyboard.press('Escape')
    ev("scrollTo(0,0)"); shot('progressi-scuro')
    ev("App.go('studia',{ch:'V1_C11',par:'v1-p11-1',jump:true})"); pg.wait_for_timeout(900)
    ev(f"Reader.jumpTo({sect(P)}.querySelector('.fold'))"); pg.wait_for_timeout(600); shot('studia-scuro')
    nav('progressi')
    t = ev('Store.exportText()'); tool('impostazioni')
    press(pg.get_by_role('button', name='Azzera i progressi')); press(pg.locator('.dialog .btn-danger')); pg.wait_for_timeout(200)
    ok(ev("Progress.overall().done + Progress.overall().read") == 0, 'azzeramento con conferma')
    press(pg.get_by_role('button', name='Importa')); pg.locator('.sheet textarea').fill('x'); press(pg.locator('.sheet:not(:has(#sync-text)) .btn-main'))
    ok(pg.locator('.sheet .err').inner_text() != '', 'importazione: errore spiegato')
    pg.locator('.sheet textarea').fill(t); press(pg.locator('.sheet:not(:has(#sync-text)) .btn-main')); pg.wait_for_timeout(200)
    ok(ev("Progress.overall().done") == 2, 'importazione riuscita')

    ev("Sync.connected=()=>true"); press(pg.get_by_role('button', name='Azzera i progressi'))
    ok('tutti i dispositivi' in pg.locator('.dialog').inner_text(), 'azzeramento: avviso con Dropbox collegato')
    pg.keyboard.press('Escape'); ev("Sync.connected=()=>false"); pg.keyboard.press('Escape')
    ok(pg.locator('.sheet').count() == 0, 'Esc chiude un pannello alla volta')

    # capitolo non caricato
    pg.route('**/data/ch-V2_C05.js', lambda r: r.abort())
    ev("App.go('studia',{ch:'V2_C05'})"); pg.wait_for_selector('.box-na')
    ok('Senza rete' in pg.locator('.box-na').inner_text(), 'capitolo non caricato: messaggio'); shot('errore-capitolo')
    pg.unroute('**/data/ch-V2_C05.js'); errs[:] = [e for e in errs if 'ch-V2_C05' not in e]
    press(pg.get_by_role('button', name='Riprova')); pg.wait_for_selector('.rd-art[data-ch=V2_C05]'); ok(True, 'Riprova carica il capitolo')

    # tutti i capitoli si aprono
    bad = ev("""async()=>{const bad=[];for(const c of Data.chapters()){App.go('studia',{ch:c.id,mode:'completa',jump:true});
      for(let i=0;i<100&&!document.querySelector('.rd-art[data-ch='+c.id+']');i++)await new Promise(r=>setTimeout(r,50));
      const a=document.querySelector('.rd-art[data-ch='+c.id+']');if(!a||a.querySelectorAll('.par').length!==c.pars.length)bad.push(c.id);
      if(document.documentElement.scrollWidth>innerWidth)bad.push(c.id+' largo')}return bad}""")
    ok(bad == [], f'i 22 capitoli si aprono {bad}')

    # quiz e sync mancanti
    ev("window.Quiz=undefined;App.go('quiz')")
    ok('Sezione non disponibile' in pg.locator('#v-quiz').inner_text(), 'senza Quiz: riquadro di avviso')
    ev("window.Quiz={mount(){throw new Error('x')}};window.Sync=undefined;App.go('quiz')")
    ok('Sezione non disponibile' in pg.locator('#v-quiz').inner_text(), 'Quiz che fallisce: riquadro di avviso')
    ev("App.go('progressi')"); tool('impostazioni'); ok(pg.locator('.settings').count() == 1, 'senza Sync: impostazioni presenti')
    ok(errs == [], f'nessun errore in console {errs[:4]}')
    b.close()

def barra(pg, ev, ok, shot, tool, press, wide, nav):
    """Barra in alto, icone, Guida, tema, stato del salvataggio, scheda di degustazione."""
    x = ev("""()=>{const d=new Set();Data.chapters().forEach(c=>d.add(Icons.chapter(c.id)));
      const own=Data.chapters().every(c=>Icons.chapters().includes(c.id));
      const w=new Set([...d].map(s=>s.match(/stroke-width="([^"]+)"/)[1]));return [d.size,own,w.size]}""")
    ok(x == [22, True, 1], f'22 icone dei capitoli, tutte diverse, stesso tratto {x}')
    ok(ev("Icons.names().every(n=>Icons.get(n).startsWith('<svg'))"), 'icone di servizio')
    ok(ev("document.querySelectorAll('.ch-head .ch-ic svg').length") == 1, 'icona in testa al capitolo')
    # ogni sezione: barra visibile, contenuto non coperto, bersagli, nessuno scorrimento laterale
    for v in ('progressi', 'studia', 'quiz', 'scheda'):
        ev(f"App.go('{v}')"); pg.wait_for_timeout(350); ev('scrollTo(0,0)'); pg.wait_for_timeout(100)
        r = ev("""v=>{const t=document.getElementById('top').getBoundingClientRect(),s=document.getElementById('v-'+v);
          const first=[...s.querySelectorAll('h1,h2,button,p,.overall')].filter(x=>x.getClientRects().length&&x.getBoundingClientRect().height)[0].getBoundingClientRect();
          const b=[...document.querySelectorAll('#top button')].filter(x=>x.getClientRects().length).map(x=>x.getBoundingClientRect());
          const over=b.some((p,i)=>b.some((q,j)=>j>i&&p.left<q.right-1&&q.left<p.right-1&&p.top<q.bottom-1&&q.top<p.bottom-1));
          return {top:t.top,ok:first.top>=t.bottom,min:Math.min(...[...document.querySelectorAll('#tb-tools button')].filter(x=>x.getClientRects().length).map(x=>Math.min(x.offsetWidth,x.offsetHeight))),
            over,inside:b.every(q=>q.left>=t.left-1&&q.right<=innerWidth+1),names:[...document.querySelectorAll('#top button')].every(x=>(x.getAttribute('aria-label')||x.textContent).trim()),gear:!!document.querySelector('#top [data-act=impostazioni]:not([hidden])'),sw:document.documentElement.scrollWidth<=innerWidth}}""", v)
        ok(r == {'top': 0, 'ok': True, 'min': 44, 'over': False, 'inside': True, 'names': True, 'gear': True, 'sw': True}, f'barra in {v}: fissa, non copre, comandi separati da 44 px {r}')
        shot('barra-' + v)
    ok(ev("scrollTo(0,900),document.getElementById('top').getBoundingClientRect().top") == 0, 'barra ferma allo scorrimento')
    ok(ev('App.view') == 'scheda' and ev('location.hash') == '#scheda' and ev('__sch.at(-1)') == 'mount', 'vista #scheda montata')
    ev("__open({ch:'V1_C11',par:'v1-p11-1',u:['V1.11.1-021']})"); pg.wait_for_selector('.flash')
    ok('scheda' in pg.locator('.bp-go').inner_text() and '__sch' and ev('__sch.at(-1)') == 'unmount', 'dalla scheda al testo, con ritorno')
    press(pg.locator('.bp-go')); ok(ev('App.view') == 'scheda', 'Torna alla scheda')
    nav('progressi')
    ok(pg.locator('.card .ch-ic svg').count() == pg.locator('.card').count(), 'icone nelle schede di Progressi')
    ok(pg.locator('.overall .ic-studio').count() == 1 and pg.locator('.overall .ic-quiz').count() == 1 and pg.locator('.card .meter .ic-studio').count() == pg.locator('.card').count(), 'icone di Studio e Quiz accanto alle misure')
    press(pg.locator('.vol-sel [data-v=scheda]')); ok(ev('App.view') == 'scheda', 'Progressi: terza voce Scheda di degustazione')
    nav('studia'); press(pg.locator('.rd-title'))
    ok(pg.locator('.sheet .seg button').count() == 3 and pg.locator('.sheet .rows-c .ch-ic svg').count() == 13, 'scelta del capitolo: volumi, scheda, icone')
    shot('capitoli')
    press(pg.locator('.sheet .seg button').nth(1)); ok(pg.locator('.sheet [data-ch=V2_GL]').count() == 1, 'scelta del capitolo: Vol. 2')
    press(pg.locator('.sheet [data-v=scheda]')); ok(ev('App.view') == 'scheda' and pg.locator('.sheet').count() == 0, 'Studia: terza voce Scheda di degustazione')
    nav('studia')
    if not wide:
        press(pg.locator('#top [data-act=altro]')); ok(pg.locator('.rows-i li').count() == 8, 'telefono: menu Altro con i comandi che non entrano'); shot('altro'); pg.keyboard.press('Escape')
    nav('progressi'); tool('scheda'); ok(ev('App.view') == 'scheda', 'icona della scheda nella barra')
    # Guida, tema, stato
    tool('guida'); ok(pg.locator('.gd').count() >= 10 and pg.locator('.gd[open]').count() == 1, 'Guida')
    press(pg.locator('.gd[data-g=evidenziatore] summary')); shot('guida'); pg.keyboard.press('Escape')
    ok(pg.locator('.sheet').count() == 0, 'Esc chiude la Guida')
    tool('tema'); ok(ev('document.documentElement.dataset.theme') == 'dark', 'tema rapido: scuro')
    tool('tema'); ok(ev('document.documentElement.dataset.theme') == 'light', 'tema rapido: chiaro')
    tool('stato'); ok('salvati su questo dispositivo' in pg.locator('.sheet').inner_text(), 'stato del salvataggio dichiarato'); shot('stato'); pg.keyboard.press('Escape')
    # salvataggio che fallisce
    ev("Storage.prototype.__s=Storage.prototype.setItem;Storage.prototype.setItem=()=>{throw new Error('pieno')};Store.setPref('prova',1)")
    ok(pg.locator('#tb-strip').is_visible() and pg.locator('#top [data-act=stato][data-bad]').is_visible(), 'salvataggio fallito: striscia e icona di errore')
    shot('non-salvato')
    press(pg.locator('#tb-strip').get_by_role('button', name='Esporta')); ok(pg.locator('.sheet textarea').input_value().startswith('{'), 'striscia: Esporta'); pg.keyboard.press('Escape')
    ev("Storage.prototype.setItem=Storage.prototype.__s;0"); press(pg.locator('#tb-strip').get_by_role('button', name='Riprova'))
    ok(not pg.locator('#tb-strip').is_visible(), 'striscia: Riprova riesce e la toglie')
    # versione unica, Impostazioni
    sw = open(os.path.join(DIST, 'sw.js')).read()
    ok(f"VERSION = '{ev('App.version')}'" in sw, 'versione uguale in app e service worker')
    ok(all(x in sw for x in ('js/icons.js', 'js/scheda.js', 'css/scheda.css', 'data/scheda.js')), 'service worker: file nuovi in elenco')
    tool('impostazioni'); ok('versione ' + ev('App.version') in pg.locator('.sheet').inner_text(), 'Impostazioni dalla barra, con la versione'); shot('impostazioni')
    press(pg.locator('.set-h .icon-btn').first); ok(pg.locator('.gd[open]').count() == 1 and pg.locator('.sheet').count() == 2, 'la "i" apre la voce della Guida')
    pg.keyboard.press('Escape'); pg.keyboard.press('Escape')
    # "Da ricordare": i due formati
    ev("App.go('studia',{ch:'V1_C11'})"); pg.wait_for_selector('.rd-art[data-ch=V1_C11]')
    ev("""()=>{const L='<div class="ricorda"><p data-b="zz1"><strong>Da ricordare.</strong> Formato di prima, in un solo paragrafo.</p></div>';
      const N='<div class="ricorda"><p class="ric-t" data-b="zz2"><strong>Da ricordare</strong></p><ul class="ric-l"><li data-b="zz3"><strong class="ric-k">Norma.</strong> Testo del primo punto.</li><li data-b="zz4"><strong class="ric-k">Soglia.</strong> Testo del secondo punto.</li></ul></div>';
      const s=document.getElementById('v1-p11-1');s.insertAdjacentHTML('beforeend','<div id="PR" style="display:contents"></div>');s.insertBefore(Object.assign(document.createElement('template'),{innerHTML:L+N}).content,s.children[2]);Reader.jumpTo(s)}""")
    pg.wait_for_timeout(700)
    for m in ('completa', 'veloce'):
        ev(f"Reader.setMode('{m}')"); pg.wait_for_timeout(500)
        ok(ev("""()=>{const q=b=>document.querySelector('[data-b='+b+']'),k=q('zz3').firstChild;return q('zz1').getClientRects().length>0&&q('zz4').getClientRects().length>0
          &&getComputedStyle(q('zz3'),'::before').width==='8px'&&getComputedStyle(k).color===getComputedStyle(document.querySelector('.rd-title')).color}"""), f'"Da ricordare" nei due formati, lettura {m}')
        shot('ricorda-' + m)
    ev("Reader.setMode('completa')"); pg.reload(); pg.wait_for_selector('.rd-art[data-ch=V1_C11]'); pg.wait_for_timeout(400)

def marcatore(pg, ev, ok, shot, tool, press, wide, touch, P):
    """Evidenziatore: selezione = evidenziazione, senza pulsante."""
    ev("Store.list('hl').forEach(o=>Store.remove('hl',o.id))"); ev(f"Reader.jumpTo({sect(P)})"); pg.wait_for_timeout(700)
    N = "Store.list('hl','V1_C11').length"
    b = pg.locator('#top [data-act=evidenziatore]')
    ok(b.is_visible() and b.get_attribute('aria-pressed') == 'false', 'evidenziatore nella barra, spento')
    press(b); ok(b.get_attribute('aria-pressed') == 'true', 'evidenziatore acceso: aria-pressed')
    t = ev(SELECT, [P, 0, 4, 0, 60]); ev("document.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerType:'touch'}))"); pg.wait_for_timeout(1000)
    ok(ev(N) == 1 and ev("Store.list('hl')[0].text") == t.strip() and pg.locator('.pop').count() == 0 and ev("getSelection().isCollapsed"), 'selezione: evidenziazione subito, senza pulsante, selezione svuotata')
    ev(SELECT, [P, 1, 3, 1, 30]); pg.wait_for_timeout(1100)
    ok(ev(N) == 2, 'basta selectionchange (maniglie del telefono)')
    ev("getSelection().collapse(document.querySelector('.par-t').firstChild,0)"); ev("(()=>{const r=document.createRange();r.selectNodeContents(document.querySelector('.ch-head h1'));getSelection().removeAllRanges();getSelection().addRange(r)})()"); pg.wait_for_timeout(1100)
    ok(ev(N) == 2, 'selezione vuota o fuori dal testo: nulla')
    ev("getSelection().removeAllRanges()")
    m = pg.locator('mark.hl').first; m.scroll_into_view_if_needed(); pg.wait_for_timeout(500); shot('evidenziatore'); press(m); pg.wait_for_timeout(100)
    ok(ev(N) == 1, 'tocco su un\'evidenziazione: tolta'); shot('evidenziatore-annulla')
    press(pg.locator('#toast button')); ok(ev(N) == 2, 'Annulla la rimette')
    # mouse vero: trascinamento
    ev(f"document.querySelectorAll('#{P} [data-u]')[2].scrollIntoView({{block:'center'}})"); pg.wait_for_timeout(500)
    r = ev(f"(()=>{{const r=document.querySelectorAll('#{P} [data-u]')[2].getBoundingClientRect();return [r.left,r.top]}})()")
    pg.mouse.move(r[0] + 30, r[1] + 14); pg.mouse.down(); pg.mouse.move(r[0] + 120, r[1] + 14, steps=4); pg.mouse.move(r[0] + 220, r[1] + 14, steps=4); pg.mouse.up(); pg.wait_for_timeout(300)
    ok(ev(N) == 3 and pg.locator('.pop').count() == 0, 'trascinamento col mouse: evidenziazione al rilascio')
    # dito vero: tratto orizzontale evidenzia, verticale scorre
    c = pg.context.new_cdp_session(pg)
    def swipe(x0, y0, x1, y1):
        c.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x0, 'y': y0}]})
        for i in range(1, 11):
            c.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x0 + (x1 - x0) * i / 10, 'y': y0 + (y1 - y0) * i / 10}]}); pg.wait_for_timeout(16)
        c.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}); pg.wait_for_timeout(500)
    ev(f"document.querySelectorAll('#{P} [data-u]')[3].scrollIntoView({{block:'center'}})"); pg.wait_for_timeout(500)
    r = ev(f"(()=>{{const r=document.querySelectorAll('#{P} [data-u]')[3].getBoundingClientRect();return [r.left,r.top]}})()"); y = ev('scrollY')
    swipe(r[0] + 40, r[1] + 14, r[0] + 230, r[1] + 16)
    ok(ev(N) == 4 and abs(ev('scrollY') - y) < 2, 'dito di lato: evidenzia le parole, pagina ferma'); print('       ', ev("Store.list('hl').sort((a,b)=>b.t-a.t)[0].text"))
    swipe(r[0] + 100, 600, r[0] + 104, 300)
    ok(ev(N) == 4 and ev('scrollY') > y + 100, 'dito in verticale: scorre e non evidenzia')
    pg.keyboard.press('Escape'); ok(b.get_attribute('aria-pressed') == 'false', 'Esc spegne l\'evidenziatore')
    ev(SELECT, [P, 0, 70, 0, 90]); pg.wait_for_selector('.pop [data-act=evidenzia]'); ok(ev(N) == 4, 'spento: torna il pulsante Evidenzia')
    ev("getSelection().removeAllRanges()"); pg.wait_for_timeout(400)
    ev("Store.list('hl').forEach(o=>Store.remove('hl',o.id))")

def segnalibri(pg, ev, ok, shot, tool, press, wide, nav, P):
    N = "Store.list('bm').length"
    tool('segnalibro'); ok(pg.locator('#tb-hint').is_visible(), 'segnalibro: indicazione di toccare il punto')
    ev(f"document.querySelectorAll('#{P} p[data-u]')[2].scrollIntoView({{block:'center'}})"); pg.wait_for_timeout(500); shot('segnalibro-attesa')
    press(pg.locator(f'#{P} p[data-u]').nth(2)); ok(ev(N) == 1 and pg.locator(f'#{P} p[data-u] .bm-mark').count() == 1, 'segnalibro aggiunto sul blocco toccato')
    ok(ev("(()=>{const m=document.querySelector('.bm-mark').getBoundingClientRect(),r=document.createRange();const p=document.querySelector('.bm-mark').parentNode;r.setStart(p.childNodes[1],0);r.setEndAfter(p.lastChild);return m.width>0&&m.right<=r.getClientRects()[0].left+1&&Math.abs(m.top-p.getBoundingClientRect().top)<8})()"), 'contrassegno a margine, non sul testo'); shot('segnalibro')
    ev(f"document.querySelector('#{P} .fold[data-kind=tab]').scrollIntoView({{block:'center'}})"); pg.wait_for_timeout(300)
    tool('segnalibro'); press(pg.locator(f'#{P} .fold[data-kind=tab] td').first); ok(pg.locator(f'#{P} .fold-bar .bm-mark').count() == 1 and pg.locator('.zoom').count() == 0, 'segnalibro su una tabella')
    ev("Reader.jumpTo(document.getElementById('v1-p11-4'))"); pg.wait_for_timeout(700); tool('segnalibro'); press(pg.locator('[data-act=pick-par]'))
    ok(pg.locator('#v1-p11-4 .par-t .bm-mark').count() == 1, 'segnalibro sul paragrafo attuale')
    ev("Store.addBookmark({ch:'V2_C02',par:'v2-p2-1',block:'',label:'Prova'})")
    pg.reload(); pg.wait_for_selector('.rd-art[data-ch=V1_C11]'); pg.wait_for_timeout(500)
    ok(ev(N) == 4 and pg.locator('.bm-mark').count() == 3, 'segnalibri ritrovati dopo la ricarica')
    nav('progressi'); tool('segnalibri')
    ok(pg.locator('.bm-list .bm-ch').count() == 2 and pg.locator('.bm-list li').count() == 4, 'elenco di tutti i capitoli, raggruppato, fuori da Studia'); shot('segnalibri')
    press(pg.locator('.bm-list li button').first); pg.wait_for_selector('.flash'); pg.wait_for_timeout(700)
    ok(ev(f"App.view==='studia'&&document.querySelector('.flash').closest('.par').id==='{P}'&&document.querySelector('.flash').querySelector('.bm-mark')&&(r=>r.top>=document.getElementById('top').offsetHeight&&r.top<innerHeight*.5)(document.querySelector('.flash').getBoundingClientRect())"), 'salto al segnalibro')
    tool('segnalibri'); press(pg.locator('.bm-list [data-bm]').last); pg.wait_for_selector('.rd-art[data-ch=V2_C02]'); pg.wait_for_timeout(600); ok(True, 'salto in un altro capitolo')
    tool('segnalibri'); press(pg.locator('.bm-list li .icon-btn').first); ok(pg.locator('.bm-list li').count() == 3, 'segnalibro tolto dall\'elenco')
    pg.keyboard.press('Escape')
    ev("App.go('studia',{ch:'V1_C11',par:'v1-p11-4',jump:true})"); pg.wait_for_selector('#v1-p11-4 .bm-mark'); pg.wait_for_timeout(800)
    press(pg.locator('#v1-p11-4 .bm-mark')); shot('segnalibro-menu'); press(pg.locator('[data-act=togli-bm]')); ok(ev(N) == 2, 'segnalibro tolto dal contrassegno')
    ev("Store.list('bm').forEach(o=>Store.remove('bm',o.id))"); ok(pg.locator('.bm-mark').count() == 0, 'contrassegni tolti')
    ev(f"Reader.jumpTo({sect(P)})"); pg.wait_for_timeout(600)

def scheda_vera(p, base):
    """Il modulo vero della scheda, se è già arrivato; poi l'app senza quel modulo."""
    print('--- scheda di degustazione')
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox', '--disable-background-networking'])
    for name, w, h in (('telefono', 390, 844), ('tablet', 1180, 820)):
        cx = b.new_context(viewport={'width': w, 'height': h}, has_touch=True, service_workers='block'); pg = cx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        if os.path.exists(os.path.join(DIST, 'js', 'scheda.js')):
            pg.goto(base + '#scheda'); pg.wait_for_timeout(1500)
            ok(pg.evaluate("App.view==='scheda'&&document.querySelector('.scheda-page').innerText.length>200&&document.documentElement.scrollWidth<=innerWidth"), f'{name}: scheda vera montata')
            ok(pg.evaluate("document.querySelector('.scheda-page').getBoundingClientRect().top>=document.getElementById('top').offsetHeight-1"), f'{name}: scheda vera sotto la barra')
            pg.screenshot(path=os.path.join(SHOTS, f'app2-{name}-scheda-vera.png'))
            pg.evaluate('scrollTo(0,700)'); pg.wait_for_timeout(300); pg.screenshot(path=os.path.join(SHOTS, f'app2-{name}-scheda-vera-2.png'))
            pg.evaluate("scrollTo(0,500);Scheda.open(AIS_SCHEDA.parti[0].voci[1].id)"); pg.wait_for_timeout(700)
            r = pg.evaluate("""()=>{const q=document.querySelector('.sc-pan').getBoundingClientRect(),t=document.getElementById('top').offsetHeight,n=document.getElementById('nav').getBoundingClientRect();
              const top=document.elementFromPoint(q.left+q.width/2,q.top+12),low=document.elementFromPoint(q.left+q.width/2,Math.min(q.bottom,innerHeight)-12);return [q.top>=t,q.bottom<=innerHeight+1,!!top.closest('.sc-pan'),!!low.closest('.sc-pan')]}""")
            ok(r == [True] * 4, f'{name}: spiegazione aperta, non coperta dalle barre {r}')
            pg.screenshot(path=os.path.join(SHOTS, f'app2-{name}-scheda-spiegazione.png'))
            b2 = pg.locator('.sc-pan button', has_text='Apri nel testo')
            if ok(b2.count() == 1, f'{name}: "Apri nel testo" presente') is None:
                b2.click(); pg.wait_for_selector('.flash'); pg.wait_for_timeout(800)
                ok(pg.evaluate("App.view==='studia'&&(r=>r.top>=document.getElementById('top').offsetHeight&&r.top<innerHeight)(document.querySelector('.flash').getBoundingClientRect())"), f'{name}: dalla scheda vera al passaggio nel testo')
                pg.locator('.bp-go').click(); ok(pg.evaluate("App.view==='scheda'"), f'{name}: ritorno alla scheda')
            # segni agganciati a un blocco che non esiste più (i "Da ricordare" hanno cambiato formato)
            pg.evaluate("""()=>{const b='v1-p11-1',n=document.querySelectorAll.bind(document);
              Store.addHighlight({ch:'V1_C11',par:b,block:'n16',start:0,end:60,text:'Da ricordare. Un testo che non esiste piu nel riquadro nuovo'});
              Store.addHighlight({ch:'V1_C11',par:b,block:'n999',start:0,end:9,text:'Mai visto'});Store.addNote({ch:'V1_C11',par:b,block:'n999',text:'Nota orfana'});Store.addBookmark({ch:'V1_C11',par:b,block:'n999',label:'Orfano'});App.go('studia',{ch:'V1_C11'})}""")
            pg.wait_for_selector('.rd-art[data-ch=V1_C11]'); pg.wait_for_timeout(400)
            ok(pg.locator('mark.hl').count() == 0 and pg.locator('.note').count() == 1 and pg.locator('#v1-p11-1 .par-t .bm-mark').count() == 1 and errs == [], f'{name}: segni su blocchi spariti ignorati o portati al titolo, senza errori')
            pg.evaluate("App.go('progressi')"); ok(pg.evaluate("document.getElementById('v-scheda').children.length===0") and errs == [], f'{name}: scheda smontata, nessun errore {errs}')
        cx.close()
        cx = b.new_context(viewport={'width': w, 'height': h}, service_workers='block'); pg = cx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        for u in ('**/js/scheda.js', '**/css/scheda.css', '**/data/scheda.js'):
            pg.route(u, lambda r: r.fulfill(status=404, body=''))
        pg.goto(base + '#scheda'); pg.wait_for_selector('.card')
        ok(pg.evaluate("App.view==='progressi'") and pg.locator('.vol-sel button').count() == 2 and pg.locator('#top [data-act=scheda]').is_hidden() and errs == [], f'{name}: senza il modulo la voce non compare e non ci sono errori')
        cx.close()
    b.close()

def offline(p, base):
    print('--- uso senza rete (service worker attivo)')
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
    cx = b.new_context(viewport={'width': 390, 'height': 844}); pg = cx.new_page(); pg.set_default_timeout(20000)
    pg.goto(base); pg.locator('#top [data-act=impostazioni]').click(); pg.locator('#dl-btn').click()
    pg.wait_for_function("document.getElementById('dl-text').textContent.startsWith('Tutti i')")
    ok(True, 'scarica tutto: completato')
    pg.locator('#dl-btn').scroll_into_view_if_needed(); pg.wait_for_timeout(3500); pg.screenshot(path=os.path.join(SHOTS, 'app-telefono-senza-rete.png'))
    cx.set_offline(True); pg.reload()
    pg.evaluate("App.go('studia',{ch:'V2_C07'})"); pg.wait_for_selector('.rd-art[data-ch=V2_C07]')
    ok(True, 'senza rete: capitolo mai aperto prima, leggibile')
    b.close()

with socket.socket() as s:
    s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]
srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(port), '--bind', '127.0.0.1', '-d', DIST], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    base = f'http://127.0.0.1:{port}/'
    for _ in range(50):
        try:
            urllib.request.urlopen(base).read(); break
        except OSError:
            time.sleep(.1)
    with sync_playwright() as p:
        run(p, 'telefono', 390, 844, True, base)
        run(p, 'tablet', 1180, 820, True, base)
        scheda_vera(p, base)
        offline(p, base)
finally:
    srv.terminate(); srv.wait()
print(f'\n{n - len(fails)} prove riuscite su {n}')
for f in fails:
    print(' - ' + f)
sys.exit(1 if fails else 0)

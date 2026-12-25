#!/usr/bin/env python3
"""Prove della sezione Quiz: python3 test/test_quiz.py (dalla cartella dell'app o da altrove)."""
import functools, http.server, os, re, threading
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


class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = 'http://127.0.0.1:%d/test/quiz_harness.html' % srv.server_port


def cur(page, root):
    """Domanda a schermo, letta dallo stato della sessione."""
    slot = 'panel' if root == '#p' else 'main'
    return page.evaluate("""k => { const s = JSON.parse(sessionStorage.getItem('ais-quiz-' + k));
        return Data.qById(s.qs[s.i]); }""", slot)


def choose(page, root, q, right):
    if q['t'] == 'vf':
        v = q['a'] if right else not q['a']
        page.click(f'{root} .qz-opt[data-v="{str(v).lower()}"]')
    elif q['t'] == 'mc':
        page.click(f'{root} .qz-opt[data-v="{q["a"] if right else (q["a"] + 1) % 4}"]')
    else:
        n = len(q['p'])
        for i in range(n):
            page.click(f'{root} .qz-lb[data-l="{i}"][data-r="{i if right else (i + 1) % n}"]')


def answer(page, root, right, shot=None):
    q = cur(page, root)
    conf = page.locator(f'{root} .qz-bar .qz-btn--pri')
    assert conf.inner_text() == 'Conferma' and conf.is_disabled()
    choose(page, root, q, right)
    if shot:
        page.screenshot(path=f'{SHOTS}/{shot}-a.png')
    conf.click()
    got = page.inner_text(f'{root} .qz-out-t')
    st = page.evaluate('id => Store.state.q[id]', q['id'])
    assert got == ('Giusto' if right else 'Sbagliato'), (q['id'], got)
    assert st['ok'] == right and page.evaluate("document.activeElement.classList.contains('qz-out-t')")
    assert ('Dove rileggere: ' + q['w']) in page.inner_text(f'{root} .qz-out')
    if shot:
        page.screenshot(path=f'{SHOTS}/{shot}-b.png')
    return q


def nxt(page, root='#q'):
    page.click(f'{root} .qz-bar .qz-btn--pri')


with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])

    def new(w=390, ht=844, q='', **kw):
        c = br.new_context(viewport={'width': w, 'height': ht}, permissions=['clipboard-read', 'clipboard-write'], **kw)
        p = c.new_page()
        p.on('console', lambda m: errs.append(m.text) if m.type in ('error', 'warning') else None)
        p.on('pageerror', lambda e: errs.append(str(e)))
        p.goto(URL + q)
        p.wait_for_function('!!window.AIS_Q' if not q else '!!window.Quiz')
        return p
    errs = []

    print('--- Home, telefono 390x844')
    p = new()
    check(p.locator('.qz-ch').count() == 13, 'Vol. 1: 13 capitoli')
    p.screenshot(path=f'{SHOTS}/quiz-home.png')
    p.click('[data-vol="V2"]')
    check(p.locator('.qz-ch').count() == 7, 'Vol. 2: 7 capitoli con quiz')
    p.click('[data-vol="V1"]')
    tot = p.evaluate("""() => { let n = 0; ['V1','V2'].forEach(v => { document.querySelector('[data-vol="'+v+'"]').click();
        document.querySelectorAll('.qz-chh').forEach(b => b.click());
        n += document.querySelectorAll('[data-run*="_P"],[data-run$="_R"]').length;
        document.querySelectorAll('.qz-chh').forEach(b => b.click()); }); return n; }""")
    check(tot == 90, f'raccolta: {tot} quiz (70 parti e 20 recap)')
    p.click('[data-vol="V1"]')
    p.click('[data-ch="V1_C11"]')
    check('da fare' in p.inner_text('[data-run="V1_C11_P1"]'), 'quiz mai svolto: "da fare"')
    p.locator('[data-ch="V1_C11"]').scroll_into_view_if_needed()
    p.evaluate("document.querySelector('[data-ch=V1_C11]').scrollIntoView()")
    p.screenshot(path=f'{SHOTS}/quiz-capitolo.png')

    print('--- Quiz parziale V1_C11_P1 completo')
    p.click('[data-run="V1_C11_P1"]')
    check(p.evaluate("document.body.classList.contains('quiz-running') && Quiz.running()"), 'classe quiz-running durante il test')
    b = p.locator('.qz-bar').bounding_box()
    check(abs(b['y'] + b['height'] - 844) < 3, 'pulsante di conferma in fondo allo schermo')
    seen, wrong, types = [], [], {}
    for i in range(20):
        right = i not in (1, 2, 4, 9, 12)
        t = cur(p, '#q')['t']
        first = types.get((t, right)) is None
        types[(t, right)] = 1
        check((f'{i + 1} di 20') in p.inner_text('.qz-sh2'), f'domanda {i + 1} di 20 ({t}, {"giusta" if right else "sbagliata"})')
        q = answer(p, '#q', right, f'quiz-{t}-{"si" if right else "no"}' if first else None)
        seen.append(q['id'])
        if not right:
            wrong.append(q['id'])
        if i == 6:
            p.check('.qz-flag input')
            flagged = q['id']
        if i == 9:  # abbandono e ripresa
            p.click('.qz-sh .qz-btn')
            p.screenshot(path=f'{SHOTS}/quiz-uscita.png')
            p.keyboard.press('Escape')
            check(p.locator('.qz-dlg').count() == 0, 'Esc chiude il dialogo di uscita')
            p.click('.qz-sh .qz-btn')
            p.click('text=Esci e riprendi dopo')
            check(p.locator('text=Riprendi il test in corso').count() == 1, 'home: Riprendi il test in corso')
            check(not p.evaluate("document.body.classList.contains('quiz-running')"), 'classe quiz-running tolta fuori dal test')
            check('5 su 20 (10 da fare)' not in p.inner_text('[data-run="V1_C11_P1"]') and '6 su 20 (10 da fare)' in p.inner_text('[data-run="V1_C11_P1"]'), 'esito parziale nella raccolta: 6 su 20 (10 da fare)')
            p.evaluate("Quiz.unmount()")
            check(p.inner_html('#q') == '', 'unmount svuota il contenitore')
            p.evaluate("Quiz.mount(document.getElementById('q'))")
            p.click('text=Riprendi il test in corso')
            check('10 di 20' in p.inner_text('.qz-sh2') and p.inner_text('.qz-out-t') == 'Sbagliato', 'ripresa in memoria con l\'esito a schermo')
            p.reload(); p.wait_for_function('!!window.AIS_Q')
            p.click('text=Riprendi il test in corso')
            check('10 di 20' in p.inner_text('.qz-sh2'), 'ripresa dopo il ricaricamento (sessionStorage)')
        nxt(p)
    check(set(types) == {(t, r) for t in ('vf', 'mc', 'as') for r in (True, False)}, 'tutti e tre i tipi, giusti e sbagliati')
    check(len(set(seen)) == 20 and all(s.startswith('V1_C11_P1-') for s in seen), '20 domande distinte del quiz')

    print('--- Risultato')
    check('75,00%' in p.inner_text('.qz-score') and '15 giuste su 20' in p.inner_text('.qz-score'), 'punteggio 75,00%, 15 giuste su 20')
    check(p.locator('.qz-rev').count() == 6, 'elenco: 5 sbagliate + 1 segnata')
    st = p.evaluate('Store.state')
    check(len(st['q']) == 20 and sum(r['ok'] for r in st['q'].values()) == 15, 'Store: 20 risposte, 15 giuste')
    check(sorted(p.evaluate('Store.ripassoIds()')) == sorted(wrong + [flagged]), 'Store: ripasso = sbagliate + segnata')
    s = st['sessions'][-1]
    check(len(st['sessions']) == 1 and (s['kind'], s['n'], s['ok']) == ('parte', 20, 15), 'Store.logSession: una sessione, 15 su 20')
    p.screenshot(path=f'{SHOTS}/quiz-risultato.png')
    p.click('text=Copia il report')
    p.wait_for_selector('text=Report copiato')
    txt = p.evaluate('navigator.clipboard.readText()')
    check('75,00%' in txt and txt.count('Dove rileggere:') == 6, 'report negli appunti con 6 domande')
    p.evaluate("Object.defineProperty(navigator, 'clipboard', {value: undefined, configurable: true})")
    p.click('text=Copia il report')
    check(p.input_value('.qz-copy textarea') == txt, 'ripiego: area di testo con lo stesso report')
    check(p.locator('text=Stampa').count() == 1, 'Stampa presente fuori da un iframe')
    p.evaluate("window.App = {openText: o => window._ot = o, toast: m => window._tm = m}")
    p.click('.qz-rev >> nth=0 >> text=Apri il passaggio nel testo')
    ot, q0 = p.evaluate('window._ot'), p.evaluate('id => Data.qById(id)', p.get_attribute('.qz-rev >> nth=0', 'data-q'))
    check(ot == {'ch': q0['ch'], 'par': q0['pars'][0], 'u': q0['u']}, 'App.openText con capitolo, paragrafo e unità')
    p.click('text=Ripeti le sbagliate (5)')
    for i in range(5):
        answer(p, '#q', True); nxt(p)
    check('100,00%' in p.inner_text('.qz-score'), 'Ripeti le sbagliate: 5 su 5')
    check(len(p.evaluate('Store.ripassoIds()')) == 6, 'fuori dal ripasso le risposte giuste non svuotano il ripasso')

    print('--- Ripasso errori')
    p.click('text=Torna ai quiz')
    check('20 su 20' in p.inner_text('[data-run="V1_C11_P1"]'), 'raccolta: ultimo esito 20 su 20')
    check('6 domande' in p.inner_text('[data-act="ripasso"]'), 'home: ripasso con 6 domande')
    p.click('[data-act="ripasso"]')
    check(p.locator('.qz-item').count() == 6, 'elenco del ripasso con 6 domande')
    p.click('.qz-item summary >> nth=0')
    p.screenshot(path=f'{SHOTS}/quiz-ripasso.png')
    p.click('.qz-item >> nth=0 >> [data-act="togli"]')
    check(p.locator('.qz-item').count() == 5 and len(p.evaluate('Store.ripassoIds()')) == 5, 'rimozione manuale: restano 5')
    p.click('[data-act="avvia-ripasso"]')
    q = answer(p, '#q', True)
    check(q['id'] not in p.evaluate('Store.ripassoIds()'), 'risposta giusta nel ripasso: la domanda esce')
    nxt(p)
    q = answer(p, '#q', False)
    check(q['id'] in p.evaluate('Store.ripassoIds()'), 'risposta sbagliata nel ripasso: la domanda resta')
    p.click('.qz-sh .qz-btn'); p.click('text=Termina e vedi il risultato')
    check('50,00%' in p.inner_text('.qz-score') and '3 domande senza risposta' in p.inner_text('.qz-res'), 'fine anticipata: 50,00%, 3 senza risposta')

    print('--- Recap, capitolo intero, avvii dall\'app')
    p.evaluate("Quiz.mount(document.getElementById('q'), {run:{src:'V1_C11_R'}})")
    n = p.evaluate("Data.chById('V1_C11').recap.nq")
    for i in range(n):
        assert cur(p, '#q')['kind'] == 'recap'
        answer(p, '#q', i != 0); nxt(p)
    check(f'{n - 1} giuste su {n}' in p.inner_text('.qz-score'), f'recap completo: {n - 1} su {n}')
    p.evaluate("Quiz.mount(document.getElementById('q'), {run:{ch:'V1_C11'}})")
    check(f"1 di {p.evaluate('Data.chById(`V1_C11`).nq')}" in p.inner_text('.qz-sh2'), 'tutte le domande del capitolo')
    answer(p, '#q', True)
    p.evaluate("Quiz.mount(document.getElementById('q'), {run:{ch:'V1_C11'}})")
    check(p.locator('.qz-dlg').count() == 0 and p.locator('.qz-out-t').count() == 1, 'stesso avvio: riprende senza chiedere')
    p.evaluate("Quiz.mount(document.getElementById('q'), {run:{pars:['v1-p11-2']}})")
    check(p.locator('.qz-dlg').count() == 1, 'altro avvio con test in corso: chiede')
    p.click('text=Inizia il nuovo test')
    check(f"1 di {p.evaluate('Data.parById(`v1-p11-2`).nqt')}" in p.inner_text('.qz-sh2'), 'quiz su un paragrafo')
    p.evaluate("Quiz.mount(document.getElementById('q'), {run:{ripasso:true}})")
    check('Ripasso errori' in p.inner_text('.qz-slabel'), 'avvio del ripasso dall\'app')

    print('--- Scelta dei paragrafi')
    p.evaluate("Store.markRead('v1-p1-3'); Quiz.mount(document.getElementById('q'), {ch:'V1_C01'})")
    p.click('[data-run="pick-V1_C01"]')
    par = p.evaluate("Data.chById('V1_C01').pars.find(x => x.study && Data.parWithKids(x.id).length > 2 && x.nqt > 5)")
    kids = p.evaluate('id => Data.parWithKids(id).slice(1)', par['id'])
    check(p.locator('.qz-bar .qz-btn--pri').is_disabled(), 'avvio disattivato senza paragrafi')
    p.check(f'[data-par="{par["id"]}"]')
    check(all(p.is_checked(f'[data-par="{k}"]') for k in kids), 'il paragrafo padre sceglie i sottoparagrafi')
    check(f"{par['nqt']} domande" in p.inner_text('.qz-bar'), f"conteggio del gruppo: {par['nqt']}")
    p.uncheck(f'[data-par="{kids[0]}"]')
    check(p.evaluate('id => document.querySelector(`[data-par="${id}"]`).indeterminate', par['id']), 'scelta parziale: casella intermedia')
    p.check('[data-par="v1-p1-1"]')
    sel = ['v1-p1-1', par['id']] + kids[1:]
    p.evaluate("window.scrollTo(0,0)")
    p.screenshot(path=f'{SHOTS}/quiz-paragrafi.png')
    p.evaluate("window.scrollTo(0,99999)")
    p.screenshot(path=f'{SHOTS}/quiz-paragrafi-fondo.png')
    p.click('[data-v="numero"]')
    p.fill('.qz-step input', '7')
    p.evaluate("""() => { const n = document.createElement('div'); n.id = 'nav'; n.style.cssText = 'position:fixed;left:0;right:0;bottom:0;height:64px;background:#fff;z-index:9';
        document.body.appendChild(n); window.dispatchEvent(new Event('resize')); window.scrollTo(0, 0); }""")
    b = p.locator('.qz-bar').bounding_box()
    check(abs(b['y'] + b['height'] - 780) < 3, 'la barra "Avvia il test" sta sopra la navigazione dell\'app')
    p.evaluate("document.getElementById('nav').remove()")
    p.click('.qz-bar .qz-btn--pri')
    check('1 di 7' in p.inner_text('.qz-sh2'), 'sette domande scelte')
    qs = p.evaluate("JSON.parse(sessionStorage.getItem('ais-quiz-main')).qs.map(Data.qById)")
    check(all(set(q['pars']) & set(sel) for q in qs), 'tutte sui paragrafi scelti')
    pos = p.evaluate("Object.fromEntries(Data.chById('V1_C01').pars.map((x,i)=>[x.id,i]))")
    o = [pos[q['pars'][0]] for q in qs]
    check(o == sorted(o), 'ordine del libro')

    print('--- Test casuale')
    p.evaluate("Quiz.mount(document.getElementById('q'))")
    p.click('[data-act="casuale"]')
    p.screenshot(path=f'{SHOTS}/quiz-casuale.png')
    check(p.input_value('.qz-step input') == '20', '20 domande in partenza')
    p.click('.qz-step .qz-btn >> nth=1'); check(p.input_value('.qz-step input') == '25', 'più 5'); p.click('.qz-step .qz-btn >> nth=0')
    p.click('.qz-bar .qz-btn--pri')
    qs = p.evaluate("JSON.parse(sessionStorage.getItem('ais-quiz-main')).qs.map(Data.qById)")
    us = [u for q in qs for u in set(q['u'])]
    check(len(qs) == 20 and len(us) == len(set(us)), 'test casuale: 20 domande senza unità in comune')
    for i in range(20):
        answer(p, '#q', i % 2 == 0); nxt(p)
    check('50,00%' in p.inner_text('.qz-score'), 'test casuale completato')
    ok = p.evaluate("""() => { for (let k = 0; k < 100; k++) { const s = new Set(); const a = Quiz._pickApart(AIS_Q, 100);
        if (a.length !== 100) return false; for (const q of a) for (const u of new Set(q.u)) { if (s.has(u)) return false; s.add(u); } } return true; }""")
    check(ok, '100 estrazioni da 100 domande: nessuna unità in comune')
    p.click('text=Torna ai quiz'); p.click('[data-act="casuale"]')
    p.click('[data-v="studiati"]')
    check('su 95' in p.inner_text('.qz-bar'), 'capitoli studiati: solo V1_C01')
    p.click('[data-v="scelti"]')
    check(p.locator('.qz-bar .qz-btn--pri').is_disabled(), 'capitoli scelti vuoto: avvio disattivato')
    p.check('[data-ch="V2_C01"]'); p.uncheck('[data-t="vf"]'); p.uncheck('[data-t="mc"]')
    p.screenshot(path=f'{SHOTS}/quiz-casuale-scelti.png')
    p.click('.qz-bar .qz-btn--pri')
    qs = p.evaluate("JSON.parse(sessionStorage.getItem('ais-quiz-main')).qs.map(Data.qById)")
    check(qs and all(q['ch'] == 'V2_C01' and q['t'] == 'as' for q in qs), f'ambito e tipi rispettati ({len(qs)} domande)')

    print('--- Tutte le 2080 domande')
    r = p.evaluate("""() => { const bad = [], wide = []; const el = document.getElementById('q'); let n = 0;
      const all = AIS_Q.map(q => q.id);
      for (const id of all) { const q = Data.qById(id);
        try {
          for (const ans of [null, true]) {
            const s = { sig:'x', kind:'casuale', label:'Prova', ripasso:false, note:'', qs:[id], i:0, ord:{}, ans:{}, draft:null, done:false };
            window._prova(s, q, ans);
            if (el.querySelector('.qz-q').textContent !== q.q) throw Error('testo');
            const w = ans ? 0 : (q.t === 'mc' ? 4 : q.t === 'vf' ? 2 : q.p.length * q.p.length);
            if (!ans && el.querySelectorAll('.qz-opt,.qz-lb').length !== w) throw Error('opzioni');
            if (ans && !el.querySelector('.qz-out').textContent.includes(q.e)) throw Error('esito');
            if (document.documentElement.scrollWidth > innerWidth) wide.push(id);
          } n++;
        } catch (e) { bad.push(id + ' ' + e.message); } }
      return { n, bad, wide }; }""") if p.evaluate("""() => {
      // ogni domanda passa da una sessione vera: si rimonta la sezione sulla sola domanda
      const real = Data.questionsFor;
      window._prova = (s, q, ans) => {
        Data.questionsFor = f => f.src === '_X' ? [q] : real(f);
        if (!ans) { Quiz.mount(document.getElementById('q'), {run:{src:'_X'}}); return; }
        if (q.t === 'as') q.p.forEach((x, i) => document.querySelector('.qz-lb[data-l="'+i+'"][data-r="'+i+'"]').click());
        else document.querySelector('.qz-opt[data-v="'+q.a+'"]').click();
        document.querySelector('.qz-bar .qz-btn--pri').click();
        if (document.querySelector('.qz-out-t').textContent !== 'Giusto') throw Error('valutazione');
        document.querySelector('.qz-bar .qz-btn--pri').click();
        if (!document.querySelector('.qz-score')) throw Error('risultato');
        // si torna alla domanda con l'esito per il controllo del testo
        const d = JSON.parse(sessionStorage.getItem('ais-quiz-main'));
        if (Object.keys(d.ans)[0] !== q.id) throw Error('sessione');
        Quiz.mount(document.getElementById('q'), {run:{src:'_X'}});
        if (q.t === 'as') q.p.forEach((x, i) => document.querySelector('.qz-lb[data-l="'+i+'"][data-r="'+i+'"]').click());
        else document.querySelector('.qz-opt[data-v="'+q.a+'"]').click();
        document.querySelector('.qz-bar .qz-btn--pri').click();
        window._fine = true;
      };
      const prev = window._prova;
      window._prova = (s, q, ans) => { if (!ans) { // chiude il test precedente
          if (window._fine) { document.querySelector('.qz-bar .qz-btn--pri').click(); window._fine = false; } }
        prev(s, q, ans); };
      sessionStorage.clear(); Quiz.mount(document.getElementById('q'), {run:{src:'V1_C11_P1'}});
      return true; }""") else {}
    check(r['n'] == 2080 and not r['bad'], f"disegnate, risposte e valutate {r['n']} domande su 2080 {r['bad'][:5]}")
    check(not r['wide'], f"nessuna domanda sborda in larghezza a 390 px {r['wide'][:5]}")
    p.context.close()

    print('--- Pannello 380 px su tablet')
    p = new(1180, 820, '?vuoto')
    p.evaluate("""() => { document.getElementById('q').hidden = true; document.getElementById('p').hidden = false;
        window.App = {openText: o => window._ot = o}; window._closed = 0;
        Quiz.mountPanel(document.getElementById('p'), {pars:['v1-p11-4'], onClose: () => window._closed++}); }""")
    p.wait_for_selector('#p .qz-q')
    n = p.evaluate("Data.parById('v1-p11-4').nqt")
    check(not p.evaluate("document.body.classList.contains('quiz-running')"), 'il pannello non attiva quiz-running')
    done = set()
    for i in range(n):
        t = cur(p, '#p')['t']
        answer(p, '#p', i % 2 == 0, f'pannello-{t}' if t not in done else None); done.add(t)
        if i == 0:
            p.click('#p >> text=Apri il passaggio nel testo')
            check(p.evaluate('!!window._ot') and p.locator('#p .qz-out').count() == 1, 'il testo si apre e il quiz resta nel pannello')
        check(p.evaluate("document.getElementById('p').scrollWidth <= document.getElementById('p').clientWidth"), f'pannello, domanda {i + 1} ({t}): nessuno sbordo')
        nxt(p, '#p')
    p.screenshot(path=f'{SHOTS}/pannello-risultato.png')
    check(p.locator('#p .qz-score').count() == 1, 'risultato nel pannello')
    check(p.locator('#p >> text=Torna ai quiz').count() == 0, 'pannello senza home')
    p.click('#p .qz-close')
    check(p.evaluate('window._closed') == 1 and p.inner_html('#p') == '', 'Chiudi chiama onClose una volta e svuota il pannello')
    p.evaluate("Quiz.mountPanel(document.getElementById('p'), {pars:['v1-p11-1']})")
    answer(p, '#p', True)
    p.click('#p .qz-close')
    p.evaluate("Quiz.mountPanel(document.getElementById('p'), {pars:['v1-p11-1']})")
    check(p.locator('#p .qz-out-t').count() == 1, 'pannello riaperto sullo stesso paragrafo: riprende')
    p.evaluate("Quiz.unmount()")
    p.context.close()

    if os.path.exists(os.path.join(ROOT, 'dist', 'index.html')):
        print('--- Dentro l\'app vera')
        APP = URL.replace('test/quiz_harness.html', 'dist/index.html')
        for w, ht, nome in ((390, 844, 'telefono'), (1180, 820, 'tablet')):
            c = br.new_context(viewport={'width': w, 'height': ht})
            p = c.new_page(); p.on('pageerror', lambda e: errs.append(str(e)))
            p.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
            p.goto(APP + '#quiz'); p.wait_for_function('!!window.AIS_Q'); p.wait_for_selector('#v-quiz .qz-ch')
            p.screenshot(path=f'{SHOTS}/quiz-app-{nome}-home.png')
            p.click('[data-act="casuale"]')
            p.wait_for_timeout(100)
            p.screenshot(path=f'{SHOTS}/quiz-app-{nome}-casuale.png')
            p.click('.qz-bar .qz-btn--pri', timeout=5000)
            q = cur(p, '#v-quiz'); choose(p, '#v-quiz', q, False); p.click('#v-quiz .qz-bar .qz-btn--pri')
            p.screenshot(path=f'{SHOTS}/quiz-app-{nome}-domanda.png')
            check(p.locator('#nav').is_visible() == (w >= 900), f'{nome}: navigazione nascosta solo sul telefono durante il test')
            p.click('text=Apri il passaggio nel testo')
            p.wait_for_selector('#v-studia:not([hidden]) section.par'); p.wait_for_timeout(600)
            see = p.evaluate("""q => [...document.getElementById(q.pars[0]).querySelectorAll('[data-u]')].filter(e => e.dataset.u.split(',').some(u => q.u.includes(u)))
                .some(e => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; })""", q)
            check(see, f'{nome}: il testo si apre sul passaggio della domanda')
            p.click('text=Torna al quiz')
            check(p.inner_text('#v-quiz .qz-out-t') == 'Sbagliato', f'{nome}: "Torna al quiz" riapre la stessa domanda')
            if w >= 900:
                p.evaluate("App.go('studia', {ch:'V1_C11', par:'v1-p11-4'})"); p.wait_for_selector('#v1-p11-4')
                p.evaluate("App.quizOnPar('v1-p11-4')"); p.wait_for_selector('#qpanel .qz-q')
                p.evaluate("document.querySelector('#qpanel .qz-opt').click(); document.querySelector('#qpanel .qz-bar button').click()")
                p.click('#qpanel >> text=Apri il passaggio nel testo'); p.wait_for_timeout(600)
                p.screenshot(path=f'{SHOTS}/quiz-app-pannello.png')
                check(p.locator('#qpanel .qz-out').is_visible(), 'app: il pannello resta aperto mentre il testo scorre')
                check(p.locator('#qpanel >> text=Chiudi').count() == 1, 'app: un solo pulsante Chiudi')
                p.click('#qpanel >> text=Chiudi')
                check(p.locator('#qpanel').is_hidden(), 'app: pannello chiuso')
            c.close()

    print('--- Tablet, tema scuro, memoria bloccata')
    p = new(1180, 820)
    p.click('[data-ch="V1_C01"]'); p.screenshot(path=f'{SHOTS}/tablet-home.png')
    p.click('[data-run="V1_C01_R"]'); answer(p, '#q', False, 'tablet-domanda')
    p.context.close()
    p = new(color_scheme='dark')
    p.click('[data-ch="V1_C01"]'); p.screenshot(path=f'{SHOTS}/scuro-home.png')
    p.click('[data-run="V1_C01_P1"]'); answer(p, '#q', False, 'scuro-domanda')
    p.context.close()
    c = br.new_context(viewport={'width': 390, 'height': 844})
    c.add_init_script("""for (const k of ['localStorage','sessionStorage']) Object.defineProperty(window, k, {get() { throw new Error('bloccato'); }});""")
    p = c.new_page(); p.on('pageerror', lambda e: errs.append(str(e))); p.goto(URL); p.wait_for_function('!!window.AIS_Q')
    p.click('[data-ch="V1_C02"]'); p.click('[data-run="V1_C02_P1"]')
    p.click('.qz-sh .qz-btn'); p.click('text=Esci e riprendi dopo')
    p.click('[data-run="V1_C02_P1"]')
    first = p.locator('.qz-opt, .qz-lb').first; first.click()
    p.evaluate("Quiz.unmount(); Quiz.mount(document.getElementById('q'))")
    check(p.locator('text=Riprendi il test in corso').count() == 1, 'senza memoria del browser: ripresa in memoria')
    c.close()

    check(not errs, f'nessun errore o avviso in console {errs[:3]}')
    br.close()

srv.shutdown()
for f in ('dist/js/quiz.js', 'dist/css/quiz.css'):
    t = open(os.path.join(ROOT, f), encoding='utf-8').read()
    check('\u2014' not in t and '\u00b7' not in t, f'{f}: nessun carattere vietato')
    check(not re.search(r'(?<![.\w])(alert|prompt)\(|localStorage\.', t), f'{f}: niente alert, prompt, localStorage')
print(f'\n{count - len(fails)} controlli riusciti su {count}')
for f in fails:
    print('FALLITO: ' + f)
raise SystemExit(1 if fails else 0)

/* Verifica dei dati: node test/check_data.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const D = path.join(__dirname, '..', 'dist');
let bad = 0;
const ok = (c, m) => { if (!c) { bad++; console.log('ERRORE', m); } };
const ctx = { window: {}, setTimeout, Promise };
vm.createContext(ctx);
const run = f => vm.runInContext(fs.readFileSync(path.join(D, f), 'utf8'), ctx, { filename: f });
// document minimo: l'iniezione dello script esegue il file nel contesto
const loads = [];
ctx.document = { createElement: () => ({}), head: { appendChild(s) { loads.push(s.src); setTimeout(() => { try { run(s.src); } catch (e) { return s.onerror(e); } s.onload(); }, 1); } } };
run('data/index.js'); run('js/data.js');
const W = ctx.window, X = W.AIS_INDEX, Data = W.Data;
(async () => {
  ok(Data.questionsFor({}).length === 0 && Data.qById('V1_C11_P1-03') === null, 'prima del caricamento');
  const chs = Data.chapters();
  ok(chs.length === 22, 'capitoli ' + chs.length);
  const [Q, Q2] = await Promise.all([Data.questions(), Data.questions()]);
  ok(Q === Q2 && Q.length === 2080, 'domande ' + Q.length);
  ok(new Set(Q.map(q => q.id)).size === 2080, 'id domande univoci');
  const units = new Set(), ids = new Set(); let secs = 0, svg = 0, il = 0, ric = 0, punti = 0;
  const inSec = {};
  for (const c of chs) {
    const r = await Data.chapter(c.id); await Data.chapter(c.id);
    ok(r.id === c.id, 'id ' + c.id);
    ok(!/<script|<details|<summary|<style|<iframe|\son\w+\s*=\s*["']|javascript:/i.test(r.html), 'html sicuro ' + c.id);
    ok((r.html.match(/<section/g) || []).length === c.pars.length && (r.html.match(/<\/section>/g) || []).length === c.pars.length, 'sezioni ' + c.id);
    ok((r.html.match(/viewBox=/g) || []).length === (r.html.match(/<svg/g) || []).length, 'viewBox ' + c.id);
    svg += (r.html.match(/<svg/g) || []).length;
    r.html.split('<section class="par" id="').slice(1).forEach((s, i) => {
      const id = s.slice(0, s.indexOf('"')); secs++;
      ok(id === c.pars[i].id, 'ordine ' + id); ok(!ids.has(id), 'id doppio ' + id); ids.add(id);
      inSec[id] = new Set();
      const b = [...s.matchAll(/ data-b="([^"]*)"/g)].map(m => m[1]);
      ok(b.length > 0 && new Set(b).size === b.length, 'data-b univoci ' + id);
      const boxes = s.split('<div class="ricorda"').slice(1).map(x => x.slice(0, x.indexOf('</div>')));
      ok(boxes.length === (c.pars[i].ric ? 1 : 0), 'ricorda e campo ric ' + id);
      for (const x of boxes) {
        ric++;
        ok(/^ data-r="[^"]+"><p class="ric-t" data-b="n\d+"><strong>Da ricordare<\/strong><\/p><ul class="ric-l"><li /.test(x) && x.endsWith('</li></ul>'), 'forma ricorda ' + id);
        const li = x.split('<li ').slice(1); punti += li.length;
        ok(li.length > 1 && li.every(l => /^data-b="n\d+-\d+"><strong class="ric-k">[^]+?[.:]<\/strong> \S/.test(l)), 'punti ricorda ' + id);
      }
      for (const m of s.matchAll(/data-u="([^"]*)"/g)) m[1].split(',').forEach(u => { units.add(u); inSec[id].add(u); });
      ok(c.pars[i].study === / data-study="1"/.test(s.slice(0, 200)), 'study ' + id);
    });
    for (const m of r.html.matchAll(/data-target="([^"]*)"/g)) { il++; ok(Data.target(m[1]), 'target ' + m[1]); }
    for (const p of c.parts) {
      ok(p.pars.length > 0 && p.pars.every(x => Data.parById(x) && Data.parById(x).study && Data.parById(x).ch === c.id), 'PART.pars ' + p.id);
      ok(Data.questionsFor({ src: p.id }).length === p.nq, 'nq parte ' + p.id);
      ok(!!p.pages, 'pagine ' + p.id);
    }
    if (c.recap) ok(Data.questionsFor({ src: c.recap.id, kind: 'recap' }).length === c.recap.nq, 'nq recap');
    ok(Data.questionsFor({ ch: c.id }).length === c.nq, 'nq capitolo ' + c.id);
    ok(c.nq === c.parts.reduce((a, p) => a + p.nq, 0) + (c.recap ? c.recap.nq : 0), 'somma nq ' + c.id);
    for (const p of c.pars) {
      ok(Data.questionsFor({ pars: [p.id] }).length === p.nq, 'nq ' + p.id);
      ok(Data.questionsFor({ pars: p.id, deep: true }).length === p.nqt, 'nqt ' + p.id);
      ok(p.parent === null || Data.parById(p.parent), 'parent ' + p.id);
    }
  }
  for (const q of Q) {
    ok(q.pars.length > 0 && q.pmain.length > 0, 'pars vuoto ' + q.id);
    ok(q.pmain.every(p => q.pars.includes(p)), 'pmain ' + q.id);
    ok(q.pars.every(p => Data.parById(p).ch === q.ch && Data.parById(p).study), 'pars ' + q.id);
    ok(q.u.length && q.u.every(u => q.pars.some(p => inSec[p].has(u))), 'unita ' + q.id);
    ok(q.id.startsWith(q.src + '-') && Data.qById(q.id) === q, 'qById ' + q.id);
  }
  ok(units.size === 10724, 'unita ' + units.size);
  ok(ric === 176, 'riquadri ricorda ' + ric);
  ok(new Set(loads).size === loads.length && loads.length === 23, 'script iniettati una volta: ' + loads.length);
  await Data.chapter('X').then(() => ok(false, 'id ignoto'), () => 0);
  console.log({ capitoli: chs.length, sezioni: secs, domande: Q.length, unita: units.size, svg, ilink: il, ricorda: ric, punti, errori: bad });
  process.exit(bad ? 1 : 0);
})();

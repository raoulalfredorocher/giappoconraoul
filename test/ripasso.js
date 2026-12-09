// Giapponese completo › Ripasso: calendario, test completo a sezioni, voto salvato. Anche iPhone, iPad, PC.
// Uso: python3 -m http.server 8765, poi node test/ripasso.js [url]
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const URL0 = process.argv[2] || 'http://localhost:8765/';
const SHOTS = process.env.SHOTS || path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const STROKES = Object.assign({}, ...['hira', 'kata', 'kanji'].map(k => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'app', 'data', `strokes-${k}.json`), 'utf8'))));
const RP = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'app', 'data', 'ripasso.json'), 'utf8'));
let fails = 0, passes = 0;
const ok = (c, m) => { if (c) { passes++; console.log('  ✓', m); } else { fails++; console.log('  ✗', m); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function tplPoints(page, ch) {
  return page.evaluate(ds => ds.map(d => {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d);
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.appendChild(p); document.body.appendChild(s);
    const L = p.getTotalLength(), n = Math.max(6, Math.ceil(L / 4)), pts = [];
    for (let i = 0; i <= n; i++) { const q = p.getPointAtLength(L * i / n); pts.push([q.x, q.y]); }
    s.remove(); return pts;
  }), STROKES[ch]);
}
async function touch(page, strokes) {
  const cdp = await page.context().newCDPSession(page);
  for (const pts of strokes) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts[0][0], y: pts[0][1], id: 1 }] });
    for (const p of pts.slice(1)) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p[0], y: p[1], id: 1 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  await cdp.detach();
}
async function drawIn(page, sel, text) {
  const b = await page.evaluate(s => { const c = document.querySelector(s); c.scrollIntoView({ block: 'center' }); const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, free: !!(c._pad && c._pad.free), cell: +c.dataset.cell, cols: c._pad ? c._pad.cols : 1 }; }, sel);
  const cs = [...text], all = [];
  for (let i = 0; i < cs.length; i++) {
    let ox, oy, k;
    if (b.free || sel.startsWith('#w-pad')) { const slot = Math.min(b.h, b.w / cs.length); k = slot / 109; ox = b.x + i * (b.w / cs.length) + (b.w / cs.length - slot) / 2; oy = b.y + (b.h - slot) / 2; }
    else { const cols = Math.round(b.cols) || 1; k = b.cell / 109; ox = b.x + (i % cols) * b.cell; oy = b.y + Math.floor(i / cols) * b.cell; }
    for (const s of await tplPoints(page, cs[i])) all.push(s.map(([x, y]) => [ox + (54.5 + (x - 54.5) * 0.88) * k, oy + (54.5 + (y - 54.5) * 0.88) * k]));
  }
  await touch(page, all);
}
const scribble = async (page, sel) => { const b = await page.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }, sel); await touch(page, [[[b.x + b.w * .2, b.y + b.h * .5], [b.x + b.w * .3, b.y + b.h * .52], [b.x + b.w * .35, b.y + b.h * .5]]]); };
const noHScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
const tap = async (page, sel) => { await page.waitForSelector(sel); await page.tap(sel); await sleep(120); };

async function newPage(browser, vp, setup) {
  const ctx = await browser.newContext({ viewport: vp, hasTouch: true, deviceScaleFactor: 1 });
  await ctx.route(/gstatic|googleapis/, r => r.abort());
  await ctx.addInitScript(() => { window.HIRA_FIREBASE = null; window.speechSynthesis && (window.speechSynthesis.speak = () => {}); if (!sessionStorage.x) { localStorage.clear(); sessionStorage.x = 1; } });
  const page = await ctx.newPage(); page.errs = []; page.on('pageerror', e => page.errs.push(e.message));
  await page.goto(URL0); await sleep(300);
  if (setup) await page.evaluate(setup);
  return page;
}
async function openCal(page) { await tap(page, '#h-rip'); await page.waitForSelector('.rp-grid'); }

// sezione di disegno: good = scrive giusto, altrimenti scarabocchio e Avanti
async function drawSec(page, name, good, shot) {
  const seen = [];
  for (let i = 0; i < 5; i++) {
    await page.waitForSelector('#x-pad');
    const it = await page.evaluate(() => window.JCA.item());
    if (!it) break; seen.push(it.target);
    if (i === 0 && shot) await page.screenshot({ path: path.join(SHOTS, `ripasso-${shot}-${name}.png`) });
    if (good) await drawIn(page, '#x-pad', it.target); else await scribble(page, '#x-pad');
    await tap(page, '#x-check');
    if (!(await page.$('#x-next'))) await tap(page, '#x-skip');
    ok(!(await page.$('#x-model')) && !(await page.$('#x-again')), `${name} ${it.target}: niente Modello né Riprova nel test`);
    await tap(page, '#x-next');
    if (!(await page.$('#x-pad')) || !(await page.evaluate(() => window.JCA.item()))) break;
  }
  return seen;
}
async function orderSec(page, kind, good, writeGood, shot) {
  for (let i = 0; i < 5; i++) {
    await page.waitForSelector('#o-bank');
    const P = await page.evaluate(() => { const p = window.JCA_RP.P(); return { w: p.d.w, bank: p.bank }; });
    if (i === 0 && shot) await page.screenshot({ path: path.join(SHOTS, `ripasso-${shot}-${kind}.png`) });
    const order = good ? P.w.map((_, j) => j) : P.w.map((_, j) => j).reverse();
    for (const j of order) { await page.tap(`#o-bank .chip[data-i="${j}"]`); await sleep(60); }
    await tap(page, '#x-check');
    const res = await page.evaluate(() => window.JCA_RP.P().res);
    ok(res === (good || P.w.join() === P.w.slice().reverse().join()), `${kind} ${i + 1}: riordina ${good ? 'giusto' : 'sbagliato'} → ${res}`);
    await tap(page, '#x-next');
  }
  await page.waitForSelector('#w-pad0');
  const f = await page.evaluate(() => window.JCA_WR().f);
  ok(RP[kind].some(d => d.it === f.it), `${kind}: frase da scrivere dall'italiano «${f.it}»`);
  if (shot) await page.screenshot({ path: path.join(SHOTS, `ripasso-${shot}-${kind}-zero.png`) });
  if (writeGood) { const L = await page.evaluate(() => window.JCA_WR().lines); for (let li = 0; li < L.length; li++) await drawIn(page, '#w-pad' + li, L[li]); }
  else await scribble(page, '#w-pad0');
  await tap(page, '#w-check');
  const ph = await page.evaluate(() => window.JCA_WR().phase);
  if (writeGood) ok(ph === 'done', `${kind}: frase scritta a mano riconosciuta (${ph})`);
  if (ph !== 'done') await tap(page, '#w-skip');
  await tap(page, '#w-next');
}
async function koSec(page, nGood, shot) {
  for (let i = 0; i < 5; i++) {
    await page.waitForSelector('.sopts.rp-3');
    const a = await page.evaluate(() => { const k = window.JCA_RP.K(); return k.items[k.i].a; });
    if (i === 0 && shot) await page.screenshot({ path: path.join(SHOTS, `ripasso-${shot}-ko.png`) });
    const idx = ['これ', 'それ', 'あれ'].indexOf(a), pick = i < nGood ? idx : (idx + 1) % 3;
    await tap(page, `.sopt[data-i="${pick}"]`);
    ok(await page.evaluate(g => !!document.querySelector(`.fb.${g ? 'ok' : 'bad'}`), i < nGood), `これ/それ/あれ ${i + 1}: ${a} ${i < nGood ? 'giusto' : 'sbagliato'}`);
    await tap(page, '#x-next');
  }
}

(async () => {
  const browser = await chromium.launch();
  // 1) test completo su iPad orizzontale con selezioni vere
  {
    const page = await newPage(browser, { width: 1180, height: 820 }, () => { const S = window.JCA.S(); S.sel.hira.rows = ['a', 'ka']; S.sel.kata.rows = ['a']; S.sel.kanji.list = ['山', '川', '人', '口', '木', '日']; });
    await openCal(page);
    ok(await page.evaluate(() => document.querySelectorAll('.rp-day[data-d]').length >= 28 && !!document.querySelector('.rp-day.today')), 'calendario del mese con oggi evidenziato');
    ok(await page.evaluate(() => /Nessun test/.test(document.querySelector('.rp-detail').innerText)), 'giorno senza test: "Nessun test"');
    await page.screenshot({ path: path.join(SHOTS, 'ripasso-ipad-cal-vuoto.png') });
    await tap(page, '#c-new');
    const h = await drawSec(page, 'hiragana', true, 'ipad');
    ok(h.length === 5 && new Set(h).size === 5 && h.every(c => 'あいうえおかきくけこ'.includes(c)), `hiragana: 5 diversi solo dalle righe scelte (${h.join('')})`);
    const k = await drawSec(page, 'katakana', false, 'ipad');
    ok(k.length === 5 && new Set(k).size === 5 && k.every(c => 'アイウエオ'.includes(c)), `katakana: 5 solo dalla riga scelta (${k.join('')})`);
    const j = await drawSec(page, 'kanji', true, 'ipad');
    ok(j.length === 5 && j.every(c => '山川人口木日'.includes(c)), `kanji: 5 solo tra i scelti (${j.join('')})`);
    await orderSec(page, 'wa', true, true, 'ipad');
    await orderSec(page, 'ka', false, false, 'ipad');
    await orderSec(page, 'no', true, false, 'ipad');
    await koSec(page, 3, 'ipad');
    await page.waitForSelector('.rp-sun');
    const rec = await page.evaluate(() => window.JCA.S().tests.slice(-1)[0]);
    console.log('   voto', JSON.stringify(rec));
    const exp = Math.max(1, Math.round(10 * rec.ok / rec.n));
    ok(rec && rec.n === 38 && rec.v === exp && rec.p.length === 7, `voto ${rec.v}/10 = ${rec.ok}/${rec.n} su 7 sezioni`);
    const p = Object.fromEntries(rec.p.map(x => [x.id, x]));
    ok(p.hira.ok >= 4 && p.kata.ok === 0 && p.ko.ok === 3 && p.ka.ok <= 1 && p.wa.ok >= 5, `sezioni: hira ${p.hira.ok}/5, kata ${p.kata.ok}/5, kanji ${p.kanji.ok}/5, wa ${p.wa.ok}/6, ka ${p.ka.ok}/6, no ${p.no.ok}/6, ko ${p.ko.ok}/5`);
    ok(await page.evaluate(v => document.querySelector('.rp-sun').innerText.trim() === String(v), rec.v), 'schermata finale col voto nel sole');
    await page.screenshot({ path: path.join(SHOTS, 'ripasso-ipad-voto.png') });
    await tap(page, '#r-cal');
    ok(await page.evaluate(v => { const d = document.querySelector('.rp-day.today'); return d.classList.contains('has') && d.querySelector('.v').innerText === String(v); }, rec.v), 'il voto compare sul giorno di oggi nel calendario');
    ok(await page.evaluate(() => document.querySelectorAll('.rp-detail .rp-test').length === 1 && document.querySelectorAll('.rp-detail .rp-part').length === 7), 'toccando il giorno: dettaglio con le 7 sezioni');
    await page.screenshot({ path: path.join(SHOTS, 'ripasso-ipad-cal.png') });
    await page.reload(); await sleep(400);
    ok(await page.evaluate(() => window.JCA.S().tests.length === 1), 'lo storico resta dopo il riavvio (stato dell\'account)');
    ok(!page.errs.length, `nessun errore JS ${page.errs.join(' | ')}`);
    await page.context().close();
  }
  // 1b) righe con combinazioni scelte: nel test solo simboli singoli
  {
    const page = await newPage(browser, { width: 390, height: 844 }, () => { const S = window.JCA.S(); S.sel.hira.rows = ['a', 'ka', 'yoon', 'ba']; S.sel.kata.rows = []; S.sel.kanji.list = []; });
    await openCal(page); await tap(page, '#c-new');
    const h = await drawSec(page, 'hiragana', false);
    ok(h.length === 5 && h.every(c => [...c].length === 1 && 'あいうえおかきくけこばびぶべぼ'.includes(c)), `hiragana con combinazioni scelte: solo simboli singoli delle righe scelte (${h.join(' ')})`);
    await page.context().close();
  }
  // 2) niente kanji scelti e niente righe katakana: sezioni saltate senza bloccare; interrompere non salva
  {
    const page = await newPage(browser, { width: 390, height: 844 }, () => { const S = window.JCA.S(); S.sel.kata.rows = []; S.sel.kanji.list = []; });
    await openCal(page);
    await page.screenshot({ path: path.join(SHOTS, 'ripasso-iphone-cal.png') });
    await tap(page, '#c-new');
    await drawSec(page, 'hiragana', false, 'iphone');
    await page.waitForSelector('#o-bank');
    ok(await page.evaluate(() => window.JCA_RP.T().res.kata === null && window.JCA_RP.T().res.kanji === null), 'katakana e kanji senza selezione: saltati, il test va avanti');
    ok(await page.evaluate(() => document.querySelectorAll('.rp-seg.skip').length === 2), 'barra: sezioni saltate segnate');
    ok(await noHScroll(page), 'iPhone riordina: niente scroll orizzontale');
    await page.screenshot({ path: path.join(SHOTS, 'ripasso-iphone-wa.png') });
    await tap(page, '#x-back');
    await page.waitForSelector('.rp-grid');
    ok(await page.evaluate(() => window.JCA.S().tests.length === 0), 'test interrotto: nessun voto salvato');
    // test intero veloce
    await tap(page, '#c-new');
    await drawSec(page, 'hiragana', true);
    await orderSec(page, 'wa', true, false); await orderSec(page, 'ka', true, false); await orderSec(page, 'no', true, false);
    await koSec(page, 5, 'iphone');
    await page.waitForSelector('.rp-sun');
    const rec = await page.evaluate(() => window.JCA.S().tests.slice(-1)[0]);
    ok(rec.n === 28 && rec.p.filter(x => x.skip).length === 2, `voto su ${rec.n} esercizi (sezioni saltate escluse): ${rec.v}/10`);
    await page.screenshot({ path: path.join(SHOTS, 'ripasso-iphone-voto.png') });
    ok(await noHScroll(page), 'iPhone voto: niente scroll orizzontale');
    ok(!page.errs.length, `nessun errore JS ${page.errs.join(' | ')}`);
    await page.context().close();
  }
  // 3) storico e calendario su altri schermi; mese precedente; unione dello storico
  for (const [name, vp] of [['ipad-v', { width: 820, height: 1106 }], ['pc', { width: 1440, height: 860 }]]) {
    const page = await newPage(browser, vp, () => {
      const S = window.JCA.S(), now = new Date(), mk = (d, v) => { const x = new Date(now.getFullYear(), now.getMonth(), d, 18, 30); const k = `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; return { t: +x, d: k, v, ok: v * 3, n: 30, p: [{ id: 'hira', ok: 4, n: 5 }, { id: 'kata', skip: 1 }] }; };
      S.tests = [mk(1, 4), mk(2, 7), mk(3, 9)];
    });
    await openCal(page);
    ok(await page.evaluate(() => ['b', 'm', 'g'].every(c => document.querySelector('.rp-day.has.' + c))), `${name}: colori dei voti (basso/medio/alto)`);
    await page.tap('.rp-day.has.g'); await sleep(120);
    ok(await page.evaluate(() => document.querySelector('.rp-badge').innerText === '9'), `${name}: tocco sul giorno → dettaglio del test`);
    await page.screenshot({ path: path.join(SHOTS, `ripasso-${name}-cal.png`) });
    await tap(page, '#c-prev');
    ok(await page.evaluate(() => !document.querySelector('.rp-day.has')), `${name}: mese prima senza test`);
    ok(await noHScroll(page), `${name}: niente scroll orizzontale`);
    ok(!page.errs.length, `${name}: nessun errore JS ${page.errs.join(' | ')}`);
    await page.context().close();
  }
  await browser.close();
  console.log(`\n${passes} ok, ${fails} falliti`);
  process.exit(fails ? 1 : 0);
})();

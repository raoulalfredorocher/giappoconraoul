// Allenamento/Vocabolario/Kanji: estrazione a mazzo nell'app vera + pulsante Riprova dopo la correzione.
// Uso: python3 -m http.server 8765, poi node test/deck-ui.js [url]
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const URL0 = process.argv[2] || 'http://localhost:8765/';
const SHOTS = process.env.SHOTS || path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const STROKES = Object.assign({}, ...['hira', 'kata', 'kanji'].map(k => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'app', 'data', `strokes-${k}.json`), 'utf8'))));
let fails = 0, passes = 0;
const ok = (c, m) => { if (c) { passes++; console.log('  ✓', m); } else { fails++; console.log('  ✗', m); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function touchPath(page, pts) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts[0][0], y: pts[0][1], id: 1 }] });
  for (const p of pts.slice(1)) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p[0], y: p[1], id: 1 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}
async function tplPoints(page, ch) {
  return page.evaluate(ds => ds.map(d => {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d);
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.appendChild(p); document.body.appendChild(s);
    const L = p.getTotalLength(), n = Math.max(6, Math.ceil(L / 4)), pts = [];
    for (let i = 0; i <= n; i++) { const q = p.getPointAtLength(L * i / n); pts.push([q.x, q.y]); }
    s.remove(); return pts;
  }), STROKES[ch]);
}
async function drawWord(page, text) {
  const sel = '#x-pad';
  const b = await page.evaluate(s => { const c = document.querySelector(s); c.scrollIntoView({ block: 'center' }); const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }, sel);
  const info = await page.evaluate(s => { const c = document.querySelector(s); return { free: c._pad.free, cell: +c.dataset.cell, cols: c._pad.cols }; }, sel);
  const cs = [...text];
  for (let i = 0; i < cs.length; i++) {
    let ox, oy, k;
    if (info.free) { const slot = Math.min(b.h, b.w / cs.length); k = slot / 109; ox = b.x + i * (b.w / cs.length) + (b.w / cs.length - slot) / 2; oy = b.y + (b.h - slot) / 2; }
    else { const cols = Math.round(info.cols); k = info.cell / 109; ox = b.x + (i % cols) * info.cell; oy = b.y + Math.floor(i / cols) * info.cell; }
    for (const s of await tplPoints(page, cs[i])) await touchPath(page, s.map(([x, y]) => [ox + (54.5 + (x - 54.5) * 0.85) * k, oy + (54.5 + (y - 54.5) * 0.85) * k]));
  }
}
const scribble = async page => { const b = await page.evaluate(() => { const r = document.querySelector('#x-pad').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }); await touchPath(page, [[b.x + b.w * .2, b.y + b.h * .5], [b.x + b.w * .3, b.y + b.h * .52], [b.x + b.w * .35, b.y + b.h * .5]]); };
const count = () => document.querySelector('.count').innerText.replace(/\s+/g, ' ');
const strokes = () => document.querySelector('#x-pad')._pad.strokes.length;

async function newPage(browser, vp) {
  const ctx = await browser.newContext({ viewport: vp, hasTouch: true, deviceScaleFactor: 1 });
  await ctx.route(/gstatic|googleapis/, r => r.abort());
  await ctx.addInitScript(() => { window.HIRA_FIREBASE = null; if (!sessionStorage.x) { localStorage.clear(); sessionStorage.x = 1; } });
  const page = await ctx.newPage(); page.errs = []; page.on('pageerror', e => page.errs.push(e.message));
  await page.goto(URL0); await sleep(300); return page;
}
// sbaglia apposta e va avanti: restituisce la sequenza estratta
async function runWrong(page, n) {
  const seq = [];
  for (let i = 0; i < n; i++) {
    seq.push((await page.evaluate(() => window.JCA.item())).target);
    await scribble(page); await page.tap('#x-check'); await sleep(60);
    const sk = await page.$('#x-skip'); if (sk) await sk.tap(); await sleep(40);
    await page.tap('#x-next'); await sleep(60);
  }
  return seq;
}
async function retryCheck(page, label, name) {
  for (let r = 0; r < 6; r++) {
    const it = await page.evaluate(() => window.JCA.item());
    await drawWord(page, it.target); await page.tap('#x-check'); await sleep(150);
    if (!(await page.$('#x-next'))) { const sk = await page.$('#x-skip'); if (sk) await sk.tap(); await sleep(80); }
    const again = await page.$('#x-again');
    ok(!!again, `${label} ${it.target}: pulsante Riprova dopo la correzione`);
    if (!again) return;
    const c1 = await page.evaluate(count);
    await page.screenshot({ path: path.join(SHOTS, `riprova-${name}-${label}.png`) });
    await again.tap(); await sleep(150);
    const st = await page.evaluate(() => ({ t: window.JCA.item().target, s: document.querySelector('#x-pad')._pad.strokes.length, chk: !!document.querySelector('#x-check'), fb: document.querySelector('#x-fb').innerText.trim() }));
    ok(st.t === it.target && st.s === 0 && st.chk && !st.fb, `${label}: Riprova = stesso ${it.target}, foglio vuoto, messaggio tolto`);
    await drawWord(page, it.target); await page.tap('#x-check'); await sleep(150);
    if (!(await page.$('#x-next'))) { const sk = await page.$('#x-skip'); if (sk) await sk.tap(); await sleep(80); }
    const c2 = await page.evaluate(count);
    ok(c1 === c2, `${label}: il punteggio non cambia riprovando (${c1} → ${c2})`);
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${label}: niente scroll orizzontale`);
    return;
  }
}

(async () => {
  const browser = await chromium.launch();
  // 1) Allenamento: righe a + ka (10 kana), tutto sbagliato per 40 interazioni
  {
    const page = await newPage(browser, { width: 390, height: 844 });
    await page.tap('#h-hira'); await page.tap('#s-train'); await sleep(250);
    const seq = await runWrong(page, 40), c = {}; seq.forEach(k => (c[k] = (c[k] || 0) + 1));
    const all = [...'あいうえおかきくけこ'];
    ok(all.every(k => seq.slice(0, 20).includes(k)), `Allenamento: tutti i 10 kana entro 20 interazioni anche sbagliando sempre`);
    ok(all.every(k => c[k] >= 2) && Math.max(...Object.values(c)) <= 6, `40 interazioni: min ${Math.min(...Object.values(c))}, max ${Math.max(...Object.values(c))} per kana`);
    ok(seq.every((k, i) => !i || k !== seq[i - 1]), 'mai lo stesso due volte di fila');
    const d = await page.evaluate(() => window.JCA.S().decks['hira.train.letters']);
    ok(d && Array.isArray(d.d) && d.n === 41, `mazzo salvato nello stato dell'account (${d && d.n} estrazioni)`);
    await page.reload(); await sleep(300);
    const d2 = await page.evaluate(() => window.JCA.S().decks['hira.train.letters']);
    ok(d2 && d2.n === 41 && d2.d.join() === d.d.join(), 'dopo il riavvio il giro riprende da dove era');
    ok(!page.errs.length, `nessun errore JS ${page.errs.join(' | ')}`);
    await page.context().close();
  }
  // 2) giorni diversi = sequenze diverse
  {
    const seqs = [];
    for (let s = 0; s < 3; s++) { const page = await newPage(browser, { width: 390, height: 844 }); await page.tap('#h-kata'); await page.tap('#s-train'); await sleep(250); seqs.push((await runWrong(page, 8)).join('')); await page.context().close(); }
    ok(new Set(seqs).size === 3, `3 sessioni nuove, 3 sequenze diverse: ${seqs.join(' / ')}`);
  }
  // 3) Riprova su Allenamento, Vocabolario, Kanji, parola kanji (iPhone e iPad)
  for (const [name, vp] of [['iphone', { width: 390, height: 844 }], ['ipad', { width: 1180, height: 820 }]]) {
    console.log('—', name);
    let page = await newPage(browser, vp);
    await page.tap('#h-hira'); await page.tap('#s-train'); await sleep(250);
    await retryCheck(page, 'Allenamento', name);
    await page.goto(URL0); await sleep(300);
    await page.tap('#h-hira'); await page.tap('#s-vocab'); await sleep(250);
    await retryCheck(page, 'Vocabolario', name);
    await page.goto(URL0); await sleep(300);
    await page.evaluate(() => { window.JCA.S().sel.kanji.list = ['山', '川', '人']; }); await page.tap('#h-kanji'); await page.tap('#j-train'); await sleep(900); await page.tap('[data-mode="kwrite"]'); await sleep(200);
    await retryCheck(page, 'Kanji', name);
    await page.goto(URL0); await sleep(300);
    await page.evaluate(() => { window.JCA.S().sel.kanji.list = ['自分']; }); await page.tap('#h-kanji'); await page.tap('#j-train'); await sleep(900); await page.tap('[data-mode="kwrite"]'); await sleep(200);
    await retryCheck(page, 'ParolaKanji', name);
    ok(!page.errs.length, `nessun errore JS ${page.errs.join(' | ')}`);
    await page.context().close();
  }
  await browser.close();
  console.log(`\n${passes} ok, ${fails} falliti`); process.exit(fails ? 1 : 0);
})();

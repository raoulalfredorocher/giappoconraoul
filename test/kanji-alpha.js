// Kanji › Alfabeto Kanji: ricerca (romaji / italiano / kana), selezione salvata sull'account, esercizi solo sui scelti.
// Uso: python3 -m http.server 8765 (nella cartella del repo), poi: node test/kanji-alpha.js [http://localhost:8765/]
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const URL0 = process.argv[2] || 'http://localhost:8765/';
const SHOTS = process.env.SHOTS || path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const root = path.join(__dirname, '..');
const STROKES = Object.assign({}, JSON.parse(fs.readFileSync(path.join(root, 'app/data/strokes-kanji.json'), 'utf8')), JSON.parse(fs.readFileSync(path.join(root, 'data/kanji-strokes.json'), 'utf8')));
let fails = 0, passes = 0;
const ok = (c, m) => { if (c) { passes++; console.log('  ✓', m); } else { fails++; console.log('  ✗', m); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const remote = { doc: null };
async function dev(browser, viewport) {
  const ctx = await browser.newContext({ viewport, hasTouch: true, deviceScaleFactor: 1 });
  await ctx.route(/gstatic|googleapis/, r => r.abort());
  await ctx.route(/\.pdf$/, r => r.fulfill({ status: 404, body: '' }));
  await ctx.exposeBinding('__remoteGet', () => remote.doc);
  await ctx.exposeBinding('__remoteSet', (_, d) => { remote.doc = d; });
  await ctx.addInitScript(() => {
    window.HIRA_FIREBASE = null;
    window.JCA_AUTH = { email: 'test@example.com', show() {}, signOut() {} };
    window.JCA_SYNC = { get: () => window.__remoteGet(), set: d => window.__remoteSet(d) };
  });
  const page = await ctx.newPage(); page.errors = [];
  page.on('pageerror', e => page.errors.push(e.message));
  await page.goto(URL0); await sleep(400);
  return { ctx, page };
}
const first = page => page.evaluate(() => [...document.querySelectorAll('#ka-res [data-ch]')].map(b => b.dataset.ch).slice(0, 5));
async function search(page, q) { await page.fill('#ka-q', q); await sleep(250); /* la ricerca parte dopo 120 ms di pausa */ return first(page); }
async function drawKanji(page, ch) {
  const box = await page.evaluate(() => { const c = document.querySelector('canvas.pad'); const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, cell: parseFloat(c.dataset.cell || r.width) }; });
  const strokes = await page.evaluate(ds => ds.map(d => {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d);
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.appendChild(p); document.body.appendChild(s);
    const L = p.getTotalLength(), n = Math.max(6, Math.ceil(L / 4)), pts = [];
    for (let i = 0; i <= n; i++) { const q = p.getPointAtLength(L * i / n); pts.push([q.x, q.y]); } s.remove(); return pts;
  }), STROKES[ch]);
  const k = box.cell / 109, cdp = await page.context().newCDPSession(page);
  for (const s of strokes) {
    const pts = s.map(([x, y]) => [box.x + (54.5 + (x - 54.5) * 0.92) * k, box.y + (54.5 + (y - 54.5) * 0.92) * k]);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts[0][0], y: pts[0][1], id: 1 }] });
    for (const p of pts.slice(1)) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p[0], y: p[1], id: 1 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  await cdp.detach();
}

(async () => {
  const browser = await chromium.launch();
  console.log('1. Struttura: Kanji › Kanji › (Kanji principali, Alfabeto Kanji)');
  let { ctx, page } = await dev(browser, { width: 390, height: 844 });
  await page.tap('#h-kanji'); await sleep(100);
  ok(/Kanji/.test(await page.textContent('#j-list')) && !/principali/.test(await page.textContent('#j-list')), 'la voce si chiama "Kanji"');
  await page.tap('#j-list'); await sleep(100);
  ok(/Kanji principali/.test(await page.textContent('#m-main')) && /Alfabeto Kanji/.test(await page.textContent('#m-alpha')), 'due sottosezioni');
  await page.screenshot({ path: `${SHOTS}/ka-1-menu-iphone.png` });
  await page.tap('#m-alpha'); await sleep(100);

  console.log('2. Ricerca');
  ok((await search(page, 'kasa'))[0] === '傘', 'kasa → 傘');
  ok((await search(page, 'ombrello'))[0] === '傘', 'ombrello → 傘');
  ok((await search(page, 'OMBRELLO '))[0] === '傘', 'maiuscole e spazi');
  ok((await search(page, 'かさ')).includes('傘'), 'kana かさ → 傘');
  ok((await search(page, 'yama'))[0] === '山', 'yama → 山');
  ok((await search(page, 'montagna')).includes('山'), 'montagna → 山');
  ok((await search(page, 'citta')).includes('市') || (await search(page, 'citta')).length > 0, 'città senza accento');
  ok((await search(page, 'shi')).length > 3 && (await search(page, 'si')).length > 3, 'shi / si');
  ok((await search(page, 'taberu'))[0] === '食', 'taberu → 食');
  ok((await search(page, 'zzqx')).length === 0 && /Nessun/.test(await page.textContent('#ka-res')), 'nessun risultato');
  await search(page, 'kasa');
  await page.screenshot({ path: `${SHOTS}/ka-2-ricerca-iphone.png` });

  console.log('3. Senza kanji scelti');
  await page.tap('#b-back'); await page.tap('#b-back'); await page.tap('#j-train'); await sleep(150);
  ok(!!(await page.$('#x-pick')), 'Allenamento: invito a sceglierli');
  await page.screenshot({ path: `${SHOTS}/ka-3-invito-iphone.png` });
  await page.tap('#x-pick'); await sleep(100);
  ok(await page.evaluate(() => window.JCA.view().name === 'kanjiAlpha' && document.querySelector('#ka-q').value === 'kasa'), 'invito apre Alfabeto Kanji (ricerca conservata)');

  console.log('4. Selezione');
  await page.tap('[data-pick="傘"]'); await sleep(150);
  await search(page, 'yama'); await page.tap('[data-pick="山"]'); await sleep(150);
  ok(await page.evaluate(() => JSON.stringify(window.JCA.S().sel.kanji.list) === '["傘","山"]'), 'scelti 傘 e 山');
  await sleep(400);
  ok(remote.doc && JSON.parse(remote.doc.json).sel.kanji.list.length === 2, 'selezione salvata sull’account');
  await page.fill('#ka-q', ''); await sleep(250);
  ok(JSON.stringify(await first(page)) === '["傘","山"]', 'ricerca vuota: mostra i kanji scelti');
  await page.screenshot({ path: `${SHOTS}/ka-4-scelti-iphone.png` });
  await page.tap('[data-ch="傘"]'); await sleep(900);
  ok(await page.evaluate(() => window.JCA.view().name === 'sheet' && !!document.querySelector('#k-pad')), 'scheda di 傘 (tratti caricati)');
  await drawKanji(page, '傘'); await page.tap('#k-check'); await sleep(150);
  ok(/fb (ok|tip)/.test(await page.evaluate(() => document.querySelector('#k-fb .fb').className)), 'scheda 傘: scritto giusto');
  await page.screenshot({ path: `${SHOTS}/ka-5-scheda-iphone.png` });
  await page.tap('#b-back'); await sleep(100);
  ok(await page.evaluate(() => window.JCA.view().name === 'kanjiAlpha'), 'indietro torna all’Alfabeto Kanji');

  console.log('5. Esercizi solo sui scelti');
  await page.tap('#b-back'); await page.tap('#b-back'); await page.tap('#j-train'); await sleep(600);
  const seen = new Set();
  for (const m of ['kwrite', 'ksym', 'kaudio']) {
    await page.tap(`[data-mode="${m}"]`); await sleep(100);
    for (let i = 0; i < 6; i++) { const it = await page.evaluate(() => window.JCA.item()); seen.add(it.key.split(':')[1]); for (const sel of ['#x-check', '#x-skip', '#x-next']) { await page.evaluate(q => { const b = document.querySelector(q); if (b) b.click(); }, sel); await sleep(40); } }
  }
  ok([...seen].every(c => c === '傘' || c === '山') && seen.size === 2, `allenamento: solo 傘 e 山 (${[...seen].join('')})`);
  await page.tap('[data-mode="kwrite"]'); await sleep(100);
  for (let i = 0; i < 4; i++) {
    const it = await page.evaluate(() => window.JCA.item());
    await drawKanji(page, it.target); await page.tap('#x-check'); await sleep(150);
    ok(!!(await page.$('#x-next')), `allenamento: ${it.target} scritto e riconosciuto`);
    await page.tap('#x-next'); await sleep(80);
  }
  await page.screenshot({ path: `${SHOTS}/ka-6-allenamento-iphone.png` });
  await page.tap('#x-back'); await page.tap('#j-talk'); await sleep(200);
  ok(await page.evaluate(() => /傘|山/.test(document.querySelector('#view').innerText)), 'Parla: mostra un kanji scelto');
  ok(page.errors.length === 0, 'nessun errore JS ' + page.errors.join(' | '));
  await ctx.close();

  console.log('6. Secondo dispositivo (iPad): selezione ritrovata');
  ({ ctx, page } = await dev(browser, { width: 820, height: 1180 }));
  await sleep(300);
  ok(await page.evaluate(() => window.JCA.S().sel.kanji.list.join('') === '傘山'), 'iPad: stessi kanji scelti');
  await page.tap('#h-kanji'); await page.tap('#j-list'); await page.tap('#m-alpha'); await sleep(100);
  await search(page, 'acqua'); await page.screenshot({ path: `${SHOTS}/ka-7-ricerca-ipad.png` });
  ok((await first(page))[0] === '水', 'acqua → 水');
  await page.tap('#b-back'); await page.tap('#m-main'); await sleep(100);
  await page.screenshot({ path: `${SHOTS}/ka-8-principali-ipad.png` });
  await page.tap('#b-back'); await page.tap('#b-back'); await page.tap('#j-train'); await sleep(600);
  await page.screenshot({ path: `${SHOTS}/ka-9-allenamento-ipad.png` });
  ok(page.errors.length === 0, 'nessun errore JS ' + page.errors.join(' | '));
  await ctx.close();
  await browser.close();
  console.log(`\n${passes} ok, ${fails} falliti`);
  process.exit(fails ? 1 : 0);
})();

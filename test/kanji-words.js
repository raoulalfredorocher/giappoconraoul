// Alfabeto Kanji: parole (彼女, 彼ら...) e kanji jinmeiyō: ricerca, selezione, allenamento Scrivi/Simbolo/Audio e Parla.
// Uso: python3 -m http.server 8765 (nella cartella del repo), poi: node test/kanji-words.js [http://localhost:8765/]
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const URL0 = process.argv[2] || 'http://localhost:8765/';
const SHOTS = process.env.SHOTS || path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const root = path.join(__dirname, '..');
const STROKES = Object.assign({}, JSON.parse(fs.readFileSync(path.join(root, 'app/data/strokes-kanji.json'), 'utf8')), JSON.parse(fs.readFileSync(path.join(root, 'data/kanji-strokes.json'), 'utf8')), JSON.parse(fs.readFileSync(path.join(root, 'data/kanji-strokes-2.json'), 'utf8')), JSON.parse(fs.readFileSync(path.join(root, 'app/data/strokes-hira.json'), 'utf8')));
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
const firstW = page => page.evaluate(() => [...document.querySelectorAll('#ka-res [data-w]')].map(b => b.dataset.w).slice(0, 5));
const sw = async (page, q) => { await page.fill('#ka-q', q); await sleep(250); /* la ricerca parte dopo 120 ms di pausa */ return firstW(page); };
const first = page => page.evaluate(() => [...document.querySelectorAll('#ka-res [data-ch]')].map(b => b.dataset.ch).slice(0, 5));
async function search(page, q) { await page.fill('#ka-q', q); await sleep(250); /* la ricerca parte dopo 120 ms di pausa */ return first(page); }
async function drawWord(page, w) { const chars = [...w]; for (let i = 0; i < chars.length; i++) await drawKanji(page, chars[i], i); }
async function drawKanji(page, ch, off = 0) {
  const box = await page.evaluate(() => { const c = document.querySelector('canvas.pad'); const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, cell: parseFloat(c.dataset.cell || r.width) }; });
  const strokes = await page.evaluate(ds => ds.map(d => {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d);
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.appendChild(p); document.body.appendChild(s);
    const L = p.getTotalLength(), n = Math.max(6, Math.ceil(L / 4)), pts = [];
    for (let i = 0; i <= n; i++) { const q = p.getPointAtLength(L * i / n); pts.push([q.x, q.y]); } s.remove(); return pts;
  }), STROKES[ch]);
  const k = box.cell / 109, cdp = await page.context().newCDPSession(page);
  for (const s of strokes) {
    const pts = s.map(([x, y]) => [box.x + (off * 109 + 54.5 + (x - 54.5) * 0.85) * k, box.y + (54.5 + (y - 54.5) * 0.85) * k]);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts[0][0], y: pts[0][1], id: 1 }] });
    for (const p of pts.slice(1)) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p[0], y: p[1], id: 1 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  await cdp.detach();
}


(async () => {
  const browser = await chromium.launch();
  let { ctx, page } = await dev(browser, { width: 390, height: 844 });
  await page.tap('#h-kanji'); await page.tap('#j-list'); await page.tap('#m-alpha'); await sleep(100);
  console.log('1. Ricerca parole');
  ok((await sw(page, 'kanojo'))[0] === '彼女', 'kanojo → 彼女');
  ok((await sw(page, 'karera')).includes('彼ら'), 'karera → 彼ら');
  ok((await sw(page, 'かのじょ'))[0] === '彼女', 'かのじょ → 彼女');
  ok((await sw(page, 'fidanzata')).includes('彼女'), 'fidanzata → 彼女');
  await search(page, 'kare'); await sleep(80);
  ok((await first(page))[0] === '彼' && (await firstW(page)).includes('彼ら'), 'kare → kanji 彼 + parole 彼ら');
  ok((await sw(page, 'tabemono'))[0] === '食べ物', 'tabemono → 食べ物');
  ok((await sw(page, 'benkyo'))[0] === '勉強', 'benkyo → 勉強');
  ok((await sw(page, 'grazie')).includes('ありがとう'), 'grazie → ありがとう');
  ok((await sw(page, '彼')).includes('彼女'), '彼 → parole con 彼');
  await search(page, 'kanojo'); await page.screenshot({ path: `${SHOTS}/kw-1-kanojo-iphone.png` });
  await search(page, 'kare'); await page.screenshot({ path: `${SHOTS}/kw-2-kare-iphone.png` });
  console.log('2. Kanji jinmeiyō');
  ok((await search(page, 'farfalla')).includes('蝶'), 'farfalla → 蝶 (jinmeiyō)');
  ok((await search(page, 'sho')).length > 3, 'sho: risultati');
  ok((await search(page, '翔'))[0] === '翔', '翔 trovato');
  console.log('3. Scelta e scheda parola');
  await search(page, 'kanojo'); await page.tap('[data-pick="彼女"]'); await sleep(100);
  await search(page, 'karera'); await page.tap('[data-pick="彼ら"]'); await sleep(100);
  await search(page, 'farfalla'); await page.tap('[data-pick="蝶"]'); await sleep(100);
  ok(await page.evaluate(() => window.JCA.S().sel.kanji.list.join(',') === '彼女,彼ら,蝶'), 'scelti 彼女, 彼ら, 蝶');
  await page.fill('#ka-q', ''); await sleep(250);
  ok(JSON.stringify(await firstW(page)) === '["彼女","彼ら"]' && (await first(page))[0] === '蝶', 'ricerca vuota: kanji e parole scelti');
  await page.screenshot({ path: `${SHOTS}/kw-3-scelti-iphone.png` });
  await page.tap('[data-w="彼女"]'); await sleep(150);
  ok(await page.evaluate(() => window.JCA.view().name === 'wsheet' && /かのじょ/.test(document.querySelector('#view').innerText) && /fidanzata/.test(document.querySelector('#view').innerText)), 'scheda 彼女: lettura e significato');
  await page.screenshot({ path: `${SHOTS}/kw-4-scheda-iphone.png` });
  await page.tap('[data-ch="彼"]'); await sleep(900);
  ok(await page.evaluate(() => window.JCA.view().name === 'sheet' && !!document.querySelector('#k-pad')), 'dal 彼女 alla scheda del kanji 彼');
  await page.tap('#b-back'); await sleep(100);
  console.log('4. Allenamento con parole');
  await page.tap('#b-back'); await page.tap('#b-back'); await page.tap('#j-train'); await sleep(900);
  const seen = new Set();
  for (const m of ['kwrite', 'ksym', 'kaudio']) {
    await page.tap(`[data-mode="${m}"]`); await sleep(100);
    for (let i = 0; i < 9; i++) { const it = await page.evaluate(() => window.JCA.item()); seen.add(it.key.split(':')[1]); for (const sel of ['#x-check', '#x-skip', '#x-next']) { await page.evaluate(q => { const b = document.querySelector(q); if (b) b.click(); }, sel); await sleep(40); } }
  }
  ok([...seen].sort().join() === ['彼女', '彼ら', '蝶'].sort().join(), `solo i scelti (${[...seen].join(' ')})`);
  await page.tap('[data-mode="kwrite"]'); await sleep(100);
  let wrote = 0;
  for (let i = 0; i < 6 && wrote < 3; i++) {
    const it = await page.evaluate(() => window.JCA.item());
    await page.evaluate(() => document.querySelector('#x-clear') && document.querySelector('#x-clear').click());
    await drawWord(page, it.target); await page.tap('#x-check'); await sleep(200);
    const okw = !!(await page.$('#x-next'));
    if ([...it.target].length > 1) { await page.screenshot({ path: `${SHOTS}/kw-5-scrivi-${wrote}-iphone.png` }); ok(okw, `Scrivi: ${it.target} scritto e riconosciuto`); wrote++; }
    if (!okw) await page.evaluate(() => document.querySelector('#x-skip') && document.querySelector('#x-skip').click());
    await sleep(60); await page.evaluate(() => document.querySelector('#x-next') && document.querySelector('#x-next').click()); await sleep(80);
  }
  await page.tap('[data-mode="ksym"]'); await sleep(100);
  for (let i = 0; i < 6; i++) { const it = await page.evaluate(() => window.JCA.item()); if (it.k === '彼女') break; await page.evaluate(() => { const b = document.querySelector('#x-check') || document.querySelector('#x-next'); b.click(); }); await sleep(50); await page.evaluate(() => { const b = document.querySelector('#x-skip') || document.querySelector('#x-next'); if (b) b.click(); }); await sleep(50); }
  if ((await page.evaluate(() => window.JCA.item())).k === '彼女') {
    await page.screenshot({ path: `${SHOTS}/kw-6-simbolo-iphone.png` });
    await page.fill('#x-it', 'lei'); await page.tap('#x-check'); await sleep(100);
    ok(!!(await page.$('#x-next')), 'Simbolo: 彼女 = lei');
  } else ok(false, 'Simbolo: 彼女 non uscito');
  await page.tap('#x-back'); await page.tap('#j-talk'); await sleep(200);
  ok(await page.evaluate(() => /彼女|彼ら|蝶/.test(document.querySelector('#view').innerText)), 'Parla: mostra una parola o un kanji scelto');
  ok(page.errors.length === 0, 'nessun errore JS ' + page.errors.join(' | '));
  await ctx.close();

  console.log('5. iPad');
  ({ ctx, page } = await dev(browser, { width: 1180, height: 750 }));
  await sleep(300);
  await page.tap('#h-kanji'); await page.tap('#j-list'); await page.tap('#m-alpha'); await sleep(100);
  await search(page, 'kare'); await sleep(80); await page.screenshot({ path: `${SHOTS}/kw-7-kare-ipad.png` });
  await page.tap('#b-back'); await page.tap('#b-back'); await page.tap('#j-train'); await sleep(900);
  await page.tap('[data-mode="kwrite"]'); await sleep(100);
  for (let i = 0; i < 6; i++) { const it = await page.evaluate(() => window.JCA.item()); if ([...it.target].length > 1) break; await page.evaluate(() => { const b = document.querySelector('#x-check'); b.click(); }); await sleep(50); await page.evaluate(() => { const b = document.querySelector('#x-skip') || document.querySelector('#x-next'); if (b) b.click(); }); await sleep(60); }
  await page.screenshot({ path: `${SHOTS}/kw-8-scrivi-ipad.png` });
  ok(page.errors.length === 0, 'nessun errore JS ' + page.errors.join(' | '));
  await ctx.close();
  await browser.close();
  console.log(`\n${passes} ok, ${fails} falliti`);
  process.exit(fails ? 1 : 0);
})();

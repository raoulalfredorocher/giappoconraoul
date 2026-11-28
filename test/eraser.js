// Gomma condivisa (tool.js + pad.js): pulsante, cancellazione a tratto intero, Annulla che rimette,
// doppio tocco della punta della Pencil, estremità gomma (button 5), su tutti i fogli.
// Uso: python3 -m http.server 8765, poi node test/eraser.js [url]
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const URL0 = process.argv[2] || 'http://localhost:8765/';
const SHOTS = process.env.SHOTS || path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const STROKES = Object.assign({}, ...['hira', 'kata', 'kanji'].map(k => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'app', 'data', `strokes-${k}.json`), 'utf8'))));
let fails = 0, passes = 0;
const ok = (c, m) => { if (c) { passes++; console.log('  ✓', m); } else { fails++; console.log('  ✗', m); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const box = (page, sel) => page.evaluate(s => { const c = document.querySelector(s); c.scrollIntoView({ block: 'center' }); const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }, sel);
const nStrokes = (page, sel) => page.evaluate(s => document.querySelector(s)._pad.strokes.filter(x => x.length).length, sel);
const tool = page => page.evaluate(() => window.JCA.tool());
async function touchPath(page, pts) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts[0][0], y: pts[0][1], id: 1 }] });
  for (const p of pts.slice(1)) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p[0], y: p[1], id: 1 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}
const line = (x0, y0, x1, y1, n = 12) => Array.from({ length: n + 1 }, (_, i) => [x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n]);
async function tplPoints(page, ch) {
  return page.evaluate(ds => ds.map(d => {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d);
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.appendChild(p); document.body.appendChild(s);
    const L = p.getTotalLength(), n = Math.max(6, Math.ceil(L / 4)), pts = [];
    for (let i = 0; i <= n; i++) { const q = p.getPointAtLength(L * i / n); pts.push([q.x, q.y]); }
    s.remove(); return pts;
  }), STROKES[ch]);
}
// scrive la parola: caselle (n celle) o rettangolo libero (slot uguali)
async function drawWord(page, sel, text) {
  const b = await box(page, sel), cs = [...text];
  const info = await page.evaluate(s => { const c = document.querySelector(s); return { free: c._pad.free, cell: +c.dataset.cell, cols: c._pad.cols }; }, sel);
  for (let i = 0; i < cs.length; i++) {
    let ox, oy, k;
    if (info.free) { const slot = Math.min(b.h, b.w / cs.length); k = slot / 109; ox = b.x + i * (b.w / cs.length) + (b.w / cs.length - slot) / 2; oy = b.y + (b.h - slot) / 2; }
    else { const cols = Math.round(info.cols); k = info.cell / 109; ox = b.x + (i % cols) * info.cell; oy = b.y + Math.floor(i / cols) * info.cell; }
    for (const s of await tplPoints(page, cs[i])) await touchPath(page, s.map(([x, y]) => [ox + (54.5 + (x - 54.5) * 0.85) * k, oy + (54.5 + (y - 54.5) * 0.85) * k]));
  }
}
// eventi Pencil sintetici (pointerType 'pen')
async function pen(page, sel, pts, opts = {}) {
  await page.evaluate(([s, pts, o]) => {
    const c = document.querySelector(s), base = { pointerId: 7, pointerType: 'pen', isPrimary: true, bubbles: true, cancelable: true, pressure: 0.5 };
    const ev = (t, p, ex = {}) => c.dispatchEvent(new PointerEvent(t, { ...base, clientX: p[0], clientY: p[1], ...ex }));
    ev('pointerdown', pts[0], { button: o.eraser ? 5 : 0, buttons: o.eraser ? 32 : 1 });
    for (const p of pts.slice(1)) ev('pointermove', p, { buttons: o.eraser ? 32 : 1 });
    ev('pointerup', pts[pts.length - 1], { button: o.eraser ? 5 : 0, buttons: 0 });
  }, [sel, pts, opts]);
}
// gomma attiva sul foglio sel: tratto storto in basso, gomma, Annulla, di nuovo gomma
async function strayAndErase(page, sel, label) {
  const b = await box(page, sel), y = b.y + b.h * 0.975;
  const n0 = await nStrokes(page, sel);
  await touchPath(page, line(b.x + b.w * 0.03, y, b.x + b.w * 0.35, y));
  ok(await nStrokes(page, sel) === n0 + 1, `${label}: tratto storto aggiunto`);
  const btn = await page.$('.erase-btn'); ok(!!btn && await btn.isVisible(), `${label}: pulsante gomma visibile`);
  const bb = await btn.boundingBox(); const vw = await page.evaluate(() => innerWidth);
  ok(bb && bb.x >= 0 && bb.x + bb.width <= vw + 1 && bb.width >= 40, `${label}: pulsante gomma dentro lo schermo (${bb && Math.round(bb.width)}px)`);
  await btn.tap(); await sleep(50);
  ok(await tool(page) === 'eraser' && await btn.getAttribute('aria-pressed') === 'true', `${label}: gomma attiva`);
  await touchPath(page, line(b.x + b.w * 0.02, y - 4, b.x + b.w * 0.06, y + 2, 4));
  ok(await nStrokes(page, sel) === n0, `${label}: gomma toglie solo il tratto toccato (${n0} restano)`);
  const ud = await page.$('#x-undo, #w-undo, #l-undo');
  if (ud) { await ud.tap(); await sleep(40); ok(await nStrokes(page, sel) === n0 + 1, `${label}: Annulla rimette il tratto cancellato`);
    await touchPath(page, line(b.x + b.w * 0.02, y - 4, b.x + b.w * 0.06, y + 2, 4)); ok(await nStrokes(page, sel) === n0, `${label}: ricancellato`); }
  return btn;
}

(async () => {
  const browser = await chromium.launch();
  for (const [name, vp] of [['iphone', { width: 390, height: 844 }], ['iphone-se', { width: 375, height: 667 }], ['ipad', { width: 820, height: 1180 }], ['ipad-land', { width: 1180, height: 820 }], ['pc', { width: 1440, height: 900 }]]) {
    console.log('—', name);
    const ctx = await browser.newContext({ viewport: vp, hasTouch: true, deviceScaleFactor: 1 });
    await ctx.route(/gstatic|googleapis/, r => r.abort());
    await ctx.addInitScript(() => { window.HIRA_FIREBASE = null; let q = 4242; Math.random = () => (q = (q * 16807) % 2147483647) / 2147483647; if (!sessionStorage.x) { localStorage.clear(); sessionStorage.x = 1; } });
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.goto(URL0); await sleep(300);
    // Hiragana › Allenamento
    await page.tap('#h-hira'); await page.tap('#s-train'); await sleep(250);
    for (let r = 0; r < 2; r++) {
      const it = await page.evaluate(() => window.JCA.item());
      await drawWord(page, '#x-pad', it.target);
      const btn = await strayAndErase(page, '#x-pad', `Allenamento ${it.target}`);
      if (r === 0) await page.screenshot({ path: path.join(SHOTS, `eraser-${name}-train.png`) });
      await btn.tap(); ok(await tool(page) === 'pen', 'di nuovo penna');
      if (it.needRo) await page.fill('#x-ro', it.ro);
      await page.tap('#x-check'); await sleep(120);
      const f = await page.evaluate(() => { const f = document.querySelector('#x-fb .fb'); return f ? f.className + ' ' + f.innerText : ''; });
      ok(/fb (ok|tip)/.test(f), `riconoscimento intatto dopo la gomma: ${it.target} → ${f.replace(/\n/g, ' ')}`);
      await page.tap('#x-next'); await sleep(100);
    }
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'niente scroll orizzontale');
    // Pencil: doppio tocco della punta = cambia penna/gomma, senza lasciare puntini
    { const b = await box(page, '#x-pad'), p = [b.x + b.w / 2, b.y + b.h / 2], n0 = await nStrokes(page, '#x-pad');
      await pen(page, '#x-pad', [p]); await sleep(60); await pen(page, '#x-pad', [[p[0] + 2, p[1] + 1]]); await sleep(30);
      ok(await tool(page) === 'eraser' && await nStrokes(page, '#x-pad') === n0, 'Pencil doppio tocco → gomma (nessun puntino)');
      await pen(page, '#x-pad', [p]); await sleep(60); await pen(page, '#x-pad', [p]); await sleep(30);
      ok(await tool(page) === 'pen', 'Pencil doppio tocco → penna');
      // tratto con la Pencil, poi estremità gomma (button 5) lo cancella senza cambiare modalità
      await pen(page, '#x-pad', line(b.x + b.w * 0.2, b.y + b.h * 0.2, b.x + b.w * 0.6, b.y + b.h * 0.25));
      ok(await nStrokes(page, '#x-pad') === n0 + 1, 'tratto con la Pencil');
      await pen(page, '#x-pad', line(b.x + b.w * 0.4, b.y + b.h * 0.15, b.x + b.w * 0.4, b.y + b.h * 0.3, 5), { eraser: true });
      ok(await nStrokes(page, '#x-pad') === n0 && await tool(page) === 'pen', 'estremità gomma cancella, resta penna');
      // un singolo tocco lento non cambia nulla
      await pen(page, '#x-pad', [p]); await sleep(500); await pen(page, '#x-pad', [p]);
      ok(await tool(page) === 'pen', 'due tocchi lenti: nessun cambio');
      await page.evaluate(() => { const c = document.querySelector('#x-pad')._pad; c.clear(); });
      // la Pencil ha attivato "solo Pencil": per i passi dopo si torna alle dita
      await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('jca-device-v1') || '{}'); d.pencilOnly = false; d.penSeen = true; localStorage.setItem('jca-device-v1', JSON.stringify(d)); });
    }
    // Vocabolario (foglio largo unico)
    await page.goto(URL0); await sleep(300);
    await page.tap('#h-hira'); await page.tap('#s-alpha'); await page.tap('#a-all'); await page.tap('#b-back'); await page.tap('#s-vocab'); await sleep(250);
    { const it = await page.evaluate(() => window.JCA.item());
      await drawWord(page, '#x-pad', it.target);
      const btn = await strayAndErase(page, '#x-pad', `Vocabolario ${it.target}`);
      await page.screenshot({ path: path.join(SHOTS, `eraser-${name}-vocab.png`) });
      await btn.tap();
      if (it.needRo) await page.fill('#x-ro', it.ro); if (it.needIt) await page.fill('#x-it', it.it.split(/[;,]/)[0]);
      await page.tap('#x-check'); await sleep(150);
      const f = await page.evaluate(() => { const f = document.querySelector('#x-fb .fb'); return f ? f.className : ''; });
      ok(/fb (ok|tip)/.test(f), `vocabolario riconosciuto dopo la gomma: ${it.target} → ${f}`); }
    // Giapponese completo › Writing › Scrivi
    await page.goto(URL0); await page.waitForSelector('#h-full');
    await page.tap('#h-full'); await page.waitForSelector('#f-writing'); await page.tap('#f-writing'); await page.waitForSelector('#fi-w-write');
    await page.tap('#fi-w-write'); await page.waitForSelector('#w-pad0');
    { const b = await box(page, '#w-pad0'); await touchPath(page, line(b.x + b.w * 0.3, b.y + b.h * 0.5, b.x + b.w * 0.5, b.y + b.h * 0.5));
      const btn = await strayAndErase(page, '#w-pad0', 'Writing'); await page.screenshot({ path: path.join(SHOTS, `eraser-${name}-writing.png`) }); await btn.tap(); }
    // Giapponese completo › Listening (scrivi in giapponese)
    await page.goto(URL0); await page.waitForSelector('#h-full');
    await page.tap('#h-full'); await page.waitForSelector('#f-listen'); await page.tap('#f-listen'); await page.waitForSelector('#fi-lja');
    await page.tap('#fi-lja'); await page.waitForSelector('#l-pad');
    { const b = await box(page, '#l-pad'); await touchPath(page, line(b.x + b.w * 0.3, b.y + b.h * 0.5, b.x + b.w * 0.5, b.y + b.h * 0.5));
      const btn = await strayAndErase(page, '#l-pad', 'Listening'); await page.screenshot({ path: path.join(SHOTS, `eraser-${name}-listen.png`) }); await btn.tap(); }
    // Kanji › Allenamento (foglio a tutto schermo)
    await page.goto(URL0); await sleep(300);
    ok(!errs.length, 'nessun errore JS' + (errs.length ? ': ' + errs.join(' | ') : ''));
    await ctx.close();
  }
  await browser.close(); console.log(`${passes} ok, ${fails} errori`); process.exit(fails ? 1 : 0);
})();

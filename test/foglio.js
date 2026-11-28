// Giapponese completo › Foglio libero: penna, gomma, doppio tocco Pencil, annulla/ripeti, salvataggio e ripresa.
// Uso: python3 -m http.server 8765, poi node test/foglio.js [url]
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const URL0 = process.argv[2] || 'http://localhost:8765/';
const SHOTS = process.env.SHOTS || path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
let fails = 0, passes = 0;
const ok = (c, m) => { if (c) { passes++; console.log('  ✓', m); } else { fails++; console.log('  ✗', m); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const st = page => page.evaluate(() => window.JCA_FG());
async function box(page) { return page.evaluate(() => { const r = document.querySelector('#g-cv').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }); }
async function touchLine(page, pts) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts[0][0], y: pts[0][1], id: 1 }] });
  for (const p of pts.slice(1)) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p[0], y: p[1], id: 1 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}
const line = (b, fx0, fy0, fx1, fy1, n = 12) => Array.from({ length: n + 1 }, (_, i) => [b.x + b.w * (fx0 + (fx1 - fx0) * i / n), b.y + b.h * (fy0 + (fy1 - fy0) * i / n)]);
async function penTap(page, x, y) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1, pointerType: 'pen' });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1, pointerType: 'pen' });
  await cdp.detach();
}
async function penLine(page, pts) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pts[0][0], y: pts[0][1], button: 'left', buttons: 1, clickCount: 1, pointerType: 'pen' });
  for (const p of pts.slice(1)) await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p[0], y: p[1], button: 'left', buttons: 1, pointerType: 'pen' });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pts.at(-1)[0], y: pts.at(-1)[1], button: 'left', buttons: 0, clickCount: 1, pointerType: 'pen' });
  await cdp.detach();
}

(async () => {
  const browser = await chromium.launch();
  const REMOTE = new Map(); // finto Firestore condiviso tra "dispositivi"
  async function newDevice(vp) {
    const ctx = await browser.newContext({ viewport: vp, hasTouch: true, deviceScaleFactor: 1 });
    await ctx.route(/gstatic|googleapis/, r => r.abort());
    await ctx.exposeFunction('__dget', id => (REMOTE.has(id) ? JSON.parse(REMOTE.get(id)) : null));
    await ctx.exposeFunction('__dset', (id, d) => { REMOTE.set(id, JSON.stringify(d)); return true; });
    await ctx.exposeFunction('__ddel', id => { REMOTE.delete(id); return true; });
    await ctx.addInitScript(() => { window.HIRA_FIREBASE = null; window.JCA_DOCS = { get: id => window.__dget(id), set: (id, d) => window.__dset(id, d), del: id => window.__ddel(id) }; });
    const page = await ctx.newPage(); page.errs = []; page.on('pageerror', e => page.errs.push(e.message));
    await page.goto(URL0); await page.waitForSelector('#h-full');
    return { ctx, page };
  }
  for (const [name, vp] of [['iphone', { width: 390, height: 844 }], ['ipad', { width: 820, height: 1180 }], ['ipad-land', { width: 1180, height: 820 }], ['pc', { width: 1440, height: 900 }]]) {
    console.log('—', name); REMOTE.clear();
    const { ctx, page } = await newDevice(vp);
    await page.tap('#h-full'); await page.waitForSelector('#f-draw');
    await page.tap('#f-draw'); await page.waitForSelector('#fg-new');
    ok(await page.isVisible('#fg-new'), 'elenco fogli con "Nuovo foglio"');
    await page.tap('#fg-new'); await page.waitForSelector('#g-cv');
    await page.waitForFunction(() => window.JCA_FG() && window.JCA_FG().loaded);
    let b = await box(page);
    ok(b.y + b.h <= vp.height + 1 && b.w > 200, `pagina intera visibile (${Math.round(b.w)}×${Math.round(b.h)})`);
    const tl = await page.evaluate(() => { const t = document.querySelector('.fg-tools').getBoundingClientRect(); return Math.abs((t.left + t.right) / 2 - innerWidth / 2); });
    ok(tl < 12, 'strumenti centrati');
    await touchLine(page, line(b, 0.1, 0.1, 0.6, 0.1));
    await touchLine(page, line(b, 0.1, 0.3, 0.6, 0.3));
    await touchLine(page, line(b, 0.1, 0.5, 0.6, 0.5));
    ok((await st(page)).n === 3, 'penna con il dito: 3 tratti');
    await page.tap('#g-undo'); ok((await st(page)).n === 2, 'annulla');
    await page.tap('#g-redo'); ok((await st(page)).n === 3, 'ripeti');
    await page.tap('#g-er'); ok((await st(page)).tool === 'erase', 'gomma dal pulsante');
    await touchLine(page, line(b, 0.35, 0.05, 0.35, 0.2));
    ok((await st(page)).n === 2, 'gomma cancella il tratto toccato');
    await page.tap('#g-undo'); ok((await st(page)).n === 3, 'annulla la gomma');
    await page.tap('#g-pen');
    // seconda dita (palmo/gesto) durante un tratto: non disegna
    {
      const cdp = await page.context().newCDPSession(page); const p = line(b, 0.2, 0.7, 0.5, 0.7);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p[0][0], y: p[0][1], id: 1 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p[3][0], y: p[3][1], id: 1 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p[3][0], y: p[3][1], id: 1 }, { x: p[8][0], y: p[8][1] + 40, id: 2 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach();
      ok((await st(page)).n === 3, 'due dita: nessun tratto');
    }
    // Pencil: un tratto, poi doppio tocco = gomma, ancora doppio tocco = penna (senza segni)
    await penLine(page, line(b, 0.1, 0.8, 0.7, 0.8));
    ok((await st(page)).n === 4, 'tratto con la Pencil');
    const tx = b.x + b.w * 0.8, ty = b.y + b.h * 0.9;
    await penTap(page, tx, ty); await sleep(90); await penTap(page, tx + 2, ty + 1);
    let s = await st(page);
    ok(s.tool === 'erase' && s.n === 4, `doppio tocco Pencil → gomma, nessun punto lasciato (${s.tool}, ${s.n})`);
    await page.screenshot({ path: path.join(SHOTS, `foglio-${name}.png`) });
    await penTap(page, tx, ty); await sleep(90); await penTap(page, tx + 1, ty);
    s = await st(page); ok(s.tool === 'pen' && s.n === 4, 'doppio tocco Pencil → penna');
    await penTap(page, tx, ty); await sleep(600);
    ok((await st(page)).n === 5, 'tocco singolo = un punto');
    await page.tap('#g-undo');
    // con la Pencil attiva il dito (palmo) non disegna
    await touchLine(page, line(b, 0.2, 0.6, 0.5, 0.65));
    ok((await st(page)).n === 4, 'palmo ignorato con la Pencil');
    if (name === 'ipad-land') { const b2 = await box(page); ok(b2.w > 900 && await page.evaluate(() => document.querySelector('#g-cv').classList.contains('scroll')), `orizzontale con Pencil: pagina larga ${Math.round(b2.w)}px, dita scorrono`); await page.screenshot({ path: path.join(SHOTS, 'foglio-ipad-land-pencil.png') }); }
    await page.waitForFunction(() => window.JCA_FG().status === 'ok', null, { timeout: 8000 }).catch(() => {});
    s = await st(page); ok(s.status === 'ok', 'salvato sull\'account');
    const id = s.id;
    ok(REMOTE.has('foglio-' + id) && REMOTE.has('fogli'), 'documenti foglio + indice su Firestore');
    // indietro: elenco con miniatura
    await page.tap('#g-back'); await page.waitForSelector('#fg-new');
    ok(await page.evaluate(id => !!document.querySelector(`.fg-th[data-id="${id}"] img`), id), 'miniatura nell\'elenco');
    // rinomina
    await page.tap(`.fg-more[data-id="${id}"]`); await page.tap(`.fg-ren[data-id="${id}"]`);
    await page.fill('#fg-in', 'Kana di prova'); await page.press('#fg-in', 'Enter');
    ok((await page.textContent(`.fg-card[data-id="${id}"] .nm`)) === 'Kana di prova', 'rinomina');
    await page.screenshot({ path: path.join(SHOTS, `fogli-${name}.png`) });
    await sleep(1200);
    // altro dispositivo: stesso account, memoria vuota
    const d2 = await newDevice(vp);
    await d2.page.tap('#h-full'); await d2.page.waitForSelector('#f-draw'); await d2.page.tap('#f-draw');
    await d2.page.waitForSelector(`.fg-th[data-id="${id}"]`, { timeout: 5000 }).catch(() => {});
    ok(await d2.page.isVisible(`.fg-th[data-id="${id}"]`), 'altro dispositivo: foglio nell\'elenco');
    ok((await d2.page.textContent(`.fg-card[data-id="${id}"] .nm`).catch(() => '')) === 'Kana di prova', 'altro dispositivo: nome');
    await d2.page.tap(`.fg-th[data-id="${id}"]`);
    await d2.page.waitForFunction(() => window.JCA_FG() && window.JCA_FG().loaded);
    ok((await st(d2.page)).n === 4, 'altro dispositivo: foglio ripreso con i tratti');
    // riapertura sullo stesso dispositivo dopo ricarica
    await page.reload(); await page.waitForSelector('#h-full'); await page.tap('#h-full'); await page.tap('#f-draw');
    await page.tap(`.fg-th[data-id="${id}"]`); await page.waitForFunction(() => window.JCA_FG() && window.JCA_FG().loaded);
    ok((await st(page)).n === 4, 'ripreso dopo ricarica');
    await page.tap('#g-back'); await page.waitForSelector('#fg-new');
    // elimina con conferma
    await page.tap(`.fg-more[data-id="${id}"]`); await page.tap(`.fg-del[data-id="${id}"]`);
    ok(await page.isVisible(`.fg-yes[data-id="${id}"]`), 'conferma prima di eliminare');
    await page.tap(`.fg-yes[data-id="${id}"]`); await sleep(500);
    ok(!(await page.isVisible(`.fg-th[data-id="${id}"]`)) && !REMOTE.has('foglio-' + id), 'eliminato (dispositivo e account)');
    if (name === 'pc') { // foglio enorme: diviso in più documenti e riletto uguale
      const r = await page.evaluate(async () => {
        let seed = 7; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
        const big = Array.from({ length: 9000 }, () => Array.from({ length: 30 }, () => [Math.round(rnd() * 2000) / 2, Math.round(rnd() * 2828) / 2]));
        const m = window.JCA_FS.create('big'); await window.JCA_FS.store(m.id, big, '');
        localStorage.removeItem('jca-foglio-' + m.id);
        const back = await window.JCA_FS.load(m.id);
        return { id: m.id, same: JSON.stringify(back.strokes) === JSON.stringify(big) };
      });
      const n = [...REMOTE.keys()].filter(k => k.startsWith('foglio-' + r.id)).length;
      ok(r.same && n > 1, `foglio grande: ${n} documenti, riletto identico`);
    }
    ok(!page.errs.length && !d2.page.errs.length, 'nessun errore JS ' + page.errs.concat(d2.page.errs).join(' | '));
    await d2.ctx.close(); await ctx.close();
  }
  await browser.close();
  console.log(`\n${passes} ok, ${fails} falliti`); process.exit(fails ? 1 : 0);
})();

// Test: Giapponese completo › Particelle e ordine (Completa, Ricostruisci la frase).
// Uso: python3 -m http.server 8765, poi node test/struct.js [url]
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const URL0 = process.argv[2] || 'http://localhost:8765/';
const SHOTS = process.env.SHOTS || path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
let fails = 0, passes = 0;
const ok = (c, m) => { if (c) { passes++; console.log('  ✓', m); } else { fails++; console.log('  ✗', m); } };
const CL = require('../app/data/completamento.json'), OR = require('../app/data/ordine.json');
(async () => {
  ok(CL.length >= 40 && OR.length >= 40, `dati: ${CL.length} completamento, ${OR.length} ordine`);
  ok(CL.every(c => c.w[c.b] && c.o.length >= 2 && !c.o.includes(c.w[c.b]) && c.w.length === c.r.length && c.y), 'completamento: buco, opzioni e spiegazione');
  ok(OR.every(o => o.w.length >= 2 && o.w.length === o.r.length && new Set(o.w).size === o.w.length && o.y), 'ordine: blocchi unici con romaji e spiegazione');
  const browser = await chromium.launch();
  for (const vp of [{ width: 390, height: 844, n: 'iphone' }, { width: 820, height: 1106, n: 'ipad' }, { width: 1180, height: 750, n: 'ipad-o' }]) {
    console.log(vp.n);
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, hasTouch: true });
    await ctx.route(/gstatic|googleapis/, r => r.abort());
    await ctx.addInitScript(() => { window.HIRA_FIREBASE = null; });
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.goto(URL0); await page.waitForSelector('#h-full');
    await page.click('#h-full'); await page.click('#f-struct');
    ok(await page.isVisible('#fi-cloze') && await page.isVisible('#fi-order'), 'menu con Completa e Ricostruisci');
    // Completa: risposta giusta poi sbagliata
    await page.click('#fi-cloze');
    for (const right of [true, false]) {
      const it = await page.evaluate(() => window.JCA_ST.q().item);
      const opts = await page.$$eval('.sopt .k', a => a.map(x => x.textContent));
      const ans = it.w[it.b], idx = right ? opts.indexOf(ans) : opts.findIndex(o => o !== ans);
      await page.locator('.sopt').nth(idx).tap();
      const fb = await page.textContent('.fb');
      ok(right ? /Giusto/.test(fb) : fb.includes('Era ' + ans), `${right ? 'giusta' : 'sbagliata'}: ${fb.slice(0, 60)}`);
      ok(fb.includes(it.y), 'spiega il perché');
      if (right) await page.screenshot({ path: `${SHOTS}/st-cloze-${vp.n}.png` });
      await page.click('#x-next');
    }
    const c = await page.evaluate(() => window.JCA_ST.q()); ok(c.ok === 1 && c.n === 2, 'contatore ✓1 ✗1');
    await page.click('#x-back'); await page.click('#fi-order');
    // Ricostruisci: tocchi nell'ordine giusto
    let it = await page.evaluate(() => window.JCA_ST.q().item);
    for (const w of it.w) await page.locator('#o-bank .chip', { hasText: w }).first().tap();
    await page.screenshot({ path: `${SHOTS}/st-order-pre-${vp.n}.png` });
    await page.click('#x-check');
    ok(/Giusto/.test(await page.textContent('.fb')), 'ordine giusto con i tocchi');
    await page.click('#x-next');
    // sbagliato: ordine inverso, poi Riprova
    it = await page.evaluate(() => window.JCA_ST.q().item);
    for (const w of [...it.w].reverse()) await page.locator('#o-bank .chip', { hasText: w }).first().tap();
    const valid = await page.evaluate(() => window.JCA_ST.valid());
    if (!valid.includes([...it.w].reverse().join(' '))) {
      await page.click('#x-check'); ok(await page.isVisible('.sright') && await page.isVisible('#x-retry'), 'sbagliato: mostra la frase giusta e Riprova');
      await page.screenshot({ path: `${SHOTS}/st-order-bad-${vp.n}.png` });
      await page.click('#x-retry'); ok((await page.$$('#o-bank .chip')).length === it.w.length, 'Riprova rimette i blocchi');
    }
    // trascinamento: secondo blocco nella riga, poi il primo PRIMA di lui
    await page.click('#x-back'); await page.click('#fi-order');
    it = await page.evaluate(() => window.JCA_ST.q().item);
    const drag = async (sel, tx, ty) => { const b = await page.locator(sel).first().boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + 30, b.y + 10, { steps: 4 }); await page.mouse.move(tx, ty, { steps: 8 }); await page.mouse.up(); };
    const L = await page.locator('#o-line').boundingBox();
    await drag(`#o-bank .chip:has-text("${it.w[1]}")`, L.x + L.width / 2, L.y + L.height / 2);
    let lineW = await page.$$eval('#o-line .chip .k', a => a.map(x => x.textContent));
    ok(lineW.join() === it.w[1], 'trascinato nella riga');
    const f = await page.locator('#o-line .chip').first().boundingBox();
    await drag(`#o-bank .chip:has-text("${it.w[0]}")`, f.x + 4, f.y + f.height / 2);
    lineW = await page.$$eval('#o-line .chip .k', a => a.map(x => x.textContent));
    ok(lineW.join() === [it.w[0], it.w[1]].join(), 'trascinato prima: ' + lineW.join(' '));
    for (const w of it.w.slice(2)) await page.locator('#o-bank .chip', { hasText: w }).first().tap();
    await page.click('#x-check'); ok(/Giusto/.test(await page.textContent('.fb')), 'ordine giusto col trascinamento');
    await page.screenshot({ path: `${SHOTS}/st-order-ok-${vp.n}.png` });
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'niente scorrimento orizzontale');
    ok(!errs.length, 'nessun errore JS ' + errs.join(' | '));
    await ctx.close();
  }
  await browser.close();
  console.log(`\n${passes} ok, ${fails} falliti`); process.exit(fails ? 1 : 0);
})();

// Test di Giapponese completo › Lettura (Capisci e Leggi) con riconoscitore vocale finto.
// Uso: python3 -m http.server 8765, poi node test/lettura.js
const { chromium } = require('playwright');
const URL0 = process.argv[2] || 'http://localhost:8765/';
const SHOTS = process.env.SHOTS || require('path').join(__dirname, 'shots');
require('fs').mkdirSync(SHOTS, { recursive: true });
let f = 0, p = 0; const ok = (c, m) => { if (c) { p++; console.log('  ✓', m); } else { f++; console.log('  ✗', m); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch();
  for (const [name, vp] of [['iphone', { width: 390, height: 664 }], ['ipad-v', { width: 820, height: 1106 }], ['ipad-o', { width: 1180, height: 750 }], ['pc', { width: 1366, height: 800 }]]) {
    const ctx = await b.newContext({ viewport: vp, hasTouch: name !== 'pc' });
    await ctx.route(/gstatic|googleapis/, r => r.abort());
    await ctx.addInitScript(() => {
      window.HIRA_FIREBASE = null; window.__say = '';
      window.SpeechRecognition = window.webkitSpeechRecognition = class { start() { const me = this; window.__started = (window.__started || 0) + 1; setTimeout(() => {
        const tx = window.__say;
        if (tx) { const alt = [{ transcript: tx }]; alt.isFinal = true; me.onresult && me.onresult({ resultIndex: 0, results: [alt] }); }
        setTimeout(() => me.onend && me.onend(), 50); }, 150); }
        stop() { this.onend && this.onend(); } abort() {} };
    });
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
    await pg.goto(URL0); await pg.waitForSelector('#h-full');
    console.log(name);
    await pg.click('#h-full'); await pg.click('#f-read'); await pg.waitForSelector('#fi-read-it');
    await pg.screenshot({ path: `${SHOTS}/rd-${name}-menu.png` });
    await pg.click('#fi-read-it'); await pg.waitForSelector('#r-in');
    const ja = (await pg.textContent('.rd-ja')).trim();
    ok(ja.length > 0, `Capisci mostra ${ja}`);
    await pg.screenshot({ path: `${SHOTS}/rd-${name}-cap.png` });
    // risposta sbagliata
    await pg.fill('#r-in', 'gatto nero'); await pg.click('#r-check');
    ok(await pg.$('.fb.bad'), 'sbagliata segnalata');
    ok((await pg.textContent('.rd-it')).trim().length > 1, 'traduzione mostrata');
    await pg.screenshot({ path: `${SHOTS}/rd-${name}-cap-bad.png` });
    await pg.click('#r-next');
    // risposta giusta: la traduzione stessa
    const it = await pg.evaluate(() => { const ja = document.querySelector('.rd-ja').textContent; return null; });
    const want = await pg.evaluate(async () => (await (await fetch('app/data/frasi.json')).json()).find(x => x.ja === document.querySelector('.rd-ja').textContent).it);
    await pg.fill('#r-in', want.toLowerCase().replace(/[.!?]/g, '')); await pg.press('#r-in', 'Enter');
    ok(await pg.$('.fb.ok'), `giusta: ${want}`);
    ok((await pg.textContent('.c-ok')).includes('1'), 'contatore ✓ 1');
    await pg.screenshot({ path: `${SHOTS}/rd-${name}-cap-ok.png` });
    // Leggi
    await pg.click('[data-rm="say"]'); await pg.waitForSelector('#r-mic');
    const ja2 = (await pg.textContent('.rd-ja')).trim();
    await pg.screenshot({ path: `${SHOTS}/rd-${name}-say.png` });
    await pg.evaluate(() => { window.__say = '全然ちがう'; });
    await pg.click('#r-mic'); await pg.waitForSelector('#r-mic.retry', { timeout: 4000 }).catch(() => {});
    ok(await pg.$('#r-mic.retry'), 'parlato sbagliato: Riprova');
    await pg.evaluate(t => { window.__say = t; }, ja2);
    await pg.click('#r-mic'); await pg.waitForSelector('#r-mic.ok', { timeout: 4000 }).catch(() => {});
    ok(await pg.$('#r-mic.ok'), `parlato giusto: ${ja2}`);
    ok((await pg.textContent('.rd-it')).trim().length > 1, 'traduzione dopo il giusto');
    await pg.screenshot({ path: `${SHOTS}/rd-${name}-say-ok.png` });
    await sleep(2100);
    ok(await pg.$('#r-mic:not(.ok)'), 'avanza da solo');
    const ov = await pg.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    ok(ov <= 1, `senza scorrere (${ov}px)`);
    await pg.click('#r-back'); await pg.waitForSelector('#fi-read-hira');
    ok(true, 'indietro alla categoria');
    ok(!errs.length, 'nessun errore JS ' + errs.join(' | '));
    await ctx.close();
  }
  await b.close();
  console.log(`\n${p} ok, ${f} falliti`); process.exit(f ? 1 : 0);
})();

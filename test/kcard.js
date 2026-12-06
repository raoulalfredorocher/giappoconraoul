// Test della scheda kanji nella Lettura: parole con kanji toccabili, scheda parola, scheda kanji (tratti, letture, parti).
// Uso: python3 -m http.server 8765, poi node test/kcard.js
const { chromium } = require('playwright');
const URL0 = process.argv[2] || 'http://localhost:8765/';
const SHOTS = process.env.SHOTS || require('path').join(__dirname, 'shots');
require('fs').mkdirSync(SHOTS, { recursive: true });
let f = 0, p = 0; const ok = (c, m) => { if (c) { p++; console.log('  ✓', m); } else { f++; console.log('  ✗', m); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch();
  for (const [name, vp] of [['iphone', { width: 390, height: 664 }], ['ipad-v', { width: 820, height: 1106 }], ['ipad-o', { width: 1180, height: 750 }], ['pc', { width: 1366, height: 800 }]]) {
    const ctx = await b.newContext({ viewport: vp, hasTouch: name !== 'pc', deviceScaleFactor: 1 });
    await ctx.route(/gstatic|googleapis/, r => r.abort());
    await ctx.addInitScript(() => { window.HIRA_FIREBASE = null; });
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
    await pg.goto(URL0); await pg.waitForSelector('#h-full');
    console.log(name);
    await pg.click('#h-full'); await pg.click('#f-read'); await pg.click('#fi-read-it'); await pg.waitForSelector('#r-in');
    // frase con un composto (学生) o almeno una parola con kanji
    for (let i = 0; i < 40 && !(await pg.$('.kw')); i++) { await pg.fill('#r-in', 'x'); await pg.click('#r-check'); await pg.click('#r-next'); }
    const kws = await pg.$$eval('.kw', a => a.map(x => x.textContent));
    ok(kws.length > 0, `parole toccabili: ${kws.join(' ')}`);
    ok((await pg.textContent('.rd-ja')).length > 0, 'frase intera');
    await pg.screenshot({ path: `${SHOTS}/kc-${name}-frase.png` });
    // scheda di una parola
    await pg.evaluate(() => window.JCA_KC.openCard({ s: '学生', r: 'がくせい', it: '' }));
    await pg.waitForSelector('.kc-ov .kc-big');
    ok((await pg.textContent('.kc-big')) === '学生', 'scheda parola 学生');
    ok((await pg.textContent('.kc-it')).includes('studente'), `significato: ${await pg.textContent('.kc-it')}`);
    ok((await pg.textContent('.kc-ro')).includes('gakusei'), 'romaji');
    const chips = await pg.$$eval('.kc-chip', a => a.map(x => x.textContent));
    ok(chips.length === 2, `kanji della parola: ${chips.join(' / ')}`);
    await sleep(400); await pg.screenshot({ path: `${SHOTS}/kc-${name}-parola.png` });
    await pg.click('.kc-chip[data-k="学"]');
    await pg.waitForSelector('#kc-svg svg');
    const np = await pg.$$eval('#kc-svg .an path', a => a.length);
    ok(np === 8, `学: ${np} tratti animati`);
    ok((await pg.textContent('.kc-rd')).includes('ガク'), 'lettura on in katakana');
    await sleep(300);
    const parts = await pg.$$eval('.kc-parts .kc-chip', a => a.map(x => x.textContent));
    ok(parts.length >= 2, `parti: ${parts.join(' + ')}`);
    await sleep(4000);
    await pg.screenshot({ path: `${SHOTS}/kc-${name}-kanji.png` });
    const box = await pg.$eval('.kc-box', e => { const r = e.getBoundingClientRect(); return { t: r.top, b: r.bottom, w: r.width, sw: e.scrollWidth, cw: e.clientWidth }; });
    ok(box.t >= 0 && box.b <= vp.height + 1 && box.sw <= box.cw + 1, `scheda dentro lo schermo (${Math.round(box.t)}-${Math.round(box.b)}, ${box.sw}/${box.cw})`);
    await pg.click('#kc-back'); await pg.waitForSelector('.kc-big');
    ok(true, 'indietro alla parola');
    await pg.click('#kc-x'); ok(!(await pg.$('.kc-ov')), 'chiusa');
    // kanji fuori dai principali: tratti dal file extra
    await pg.evaluate(() => window.JCA_KC.openCard({ s: '傘', r: 'かさ', it: '' }));
    await pg.waitForSelector('#kc-svg svg', { timeout: 8000 }).catch(() => {});
    ok(await pg.$('#kc-svg svg'), '傘: tratti caricati');
    ok((await pg.textContent('.kc-ctx')).includes('ombrello'), 'parola di un kanji: significato in testa');
    await sleep(4500); await pg.screenshot({ path: `${SHOTS}/kc-${name}-kasa.png` });
    // tocco reale su una parola della frase
    await pg.click('#kc-x');
    await pg.click('.kw');
    await pg.waitForSelector('.kc-ov');
    ok(await pg.$('.kc-big, #kc-svg'), `tocco su ${kws[0]} apre la scheda`);
    await pg.mouse.click(5, 5); await sleep(100);
    ok(!(await pg.$('.kc-ov')), 'tocco fuori chiude');
    // Leggi ad alta voce: anche lì parole toccabili
    await pg.click('[data-rm="say"]'); await pg.waitForSelector('#r-mic');
    ok(true, 'Leggi: ' + ((await pg.$$('.kw')).length) + ' parole toccabili');
    await pg.click('#r-back');
    // frasi semplici per alfabeto (app/data/lettura.json) + PDF
    const data = await pg.evaluate(async () => (await (await fetch('app/data/lettura.json')).json()));
    for (const set of ['hira', 'kata', 'mix']) {
      await pg.waitForSelector('#fi-read-' + set); await pg.click('#fi-read-' + set);
      await pg.waitForSelector('.rd-ja');
      if ((await pg.$$('[data-rm="it"][aria-selected="false"]')).length) await pg.click('[data-rm="it"]');
      await pg.waitForSelector('#r-in');
      const ja = (await pg.textContent('.rd-ja')).trim();
      const fr = data.find(x => x.ja === ja);
      ok(fr && fr.s === set, `${set}: ${ja}`);
      await pg.waitForSelector('#r-pdf', { timeout: 3000 }).catch(() => {});
      const href = await pg.getAttribute('#r-pdf', 'href').catch(() => null);
      ok(href && href.includes('lettura-'), `${set}: PDF ${href}`);
      if (set === 'mix') {
        let n = 0; while (!(await pg.$('.kw')) && n++ < 30) { await pg.fill('#r-in', 'x'); await pg.click('#r-check'); await pg.click('#r-next'); }
        const tx = (await pg.textContent('.rd-ja')).trim(); const fx = data.find(x => x.ja === tx);
        await pg.click('.kw'); await pg.waitForSelector('.kc-ov');
        const it = await pg.$eval('.kc-ov', e => e.textContent);
        const tok = fx.t.find(x => /[一-龯]/.test(x[0]));
        ok(tok && it.includes(tok[2] || '§'), `mix: ${tok && tok[0]} → ${tok && tok[2]}`);
        await sleep(500); await pg.screenshot({ path: `${SHOTS}/kc-${name}-mix-card.png` });
        await pg.click('#kc-x');
      } else {
        await pg.fill('#r-in', fr.it.replace(/ *\(.*\)/, '')); await pg.click('#r-check');
        ok(await pg.$('.fb.ok'), `${set}: giusta "${fr.it}"`);
      }
      await pg.screenshot({ path: `${SHOTS}/kc-${name}-${set}.png` });
      const ov = await pg.evaluate(() => document.documentElement.scrollHeight - innerHeight);
      ok(ov <= 1, `${set}: senza scorrere (${ov}px)`);
      await pg.click('#r-back');
    }
    ok(!errs.length, 'nessun errore JS ' + errs.join(' | '));
    await ctx.close();
  }
  await b.close();
  console.log(`\n${p} ok, ${f} falliti`); process.exit(f ? 1 : 0);
})();

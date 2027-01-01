// Service worker: seconda apertura dalla cache, offline completo (pagina, app, dizionario kanji, tratti a blocchi).
// Uso: python3 -m http.server 8765 (nella cartella del repo), poi: node test/sw-offline.js [http://localhost:8765/]
const { chromium } = require('playwright');
const URL0 = process.argv[2] || 'http://localhost:8765/';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0, passes = 0;
const ok = (c, m) => { if (c) { passes++; console.log('  ✓', m); } else { fails++; console.log('  ✗', m); } };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 820, height: 1180 } });
  await ctx.route(/gstatic|googleapis/, r => r.abort());
  await ctx.addInitScript(() => { window.HIRA_FIREBASE = null; });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.goto(URL0); await page.evaluate(() => navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready)); /* sul sito lo registra index.html (solo https) */ await sleep(500);
  await page.reload(); await sleep(800);
  ok(await page.evaluate(() => !!navigator.serviceWorker.controller), 'pagina controllata dal service worker');
  ok(await page.evaluate(() => window.JCA && typeof window.JCA.view === 'function'), 'app avviata');
  // dizionario e un blocco di tratti nella cache
  const nav = async ids => { for (const id of ids) { await page.click(id); await sleep(300); } };
  await nav(['#h-kanji', '#j-list', '#m-alpha']);
  await page.fill('#ka-q', 'kasa'); await sleep(300);
  ok(await page.evaluate(() => document.querySelector('#ka-res [data-ch="傘"]') !== null), 'online: kasa → 傘');
  await page.click('#ka-res [data-pick="傘"]'); await sleep(800);
  const keys = await page.evaluate(async () => { const out = []; for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(k + ' ' + new URL(r.url).pathname + new URL(r.url).search); return out; });
  ok(keys.some(k => /jca-static-.* \/app\/data\/kanji-dict\.json\?v=/.test(k)), 'dizionario in cache KEEP');
  ok(keys.some(k => /jca-static-.* \/data\/strokes\/\d\d\.json\?v=/.test(k)), 'blocco tratti in cache KEEP');
  ok(keys.some(k => /jca-[0-9a-f]{8} \/app\.js\?v=/.test(k)), 'app.js?v in cache della versione');
  // offline
  await ctx.setOffline(true);
  const t0 = Date.now(); await page.goto(URL0); await sleep(500);
  ok(await page.evaluate(() => !!document.querySelector('#h-kanji')), `offline: Home disegnata (${Date.now() - t0} ms)`);
  await nav(['#h-kanji', '#j-list', '#m-alpha']);
  await page.fill('#ka-q', 'kasa'); await sleep(300);
  ok(await page.evaluate(() => document.querySelector('#ka-res [data-ch="傘"]') !== null), 'offline: ricerca kanji funziona');
  await page.click('#ka-res [data-ch="傘"]'); await sleep(800);
  ok(await page.evaluate(() => window.JCA.view().name === 'sheet' && !!document.querySelector('canvas')), 'offline: scheda 傘 con foglio (tratti dal blocco in cache)');
  await ctx.setOffline(false);
  ok(!errs.length, 'nessun errore JS' + (errs.length ? ': ' + errs[0] : ''));
  console.log(`${passes} ok, ${fails} falliti`);
  await b.close(); process.exit(fails ? 1 : 0);
})();

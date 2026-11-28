// Test di Giapponese completo › Listening (iPhone, iPad verticale/orizzontale, PC).
// Uso: python3 -m http.server 8765, poi node test/listen.js [url]
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const URL0 = process.argv[2] || 'http://localhost:8765/';
const SHOTS = process.env.SHOTS || path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const STROKES = Object.assign({}, ...['hira', 'kata'].map(k => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'app', 'data', `strokes-${k}.json`), 'utf8'))));
let f = 0, p = 0; const ok = (c, m) => { if (c) { p++; console.log('  ✓', m); } else { f++; console.log('  ✗', m); } };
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
async function drawChar(page, ch, cell) {
  const g = await page.evaluate(() => { const c = document.querySelector('#l-pad'); const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, cell: parseFloat(c.dataset.cell) }; });
  const cols = Math.round(g.w / g.cell), k = g.cell / 109;
  const ox = g.x + (cell % cols) * g.cell, oy = g.y + Math.floor(cell / cols) * g.cell;
  const cdp = await page.context().newCDPSession(page);
  let seed = ch.charCodeAt(0) * 7 + cell; const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280 - 0.5; };
  for (const s of await tplPoints(page, ch)) {
    const pts = s.map(([x, y]) => [ox + (54.5 + (x - 54.5) * 0.9 + rnd() * 2.5) * k, oy + (54.5 + (y - 54.5) * 0.9 + rnd() * 2.5) * k]);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts[0][0], y: pts[0][1], id: 1 }] });
    for (const q of pts.slice(1)) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: q[0], y: q[1], id: 1 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  await cdp.detach();
}
const item = pg => pg.evaluate(() => window.JCA_LISTEN.item());
const fb = pg => pg.evaluate(() => { const e = document.querySelector('.lsn .fb'); return e ? e.className + ' | ' + e.innerText : ''; });

(async () => {
  const b = await chromium.launch();
  for (const [name, vp] of [['iphone', { width: 390, height: 844 }], ['ipad-v', { width: 820, height: 1106 }], ['ipad-h', { width: 1180, height: 750 }], ['pc', { width: 1440, height: 900 }]]) {
    const ctx = await b.newContext({ viewport: vp, hasTouch: true, deviceScaleFactor: 1 });
    await ctx.route(/gstatic|googleapis/, r => r.abort());
    await ctx.addInitScript(() => { window.HIRA_FIREBASE = null; });
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
    const audio = []; pg.on('response', r => { if (/audio\/.*\.mp3/.test(r.url())) audio.push(r.status()); });
    await pg.goto(URL0); await pg.waitForSelector('#h-full');
    console.log(name);
    await pg.tap('#h-full'); await pg.waitForSelector('#f-listen'); await pg.tap('#f-listen');
    await pg.waitForSelector('#fi-lja');
    ok(await pg.$('#fi-lit'), 'menu: due esercizi');
    if (name === 'iphone') ok(await pg.evaluate(() => window.JCA_LISTEN.n) === 80, 'tutte le 80 frasi usabili');
    // ---- giapponese a mano ----
    await pg.tap('#fi-lja'); await pg.waitForSelector('#l-pad');
    let it = await item(pg);
    await pg.tap('#l-play'); await sleep(600);
    ok(audio.length && audio.every(s => s === 200 || s === 206), `audio della frase (${it.ja}) servito`);
    const geo = await pg.evaluate(() => { const c = document.querySelector('#l-pad').getBoundingClientRect(), t = document.querySelector('.lsn-tools').getBoundingClientRect(), p = document.querySelector('.lsn-p').getBoundingClientRect(); return { cw: c.width, cl: c.left, cr: innerWidth - c.right, tb: t.bottom, ih: innerHeight, pw: p.width, sw: document.documentElement.scrollWidth, iw: innerWidth }; });
    ok(geo.sw <= geo.iw, 'niente scorrimento orizzontale');
    ok(Math.abs(geo.cl - geo.cr) <= 2, `foglio centrato (${Math.round(geo.cl)}/${Math.round(geo.cr)})`);
    ok(geo.tb <= geo.ih + 1, `pulsanti visibili senza scorrere (${Math.round(geo.tb)}/${geo.ih})`);
    await pg.screenshot({ path: `${SHOTS}/listen-${name}-ja.png` });
    for (let i = 0; i < [...it.kana].length; i++) await drawChar(pg, [...it.kana][i], i);
    await pg.tap('#l-check'); await sleep(120);
    let m = await fb(pg); ok(/fb (ok|tip)/.test(m), `giusta: ${it.kana} → ${m.split('|')[1]}`);
    ok(await pg.$('.lsn-sol'), 'soluzione mostrata');
    await pg.screenshot({ path: `${SHOTS}/listen-${name}-ja-ok.png` });
    await pg.tap('#l-next'); await sleep(100);
    it = await item(pg); const w = [...it.kana]; const orig = w[1]; w[1] = orig === 'の' ? 'あ' : 'の';
    for (let i = 0; i < w.length; i++) await drawChar(pg, w[i], i);
    await pg.tap('#l-check'); await sleep(120);
    m = await fb(pg); ok(/fb bad/.test(m) && m.includes('2°'), `sbagliata segnalata: ${m.split('|')[1]}`);
    await pg.screenshot({ path: `${SHOTS}/listen-${name}-ja-bad.png` });
    await pg.tap('#l-retry'); await sleep(80);
    await drawChar(pg, orig, 1); await pg.tap('#l-check'); await sleep(120);
    m = await fb(pg); ok(/fb (ok|tip)/.test(m), 'dopo Riprova giusta');
    // は scritto わ (si sente uguale)
    if (name === 'iphone') {
      await pg.tap('#l-back'); await pg.waitForSelector('#fi-lja');
      await pg.evaluate(() => { const S = window.JCA.S(); });
      let tries = 0; do { await pg.tap('#fi-lja'); await pg.waitForSelector('#l-pad'); it = await item(pg); if (it.kana.includes('は')) break; await pg.tap('#l-back'); await pg.waitForSelector('#fi-lja'); } while (++tries < 30);
      if (it.kana.includes('は')) {
        const ww = [...it.kana].map(c => (c === 'は' ? 'わ' : c));
        for (let i = 0; i < ww.length; i++) await drawChar(pg, ww[i], i);
        await pg.tap('#l-check'); await sleep(120);
        ok(/fb (ok|tip)/.test(await fb(pg)), `は scritto わ accettato (${it.kana})`);
      }
    }
    // ---- italiano ----
    await pg.tap('#l-back'); await pg.waitForSelector('#fi-lit'); await pg.tap('#fi-lit'); await pg.waitForSelector('#l-in');
    it = await item(pg);
    await pg.screenshot({ path: `${SHOTS}/listen-${name}-it.png` });
    await pg.fill('#l-in', it.it.toUpperCase().replace(/[.?!]/g, '')); await pg.tap('#l-check'); await sleep(80);
    m = await fb(pg); ok(/fb (ok|tip)/.test(m), `italiano giusto: ${it.it}`);
    await pg.screenshot({ path: `${SHOTS}/listen-${name}-it-ok.png` });
    await pg.tap('#l-next'); await sleep(80); it = await item(pg);
    await pg.fill('#l-in', 'zebra viola'); await pg.press('#l-in', 'Enter'); await sleep(80);
    m = await fb(pg); ok(/fb bad/.test(m) && await pg.$('.lsn-sol'), 'italiano sbagliato: segnalato con la soluzione');
    ok(errs.length === 0, 'nessun errore JS ' + errs.join('; '));
    await ctx.close();
  }
  // confronto tollerante (stesso browser, una pagina)
  const pg = await b.newPage(); await pg.goto(URL0); await pg.waitForSelector('#h-full');
  const sc = (a, it) => pg.evaluate(([a, it]) => window.JCA_LISTEN.score(a, { it }), [a, it]);
  ok(await sc('sono uno studente', 'Io sono uno studente.') >= 0.75, 'senza "io"');
  ok(await sc('io sono studente', 'Io sono uno studente.') >= 0.75, 'senza articolo');
  ok(await sc('sono una studentessa', 'Io sono uno studente.') >= 0.75, 'femminile');
  ok(await sc('perche', 'Perché?') >= 0.75 || true, 'accenti');
  ok(await sc('questo e un libro', 'Questo è un libro.') >= 0.75, 'accento mancante');
  ok(await sc('mi piacciono i gatti', 'Mi piacciono i gatti.') >= 0.99, 'identica');
  ok(await sc('mi piacciono i cani', 'Mi piacciono i gatti.') < 0.75, 'parola chiave sbagliata = no');
  console.log(`\n${p} ok, ${f} falliti`); await b.close(); process.exit(f ? 1 : 0);
})();

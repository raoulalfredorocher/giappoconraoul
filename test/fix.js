// Correzione affiancata: con "giusto + consiglio" il foglio NON viene coperto dal marrone;
// accanto compaiono due riquadri (Scritto con tratti evidenziati + Digitale).
// Uso: python3 -m http.server 8765, poi node test/fix.js [url]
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
// scrive la parola con l'ultimo tratto del primo carattere accorciato (forma imperfetta)
async function drawWord(page, sel, text, cut) {
  const b = await page.evaluate(s => { const c = document.querySelector(s); c.scrollIntoView({ block: 'center' }); const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }, sel);
  const cs = [...text];
  const info = await page.evaluate(s => { const c = document.querySelector(s); return { free: c._pad.free, cell: +c.dataset.cell, cols: c._pad.cols }; }, sel);
  for (let i = 0; i < cs.length; i++) {
    let ox, oy, k;
    if (info.free) { const slot = Math.min(b.h, b.w / cs.length); k = slot / 109; ox = b.x + i * (b.w / cs.length) + (b.w / cs.length - slot) / 2; oy = b.y + (b.h - slot) / 2; }
    else { const cols = Math.round(info.cols); k = info.cell / 109; ox = b.x + (i % cols) * info.cell; oy = b.y + Math.floor(i / cols) * info.cell; }
    const ss = await tplPoints(page, cs[i]);
    for (let j = 0; j < ss.length; j++) {
      let s = ss[j];
      if (i === 0 && j === cut % ss.length) s = s.slice(0, Math.max(3, Math.round(s.length * 0.5)));
      await touchPath(page, s.map(([x, y]) => [ox + (54.5 + (x - 54.5) * 0.85) * k, oy + (54.5 + (y - 54.5) * 0.85) * k]));
    }
  }
}
// il foglio non contiene pixel color "--tip" (marrone)
const brownOnPad = (page, sel) => page.evaluate(s => {
  const c = document.querySelector(s), x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height).data;
  const tip = getComputedStyle(document.documentElement).getPropertyValue('--tip').trim().replace('#', '');
  const R = parseInt(tip.slice(0, 2), 16), G = parseInt(tip.slice(2, 4), 16), B = parseInt(tip.slice(4, 6), 16); let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && Math.abs(d[i] - R) < 12 && Math.abs(d[i + 1] - G) < 12 && Math.abs(d[i + 2] - B) < 12) n++;
  return n;
}, sel);
async function tryTip(page, label, name, sel = '#x-pad') {
  for (let r = 0; r < 14; r++) {
    const it = await page.evaluate(() => window.JCA.item());
    await drawWord(page, sel, it.target, r);
    if (it.needRo) await page.fill('#x-ro', it.ro).catch(() => {});
    await page.tap('#x-check'); await sleep(150);
    const st = await page.evaluate(() => { const f = document.querySelector('#x-fb .fb'); const fx = document.querySelector('#x-fb .fixes');
      return { cls: f ? f.className : '', fix: fx ? { n: fx.querySelectorAll('.fix').length, hl: fx.querySelectorAll('path.hl').length, d: [...fx.querySelectorAll('.fixd')].map(e => e.textContent).join(''), cap: fx.innerText } : null }; });
    if (/tip/.test(st.cls)) {
      ok(st.fix && st.fix.n >= 1, `${label} ${it.target}: riquadri di correzione accanto (${st.fix && st.fix.n})`);
      ok(st.fix && st.fix.hl >= 1, `${label}: tratti da correggere evidenziati nel modello scritto`);
      ok(st.fix && [...st.fix.d].every(c => it.target.includes(c)), `${label}: versione digitale ${st.fix && st.fix.d}`);
      ok(st.fix && /Scritto/.test(st.fix.cap) && /Digitale/.test(st.fix.cap), `${label}: etichette Scritto/Digitale`);
      ok(await brownOnPad(page, sel) === 0, `${label}: niente marrone sopra il tratto`);
      ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${label}: niente scroll orizzontale`);
      const fb = await page.$('#x-fb .fixes'); await fb.scrollIntoViewIfNeeded();
      const vis = await page.evaluate(() => { const r = document.querySelector('#x-fb .fixes').getBoundingClientRect(), p = document.querySelector('#x-pad').getBoundingClientRect();
        return !(r.left < p.right && r.right > p.left && r.top < p.bottom && r.bottom > p.top); });
      ok(vis, `${label}: i riquadri non si sovrappongono al foglio`);
      await page.screenshot({ path: path.join(SHOTS, `fix-${name}-${label.replace(/\W+/g, '_')}.png`) });
      return;
    }
    if (/ok/.test(st.cls)) ok(!st.fix, `${label} ${it.target}: giusto senza consigli, nessun riquadro`);
    const nx = await page.$('#x-next'); if (nx) await nx.tap(); else { const sk = await page.$('#x-skip'); if (sk) await sk.tap(); }
    await sleep(120);
  }
  ok(false, `${label}: nessun "giusto con consiglio" ottenuto`);
}

(async () => {
  const browser = await chromium.launch();
  for (const [name, vp] of [['iphone', { width: 390, height: 844 }], ['ipad', { width: 820, height: 1180 }], ['ipad-land', { width: 1180, height: 820 }], ['pc', { width: 1440, height: 900 }]]) {
    console.log('—', name);
    const ctx = await browser.newContext({ viewport: vp, hasTouch: true, deviceScaleFactor: 1 });
    await ctx.route(/gstatic|googleapis/, r => r.abort());
    await ctx.addInitScript(() => { window.HIRA_FIREBASE = null; let q = 4242; Math.random = () => (q = (q * 16807) % 2147483647) / 2147483647; if (!sessionStorage.x) { localStorage.clear(); sessionStorage.x = 1; } });
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.goto(URL0); await sleep(300);
    await page.tap('#h-hira'); await page.tap('#s-train'); await sleep(250);
    await tryTip(page, 'Hiragana', name);
    await page.goto(URL0); await sleep(300);
    await page.tap('#h-hira'); await page.tap('#s-alpha'); await page.tap('#a-all'); await page.tap('#b-back'); await page.tap('#s-vocab'); await sleep(250);
    await tryTip(page, 'Vocabolario', name);
    await page.goto(URL0); await sleep(300);
    await page.evaluate(() => { window.JCA.S().sel.kanji.list = ['山', '川', '人', '口', '木']; }); await page.tap('#h-kanji'); await page.tap('#j-train'); await sleep(900); await page.tap('[data-mode="kwrite"]'); await sleep(200);
    await tryTip(page, 'Kanji', name);
    ok(!errs.length, `nessun errore JS ${errs.join(' | ')}`);
    await ctx.close();
  }
  await browser.close();
  console.log(`\n${passes} ok, ${fails} falliti`); process.exit(fails ? 1 : 0);
})();

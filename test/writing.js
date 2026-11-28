// Giapponese completo › Writing: Scrivi (a mano, più righe) e Audio (microfono finto).
// Uso: python3 -m http.server 8765, poi node test/writing.js [url]
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const URL0 = process.argv[2] || 'http://localhost:8765/';
const SHOTS = process.env.SHOTS || path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const STROKES = Object.assign({}, ...['hira', 'kata'].map(k => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'app', 'data', `strokes-${k}.json`), 'utf8'))));
let fails = 0, passes = 0;
const ok = (c, m) => { if (c) { passes++; console.log('  ✓', m); } else { fails++; console.log('  ✗', m); } };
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
async function drawLine(page, li, text) {
  const box = await page.evaluate(i => { const c = document.querySelector('#w-pad' + i); c.scrollIntoView({ block: 'center' }); const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }, li);
  const cs = [...text], slot = Math.min(box.h, box.w / cs.length), k = slot / 109;
  const cdp = await page.context().newCDPSession(page);
  for (let i = 0; i < cs.length; i++) {
    const ox = box.x + i * slot, oy = box.y + (box.h - slot) / 2;
    let seed = cs[i].charCodeAt(0) * 7 + i; const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280 - 0.5; };
    for (const s of await tplPoints(page, cs[i])) {
      const pts = s.map(([x, y]) => [ox + (54.5 + (x - 54.5) * 0.9 + rnd() * 2) * k, oy + (54.5 + (y - 54.5) * 0.9 + rnd() * 2) * k]);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts[0][0], y: pts[0][1], id: 1 }] });
      for (const p of pts.slice(1)) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p[0], y: p[1], id: 1 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
  }
  await cdp.detach();
}
const st = page => page.evaluate(() => window.JCA_WR());
const fb = page => page.evaluate(() => { const f = document.querySelector('#w-fb .fb'); return f ? f.className + ' | ' + f.innerText : ''; });

(async () => {
  const browser = await chromium.launch();
  for (const [name, vp] of [['iphone', { width: 390, height: 844 }], ['ipad', { width: 820, height: 1180 }], ['ipad-land', { width: 1180, height: 820 }], ['pc', { width: 1440, height: 900 }]]) {
    console.log('—', name);
    const ctx = await browser.newContext({ viewport: vp, hasTouch: true, deviceScaleFactor: 1 });
    await ctx.route(/gstatic|googleapis/, r => r.abort());
    await ctx.addInitScript(() => {
      window.HIRA_FIREBASE = null;
      window.__heard = '';
      window.SpeechRecognition = window.webkitSpeechRecognition = class { start() { setTimeout(() => { this.onstart && this.onstart(); this.onaudiostart && this.onaudiostart();
        const alt = { transcript: window.__heard }; const res = [alt]; res.isFinal = true;
        this.onresult && this.onresult({ resultIndex: 0, results: [res] }); setTimeout(() => this.onend && this.onend(), 50); }, 50); } stop() {} abort() {} };
    });
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.goto(URL0); await page.waitForSelector('#h-full');
    await page.tap('#h-full'); await page.waitForSelector('#f-writing');
    ok(await page.isVisible('#f-writing'), 'menu Giapponese completo: Writing');
    await page.tap('#f-writing'); await page.waitForSelector('#fi-w-write');
    ok(await page.isVisible('#fi-w-audio'), 'Writing: Scrivi e Audio');
    await page.tap('#fi-w-write'); await page.waitForSelector('#w-pad0');
    // 3 frasi giuste
    for (let r = 0; r < 3; r++) {
      const s = await st(page);
      for (let i = 0; i < s.lines.length; i++) await drawLine(page, i, s.lines[i]);
      await page.tap('#w-check'); await sleep(120);
      const s2 = await st(page), f = await fb(page);
      ok(s2.phase === 'done' && /fb (ok|tip)/.test(f), `giusta: ${s.f.it} [${s.lines.join(' / ')}] → ${f.replace(/\n/g, ' ')}`);
      if (r === 0) await page.screenshot({ path: path.join(SHOTS, `wr-${name}-ok.png`) });
      await page.tap('#w-next'); await sleep(60);
    }
    // sbagliata: ogni carattere sostituito
    { const s = await st(page);
      for (let i = 0; i < s.lines.length; i++) await drawLine(page, i, [...s.lines[i]].map(c => (c === 'の' ? 'あ' : 'の')).join(''));
      await page.tap('#w-check'); await sleep(120);
      const s2 = await st(page);
      ok(s2.phase === 'bad' && /fb bad/.test(await fb(page)), 'sbagliata → rossa');
      await page.screenshot({ path: path.join(SHOTS, `wr-${name}-bad.png`) });
      await page.tap('#w-retry'); await sleep(60);
      for (let i = 0; i < s.lines.length; i++) await drawLine(page, i, s.lines[i]);
      await page.tap('#w-check'); await sleep(120);
      ok((await st(page)).phase === 'done', 'riprova giusta → fatta');
      const sw = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1); ok(sw, 'niente scroll orizzontale');
    }
    // Audio
    await page.tap('#w-back'); await page.waitForSelector('#fi-w-audio'); await page.tap('#fi-w-audio'); await page.waitForSelector('#t-mic');
    const it = await page.evaluate(() => document.querySelector('.t-sym').innerText);
    const ja = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'app', 'data', 'frasi.json'))).find(f => f.it === it);
    ok(!!ja, 'Audio mostra la frase italiana: ' + it);
    await page.screenshot({ path: path.join(SHOTS, `au-${name}.png`) });
    await page.evaluate(t => (window.__heard = t), ja.ja + '。'); await page.tap('#t-mic'); await sleep(400);
    ok(await page.evaluate(() => document.querySelector('.t-card').classList.contains('ok')), 'detta giusta → ok');
    await page.screenshot({ path: path.join(SHOTS, `au-${name}-ok.png`) });
    await sleep(1300);
    await page.evaluate(() => (window.__heard = 'さくらんぼ')); await page.tap('#t-mic'); await sleep(400);
    ok(await page.evaluate(() => document.querySelector('.t-mic').classList.contains('retry')), 'detta sbagliata → riprova');
    await page.tap('#t-back'); await page.waitForSelector('#fi-w-write'); ok(true, 'indietro torna a Writing');
    ok(!errs.length, 'nessun errore JS ' + errs.join(';'));
    await ctx.close();
  }
  await browser.close();
  console.log(`\n${passes} ok, ${fails} falliti`); process.exit(fails ? 1 : 0);
})();

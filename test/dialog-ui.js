// Test dei Dialoghi (Giapponese completo) con un riconoscitore vocale finto.
// Uso: python3 -m http.server 8765, poi node test/dialog-ui.js
const { chromium } = require('playwright');
const URL0 = process.argv[2] || 'http://localhost:8765/';
const SHOTS = process.env.SHOTS || require('path').join(__dirname, 'shots');
require('fs').mkdirSync(SHOTS, { recursive: true });
let f = 0, p = 0; const ok = (c, m) => { if (c) { p++; console.log('  ✓', m); } else { f++; console.log('  ✗', m); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SC = require('../app/data/dialoghi.json');
(async () => {
  const b = await chromium.launch();
  for (const [name, vp] of [['iphone', { width: 390, height: 664 }], ['ipad-v', { width: 820, height: 1106 }], ['ipad-o', { width: 1180, height: 750 }], ['pc', { width: 1366, height: 800 }]]) {
    const ctx = await b.newContext({ viewport: vp, hasTouch: true });
    await ctx.route(/gstatic|googleapis/, r => r.abort());
    await ctx.addInitScript(() => {
      window.HIRA_FIREBASE = null; window.__say = ''; window.__err = null; window.__started = 0;
      window.SpeechRecognition = window.webkitSpeechRecognition = class { start() { const me = this; window.__started++; setTimeout(() => {
        if (window.__err) { me.onerror && me.onerror({ error: window.__err }); me.onend && me.onend(); return; }
        const tx = window.__say;
        if (tx) { const alt = [{ transcript: tx }]; alt.isFinal = true; me.onresult && me.onresult({ resultIndex: 0, results: [alt] }); }
        setTimeout(() => me.onend && me.onend(), 50); }, 150); }
        stop() { throw new Error('stop() vietato'); } abort() { throw new Error('abort() vietato'); } };
    });
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
    const audio = []; pg.on('request', r => { if (/audio\/.*\.mp3/.test(r.url())) audio.push(r.url()); });
    await pg.goto(URL0); await pg.waitForSelector('#h-full');
    console.log(name);
    await pg.click('#h-full'); await pg.click('#f-dlg');
    ok((await pg.$$('[id^="fi-dlg-"]')).length === SC.length, `${SC.length} scene nel menu`);
    if (name === 'iphone') await pg.screenshot({ path: `${SHOTS}/dlg-${name}-list.png` });
    // scena ristorante: tutta parlata, con kanji come li scrive il riconoscitore
    await pg.click('#fi-dlg-risto'); await pg.waitForSelector('#d-mic');
    await sleep(300);
    ok(audio.some(u => !u.includes('-s.mp3') || true), `voce dell'interlocutore (${audio.length} audio)`);
    const said = ['一人です', 'お水をください', 'これを下さい', 'いただきます', 'カードでお願いします', 'ご馳走様でした'];
    for (let i = 0; i < said.length; i++) {
      await pg.evaluate(s => { window.__say = s; }, said[i]);
      await pg.click('#d-mic');
      await pg.waitForSelector('.d-mic.ok', { timeout: 4000 }).catch(() => {});
      ok(await pg.$('.d-mic.ok'), `risto ${i + 1}: 「${said[i]}」 riconosciuto`);
      if (i === 1) await pg.screenshot({ path: `${SHOTS}/dlg-${name}-ok.png` });
      await sleep(1250);
    }
    await pg.waitForSelector('.d-score', { timeout: 3000 }).catch(() => {});
    ok((await pg.textContent('.d-score').catch(() => '')).includes('6/6'), 'fine scena: ✓ 6/6');
    await pg.screenshot({ path: `${SHOTS}/dlg-${name}-end.png` });
    let over = await pg.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    ok(over <= 2, `sta nello schermo (scroll ${over}px)`);
    await pg.click('#d-other');
    ok((await pg.textContent('#fi-dlg-risto')).includes('6/6'), 'il menu mostra il risultato');
    // stazione: risposta sbagliata, aiuto, poi scelta
    await pg.click('#fi-dlg-eki'); await pg.waitForSelector('#d-mic');
    await pg.evaluate(() => { window.__say = 'ぱぴぷぺぽ'; });
    await pg.click('#d-mic'); await pg.waitForSelector('.d-mic.retry', { timeout: 4000 }).catch(() => {});
    ok(await pg.$('.d-mic.retry'), 'sbagliato → Riprova');
    ok((await pg.textContent('#d-heard')).includes('ぱぴぷぺぽ'), 'mostra cosa ha capito');
    await pg.click('#d-mic'); await pg.waitForSelector('.d-help', { timeout: 4000 }).catch(() => {});
    ok(await pg.$('.d-help'), 'dopo 2 tentativi compare l’aiuto');
    ok((await pg.textContent('.d-help')).includes('Fino a dove'), 'aiuto: traduzione della battuta');
    await pg.screenshot({ path: `${SHOTS}/dlg-${name}-help.png` });
    over = await pg.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    ok(over <= 2, `con aiuto sta nello schermo (scroll ${over}px)`);
    await pg.click('#d-mode'); await pg.waitForSelector('.d-opt');
    const opts = await pg.$$eval('.d-opt', els => els.map(e => e.querySelector('.d-ja').textContent));
    ok(opts.length >= 3, `scelta: ${opts.length} risposte`);
    const good = SC.find(s => s.id === 'eki').turns[0].you.map(a => a.ja);
    const wi = opts.findIndex(o => !good.includes(o)), gi = opts.findIndex(o => good.includes(o));
    await pg.click(`[data-opt="${wi}"]`);
    ok(await pg.$('.d-opt.bad'), 'scelta sbagliata segnata');
    await pg.click(`[data-opt="${gi}"]`);
    ok(await pg.$('.d-opt.ok'), 'scelta giusta');
    await pg.screenshot({ path: `${SHOTS}/dlg-${name}-choose.png` });
    await sleep(1250);
    ok((await pg.$$('.d-bub.npc')).length === 2, 'passa alla battuta dopo');
    ok((await pg.textContent('.c-bad')).includes('1'), 'contatore ✗ 1');
    // microfono negato → scelta automatica
    await pg.click('#d-mode');
    await pg.evaluate(() => { window.__err = 'not-allowed'; });
    await pg.click('#d-mic'); await sleep(500);
    ok(await pg.$('.d-opt'), 'microfono negato: passa alla scelta');
    ok((await pg.textContent('.dlg')).includes('microfono'), 'messaggio chiaro');
    const ow = await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(ow <= 0, 'niente scroll orizzontale');
    // indietro, impostazioni e ritorno
    await pg.click('#d-back'); ok(await pg.$('#fi-dlg-eki'), 'Indietro → elenco scene');
    ok(errs.length === 0, 'nessun errore JS ' + errs.join(' | '));
    await ctx.close();
  }
  await b.close();
  console.log(`\n${p} ok, ${f} falliti`);
  process.exit(f ? 1 : 0);
})();

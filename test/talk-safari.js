// Parla: tanti tentativi di fila con un riconoscitore finto che si comporta come Safari su iPhone/iPad
// (bug WebKit 321436, la causa del "il primo va, il secondo non sente"):
// - basta UNA chiamata a stop() o abort() e tutte le sessioni dopo restano sorde (nessun risultato);
// - un elemento <audio> suonato rende sorde le sessioni dopo;
// - una sessione aperta mentre la precedente non ha ancora chiuso non sente nulla;
// - la sessione chiude da sola dopo la pausa (continuous=false).
// Uso: python3 -m http.server 8765, poi node test/talk-safari.js
const { chromium } = require('playwright');
const URL0 = process.argv[2] || 'http://localhost:8765/';
let f = 0, p = 0; const ok = (c, m) => { if (c) { p++; console.log('  ✓', m); } else { f++; console.log('  ✗', m); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 820, height: 1180 }, hasTouch: true, userAgent: 'Mozilla/5.0 (iPad; CPU OS 27_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1' });
  await ctx.route(/gstatic|googleapis/, r => r.abort());
  await ctx.addInitScript(() => {
    window.HIRA_FIREBASE = null;
    window.__log = []; window.__active = 0; window.__maxActive = 0; window.__mode = 'right'; window.__deaf = ''; window.__cues = 0;
    const deaf = why => { if (!window.__deaf) window.__deaf = why; };
    const play0 = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () { deaf('audio-element'); return play0.call(this).catch(() => {}); };
    // voce di sistema finta: finisce dopo 120 ms
    const synth = { speaking: false, cancel() {}, getVoices: () => [], speak(u) { if (u.text === 'はい') window.__cues++; setTimeout(() => u.onend && u.onend(), 120); } };
    Object.defineProperty(window, 'speechSynthesis', { get: () => synth });
    class SR {
      start() {
        if (this.started) throw new Error('InvalidStateError'); this.started = true;
        const me = this, busy = window.__active > 0;
        window.__active++; window.__maxActive = Math.max(window.__maxActive, window.__active);
        const end = () => { if (me.ended) return; me.ended = true; window.__active--; setTimeout(() => me.onend && me.onend(), 10); };
        if (busy) deaf('due sessioni insieme');
        const shown = document.querySelector('.t-sym').textContent;
        window.__log.push(window.__deaf ? 'sordo' : 'ok');
        setTimeout(() => { if (me.ended) return; me.onstart && me.onstart(); me.onaudiostart && me.onaudiostart(); }, 40);
        setTimeout(() => {
          if (me.ended) return;
          const tx = window.__deaf ? '' : window.__mode === 'right' ? shown : window.__mode === 'wrong' ? 'ぱぴぷぺぽ' : '';
          if (tx) { const half = [{ transcript: tx.slice(0, 1) }]; me.onresult && me.onresult({ resultIndex: 0, results: [half] });
            const fin = [{ transcript: tx }]; fin.isFinal = true; me.onresult && me.onresult({ resultIndex: 0, results: [fin] }); }
          else if (!window.__deaf) me.onerror && me.onerror({ error: 'no-speech' });
          setTimeout(end, window.__deaf ? 4000 : 700); // sorda: resta aperta senza risultati
        }, 250);
      }
      stop() { deaf('stop()'); setTimeout(() => { if (!this.ended) { this.ended = true; window.__active--; this.onend && this.onend(); } }, 120); }
      abort() { deaf('abort()'); setTimeout(() => { if (!this.ended) { this.ended = true; window.__active--; this.onend && this.onend(); } }, 80); }
    }
    window.SpeechRecognition = window.webkitSpeechRecognition = SR;
  });
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(URL0); await pg.click('#h-hira'); await pg.click('#s-talk'); await pg.waitForSelector('#t-mic');
  const state = () => pg.evaluate(() => document.querySelector('.t-mic').className.replace(/t-mic|wait/g, '').trim() || 'idle');
  const until = async (want, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { const s = await state(); if (want.includes(s)) return s; await sleep(40); } return await state(); };
  // 10 giuste di fila, aspettando che avanzi da solo
  for (let i = 1; i <= 10; i++) {
    await pg.click('#t-mic'); const s = await until(['ok', 'retry']);
    ok(s === 'ok', `tentativo ${i}: giusto`);
    await until(['idle'], 3000);
  }
  // giusto e tocco subito il microfono di nuovo (prima che avanzi), poi giusto ancora
  await pg.click('#t-mic'); await until(['ok']); await pg.click('#t-mic'); await sleep(1300);
  await pg.click('#t-mic'); ok(await until(['ok', 'retry']) === 'ok', 'tocco veloce dopo un giusto: il successivo funziona');
  await until(['idle'], 3000);
  // sbagliato, poi Ascolta, poi giusto
  await pg.evaluate(() => (window.__mode = 'wrong')); await pg.click('#t-mic'); ok(await until(['retry']) === 'retry', 'sbagliato → Riprova');
  await pg.click('#t-say'); await sleep(300);
  await pg.evaluate(() => (window.__mode = 'right')); await pg.click('#t-mic'); ok(await until(['ok', 'retry']) === 'ok', 'dopo Ascolta il microfono funziona');
  await until(['idle'], 3000);
  // silenzio, poi giusto
  await pg.evaluate(() => (window.__mode = 'silent')); await pg.click('#t-mic'); ok(await until(['retry'], 6000) === 'retry', 'silenzio → Non ho sentito');
  await pg.evaluate(() => (window.__mode = 'right')); await pg.click('#t-mic'); ok(await until(['ok', 'retry']) === 'ok', 'dopo il silenzio il microfono funziona');
  // tocco doppio rapidissimo
  await until(['idle'], 3000); await pg.click('#t-mic'); await pg.click('#t-mic'); await sleep(100); await pg.click('#t-mic');
  ok(['ok', 'retry', 'listen'].includes(await until(['ok', 'retry'])), 'tocchi multipli: nessun blocco');
  // esco e rientro: funziona ancora
  await pg.click('#t-back'); await pg.click('#s-talk'); await pg.waitForSelector('#t-mic'); await sleep(500);
  await pg.click('#t-mic'); ok(await until(['ok', 'retry']) === 'ok', 'uscito e rientrato: funziona');
  const info = await pg.evaluate(() => ({ log: window.__log, max: window.__maxActive, deaf: window.__deaf, cues: window.__cues }));
  ok(info.max <= 1, `mai due riconoscitori aperti insieme (max ${info.max})`);
  ok(!info.deaf, 'il riconoscimento non è mai diventato sordo ' + info.deaf);
  ok(info.cues >= info.log.length, `"はい" prima di ogni ascolto (${info.cues}/${info.log.length})`);
  await pg.click('#t-back'); await sleep(1700); await pg.click('#b-home'); await pg.click('#h-hira'); await pg.click('#s-talk'); await pg.click('#t-say'); await sleep(300); await pg.evaluate(() => (window.__mode = 'right')); await pg.click('#t-mic');
  ok(await until(['ok', 'retry'], 8000) === 'ok', 'Ascolta e poi microfono: funziona');
  ok(!(await pg.evaluate(() => window.__deaf)), 'Ascolta non rende sordo il microfono');
  ok(!errs.length, 'nessun errore JS ' + errs.join(' | '));
  console.log('avvii:', info.log.join(' '));
  await b.close(); console.log(`${p} ok, ${f} errori`); process.exit(f ? 1 : 0);
})();

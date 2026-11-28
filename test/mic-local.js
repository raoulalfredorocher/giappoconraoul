// Microfono "sul dispositivo" (motore di iPhone/iPad) con audio vero: il microfono finto è uno stream
// che suona i file VOICEVOX dell'app. Verifica, per molti tentativi di fila nelle schermate col microfono:
// microfono chiuso prima di ogni voce e riaperto al tocco, ogni tentativo arriva a un risultato, giusto riconosciuto, sbagliato no.
// Uso: python3 -m http.server 8765, poi node test/mic-local.js [url]
const { chromium } = require('playwright');
const URL0 = process.argv[2] || 'http://localhost:8765/';
let f = 0, p = 0; const ok = (c, m) => { if (c) { p++; console.log('  ✓', m); } else { f++; console.log('  ✗', m); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 820, height: 1180 }, hasTouch: true });
  await ctx.route(/gstatic|googleapis/, r => r.abort());
  await ctx.addInitScript(() => {
    window.HIRA_FIREBASE = null;
    localStorage.setItem('jca-mic-engine', 'local');
    delete window.SpeechRecognition; delete window.webkitSpeechRecognition;
    // microfono finto: un MediaStream che suona i file VOICEVOX quando il test "parla"
    let ac = null, dest = null;
    window.__gum = 0;
    navigator.mediaDevices.getUserMedia = async () => {
      window.__gum++;
      if (!ac) {
        ac = new AudioContext({ sampleRate: 48000 }); dest = ac.createMediaStreamDestination();
        // fruscio leggerissimo come un microfono vero (mai zeri esatti)
        const nb = ac.createBuffer(1, 48000, 48000), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() - 0.5) * 0.002;
        const ns = ac.createBufferSource(); ns.buffer = nb; ns.loop = true; ns.connect(dest); ns.start();
      }
      await ac.resume();
      return new MediaStream(dest.stream.getAudioTracks().map(t => t.clone())); // nuovo stream: l'app chiude il microfono prima di ogni voce
    };
    window.__speak = async (text, slow = true) => {
      let src = window.JCA.audio(text); if (!src) return false;
      if (slow) src = src.replace('.mp3', '-s.mp3');
      const buf = await ac.decodeAudioData(await (await fetch(src)).arrayBuffer());
      const s = ac.createBufferSource(); s.buffer = buf; s.connect(dest); s.start(ac.currentTime + 0.35);
      return true;
    };
  });
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await pg.goto(URL0); await pg.waitForSelector('#h-hira');
  const t0 = Date.now();

  // ---- Parla (hiragana): tanti tentativi di fila ----
  console.log('Parla hiragana');
  await pg.click('#h-hira'); await pg.click('#s-talk'); await pg.waitForSelector('#t-mic');
  let res = { done: 0, right: 0, n: 0 };
  async function talkRound(sayWrong) {
    const it = await pg.evaluate(() => window.JCA_TALK().item);
    const said = sayWrong ? (it.say === 'ぬ' ? 'ろ' : 'ぬ') : it.say;
    await pg.click('#t-mic');
    await pg.waitForSelector('.t-mic.listen', { timeout: 240000 });
    await pg.evaluate(t => window.__speak(t), said);
    await pg.waitForFunction(() => ['ok', 'retry', 'err'].includes(window.JCA_TALK().state), null, { timeout: 20000 }).catch(() => {});
    const st = await pg.evaluate(() => window.JCA_TALK());
    res.n++; if (st.state === 'ok' || st.state === 'retry') res.done++;
    console.log(`    ${it.show} detto ${said} → ${st.state} 「${st.heard}」`);
    if (st.state === 'ok') await sleep(1300); else { await pg.click('#t-skip'); }
    return st.state;
  }
  let right = 0, N = 12;
  for (let i = 0; i < N; i++) if ((await talkRound(false)) === 'ok') right++;
  ok(res.done === res.n, `Parla: ${res.done}/${res.n} tentativi di fila arrivano a un risultato`);
  ok(right >= 9, `Parla: ${right}/${N} risposte giuste riconosciute`);
  let wrongOk = 0; for (let i = 0; i < 3; i++) if ((await talkRound(true)) === 'ok') wrongOk++;
  ok(wrongOk === 0, `Parla: sillaba sbagliata mai accettata (${wrongOk}/3)`);
  // parole
  await pg.click('[data-tm="words"]');
  let wr = 0; for (let i = 0; i < 4; i++) if ((await talkRound(false)) === 'ok') wr++;
  ok(wr >= 3, `Parla parole: ${wr}/4 giuste`);
  await pg.click('#t-back');

  // ---- Kanji › Parla ----
  console.log('Kanji Parla');
  await pg.click('#b-home'); await pg.evaluate(() => { window.JCA.S().sel.kanji.list = ['日', '人', '山', '月', '水']; }); await pg.click('#h-kanji');
  if (await pg.$('#j-talk')) {
    await pg.click('#j-talk'); await pg.waitForSelector('#t-mic, #t-pick');
    if (await pg.$('#t-mic')) { let kr = 0; for (let i = 0; i < 3; i++) if ((await talkRound(false)) === 'ok') kr++; ok(kr >= 2, `Kanji Parla: ${kr}/3 giuste`); }
    else console.log('    (nessun kanji scelto: salto)');
    await pg.click('#t-back').catch(() => {});
  }

  // ---- Lettura (frasi) ----
  console.log('Lettura');
  await pg.click('#b-home'); await pg.click('#h-full'); await pg.click('#f-read'); await pg.waitForSelector('#fi-read-it');
  await pg.click('#fi-read-it'); await pg.waitForSelector('[data-rm="say"]'); await pg.click('[data-rm="say"]'); await pg.waitForSelector('#r-mic');
  let lr = 0;
  for (let i = 0; i < 3; i++) {
    const it = await pg.evaluate(() => window.JCA_RD().item);
    await pg.click('#r-mic'); await pg.waitForSelector('#r-mic.listen', { timeout: 20000 });
    await pg.evaluate(t => window.__speak(t, false), it.say || it.ja);
    await pg.waitForFunction(() => ['ok', 'retry', 'err'].includes(window.JCA_RD().state), null, { timeout: 25000 }).catch(() => {});
    const st = await pg.evaluate(() => window.JCA_RD().state); console.log(`    ${it.ja} → ${st}`);
    if (st === 'ok') { lr++; await sleep(2000); } else await pg.click('#r-skip');
  }
  ok(lr >= 2, `Lettura: ${lr}/3 frasi giuste`);
  await pg.click('#r-back');

  // ---- Dialoghi ----
  console.log('Dialoghi');
  await pg.click('#b-home'); await pg.click('#h-full'); await pg.click('#f-dlg'); await pg.click('#fi-dlg-risto'); await pg.waitForSelector('#d-mic');
  let dr = 0;
  for (let i = 0; i < 3; i++) {
    await pg.waitForFunction(() => ['idle', 'retry'].includes(window.JCA_DLG().st), null, { timeout: 15000 }).catch(() => {});
    const t = await pg.evaluate(() => window.JCA_DLG().turn);
    if (!t || !t.you) break;
    await pg.click('#d-mic'); await pg.waitForSelector('.d-mic.listen', { timeout: 20000 });
    let spoke = false, said = '';
    for (const a of t.you) if (await pg.evaluate(x => !!window.JCA.audio(x), a.ja)) { said = a.ja; break; }
    if (said) spoke = await pg.evaluate(x => window.__speak(x, false), said);
    await pg.waitForFunction(() => !['listen', 'prep'].includes(window.JCA_DLG().st), null, { timeout: 25000 }).catch(() => {});
    const st = await pg.evaluate(() => window.JCA_DLG().st); console.log(`    ${said || t.you[0].ja} (audio ${spoke}) → ${st}`);
    if (!spoke) break;
    if (st !== 'retry' && st !== 'err') dr++; else break;
    await sleep(2500);
  }
  ok(dr >= 1, `Dialoghi: ${dr} risposte giuste`);

  // ---- Diagnostica ----
  await pg.click('#b-set'); await pg.click('#s-mic'); await pg.waitForSelector('#md-log li');
  const txt = await pg.textContent('#md-state');
  ok(/Stream/.test(txt), 'Diagnostica: stato dello stream mostrato (chiuso tra una voce e l\'altra)');
  ok((await pg.$$('#md-log li')).length > 20, 'Diagnostica: registro degli eventi');
  await pg.screenshot({ path: require('path').join(__dirname, 'shots', 'mic-diag.png') }).catch(() => {});
  const gum = await pg.evaluate(() => window.__gum);
  ok(gum >= 1 && gum <= res.n + 20, `microfono riaperto solo quando serve (${gum} aperture)`); // si chiude prima di ogni voce (volume su iPhone)
  ok(!errs.length, 'nessun errore JS ' + errs.join(' | ').slice(0, 300));
  console.log(`${p} ok, ${f} falliti · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  await b.close(); process.exit(f ? 1 : 0);
})();

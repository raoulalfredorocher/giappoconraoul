// Parla: l'app mostra un kana, una parola o un kanji; si legge a voce premendo il microfono.
// Riconoscimento vocale del browser (Web Speech API, giapponese): Safari su iPhone/iPad, Chrome/Edge sul computer.
import { ROWS, WORDS, KANJI, KALL, KMAP, WALL, itemOf, romaji, rowOf } from './data.js';
import { S, record, pick, setUi } from './store.js';
import { speak, stopSpeech, setMicMode } from './speech.js';
import { lang } from './i18n.js';
import { $, $$, esc, IC, toast } from './ui.js';
import { matches, addReadings } from './talkmatch.js';

addReadings(KALL); addReadings(WALL);
const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
const IOS = typeof navigator !== 'undefined' && (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
const STANDALONE = () => { try { return navigator.standalone === true || matchMedia('(display-mode: standalone)').matches; } catch (e) { return false; } };

const TX = {
  it: { talk: 'Parla', talkSub: 'Leggi ad alta voce', letters: 'Lettere', words: 'Parole', tap: 'Tocca e leggi', listening: 'Ti ascolto…', ok: 'Giusto!',
    again: 'Riprova', heard: 'Ho capito', none: 'Non ho sentito. Riprova.', listen: 'Ascolta', skip: 'Salta',
    noSR: 'Questo browser non riconosce la voce. Usa Safari su iPhone/iPad o Chrome sul computer.',
    denied: 'Il microfono non è permesso. Consentilo per questo sito e riprova.',
    pwa: 'Dall’icona Home il microfono può non funzionare: apri il sito in Safari.',
    dict: 'Su iPhone/iPad attiva Dettatura: Impostazioni › Generali › Tastiera.',
    net: 'Il riconoscimento vocale ha bisogno di internet.', noAudio: 'Il microfono non si è acceso. Tocca di nuovo; se succede ancora, controlla in Impostazioni › Safari › Microfono.', busy: 'Il microfono è usato da un’altra app. Chiudila e riprova.', noRows: 'Scegli almeno una riga nell’Alfabeto.', noKanji: 'Scegli i kanji' },
  ja: { talk: '話す', talkSub: 'こえに 出して 読む', letters: '文字', words: 'ことば', tap: 'タップして 読む', listening: 'きいています…', ok: 'せいかい！',
    again: 'もう一度', heard: 'きこえた', none: 'きこえませんでした。', listen: 'きく', skip: 'つぎへ',
    noSR: 'この ブラウザは 音声認識が ありません。', denied: 'マイクを 許可してください。', pwa: 'Safari で ひらいてください。',
    dict: '音声入力を オンにしてください。', net: 'インターネットが ひつようです。', noAudio: 'マイクが つきませんでした。', busy: 'マイクが ほかの アプリで つかわれています。', noRows: '五十音で ぎょうを えらんでください。', noKanji: '漢字を えらぶ' },
};
export const tt = k => (TX[lang()] || TX.it)[k] || TX.it[k];
const MIC = '<svg viewBox="0 0 24 24"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0014 0"/><path d="M12 17v4"/><path d="M8 21h8"/></svg>';

let T = null, timer = null, advT = null;

// ---- elementi ----
function pool() {
  const sc = T.script;
  if (T.opts) return T.opts.items;
  if (sc === 'kanji') return S.sel.kanji.list.map(itemOf).filter(Boolean).map(k => ({ key: 'kanji:' + k.k, show: k.k, reads: [k.yomi], ro: k.ro, it: k.it, say: k.yomi }));
  const sel = new Set(S.sel[sc].rows);
  if (T.mode === 'letters') return ROWS[sc].filter(r => sel.has(r.id)).flatMap(r => r.chars).map(c => ({ key: `${sc}:c:${c}`, show: c, reads: [c], ro: romaji(c), say: c }));
  let ws = WORDS[sc].filter(w => w.chars.every(c => { const r = rowOf(c); return r === null || sel.has(r); }));
  if (ws.length < 5) ws = WORDS[sc];
  return ws.map(w => ({ key: `${sc}:w:${w.k}`, show: w.k, reads: [w.k], ro: w.ro, it: w.it, say: w.k }));
}
function next() {
  const p = pool();
  const suf = T.suf || '|talk';
  T.item = p.length ? pick(p, x => x.key + suf, T.recent.slice(-Math.min(4, p.length - 1))) : null;
  if (T.item) { T.recent.push(T.item.key + suf); if (T.recent.length > 8) T.recent.shift(); }
  T.state = 'idle'; T.heard = ''; T.tries = 0; T.recorded = false; T.reveal = false; T.msg = '';
}
function score(ok) { if (T.recorded || !T.item) return; T.recorded = true; T.n++; if (ok) T.ok++; record(T.item.key + (T.suf || '|talk'), ok); }

// opts (Giapponese completo): { items: [{ key, show, reads, forms?, ro, it?, ja?, say }], title, back: [view, args], statSuffix, sentence }
export function startTalk(script, go, opts) {
  const saved = S.ui[`${script}.talk`];
  enterTalk();
  T = { script, go, mode: opts ? 'custom' : script === 'kanji' ? 'kanji' : saved === 'words' ? 'words' : 'letters', recent: [], ok: 0, n: 0, opts: opts || null, suf: opts && opts.statSuffix };
  next();
  go('talk');
}

// ---- microfono ----
// Causa vera del "il primo va, il secondo non sente" (bug WebKit 321436, iPhone/iPad):
// appena una sessione di riconoscimento viene interrotta con stop() o abort(), tutte le sessioni dopo
// restano sorde (non arriva nessun risultato) finché Safari non viene chiuso del tutto. Anche suonare un
// elemento <audio> poco prima, o una sessione nuova aperta mentre la vecchia ascolta ancora, la rendono sorda.
// Quindi:
// - il riconoscitore NON viene mai interrotto: ogni sessione finisce da sola (continuous=false, chiude dopo la pausa);
// - prima di ogni sessione (su iPhone/iPad) un breve "はい" della voce di sistema, poi l'ascolto parte 0,4 s dopo la fine;
// - una sessione nuova parte solo quando la precedente ha chiuso; il tocco nel frattempo resta in coda;
// - "Ascolta" dentro Parla suona con Web Audio, non con <audio> (speech.js);
// - un tentativo silenzioso in più se la sessione chiude subito senza audio.
let live = null, attempt = 0;
const sleep = ms => new Promise(r => setTimeout(r, ms));
function freeSession() { try { if (navigator.audioSession && navigator.audioSession.type !== 'auto') navigator.audioSession.type = 'auto'; } catch (e) {} }
// la sessione aperta smette di contare per l'app, ma la si lascia chiudere da sola
function detach() {
  clearTimeout(timer);
  const r = live; if (!r) return;
  r.onresult = r.onerror = r.onaudiostart = r.onspeechstart = r.onstart = null;
}
function whenFree(ms) { const r = live; if (!r) return Promise.resolve(); return Promise.race([r._closed, sleep(ms)]).then(() => { if (live === r) live = null; }); }
function cue() {
  return new Promise(res => {
    if (!IOS || typeof speechSynthesis === 'undefined') return res();
    let d = false; const f = () => { if (d) return; d = true; setTimeout(res, 400); };
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance('はい'); u.lang = 'ja-JP'; u.rate = 1.1;
      try { const v = speechSynthesis.getVoices().find(x => /^ja/i.test(x.lang)); if (v) u.voice = v; } catch (e) {}
      u.onend = f; u.onerror = f; setTimeout(f, 2500);
      speechSynthesis.speak(u);
    } catch (e) { f(); }
  });
}
export function exitTalk() { T = null; leaveTalk(); }
export function enterTalk() { setMicMode(true); freeSession(); }
export function leaveTalk() { attempt++; clearTimeout(advT); detach(); if (T === null) setMicMode(false); }

async function startRec(app) {
  if (!SR) { T.msg = tt('noSR'); T.state = 'err'; return draw(app); }
  if (T.state === 'prep' || T.state === 'listen') return;
  const my = ++attempt;
  stopSpeech(); clearTimeout(advT); enterTalk(); detach();
  T.state = 'prep'; T.heard = ''; T.msg = ''; T.diag = '';
  const c = live ? null : cue(); // senza sessione aperta: "はい" subito, dentro il tocco
  draw(app);
  await whenFree(9000);
  await (c || cue());
  if (!T || my !== attempt) return;
  run(app, my, 0);
}
function run(app, my, retry) {
  const item = T.item, t0 = Date.now(), alts = [];
  let got = false, audio = false, finished = false, code = '';
  let r;
  try {
    r = new SR();
    r.lang = 'ja-JP'; r.interimResults = true; r.maxAlternatives = 5; r.continuous = false;
  } catch (e) { T.state = 'err'; T.msg = tt('noSR'); T.diag = String(e && e.name || e); return draw(app); }
  let closed; r._closed = new Promise(res => (closed = res));
  const diag = () => [code || (audio ? (got ? 'parlato' : 'nessuna parola') : 'audio non arrivato'), `${((Date.now() - t0) / 1000).toFixed(1)}s`].join(' · ');
  const mine = () => T && my === attempt && !finished;
  const done = ok => {
    if (!mine()) return; finished = true; clearTimeout(timer);
    if (ok) { score(T.tries === 0 && !T.reveal); T.state = 'ok'; T.diag = ''; draw(app); advT = setTimeout(() => { if (T && T.item === item && view() === 'talk') { next(); draw(app); } }, 1100); return; }
    T.tries++; if (T.tries >= 2) T.reveal = true;
    if (got) score(false);
    T.state = 'retry';
    T.msg = got ? '' : !audio ? tt('noAudio') : tt('none');
    T.diag = got ? '' : diag();
    draw(app);
  };
  r.onstart = () => { if (mine()) T.diag = ''; };
  r.onaudiostart = () => { audio = true; };
  r.onspeechstart = () => { audio = true; };
  r.onresult = e => {
    if (!mine()) return;
    audio = true;
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const res = e.results[i];
      for (let j = 0; j < res.length; j++) { const tx = res[j].transcript; if (tx && tx.trim()) { got = true; alts.push(tx); } }
      if (res[0] && res[0].transcript) T.heard = res[0].transcript.trim();
    }
    const h = $('#t-heard'); if (h) h.textContent = T.heard ? `「${T.heard}」` : '';
    if (matches(item, alts.slice(-12))) done(true); // giusto: si mostra subito, la sessione chiude da sola
  };
  r.onerror = e => {
    if (!mine()) return;
    code = (e && e.error) || 'errore';
    if (code === 'no-speech' || code === 'aborted') return; // decide onend
    finished = true; clearTimeout(timer);
    T.state = 'err';
    T.msg = code === 'not-allowed' || code === 'service-not-allowed'
      ? [tt('denied'), IOS ? (STANDALONE() ? tt('pwa') : tt('dict')) : ''].filter(Boolean).join(' ')
      : code === 'audio-capture' ? tt('busy') : code === 'network' ? tt('net') : tt('none');
    T.diag = diag();
    draw(app);
  };
  r.onend = () => {
    if (live === r) live = null; closed();
    const m = $('#t-mic'); if (m) m.classList.remove('wait');
    if (!mine()) return;
    // chiusa subito senza audio: un altro tentativo, senza dire niente
    if (!audio && !got && !retry && Date.now() - t0 < 1500) { setTimeout(() => { if (mine()) cue().then(() => { if (mine()) { finished = true; run(app, my, 1); } }); }, 300); return; }
    done(matches(item, alts));
  };
  live = r;
  try { r.start(); } catch (e) { live = null; closed(); T.state = 'err'; T.msg = tt('none'); T.diag = 'start: ' + (e && e.name || e); return draw(app); }
  T.state = 'listen';
  draw(app);
  // se Safari non chiude mai la sessione: dopo 10 s si mostra Riprova (la sessione resta aperta e chiude da sola)
  timer = setTimeout(() => { if (mine()) { if (matches(item, alts)) done(true); else done(false); } }, 10000);
}

// ---- schermata ----
let view = () => '';
export function renderTalk(app, getView) {
  if (getView) view = getView;
  if (!T) { app.innerHTML = ''; return; }
  draw(app);
}
function draw(app) {
  injectCss();
  const it = T.item, sc = T.script;
  const tabs = T.opts ? `<div class="tabs one"><button aria-selected="true">${esc(T.opts.title || tt('talk'))}</button></div>` : sc === 'kanji' ? `<div class="tabs one"><button aria-selected="true">${esc(tt('talk'))}</button></div>`
    : `<div class="tabs" role="tablist">${['letters', 'words'].map(m => `<button role="tab" data-tm="${m}" aria-selected="${T.mode === m}">${esc(tt(m))}</button>`).join('')}</div>`;
  const head = `<div class="exbar"><button class="icon-btn" id="t-back" aria-label="back">${IC.back}</button>${tabs}
    <span class="count"><span class="c-ok">✓ ${T.ok}</span><span class="c-bad">✗ ${T.n - T.ok}</span></span></div>`;
  if (!it) {
    app.innerHTML = head + (sc === 'kanji' ? `<div class="center" style="margin-top:12vh"><button class="btn primary" id="t-pick">${esc(tt('noKanji'))}</button></div>` : `<p class="muted center" style="margin-top:12vh">${esc(tt('noRows'))}</p>`);
    wire(app); const pk = $('#t-pick'); if (pk) pk.onclick = () => { const g = T.go; T = null; leaveTalk(); g('kanjiAlpha'); }; return;
  }
  const st = T.state, len = [...it.show].length;
  const showRo = st === 'ok' || T.reveal;
  const sent = T.opts && T.opts.sentence;
  const size = sent ? 'kit' : len === 1 ? 'k1' : len <= 3 ? 'k3' : len <= 5 ? 'k5' : 'k8';
  const lbl = st === 'listen' ? tt('listening') : st === 'prep' ? '…' : st === 'ok' ? tt('ok') : st === 'retry' ? tt('again') : st === 'err' ? '' : tt('tap');
  app.innerHTML = head + `<div class="talk">
    <div class="t-card ${st}"><div class="t-sym ${size}" ${sent ? '' : 'lang="ja"'}>${esc(it.show)}</div>
      ${sent ? `<div class="t-ja" lang="ja">${showRo ? esc(it.ja) : '&nbsp;'}</div>` : ''}
      <div class="t-ro">${showRo ? esc(sc === 'kanji' ? `${it.say} · ${it.ro}` : it.ro) : '&nbsp;'}</div>
      <div class="t-it">${showRo && it.it ? esc(it.it) : '&nbsp;'}</div></div>
    <div class="t-heard" id="t-heard" lang="ja">${T.heard ? esc(`「${T.heard}」`) : ''}</div>
    <div class="t-micwrap"><button class="t-mic ${st}${st === 'prep' ? ' wait' : ''}" id="t-mic" aria-label="${esc(tt('tap'))}">${st === 'ok' ? IC.check : MIC}</button>
      <div class="t-lbl ${st}" role="status" aria-live="polite">${esc(lbl)}</div>
      ${T.msg ? `<div class="fb ${st === 'err' ? 'bad' : 'info'} t-msg">${esc(T.msg)}</div>` : ''}${T.diag ? `<div class="t-diag">${esc(T.diag)}</div>` : ''}</div>
    <div class="t-tools"><button class="btn" id="t-say">${IC.sound}${esc(tt('listen'))}</button><button class="btn" id="t-skip">${esc(tt('skip'))} ${IC.next}</button></div>
  </div>`;
  wire(app);
  fit();
}
// la schermata riempie lo spazio sotto l'header, senza scorrere
function fit() {
  const el = $('.talk'); if (!el) return;
  el.style.minHeight = '3000px';
  const top = el.getBoundingClientRect().top + scrollY, below = document.documentElement.scrollHeight - (top + el.offsetHeight);
  const vh = (window.visualViewport && visualViewport.height) || innerHeight;
  el.style.minHeight = Math.max(380, Math.floor(vh - top - below)) + 'px';
}
if (typeof window !== 'undefined') addEventListener('resize', () => { if (T) fit(); });
function wire(app) {
  $('#t-back').onclick = () => { const g = T.go, sc = T.script, bk = T.opts && T.opts.back; if (T.n) toast(`${T.ok}/${T.n} ✓`); T = null; leaveTalk(); if (bk) return g(...bk); g(sc === 'kanji' ? 'kanjiHome' : 'section', { script: sc }); };
  $$('[data-tm]').forEach(b => (b.onclick = () => { if (b.dataset.tm === T.mode) return; leaveTalk(); T.mode = b.dataset.tm; setUi(`${T.script}.talk`, T.mode); next(); draw(app); }));
  const mic = $('#t-mic'); if (mic) mic.onclick = () => { if (T.state === 'ok') return; startRec(app); }; // mai stop(): la sessione chiude da sola
  const say = $('#t-say'); if (say) say.onclick = () => { leaveTalk(); if (T.state === 'listen' || T.state === 'prep') T.state = 'idle'; T.reveal = true; draw(app); speak(T.item.say); };
  const sk = $('#t-skip'); if (sk) sk.onclick = () => { leaveTalk(); stopSpeech(); if (T.state !== 'ok' && T.tries) score(false); next(); draw(app); };
}

let cssDone = false;
function injectCss() {
  if (cssDone || typeof document === 'undefined') return; cssDone = true;
  const s = document.createElement('style');
  s.textContent = `
.talk{display:flex;flex-direction:column;align-items:center;gap:clamp(10px,2.2vh,22px);max-width:640px;margin:0 auto;padding-bottom:max(12px,env(safe-area-inset-bottom))}
.tabs.one{justify-content:center;width:auto;justify-self:center}.tabs.one button{flex:0 1 auto;padding:0 22px}
.t-card{width:100%;flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;border-radius:22px;background:var(--surface);border:1px solid var(--line);padding:clamp(14px,3vh,32px) 12px;min-height:200px;transition:border-color .2s,background .2s}
.t-card.ok{border-color:var(--ok);background:var(--ok-soft)}
.t-sym{font-family:var(--f-kana);font-weight:600;line-height:1.05;text-align:center;word-break:keep-all;overflow-wrap:anywhere}
.t-sym.k1{font-size:clamp(6rem,34vw,11rem)}.t-sym.k3{font-size:clamp(3.6rem,19vw,7rem)}.t-sym.k5{font-size:clamp(2.8rem,14vw,5.4rem)}.t-sym.k8{font-size:clamp(2.1rem,10vw,4.2rem)}
.t-sym.kit{font-family:inherit;font-size:clamp(1.6rem,6.4vw,2.6rem);font-weight:700;line-height:1.2;max-width:22ch}
.t-ja{font-family:var(--f-kana);font-size:clamp(1.4rem,5.4vw,2.2rem);min-height:1.3em;text-align:center}
.t-ro{font-size:clamp(1.2rem,4.6vw,1.6rem);font-weight:650;color:var(--accent);min-height:1.4em}
.t-it{color:var(--muted);font-size:1.05rem;min-height:1.3em;text-align:center}
.t-heard{min-height:1.5em;color:var(--muted);font-size:1.1rem;text-align:center}
.t-micwrap{display:flex;flex-direction:column;align-items:center;gap:10px;width:100%}
.t-mic{width:clamp(96px,26vw,124px);height:clamp(96px,26vw,124px);border-radius:50%;display:grid;place-items:center;background:var(--accent);color:var(--accent-ink);box-shadow:0 6px 20px rgba(0,0,0,.14);transition:transform .15s,background .2s}
.t-mic svg{width:46%;height:46%;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.t-mic:active{transform:scale(.95)}
.t-mic.listen{background:var(--sun,#d33);color:#fff;animation:tpulse 1.2s ease-in-out infinite}
.t-mic.ok{background:var(--ok);color:#fff}.t-mic.retry{background:var(--tip,#c80);color:#fff}
@keyframes tpulse{0%,100%{box-shadow:0 0 0 0 rgba(211,51,51,.45)}50%{box-shadow:0 0 0 18px rgba(211,51,51,0)}}
.t-lbl{font-weight:650;font-size:1.1rem;min-height:1.4em}.t-lbl.ok{color:var(--ok)}.t-lbl.retry{color:var(--tip)}
.t-msg{max-width:460px;text-align:center}.t-diag{font-size:.78rem;color:var(--muted);opacity:.8}.t-mic.wait{opacity:.5}
.t-tools{display:flex;gap:10px;width:100%;justify-content:center}.t-tools .btn{flex:1;max-width:220px}
@media (max-height:760px){.talk{gap:10px}.t-card{min-height:130px;padding:10px 12px}.t-mic{width:clamp(80px,13vh,104px);height:clamp(80px,13vh,104px)}.t-sym.k1{font-size:clamp(4rem,min(34vw,15vh),11rem)}}
@media (orientation:landscape) and (min-width:700px){
  .talk{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(260px,1fr);grid-template-rows:1fr auto auto 1fr;column-gap:28px;max-width:1040px;width:100%;align-items:center}
  .talk>.t-card{grid-column:1;grid-row:1/5;height:100%}
  .talk>.t-heard{grid-column:2;grid-row:2;align-self:end}.talk>.t-micwrap{grid-column:2;grid-row:3}.talk>.t-tools{grid-column:2;grid-row:4;align-self:start}
  .t-sym.k1{font-size:clamp(6rem,30vh,12rem)}
}`;
  document.head.appendChild(s);
}

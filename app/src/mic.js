// Microfono riusabile (Giapponese completo): stessa logica anti-bug di Parla (talk.js) per Safari iPhone/iPad.
// - il riconoscitore NON viene mai interrotto con stop()/abort(): ogni sessione chiude da sola (bug WebKit 321436);
// - su iPhone/iPad un breve 「はい」 prima dell'ascolto, poi 0,4 s;
// - una sessione nuova parte solo quando la precedente ha chiuso;
// - un tentativo silenzioso in più se la sessione chiude subito senza audio; dopo 10 s si decide comunque.
// Uso: const r = await listen({ match: alts => bool, onHeard: testo => {} })
//   r = { ok, got, heard, err }  err: null | 'noSR' | 'denied' | 'busy' | 'net' | 'noAudio' | 'none' | 'cancel'
import { stopSpeech, setMicMode } from './speech.js';

export const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
export const IOS = typeof navigator !== 'undefined' && (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
export const STANDALONE = () => { try { return navigator.standalone === true || matchMedia('(display-mode: standalone)').matches; } catch (e) { return false; } };

let live = null, gen = 0, timer = null;
const sleep = ms => new Promise(r => setTimeout(r, ms));
function freeSession() { try { if (navigator.audioSession && navigator.audioSession.type !== 'auto') navigator.audioSession.type = 'auto'; } catch (e) {} }
function detach() { clearTimeout(timer); const r = live; if (r) r.onresult = r.onerror = r.onaudiostart = r.onspeechstart = r.onstart = null; }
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
// entrare/uscire da una schermata col microfono (la voce dell'app suona con Web Audio, non con <audio>)
export function micOn() { setMicMode(true); freeSession(); }
export function micOff() { cancelListen(); setMicMode(false); }
// la sessione aperta smette di contare, ma chiude da sola
export function cancelListen() { gen++; detach(); }
export const listening = () => !!live;

export async function listen({ match, onHeard } = {}) {
  if (!SR) return { ok: false, got: false, heard: '', err: 'noSR' };
  const my = ++gen;
  stopSpeech(); micOn(); detach();
  const c = live ? null : cue(); // senza sessione aperta: 「はい」 subito, dentro il tocco
  await whenFree(9000);
  await (c || cue());
  if (my !== gen) return { ok: false, got: false, heard: '', err: 'cancel' };
  return new Promise(res => run(my, 0, match || (() => false), onHeard || (() => {}), res));
}
function run(my, retry, match, onHeard, res) {
  const t0 = Date.now(), alts = [];
  let got = false, audio = false, finished = false, heard = '';
  let r;
  try { r = new SR(); r.lang = 'ja-JP'; r.interimResults = true; r.maxAlternatives = 5; r.continuous = false; }
  catch (e) { return res({ ok: false, got: false, heard: '', err: 'noSR' }); }
  let closed; r._closed = new Promise(x => (closed = x));
  const mine = () => my === gen && !finished;
  const done = (ok, err = null) => {
    if (!mine()) return; finished = true; clearTimeout(timer);
    res({ ok, got, heard, err: ok ? null : err || (got ? null : !audio ? 'noAudio' : 'none') });
  };
  r.onaudiostart = r.onspeechstart = () => { audio = true; };
  r.onresult = e => {
    if (!mine()) return;
    audio = true;
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const x = e.results[i];
      for (let j = 0; j < x.length; j++) { const tx = x[j].transcript; if (tx && tx.trim()) { got = true; alts.push(tx); } }
      if (x[0] && x[0].transcript) heard = x[0].transcript.trim();
    }
    onHeard(heard);
    if (match(alts.slice(-12))) done(true); // giusto subito: la sessione chiude da sola
  };
  r.onerror = e => {
    if (!mine()) return;
    const code = (e && e.error) || 'errore';
    if (code === 'no-speech' || code === 'aborted') return; // decide onend
    done(false, code === 'not-allowed' || code === 'service-not-allowed' ? 'denied' : code === 'audio-capture' ? 'busy' : code === 'network' ? 'net' : 'none');
  };
  r.onend = () => {
    if (live === r) live = null; closed();
    if (!mine()) return;
    if (!audio && !got && !retry && Date.now() - t0 < 1500) { setTimeout(() => { if (mine()) cue().then(() => { if (mine()) { finished = true; run(my, 1, match, onHeard, res); } }); }, 300); return; }
    done(match(alts));
  };
  live = r;
  try { r.start(); } catch (e) { live = null; closed(); return done(false, 'none'); }
  timer = setTimeout(() => { if (mine()) done(match(alts)); }, 10000);
}

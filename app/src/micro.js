// Microfono riusabile (frasi): stessa logica anti-bug di Parla (talk.js), senza stato della schermata.
// Safari iOS (bug WebKit 321436): il riconoscitore non va MAI interrotto con stop()/abort(), ogni sessione
// chiude da sola; prima di ascoltare un breve 「はい」 della voce di sistema; una sessione nuova parte solo
// quando la precedente ha chiuso; un tentativo silenzioso in più se la sessione chiude subito senza audio.
import { stopSpeech, setMicMode } from './speech.js';

const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
export const IOS = typeof navigator !== 'undefined' && (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
export const STANDALONE = () => { try { return navigator.standalone === true || matchMedia('(display-mode: standalone)').matches; } catch (e) { return false; } };
export const micOk = () => !!SR;

let live = null, attempt = 0, timer = null;
const sleep = ms => new Promise(r => setTimeout(r, ms));
function freeSession() { try { if (navigator.audioSession && navigator.audioSession.type !== 'auto') navigator.audioSession.type = 'auto'; } catch (e) {} }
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
export function micEnter() { setMicMode(true); freeSession(); }
// la schermata smette di ascoltare: la sessione aperta non conta più ma chiude da sola
export function micLeave() { attempt++; detach(); }

// Ascolta una frase in giapponese.
// test(alts, final) -> true se giusto; onState('prep'|'listen'); onHeard(testo provvisorio).
// Risolve con { ok, got, audio, code } oppure null se nel frattempo la schermata è cambiata.
export async function hear({ test, onState = () => {}, onHeard = () => {}, maxMs = 14000 }) {
  if (!SR) return { ok: false, got: false, audio: false, code: 'nosr' };
  const my = ++attempt;
  stopSpeech(); micEnter(); detach();
  onState('prep');
  const c = live ? null : cue(); // senza sessione aperta: 「はい」 subito, dentro il tocco
  await whenFree(9000);
  await (c || cue());
  if (my !== attempt) return null;
  return new Promise(resolve => run(my, 0, resolve));

  function run(my, retry, resolve) {
    const t0 = Date.now(), alts = [];
    let got = false, audio = false, finished = false, code = '', r;
    try { r = new SR(); r.lang = 'ja-JP'; r.interimResults = true; r.maxAlternatives = 5; r.continuous = false; }
    catch (e) { return resolve({ ok: false, got: false, audio: false, code: 'nosr' }); }
    let closed; r._closed = new Promise(res => (closed = res));
    const mine = () => my === attempt && !finished;
    const done = ok => { if (!mine()) return; finished = true; clearTimeout(timer); resolve({ ok, got, audio, code }); };
    r.onaudiostart = r.onspeechstart = () => { audio = true; };
    r.onresult = e => {
      if (!mine()) return;
      audio = true;
      let fin = false, best = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i]; if (res.isFinal) fin = true;
        for (let j = 0; j < res.length; j++) { const tx = res[j].transcript; if (tx && tx.trim()) { got = true; alts.push(tx); } }
        if (res[0] && res[0].transcript) best = res[0].transcript.trim();
      }
      if (best) onHeard(best);
      if (test(alts.slice(-15), fin)) done(true);
    };
    r.onerror = e => {
      if (!mine()) return;
      code = (e && e.error) || 'errore';
      if (code === 'no-speech' || code === 'aborted') return; // decide onend
      finished = true; clearTimeout(timer); resolve({ ok: false, got, audio, code });
    };
    r.onend = () => {
      if (live === r) live = null; closed();
      if (!mine()) return;
      if (!audio && !got && !retry && Date.now() - t0 < 1500) { setTimeout(() => { if (mine()) cue().then(() => { if (mine()) { finished = true; run(my, 1, resolve); } }); }, 300); return; }
      done(test(alts, true));
    };
    live = r;
    try { r.start(); } catch (e) { live = null; closed(); return resolve({ ok: false, got: false, audio: false, code: 'start' }); }
    onState('listen');
    timer = setTimeout(() => { if (mine()) done(test(alts, true)); }, maxMs);
  }
}

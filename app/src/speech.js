// Voce giapponese: audio neurale pre-generato (VOICEVOX, voce No.7) in audio/, normale e lenta (Impostazioni).
// Se per un testo manca il file si usa la sintesi del sistema (ja-JP).
import { S } from './store.js';
import IDX from './voice-index.js';

// Piccoli kana letti da soli: si dice il nome per esteso
const FIX = { っ: 'ちいさい つ', ゃ: 'ちいさい や', ゅ: 'ちいさい ゆ', ょ: 'ちいさい よ', ッ: 'ちいさい ツ', ャ: 'ちいさい ヤ', ュ: 'ちいさい ユ', ョ: 'ちいさい ヨ', ー: 'ちょうおん' };
const slow = () => S.settings.rate === 'slow';

// Stessa chiave di app/tools/voce/gen.py: kana singoli e sillabe in katakana -> hiragana (stesso suono)
export function voiceKey(text) {
  let s = FIX[text] || text;
  if ([...s].length <= 2 && /^[ァ-ヶー]+$/.test(s)) s = s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
  return s;
}
export function fnv(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return ('0000000' + h.toString(16)).slice(-8);
}
const HAVE = new Set(IDX.split(' '));
export const audioFor = text => { const h = fnv(voiceKey(text)); return HAVE.has(h) ? `audio/${h}${slow() ? '-s' : ''}.mp3` : null; };
export const addVoices = hs => { for (const h of hs) HAVE.add(h); };

// Volume: i file in audio/ sono normalizzati (-12 LUFS, picchi < -1 dBFS); in riproduzione passano da Web Audio
// con un guadagno in più e un compressore che fa da limitatore (niente distorsione).
// iPhone/iPad: dopo il microfono la sessione audio resta "registra e suona" (volume da telefonata, bassissimo):
// prima di ogni voce si torna a "playback", se nessun riconoscimento è ancora aperto.
let el = null, micMode = false, busy = () => false;
export function setMicMode(v) { micMode = v; }
// il microfono registra qui una funzione: chiude lo stream se non sta ascoltando, true se è ancora occupato
export function setMicRelease(f) { busy = f; }
function toPlayback() { let b = false; try { b = busy(); } catch (e) {} try { if (navigator.audioSession && !b && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch (e) {} }
function player() {
  if (!el) { el = new Audio(); el.preload = 'auto'; el.setAttribute('playsinline', ''); el.volume = 1; }
  return el;
}

let token = 0;
// times: quante volte ripetere (con una pausa tra una e l'altra)
export function speak(text, times = 1) {
  const my = ++token;
  sysCancel(); toPlayback();
  const src = audioFor(text);
  if (!src) return sysSpeak(text, times, my);
  if (waSpeak(src, text, times, my)) return true;
  return elSpeak(src, text, times, my);
}
function elSpeak(src, text, times, my) {
  const a = player();
  try { a.pause(); } catch (e) {}
  let i = 0, done = false;
  const next = () => { if (done || my !== token) return; i++; if (i < times) setTimeout(() => { if (my === token) play(); }, slow() ? 900 : 700); };
  const fail = () => { if (done || my !== token) return; done = true; sysSpeak(text, times - i, my); };
  a.onended = next; a.onerror = fail;
  const play = () => { try { a.currentTime = 0; } catch (e) {} const p = a.play(); if (p && p.catch) p.catch(err => { if (err && err.name !== 'AbortError') fail(); }); };
  if (!a.src.endsWith(src)) { a.src = src; a.load(); }
  play();
  return true;
}
export function stopSpeech() { token++; try { if (el) el.pause(); } catch (e) {} try { if (cur) cur.stop(); } catch (e) {} cur = null; sysCancel(); }

// ---- Web Audio (sempre, se c'è): guadagno + limitatore ----
// Su iPhone/iPad un elemento <audio> suonato prima del riconoscimento vocale lo lascia sordo (bug WebKit 321436);
// con Web Audio no.
export const GAIN = 1.3;
let ac = null, out = null, cur = null; const bufs = new Map();
export function chain(ctx) {
  const g = ctx.createGain(); g.gain.value = GAIN;
  const c = ctx.createDynamicsCompressor();
  c.threshold.value = -10; c.knee.value = 3; c.ratio.value = 12; c.attack.value = 0.002; c.release.value = 0.12;
  g.connect(c); c.connect(ctx.destination);
  return g;
}
function ctx() {
  const C = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext); if (!C) return null;
  try { if (!ac) { ac = new C(); out = chain(ac); } if (ac.state !== 'running') ac.resume().catch(() => {}); } catch (e) { return null; }
  return ac;
}
// sblocca l'audio al primo tocco (poi può suonare anche dai timer)
if (typeof document !== 'undefined') {
  const unlock = () => { const c = ctx(); if (c && c.state === 'running') { ['pointerdown', 'touchend', 'keydown'].forEach(e => document.removeEventListener(e, unlock, true)); } };
  ['pointerdown', 'touchend', 'keydown'].forEach(e => document.addEventListener(e, unlock, true));
}
function waSpeak(src, text, times, my) {
  const c = ctx(); if (!c) return false;
  if (c.state !== 'running' && !micMode) { // contesto bloccato (nessun tocco ancora): prova, altrimenti <audio>
    c.resume().catch(() => {});
    if (c.state !== 'running') return false;
  }
  let get = bufs.get(src);
  if (get) { bufs.delete(src); bufs.set(src, get); } // usata di recente: in fondo alla coda
  else if (bufs.size >= 100) bufs.delete(bufs.keys().next().value); // al massimo 100 voci decodificate in memoria
  if (!get) { get = fetch(src).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(b => new Promise((res, rej) => c.decodeAudioData(b, res, rej))); bufs.set(src, get); }
  let i = 0;
  const play = () => get.then(b => {
    if (my !== token) return;
    const s = c.createBufferSource(); s.buffer = b; s.connect(out);
    s.onended = () => { if (cur === s) cur = null; i++; if (i < times && my === token) setTimeout(play, slow() ? 900 : 700); };
    cur = s; s.start();
  }).catch(() => { bufs.delete(src); if (my === token) elSpeak(src, text, times - i, my); });
  play();
  return true;
}
export const hasSpeech = () => true;

// ---- riserva: sintesi del sistema ----
const sys = () => 'speechSynthesis' in window;
function sysCancel() { try { if (sys()) speechSynthesis.cancel(); } catch (e) {} }
function sysVoice() {
  try {
    const v = speechSynthesis.getVoices().filter(v => /^ja/i.test(v.lang));
    return v.find(x => /natural|neural|premium|enhanced|siri|google|nanami|kyoko|otoya/i.test(x.name)) || v[0] || null;
  } catch (e) { return null; }
}
function sysSpeak(text, times, my) {
  if (!sys()) return false;
  try {
    const say = FIX[text] || text, rate = slow() ? 0.6 : 0.95, voice = sysVoice();
    const one = (i) => {
      if (my !== token || i >= times) return;
      const u = new SpeechSynthesisUtterance(say);
      u.lang = 'ja-JP'; if (voice) u.voice = voice; u.rate = rate; u.volume = 1;
      let nx = false; const go = () => { if (nx) return; nx = true; setTimeout(() => one(i + 1), 650); };
      u.onend = go; u.onerror = go; setTimeout(go, 1200 + say.length * 450 / rate); // su alcuni iPhone onend non arriva
      speechSynthesis.speak(u);
    };
    one(0);
    return true;
  } catch (e) { return false; }
}

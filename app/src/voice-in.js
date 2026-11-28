// Microfono: UN SOLO modulo per tutte le schermate (Parla, Kanji › Parla, Writing › Audio, Lettura, Dialoghi).
//
// Due motori:
// - 'local' (iPhone/iPad, e ovunque manchi Web Speech): registrazione con getUserMedia, UN SOLO stream aperto e
//   riusato a ogni tentativo, riconoscimento SUL DISPOSITIVO (SenseVoice small, onnxruntime-web, gratis, offline
//   dopo il primo scaricamento). Non usa SpeechRecognition di Safari, quindi il bug "dal secondo tentativo non sente"
//   non può più capitare.
// - 'web' (Chrome/Edge sul computer): Web Speech API, come prima.
// Ogni evento finisce nel registro della diagnostica (Impostazioni › Diagnostica microfono).
//
// listen({ match, targets, distractors, sentence, onState, onHeard }) ->
//   { ok, got, audio, heard, err }  err: null | 'noSR' | 'denied' | 'busy' | 'net' | 'noAudio' | 'none' | 'cancel' | 'load'
//   onState('prep' | 'load' | 'listen' | 'work', info)
import { stopSpeech, setMicMode, setMicRelease } from './speech.js';
import { features, logProbs } from './asr-core.js';
import { judge } from './asr-judge.js';

export const IOS = typeof navigator !== 'undefined' && (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
export const STANDALONE = () => { try { return navigator.standalone === true || matchMedia('(display-mode: standalone)').matches; } catch (e) { return false; } };
const WSR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
const GUM = () => typeof navigator !== 'undefined' && navigator.mediaDevices && navigator.mediaDevices.getUserMedia;
const AC = () => typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
const LKEY = 'jca-mic-engine';
export function enginePref() { try { return localStorage.getItem(LKEY) || 'auto'; } catch (e) { return 'auto'; } }
export function setEnginePref(v) { try { localStorage.setItem(LKEY, v); } catch (e) {} }
export function engine() {
  const p = enginePref();
  if (p === 'local' && GUM() && AC()) return 'local';
  if (p === 'web' && WSR) return 'web';
  if (IOS || !WSR) return GUM() && AC() ? 'local' : WSR ? 'web' : null;
  return 'web';
}
export const micOk = () => !!engine();
export const SR = typeof window !== 'undefined' && (WSR || (GUM() && AC())) ? true : null;

// ---- diagnostica ----
const LOG = [], subs = new Set();
let round = 0;
export function dlog(ev, detail = '') {
  const e = { t: Date.now(), r: round, ev, d: String(detail) };
  LOG.push(e); if (LOG.length > 300) LOG.shift();
  for (const f of subs) try { f(e); } catch (x) {}
}
export const diagLog = () => LOG.slice();
export function onDiag(f) { subs.add(f); return () => subs.delete(f); }
export function diagState() {
  const tr = stream && stream.getAudioTracks()[0];
  let set = {}; try { set = tr ? tr.getSettings() : {}; } catch (e) {}
  return {
    engine: engine(), pref: enginePref(), ios: IOS, standalone: STANDALONE(),
    stream: tr ? `${tr.readyState}${tr.muted ? ' (muto)' : ''}${tr.enabled ? '' : ' (spento)'}` : 'nessuno',
    label: tr ? tr.label : '', rate: set.sampleRate || '', ctx: ctx ? `${ctx.state} ${ctx.sampleRate} Hz` : 'nessuno',
    model: model ? 'pronto' : modelP ? `caricamento ${loadPct}%` : modelErr ? 'errore: ' + modelErr : 'non caricato',
    session: navigator.audioSession ? navigator.audioSession.type : '-', rounds: round,
  };
}
export let level = 0; // livello del microfono (0..1), per l'indicatore
export const getLevel = () => level;

// ---- entrare/uscire da una schermata col microfono ----
let gen = 0;
export function micEnter() {
  setMicMode(true);
  if (engine() === 'local') preload();
  else { try { if (navigator.audioSession && navigator.audioSession.type !== 'auto') navigator.audioSession.type = 'auto'; } catch (e) {} }
}
export function micLeave() { cancelListen(); setMicMode(false); releaseMic(); }
// Volume: su iPhone/iPad finché lo stream del microfono è aperto (play-and-record + cancellazione eco) la voce
// dell'app esce bassissima. Prima di ogni voce e all'uscita dalla schermata lo stream si chiude
// (si riapre al prossimo tocco su "parla"). Ritorna true se si sta ancora ascoltando.
function releaseMic() {
  if (cap || live) return true;
  if (stream) {
    dlog('stream:chiuso', 'voce');
    try { if (srcNode) srcNode.disconnect(); } catch (e) {}
    try { stream.getTracks().forEach(t => t.stop()); } catch (e) {}
    stream = null; srcStream = null;
  }
  return false;
}
setMicRelease(releaseMic);
export function cancelListen() { gen++; stopCapture('cancel'); webDetach(); }
export const listening = () => !!cap || !!live;

export async function listen(opts = {}) {
  const eng = engine();
  round++;
  dlog('tap', eng || 'nessun motore');
  if (!eng) return { ok: false, got: false, audio: false, heard: '', err: 'noSR' };
  const my = ++gen;
  stopSpeech();
  if (eng === 'web') return webListen(my, opts);
  return localListen(my, opts);
}

// =====================================================================================
// Motore locale: getUserMedia + SenseVoice
// =====================================================================================
let stream = null, ctx = null, srcNode = null, proc = null, sink = null, cap = null, srcStream = null;
function ensureCtx() {
  const C = AC();
  if (ctx && ctx.state === 'closed') ctx = null;
  if (!ctx) { ctx = new C(); dlog('ctx:new', ctx.sampleRate + ' Hz'); ctx.onstatechange = () => dlog('ctx:' + ctx.state); }
  if (ctx.state !== 'running') ctx.resume().catch(e => dlog('ctx:resume-err', e && e.name));
}
async function ensureStream(fresh) {
  const tr = stream && stream.getAudioTracks()[0];
  if (!fresh && tr && tr.readyState === 'live' && tr.enabled) { dlog('stream:riuso', tr.muted ? 'muto' : 'ok'); return; }
  if (stream) { dlog('stream:rifaccio', tr ? tr.readyState + (tr.muted ? ' muto' : '') : '-'); try { stream.getTracks().forEach(t => t.stop()); } catch (e) {} }
  stream = null;
  try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch (e) {}
  const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
  const t = s.getAudioTracks()[0];
  t.onended = () => dlog('track:ended'); t.onmute = () => dlog('track:mute'); t.onunmute = () => dlog('track:unmute');
  stream = s;
  let st = {}; try { st = t.getSettings(); } catch (e) {}
  dlog('stream:nuovo', `${t.label || 'mic'} ${st.sampleRate || ''}`);
}
function wire() {
  if (srcStream === stream && proc) return;
  try { if (srcNode) srcNode.disconnect(); } catch (e) {}
  srcNode = ctx.createMediaStreamSource(stream); srcStream = stream;
  if (!proc) {
    proc = ctx.createScriptProcessor(2048, 1, 1);
    sink = ctx.createGain(); sink.gain.value = 0;
    proc.connect(sink); sink.connect(ctx.destination);
    proc.onaudioprocess = e => onChunk(e.inputBuffer.getChannelData(0), e.inputBuffer.sampleRate);
  }
  srcNode.connect(proc);
  dlog('audio:collegato', ctx.sampleRate + ' Hz');
}
// Registrazione con rilevamento della voce (energia): parte quando si parla, finisce dopo una pausa.
function onChunk(x, sr) {
  let s = 0, pk = 0; for (let i = 0; i < x.length; i++) { const v = x[i]; s += v * v; if (v > pk) pk = v; else if (-v > pk) pk = -v; }
  const rms = Math.sqrt(s / x.length); level = Math.min(1, rms * 8);
  const c = cap; if (!c) return;
  c.sr = sr; c.bufs.push(new Float32Array(x)); c.n += x.length;
  if (pk > 0) c.nonzero = true;
  const ms = (c.n / sr) * 1000;
  if (!c.audio && ms > 0) { c.audio = true; c.onAudio(); }
  // rumore di fondo: media dei primi 250 ms
  if (ms < 250) { c.noise = (c.noise * c.k + rms) / (c.k + 1); c.k++; return; }
  const th = Math.max(0.012, c.noise * 2.8);
  if (rms > th) { c.loud += x.length; if (!c.speech && c.loud / sr > 0.06) { c.speech = true; c.start = Math.max(0, c.n - c.loud - Math.round(sr * 0.3)); dlog('voce:inizio', `${(ms / 1000).toFixed(1)}s rms ${rms.toFixed(3)} soglia ${th.toFixed(3)}`); } c.quiet = 0; }
  else { c.loud = 0; if (c.speech) c.quiet += x.length; }
  const pause = c.sentence ? 1.0 : 0.7;
  if (c.speech && c.quiet / sr > pause) return c.finish('pausa');
  if (c.speech && (c.n - c.start) / sr > (c.sentence ? 12 : 5)) return c.finish('max');
  if (!c.speech && ms > (c.sentence ? 8000 : 6000)) return c.finish('silenzio');
}
function stopCapture(why) { const c = cap; if (c) { cap = null; c.done(why, true); } }
function capture(sentence) {
  return new Promise(res => {
    const c = { bufs: [], n: 0, sr: ctx.sampleRate, noise: 0, k: 0, loud: 0, quiet: 0, speech: false, start: 0, audio: false, nonzero: false, sentence };
    c.onAudio = () => dlog('audiostart');
    c.done = (why, cancelled) => res({ ...c, why, cancelled });
    c.finish = why => { if (cap === c) { cap = null; dlog('end', `${why} ${(c.n / c.sr).toFixed(1)}s`); c.done(why, false); } };
    // se lo stream non manda niente per 1,5 s: è morto
    c.watch = setTimeout(() => { if (cap === c && !c.n) { dlog('error', 'nessun audio dallo stream'); c.finish('muto'); } }, 1500);
    cap = c;
  });
}
function to16k(bufs, n, sr, from) {
  const all = new Float32Array(n - from); let o = 0, skip = from;
  for (const b of bufs) { if (skip >= b.length) { skip -= b.length; continue; } all.set(skip ? b.subarray(skip) : b, o); o += b.length - skip; skip = 0; }
  if (sr === 16000) return all;
  const r = sr / 16000, m = Math.floor(all.length / r), out = new Float32Array(m), w = Math.max(1, Math.round(r));
  for (let i = 0; i < m; i++) { const p = i * r, j = Math.floor(p); let s = 0, k = 0; for (let q = j; q < j + w && q < all.length; q++) { s += all[q]; k++; } out[i] = k ? s / k : 0; }
  return out;
}

// ---- modello ----
const BASE = 'asr/';
let model = null, modelP = null, modelErr = '', loadPct = 0;
const pctSubs = new Set();
function loadScript(src) {
  return new Promise((res, rej) => { if (window.ort) return res(); const s = document.createElement('script'); s.src = src; s.onload = () => res(); s.onerror = () => rej(new Error('script ' + src)); document.head.appendChild(s); });
}
async function fetchCached(url, onBytes) {
  let cache = null; try { cache = await caches.open('jca-asr-1'); } catch (e) {}
  if (cache) { const hit = await cache.match(url); if (hit) { const b = await hit.arrayBuffer(); onBytes(b.byteLength); return b; } }
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status);
  let buf;
  if (r.body && r.body.getReader) {
    const rd = r.body.getReader(), parts = []; let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; onBytes(value.length); }
    const u = new Uint8Array(n); let o = 0; for (const p of parts) { u.set(p, o); o += p.length; } buf = u.buffer;
  } else { buf = await r.arrayBuffer(); onBytes(buf.byteLength); }
  if (cache) try { await cache.put(url, new Response(buf.slice(0))); } catch (e) { dlog('cache:err', e && e.name); }
  return buf;
}
export function preload() {
  if (model) return Promise.resolve(model);
  if (modelP) return modelP;
  modelErr = ''; loadPct = 0;
  dlog('modello:carico');
  const t0 = Date.now();
  modelP = (async () => {
    const man = await (await fetch(BASE + 'model.json', { cache: 'no-cache' })).json();
    const metaP = fetch(BASE + man.meta).then(r => r.json());
    await loadScript(BASE + 'ort/ort.wasm.min.js');
    const ort = window.ort;
    ort.env.wasm.wasmPaths = new URL(BASE + 'ort/', location.href).href;
    ort.env.wasm.numThreads = 1;
    let got = 0;
    const bump = n => { got += n; const p = Math.min(99, Math.floor((got / man.size) * 100)); if (p !== loadPct) { loadPct = p; for (const f of pctSubs) try { f(p); } catch (e) {} } };
    const bufs = [];
    for (const p of man.parts) bufs.push(await fetchCached(BASE + p, bump));
    const all = new Uint8Array(man.size); let o = 0; for (const b of bufs) { all.set(new Uint8Array(b), o); o += b.byteLength; }
    bufs.length = 0;
    const sess = await ort.InferenceSession.create(all, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    const meta = await metaP;
    model = { ort, sess, meta, vocab: new Map(meta.tokens.map((t, i) => [t, i])), negMean: Float32Array.from(meta.negMean), invStd: Float32Array.from(meta.invStd) };
    loadPct = 100;
    dlog('modello:pronto', `${((Date.now() - t0) / 1000).toFixed(1)}s`);
    return model;
  })().catch(e => { modelErr = String((e && e.message) || e); dlog('modello:errore', modelErr); modelP = null; throw e; });
  return modelP;
}
async function infer(pcm) {
  const m = model, f = features(pcm, m.negMean, m.invStd), T = m.ort.Tensor;
  const o = await m.sess.run({
    x: new T('float32', f.data, [1, f.T, f.D]), x_length: new T('int32', Int32Array.from([f.T]), [1]),
    language: new T('int32', Int32Array.from([m.meta.lang]), [1]), text_norm: new T('int32', Int32Array.from([m.meta.norm]), [1]),
  });
  const lg = o.logits;
  return logProbs(lg.data, lg.dims[1], lg.dims[2]);
}
// per i test: riconosce un audio a 16 kHz già pronto
export async function recognizePcm(pcm, opts = {}) { await preload(); const P = await infer(pcm); return judge(P, model.meta.tokens, model.vocab, opts); }

async function localListen(my, { match = () => false, targets = [], distractors = [], sentence = false, onState = () => {}, onHeard = () => {} }) {
  const R = (o) => ({ ok: false, got: false, audio: false, heard: '', err: null, ...o });
  const mine = () => my === gen;
  try { ensureCtx(); } catch (e) { dlog('error', 'AudioContext ' + (e && e.name)); return R({ err: 'busy' }); } // dentro il tocco
  onState('prep');
  // modello: la prima volta si scarica (una volta sola, poi resta in memoria e nella cache)
  if (!model) {
    const f = p => { if (mine()) onState('load', p); };
    pctSubs.add(f); onState('load', loadPct);
    try { await preload(); } catch (e) { pctSubs.delete(f); return mine() ? R({ err: 'load' }) : R({ err: 'cancel' }); }
    pctSubs.delete(f);
    if (!mine()) return R({ err: 'cancel' });
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    try { await ensureStream(attempt > 0); }
    catch (e) {
      const n = (e && e.name) || 'errore'; dlog('error', 'getUserMedia ' + n);
      if (!mine()) return R({ err: 'cancel' });
      return R({ err: n === 'NotAllowedError' || n === 'SecurityError' ? 'denied' : n === 'NotReadableError' || n === 'AbortError' ? 'busy' : 'none' });
    }
    if (!mine()) return R({ err: 'cancel' });
    try { ensureCtx(); wire(); } catch (e) { dlog('error', 'wire ' + (e && e.name)); }
    onState('listen');
    dlog('start', attempt ? 'secondo tentativo (stream nuovo)' : '');
    const c = await capture(sentence);
    clearTimeout(c.watch);
    if (!mine() || c.cancelled) return R({ err: 'cancel' });
    // stream morto (nessun campione o solo zeri): si rifà lo stream e si riprova subito, senza dire niente
    if (!c.n || !c.nonzero) { dlog('error', !c.n ? 'stream senza audio' : 'stream muto (solo zeri)'); if (attempt === 0) { try { if (ctx.state !== 'running') await ctx.resume(); } catch (e) {} continue; } return R({ err: 'noAudio' }); }
    if (!c.speech) { dlog('result', 'nessuna voce'); return R({ audio: true, err: 'none' }); }
    onState('work');
    await new Promise(r => setTimeout(r, 30)); // lascia disegnare "elaboro…"
    const t0 = Date.now();
    const pcm16 = to16k(c.bufs, c.n, c.sr, c.start);
    const pad = new Float32Array(pcm16.length + 16000 * 0.7); pad.set(pcm16, 16000 * 0.3);
    let j;
    try { const P = await infer(pad); j = judge(P, model.meta.tokens, model.vocab, { match, targets, distractors }); }
    catch (e) { dlog('error', 'modello ' + ((e && e.message) || e)); return R({ audio: true, err: 'none' }); }
    dlog('result', `「${j.text}」 ${j.ok ? 'GIUSTO' : 'no'} · ${j.why || ''} · ${Date.now() - t0} ms`);
    if (!mine()) return R({ err: 'cancel' });
    if (j.text) onHeard(j.text);
    return R({ ok: j.ok, got: !!j.text, audio: true, heard: j.text, err: j.ok ? null : j.text ? null : 'none' });
  }
  return R({ err: 'noAudio' });
}

// =====================================================================================
// Motore web (Chrome/Edge): Web Speech API, la logica di prima (mai stop()/abort())
// =====================================================================================
let live = null, wtimer = null;
const sleep = ms => new Promise(r => setTimeout(r, ms));
function webDetach() { clearTimeout(wtimer); const r = live; if (r) r.onresult = r.onerror = r.onaudiostart = r.onspeechstart = r.onstart = null; }
function whenFree(ms) { const r = live; if (!r) return Promise.resolve(); return Promise.race([r._closed, sleep(ms)]).then(() => { if (live === r) live = null; }); }
async function webListen(my, { match = () => false, onState = () => {}, onHeard = () => {}, sentence = false }) {
  try { if (navigator.audioSession && navigator.audioSession.type !== 'auto') navigator.audioSession.type = 'auto'; } catch (e) {}
  webDetach();
  onState('prep');
  await whenFree(9000);
  if (my !== gen) return { ok: false, got: false, audio: false, heard: '', err: 'cancel' };
  return new Promise(res => webRun(my, 0, match, onHeard, onState, sentence ? 14000 : 10000, res));
}
function webRun(my, retry, match, onHeard, onState, maxMs, res) {
  const t0 = Date.now(), alts = [];
  let got = false, audio = false, finished = false, heard = '', r;
  try { r = new WSR(); r.lang = 'ja-JP'; r.interimResults = true; r.maxAlternatives = 5; r.continuous = false; }
  catch (e) { dlog('error', 'SpeechRecognition ' + (e && e.name)); return res({ ok: false, got: false, audio: false, heard: '', err: 'noSR' }); }
  let closed; r._closed = new Promise(x => (closed = x));
  const mine = () => my === gen && !finished;
  const done = (ok, err = null) => {
    if (!mine()) return; finished = true; clearTimeout(wtimer);
    dlog('result', `${ok ? 'GIUSTO' : 'no'} 「${heard}」`);
    res({ ok, got, audio, heard, err: ok ? null : err || (got ? null : !audio ? 'noAudio' : 'none') });
  };
  r.onstart = () => dlog('start');
  r.onaudiostart = () => { audio = true; dlog('audiostart'); };
  r.onspeechstart = () => { audio = true; };
  r.onresult = e => {
    if (!mine()) return;
    audio = true;
    let fin = false;
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const x = e.results[i]; if (x.isFinal) fin = true;
      for (let j = 0; j < x.length; j++) { const tx = x[j].transcript; if (tx && tx.trim()) { got = true; alts.push(tx); } }
      if (x[0] && x[0].transcript) heard = x[0].transcript.trim();
    }
    onHeard(heard);
    if (match(alts.slice(-15), fin)) done(true);
  };
  r.onerror = e => {
    const code = (e && e.error) || 'errore';
    dlog('error', code);
    if (!mine()) return;
    if (code === 'no-speech' || code === 'aborted') return; // decide onend
    done(false, code === 'not-allowed' || code === 'service-not-allowed' ? 'denied' : code === 'audio-capture' ? 'busy' : code === 'network' ? 'net' : 'none');
  };
  r.onend = () => {
    dlog('end', `${((Date.now() - t0) / 1000).toFixed(1)}s`);
    if (live === r) live = null; closed();
    if (!mine()) return;
    if (!audio && !got && !retry && Date.now() - t0 < 1500) { setTimeout(() => { if (mine()) { finished = true; webRun(my, 1, match, onHeard, onState, maxMs, res); } }, 300); return; }
    done(match(alts, true));
  };
  live = r;
  try { r.start(); } catch (e) { live = null; closed(); dlog('error', 'start ' + (e && e.name)); return done(false, 'none'); }
  onState('listen');
  wtimer = setTimeout(() => { if (mine()) done(match(alts, true)); }, maxMs);
}

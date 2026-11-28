// Riconoscimento vocale sul dispositivo (SenseVoice small, CTC): calcoli puri, senza browser.
// fbank 80 (stile Kaldi, finestra hamming) -> LFR 7/6 -> CMVN -> modello -> probabilità per fotogramma.
// Due usi: trascrizione libera (greedy CTC) e punteggio di una risposta attesa (CTC forward), così una sillaba
// singola si riconosce confrontandola con le alternative invece di "indovinarla" da zero.
const SR = 16000, WIN = 400, HOP = 160, NFFT = 512, NMEL = 80;
let melBank = null, hamm = null;
function mel(f) { return 1127 * Math.log(1 + f / 700); }
function setup() {
  if (melBank) return;
  hamm = new Float32Array(WIN);
  for (let i = 0; i < WIN; i++) hamm[i] = 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (WIN - 1));
  const lo = mel(20), hi = mel(SR / 2), d = (hi - lo) / (NMEL + 1), nb = NFFT / 2 + 1;
  melBank = [];
  for (let m = 0; m < NMEL; m++) {
    const l = lo + m * d, c = l + d, r = c + d, w = new Float32Array(nb);
    for (let k = 0; k < nb; k++) { const z = mel((k * SR) / NFFT); w[k] = z > l && z < r ? (z <= c ? (z - l) / (c - l) : (r - z) / (r - c)) : 0; }
    melBank.push(w);
  }
}
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let j = 0; j < len / 2; j++) {
        const p = i + j, q = p + len / 2, tr = re[q] * cr - im[q] * ci, ti = re[q] * ci + im[q] * cr;
        re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}
// samples: Float32Array a 16 kHz in [-1,1]
export function fbank(samples) {
  setup();
  const n = samples.length < WIN ? 0 : 1 + Math.floor((samples.length - WIN) / HOP), out = new Float32Array(n * NMEL);
  const re = new Float64Array(NFFT), im = new Float64Array(NFFT), fr = new Float64Array(WIN);
  for (let t = 0; t < n; t++) {
    let mean = 0;
    for (let i = 0; i < WIN; i++) { fr[i] = samples[t * HOP + i] * 32768; mean += fr[i]; }
    mean /= WIN;
    for (let i = 0; i < WIN; i++) fr[i] -= mean;
    for (let i = WIN - 1; i > 0; i--) fr[i] -= 0.97 * fr[i - 1];
    fr[0] -= 0.97 * fr[0];
    re.fill(0); im.fill(0);
    for (let i = 0; i < WIN; i++) re[i] = fr[i] * hamm[i];
    fft(re, im);
    for (let m = 0; m < NMEL; m++) {
      const w = melBank[m]; let s = 0;
      for (let k = 0; k < w.length; k++) if (w[k]) s += w[k] * (re[k] * re[k] + im[k] * im[k]);
      out[t * NMEL + m] = Math.log(Math.max(s, 1.1920929e-7));
    }
  }
  return { data: out, frames: n };
}
// LFR (7 fotogrammi ogni 6) + CMVN -> [T, 560]
export function features(samples, negMean, invStd) {
  const { data, frames } = fbank(samples), M = 7, N = 6, D = NMEL * M;
  const T = Math.ceil(frames / N), out = new Float32Array(T * D), left = (M - 1) / 2;
  for (let t = 0; t < T; t++) for (let j = 0; j < M; j++) {
    const src = Math.min(Math.max(t * N - left + j, 0), frames - 1);
    for (let k = 0; k < NMEL; k++) { const o = j * NMEL + k; out[t * D + o] = (data[src * NMEL + k] + negMean[o]) * invStd[o]; }
  }
  return { data: out, T, D };
}
// logits [T,V] -> log-softmax per fotogramma (si salta l'intestazione di 4 fotogrammi)
export function logProbs(logits, T, V, skip = 4) {
  const n = Math.max(0, T - skip), lp = new Float32Array(n * V);
  for (let t = 0; t < n; t++) {
    const o = (t + skip) * V; let m = -Infinity;
    for (let v = 0; v < V; v++) if (logits[o + v] > m) m = logits[o + v];
    let z = 0; for (let v = 0; v < V; v++) z += Math.exp(logits[o + v] - m);
    const lz = m + Math.log(z);
    for (let v = 0; v < V; v++) lp[t * V + v] = logits[o + v] - lz;
  }
  return { lp, T: n, V };
}
export function greedy({ lp, T, V }, tokens) {
  let prev = -1, s = '', best = 0;
  for (let t = 0; t < T; t++) {
    let a = 0, m = -Infinity; const o = t * V;
    for (let v = 0; v < V; v++) if (lp[o + v] > m) { m = lp[o + v]; a = v; }
    best += m;
    if (a !== prev && a !== 0) { const p = tokens[a]; if (p && !/^<.*>$/.test(p)) s += p; }
    prev = a;
  }
  return { text: s.replace(/▁/g, ' ').trim(), best };
}
const lse = (a, b) => (a === -Infinity ? b : b === -Infinity ? a : Math.max(a, b) + Math.log1p(Math.exp(-Math.abs(a - b))));
// log P(sequenza | audio) con l'algoritmo forward del CTC (blank = 0)
export function ctcScore({ lp, T, V }, ids) {
  if (!ids.length || !T) return -Infinity;
  const L = 2 * ids.length + 1, lab = i => (i % 2 ? ids[(i - 1) / 2] : 0);
  let a = new Float64Array(L).fill(-Infinity), b = new Float64Array(L);
  a[0] = lp[0]; a[1] = lp[ids[0]];
  for (let t = 1; t < T; t++) {
    const o = t * V;
    for (let s = 0; s < L; s++) {
      let x = a[s];
      if (s > 0) x = lse(x, a[s - 1]);
      if (s > 1 && s % 2 && lab(s) !== lab(s - 2)) x = lse(x, a[s - 2]);
      b[s] = x + lp[o + lab(s)];
    }
    const t2 = a; a = b; b = t2;
  }
  return lse(a[L - 1], a[L - 2]);
}
// testo -> id dei token (corrispondenza più lunga sul vocabolario; i caratteri senza token sono saltati)
export function encode(text, vocab, maxLen = 8) {
  const ids = []; const s = [...text];
  for (let i = 0; i < s.length;) {
    let k = Math.min(maxLen, s.length - i), id;
    for (; k > 0; k--) { id = vocab.get(s.slice(i, i + k).join('')); if (id !== undefined) break; if (i === 0 || s[i - 1] === ' ') { id = vocab.get('▁' + s.slice(i, i + k).join('')); if (id !== undefined) break; } }
    if (k > 0) { ids.push(id); i += k; } else i++;
  }
  return ids;
}
export function charIds(text, vocab) { const ids = []; for (const c of text) { const id = vocab.get(c); if (id !== undefined) ids.push(id); } return ids; }

// Fogli a mano libera: salvataggio vettoriale (tratti), copia locale subito + account (Firestore) con calma.
// Firestore (users/{uid}/hiragana/...): 'fogli' = indice {json:[{id,name,c,t,del?}]};
// 'foglio-<id>' = {t, n, thumb, z} (z = tratti codificati, primo pezzo); oltre ~800 KB: 'foglio-<id>-<i>' = {z}.
const IDX = 'jca-fogli-v1', PRE = 'jca-foglio-';
const CHUNK = 800000;
const docs = () => window.JCA_DOCS || null;

// ---- codifica: punti in mezze unità (pagina 1000×1414), differenze, testo; poi deflate se disponibile ----
export function encodeRaw(strokes) {
  return strokes.map(s => {
    let px = 0, py = 0; const o = [];
    for (const [x, y] of s) { const X = Math.round(x * 2), Y = Math.round(y * 2); o.push(X - px, Y - py); px = X; py = Y; }
    return o.join(',');
  }).join(';');
}
export function decodeRaw(str) {
  if (!str) return [];
  return str.split(';').map(t => { const v = t.split(',').map(Number), s = []; let x = 0, y = 0; for (let i = 0; i + 1 < v.length; i += 2) { x += v[i]; y += v[i + 1]; s.push([x / 2, y / 2]); } return s; }).filter(s => s.length);
}
const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function pipe(u8, T) { const st = new Blob([u8]).stream().pipeThrough(T); return new Uint8Array(await new Response(st).arrayBuffer()); }
export async function encode(strokes) {
  const raw = encodeRaw(strokes);
  try { if (typeof CompressionStream === 'function') return 'd:' + b64(await pipe(new TextEncoder().encode(raw), new CompressionStream('deflate-raw'))); } catch (e) {}
  return 'r:' + raw;
}
export async function decode(z) {
  if (!z) return [];
  if (z.startsWith('r:')) return decodeRaw(z.slice(2));
  if (z.startsWith('d:')) return decodeRaw(new TextDecoder().decode(await pipe(unb64(z.slice(2)), new DecompressionStream('deflate-raw'))));
  return [];
}

// ---- indice ----
const readJ = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
const writeJ = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
let list = (readJ(IDX) || {}).list || [];
const saveIdx = () => writeJ(IDX, { list });
export const sheets = () => list.filter(x => !x.del).sort((a, b) => b.t - a.t);
export const meta = id => list.find(x => x.id === id);
function mergeList(a, b) {
  const m = new Map(a.map(x => [x.id, x]));
  for (const x of b) { const l = m.get(x.id); if (!l || (x.t || 0) > (l.t || 0)) m.set(x.id, x); }
  return [...m.values()];
}
let idxTimer = null;
async function pushIdx() { clearTimeout(idxTimer); idxTimer = null; const D = docs(); if (!D) return; try { await D.set('fogli', { json: JSON.stringify(list), t: Date.now() }); } catch (e) {} }
const schedIdx = () => { clearTimeout(idxTimer); idxTimer = setTimeout(pushIdx, 800); };
// legge l'indice dell'account e lo unisce a quello locale (vince la modifica più recente, le eliminazioni restano)
export async function pullIdx() {
  const D = docs(); if (!D) return false;
  try {
    const d = await D.get('fogli'); const remote = d && d.json ? JSON.parse(d.json) : [];
    const before = JSON.stringify(list), merged = mergeList(list, remote);
    list = merged; saveIdx();
    if (JSON.stringify(merged) !== JSON.stringify(remote)) pushIdx();
    return JSON.stringify(merged) !== before;
  } catch (e) { return false; }
}

export function create(name) {
  const now = Date.now(), id = now.toString(36) + Math.random().toString(36).slice(2, 6);
  const m = { id, name, c: now, t: now }; list.push(m); saveIdx(); schedIdx();
  writeJ(PRE + id, { t: now, z: 'r:', thumb: '' });
  return m;
}
export function rename(id, name) { const m = meta(id); if (!m) return; m.name = name; m.t = Date.now(); saveIdx(); pushIdx(); }
export async function remove(id) {
  const m = meta(id); if (!m) return; const old = (readJ(PRE + id) || {}).n || 1;
  Object.assign(m, { del: true, t: Date.now() }); saveIdx();
  try { localStorage.removeItem(PRE + id); } catch (e) {}
  await pushIdx();
  const D = docs(); if (!D) return;
  try { const r = await D.get('foglio-' + id); const n = Math.max(old, (r && r.n) || 1); await D.del('foglio-' + id); for (let i = 1; i < n; i++) await D.del('foglio-' + id + '-' + i); } catch (e) {}
}

// ---- foglio ----
export const localThumb = id => (readJ(PRE + id) || {}).thumb || '';
// miniatura dall'account quando sul dispositivo non c'è
export async function remoteThumb(id) {
  const D = docs(); if (!D) return '';
  try { const r = await D.get('foglio-' + id); if (r && r.thumb) { const l = readJ(PRE + id); if (!l || (l.t || 0) <= (r.t || 0)) writeJ(PRE + id, { ...(l || {}), thumb: r.thumb, t: (l && l.t) || 0 }); return r.thumb; } } catch (e) {}
  return '';
}
// carica i tratti: copia locale subito; quella dell'account se più recente
export async function load(id) {
  const l = readJ(PRE + id); let strokes = l && l.z ? await decode(l.z) : [], t = (l && l.t) || 0;
  const D = docs();
  if (D) {
    try {
      const r = await D.get('foglio-' + id);
      if (r && (r.t || 0) > t) {
        let z = r.z || '';
        for (let i = 1; i < (r.n || 1); i++) { const p = await D.get('foglio-' + id + '-' + i); z += (p && p.z) || ''; }
        strokes = await decode(z); t = r.t;
        writeJ(PRE + id, { t, z, thumb: r.thumb || '', n: r.n || 1 });
      }
    } catch (e) {}
  }
  return { strokes, t };
}
// salva: locale e account; ritorna 'ok' | 'local' (solo dispositivo) | 'err'
export async function store(id, strokes, thumb) {
  const t = Date.now(), z = await encode(strokes);
  const m = meta(id); if (m) { m.t = t; saveIdx(); }
  const prevN = (readJ(PRE + id) || {}).n || 1;
  const n = Math.max(1, Math.ceil(z.length / CHUNK));
  const local = writeJ(PRE + id, { t, z, thumb, n });
  const D = docs(); if (!D) return local ? 'local' : 'err';
  try {
    for (let i = 1; i < n; i++) await D.set('foglio-' + id + '-' + i, { z: z.slice(i * CHUNK, (i + 1) * CHUNK) });
    await D.set('foglio-' + id, { t, n, thumb, z: z.slice(0, CHUNK) });
    for (let i = n; i < prevN; i++) await D.del('foglio-' + id + '-' + i).catch(() => {});
    await pushIdx();
    return 'ok';
  } catch (e) { return local ? 'local' : 'err'; }
}

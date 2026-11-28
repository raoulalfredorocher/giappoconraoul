// Strumento condiviso da TUTTI i fogli (allenamenti e foglio libero): penna o gomma.
// - toolMode(): 'pen' | 'eraser' (vale per tutta l'app, resta finché non si cambia)
// - setTool / toggleTool, onTool(fn) per ascoltare i cambi
// - eraseBtn(): HTML del pulsante gomma (si aggiorna da solo, clic gestito qui)
// - hitStroke / eraseStrokes: cancellazione a tratto intero
// - TapDetector: doppio tocco veloce della punta della Pencil = cambia penna/gomma
//   (Safari non espone al web il doppio tap sul FIANCO della Pencil: nessun evento JS)
// - isEraserEvent: estremità gomma / tasto gomma di penne che lo inviano (button 5, buttons & 32)

let mode = 'pen';
const subs = new Set();

export const toolMode = () => mode;
export function setTool(m) {
  m = m === 'eraser' ? 'eraser' : 'pen';
  if (m === mode) return;
  mode = m;
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.tool = mode;
    document.querySelectorAll('[data-erase]').forEach(b => b.setAttribute('aria-pressed', String(mode === 'eraser')));
  }
  subs.forEach(f => { try { f(mode); } catch (_) {} });
}
export const toggleTool = () => setTool(mode === 'eraser' ? 'pen' : 'eraser');
export function onTool(fn) { subs.add(fn); return () => subs.delete(fn); }

export const ERASER_ICON = '<svg viewBox="0 0 24 24"><path d="M7 21h13"/><path d="M5.3 15.3l9.9-9.9a2 2 0 012.8 0l2.6 2.6a2 2 0 010 2.8L13 18.4a2 2 0 01-1.4.6H8.4a2 2 0 01-1.4-.6l-1.7-1.7a1 1 0 010-1.4z"/><path d="M9.5 11l5.5 5.5"/></svg>';
export function eraseBtn(label = 'Gomma', cls = 'icon-btn') {
  return `<button class="${cls} erase-btn" data-erase aria-label="${label}" title="${label}" aria-pressed="${mode === 'eraser'}">${ERASER_ICON}</button>`;
}
if (typeof document !== 'undefined') {
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-erase]'); if (b) { e.preventDefault(); toggleTool(); } });
  document.documentElement.dataset.tool = mode;
}

// distanza punto-segmento al quadrato
function d2seg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
  let t = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0; t = Math.max(0, Math.min(1, t));
  const x = ax + t * dx - px, y = ay + t * dy - py; return x * x + y * y;
}
// il tratto s (array di [x,y]) passa entro r dal punto p (o dal segmento p0→p1)?
export function hitStroke(s, p, r, p0) {
  if (!s || !s.length) return false;
  const r2 = r * r, q = p0 || p;
  if (s.length === 1) return d2seg(s[0][0], s[0][1], q[0], q[1], p[0], p[1]) <= r2;
  for (let i = 1; i < s.length; i++) {
    const a = s[i - 1], b = s[i];
    // campiona il segmento della gomma: basta controllare gli estremi del movimento e il punto medio
    if (d2seg(p[0], p[1], a[0], a[1], b[0], b[1]) <= r2 || d2seg(q[0], q[1], a[0], a[1], b[0], b[1]) <= r2
      || d2seg((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, a[0], a[1], b[0], b[1]) <= r2) return true;
  }
  return false;
}
// toglie dall'array (in place) i tratti toccati; ritorna quanti ne ha tolti
export function eraseStrokes(strokes, p, r, p0) {
  let n = 0;
  for (let i = strokes.length - 1; i >= 0; i--) if (hitStroke(strokes[i], p, r, p0)) { strokes.splice(i, 1); n++; }
  return n;
}

// pointer con estremità/tasto gomma (Surface Pen, Wacom...). L'Apple Pencil non lo invia.
export const isEraserEvent = e => e.pointerType === 'pen' && (e.button === 5 || (e.buttons & 32) === 32);

// Doppio tocco con la punta della Pencil: due tocchi brevissimi, quasi fermi, vicini, entro 350 ms.
// tap(e, pathLenPx, durationMs) ritorna true quando riconosce il doppio tocco.
export class TapDetector {
  constructor({ maxMove = 6, maxDur = 200, gap = 350, near = 24 } = {}) { Object.assign(this, { maxMove, maxDur, gap, near }); this.last = null; }
  tap(x, y, moved, dur, t = Date.now()) {
    if (moved > this.maxMove || dur > this.maxDur) { this.last = null; return false; }
    const l = this.last;
    if (l && t - l.t <= this.gap && Math.hypot(x - l.x, y - l.y) <= this.near) { this.last = null; return true; }
    this.last = { x, y, t }; return false;
  }
  reset() { this.last = null; }
}

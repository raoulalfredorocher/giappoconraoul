// Giapponese completo › Ripasso: calendario con i voti dei test e test completo a sezioni.
// Per aggiungere una sezione al test: una voce in SECTIONS con run(ctx); alla fine ctx.end({ ok, n }) oppure ctx.end(null) se va saltata.
// Dati frasi: app/data/ripasso.json (generato da app/tools/ripasso/gen.py).
import RP from '../data/ripasso.json';
import { S, deal, record, addTest } from './store.js';
import { startTest, testPool } from './exercise.js';
import { startWriteTest } from './writing.js';
import { dragChips } from './struct.js';
import { needStrokes, loadExtraStrokes } from './recog.js';
import { speak, stopSpeech } from './speech.js';
import { $, $$, esc, IC, toast } from './ui.js';

const N = 5; // esercizi per sezione
let go = null, T = null, M = null;

// ---- sezioni del test (in ordine) ----
const SECTIONS = [
  { id: 'hira', k: 'あ', it: 'Hiragana', run: ctx => drawSection(ctx, 'hira', 'letters', 'Nessuna riga hiragana scelta: salto.') },
  { id: 'kata', k: 'ア', it: 'Katakana', run: ctx => drawSection(ctx, 'kata', 'letters', 'Nessuna riga katakana scelta: salto.') },
  { id: 'kanji', k: '字', it: 'Kanji', run: ctx => drawSection(ctx, 'kanji', 'kwrite', 'Nessun kanji scelto: salto.') },
  { id: 'wa', k: 'は', it: 'は … です', run: ctx => sentSection(ctx, 'wa') },
  { id: 'ka', k: 'か', it: 'Domanda ですか', run: ctx => sentSection(ctx, 'ka') },
  { id: 'no', k: 'の', it: 'Possesso の', run: ctx => sentSection(ctx, 'no') },
  { id: 'ko', k: 'こ', it: 'これ・それ・あれ', run: ctx => koSection(ctx) },
];
export const SECTION_IDS = SECTIONS.map(s => s.id);

const pad2 = n => String(n).padStart(2, '0');
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
export const gradeOf = (ok, n) => (n ? Math.max(1, Math.min(10, Math.round((10 * ok) / n))) : null);
const tone = v => (v >= 8 ? 'g' : v >= 6 ? 'm' : 'b');
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
// n elementi diversi dal mazzo (prima i nuovi e quelli da ripassare)
function pickN(id, pool, n, keyOf, statOf = keyOf, not = new Set()) {
  const out = [], seen = new Set(not), want = Math.min(n, pool.filter(x => !not.has(keyOf(x))).length);
  for (let k = 0; out.length < want && k < want * 6 + 10; k++) { const p = deal(id, pool, keyOf, statOf); if (p && !seen.has(keyOf(p))) { seen.add(keyOf(p)); out.push(p); } }
  return out;
}

// ---- barra di avanzamento e intestazione comuni ----
function progress() {
  return `<div class="rp-prog" aria-label="${T.i + 1} / ${SECTIONS.length}">${SECTIONS.map((s, i) => {
    const r = T.res[s.id], c = i < T.i ? (r ? 'done' : 'skip') : i === T.i ? 'cur' : '';
    return `<span class="rp-seg ${c}"><i></i><b>${s.k}</b></span>`;
  }).join('')}</div>`;
}
const head = (title, sub, ok, n) => `${progress()}<div class="exbar rp-bar"><button class="icon-btn" id="x-back" aria-label="Indietro">${IC.back}</button>
  <div class="ttitle"><b>${esc(title)}</b><span>${esc(sub)}</span></div>
  <span class="count"><span class="c-ok">✓ ${ok}</span><span class="c-bad">✗ ${n - ok}</span></span></div>`;
function ctxFor(sec) {
  return {
    title: sec.it, top: progress,
    back: () => { stopSpeech(); T = null; toast('Test interrotto'); openRipasso(go, FROM); },
    end: r => { if (!T) return; T.res[sec.id] = r; T.i++; nextSection(); },
  };
}

// ---- avvio e fine ----
export function startRipassoTest(g) {
  go = g || go;
  T = { t0: Date.now(), i: 0, res: {} };
  nextSection();
}
function nextSection() {
  if (!T) return;
  if (T.i >= SECTIONS.length) return finishTest();
  const sec = SECTIONS[T.i];
  sec.run(ctxFor(sec));
}
function finishTest() {
  let ok = 0, n = 0;
  const p = SECTIONS.map(s => { const r = T.res[s.id]; if (!r) return { id: s.id, skip: 1 }; ok += r.ok; n += r.n; return { id: s.id, ok: r.ok, n: r.n }; });
  const rec = { t: Date.now(), d: dayKey(), v: gradeOf(ok, n), ok, n, p };
  if (n) addTest(rec);
  T = null;
  go('fx', { render: app => renderResult(app, rec), back: ['full'] });
}

// ---- 1-3: disegno (hiragana, katakana, kanji) con gli esercizi normali ----
async function drawSection(ctx, script, mode, none) {
  if (script === 'kanji' && needStrokes(S.sel.kanji.list)) {
    go('fx', { render: app => { app.innerHTML = progress() + '<p class="muted center" style="margin-top:14vh">…</p>'; } });
    try { await loadExtraStrokes(S.sel.kanji.list); } catch (e) {}
    if (!T) return;
  }
  let pool = testPool(script, mode);
  // kana: solo simboli singoli delle righe scelte (niente combinazioni tipo びゅ, りょ)
  if (script !== 'kanji') { const single = pool.filter(p => p.c && [...p.c].length === 1); if (single.length) pool = single; }
  if (!pool.length) { toast(none); ctx.end(null); return; }
  const items = pickN('rip.' + script, pool, N, x => x.key, x => x.key + '|' + mode);
  startTest(script, { mode, items, title: ctx.title, top: ctx.top, back: ctx.back, end: ctx.end }, go);
}

// ---- 4-6: frasi (5 da riordinare + 1 da scrivere a mano partendo dall'italiano) ----
let P = null;
function sentSection(ctx, kind) {
  const pool = RP[kind], key = d => 'rip:' + d.id;
  const items = pickN('rip.' + kind, pool, N, key, d => key(d) + '|ordine');
  const z = pickN('rip.' + kind + '.z', pool, 1, key, d => 'frase:rip-' + d.id + '|scrivi', new Set(items.map(key)))[0] || pool[0];
  P = { ctx, kind, items, z, i: 0, ok: 0, n: 0 };
  newOrder();
  go('fx', { render: renderOrder, leave: () => { P = null; } });
}
function newOrder() {
  const d = P.items[P.i], ids = d.w.map((_, i) => i);
  let bank = shuffle(ids);
  for (let k = 0; k < 6 && bank.every((x, i) => d.w[x] === d.w[i]); k++) bank = shuffle(ids);
  Object.assign(P, { d, bank, line: [], res: null });
}
const okOrder = (d, line) => [d.w, ...(d.alt || [])].some(a => a.join(' ') === line.map(i => d.w[i]).join(' '));
function renderOrder(app) {
  if (!P) return;
  const d = P.d, done = P.res !== null;
  const chip = (i, where) => `<button class="chip" data-i="${i}" data-where="${where}" ${done ? 'disabled' : ''}><span class="k">${esc(d.w[i])}</span><span class="r">${esc(d.r[i])}</span></button>`;
  const right = d.w.map((w, i) => `<span class="rw"><span class="k">${esc(w)}</span><span class="r">${esc(d.r[i])}</span></span>`).join('');
  app.innerHTML = head(P.ctx.title, `${P.i + 1} / ${N + 1}`, P.ok, P.n) + `<div class="stq rp-q">
    <section class="prompt sp"><div class="sit big2">${esc(d.it)}</div>
      <div class="sline${done ? (P.res ? ' ok' : ' bad') : ''}" id="o-line">${P.line.map(i => chip(i, 'line')).join('')}</div></section>
    <div class="sbank" id="o-bank" ${done ? 'hidden' : ''}>${P.bank.map(i => chip(i, 'bank')).join('')}</div>
    <div class="fbslot">${done ? `<div class="fb ${P.res ? 'ok' : 'bad'}">${P.res ? 'Giusto!' : 'Era così:'}</div>${P.res ? '' : `<div class="sright">${right}</div>`}` : ''}</div>
    <div class="sbar">${done
      ? `<button class="btn" id="x-say">${IC.sound}Ascolta</button><button class="btn primary grow" id="x-next">Avanti ${IC.next}</button>`
      : `<button class="icon-btn" id="x-clear" aria-label="Cancella" ${P.line.length ? '' : 'disabled'}>${IC.undo}</button><button class="btn primary grow" id="x-check" ${P.bank.length ? 'disabled' : ''}>${IC.check} Controlla</button>`}</div>
  </div>`;
  $('#x-back', app).onclick = P.ctx.back;
  const move = (i, to, at) => {
    P.line = P.line.filter(x => x !== i); P.bank = P.bank.filter(x => x !== i);
    const arr = to === 'line' ? P.line : P.bank;
    arr.splice(at == null ? arr.length : Math.min(at, arr.length), 0, i);
    renderOrder(app);
  };
  if (!done) dragChips(app, move);
  const on = (id, fn) => { const b = $(id, app); if (b) b.onclick = fn; };
  on('#x-clear', () => { P.bank = P.bank.concat(P.line); P.line = []; renderOrder(app); });
  on('#x-check', () => { const ok = okOrder(d, P.line); P.res = ok; P.n++; if (ok) P.ok++; record('rip:' + d.id + '|ordine', ok); renderOrder(app); speak(d.w.join('')); });
  on('#x-say', () => speak(d.w.join('')));
  on('#x-next', () => {
    stopSpeech();
    if (++P.i < P.items.length) { newOrder(); renderOrder(app); return; }
    const Q = P, z = Q.z; P = null;
    startWriteTest({
      f: { id: 'rip-' + z.id, it: z.it, w: z.w, ja: z.w.join(''), ro: z.r.join(' ') },
      title: Q.ctx.title, sub: `${N + 1} / ${N + 1}`, ok0: Q.ok, n0: Q.n, top: Q.ctx.top, back: Q.ctx.back,
      end: r => Q.ctx.end({ ok: Q.ok + r.ok, n: Q.n + r.n }),
    }, go);
  });
}

// ---- 7: これ・それ・あれ (scegli il pronome giusto; il disegno dice dov'è la cosa) ----
const KO_OPTS = [['これ', 'kore'], ['それ', 'sore'], ['あれ', 'are']];
const KO_WHY = { これ: 'これ = vicino a me', それ: 'それ = vicino a te', あれ: 'あれ = lontano da tutti e due' };
let K = null;
function koSection(ctx) {
  const items = pickN('rip.ko', RP.ko, N, d => 'rip:' + d.id);
  K = { ctx, items, i: 0, ok: 0, n: 0, pick: null };
  go('fx', { render: renderKo, leave: () => { K = null; } });
}
function scene(at) {
  const x = { io: 74, tu: 176, la: 268 }[at], y = at === 'la' ? 30 : 62, r = at === 'la' ? 8 : 11;
  const person = (cx, lbl) => `<circle cx="${cx}" cy="40" r="11"/><path d="M${cx - 17} 86c0-17 8-27 17-27s17 10 17 27"/><text x="${cx}" y="104">${lbl}</text>`;
  return `<svg class="rp-scene" viewBox="0 0 300 110" aria-hidden="true"><path class="hz" d="M232 46h64"/>${person(44, 'io')}${person(146, 'tu')}<circle class="obj" cx="${x}" cy="${y}" r="${r}"/></svg>`;
}
function renderKo(app) {
  if (!K) return;
  const d = K.items[K.i], done = K.pick !== null, good = K.pick === d.a;
  const gap = done ? `<span class="gap ${good ? 'ok' : 'fix'}">${esc(d.a)}</span>` : '<span class="gap"></span>';
  const jp = d.w.map(w => (w === '＿' ? gap : `<span>${esc(w)}</span>`)).join(' ');
  const ro = d.r.map(r => (r === '___' ? (done ? `<b>${esc(KO_OPTS.find(o => o[0] === d.a)[1])}</b>` : '___') : esc(r))).join(' ');
  app.innerHTML = head(K.ctx.title, `${K.i + 1} / ${K.items.length}`, K.ok, K.n) + `<div class="stq rp-q">
    <section class="prompt sp">${scene(d.at)}<div class="sit">${esc(d.it)}</div><div class="sjp">${jp}</div><div class="sro">${ro}</div></section>
    <div class="sopts rp-3">${KO_OPTS.map(([o, r], i) => `<button class="sopt${done ? (o === d.a ? ' ok' : o === K.pick ? ' bad' : ' off') : ''}" data-i="${i}" ${done ? 'disabled' : ''}><span class="k">${o}</span><span class="r">${r}</span></button>`).join('')}</div>
    <div class="fbslot">${done ? `<div class="fb ${good ? 'ok' : 'bad'}">${good ? 'Giusto!' : 'Non ancora.'} ${esc(KO_WHY[d.a])}</div>` : ''}</div>
    ${done ? `<div class="sbar"><button class="btn" id="x-say">${IC.sound}Ascolta</button><button class="btn primary grow" id="x-next">Avanti ${IC.next}</button></div>` : ''}
  </div>`;
  $('#x-back', app).onclick = K.ctx.back;
  const full = () => d.w.map(w => (w === '＿' ? d.a : w)).join('');
  $$('.sopt', app).forEach(b => (b.onclick = () => {
    if (K.pick !== null) return;
    K.pick = KO_OPTS[+b.dataset.i][0]; const ok = K.pick === d.a;
    K.n++; if (ok) K.ok++; record('rip:' + d.id, ok);
    renderKo(app); speak(full());
  }));
  const sy = $('#x-say', app); if (sy) sy.onclick = () => speak(full());
  const nx = $('#x-next', app); if (nx) nx.onclick = () => {
    stopSpeech();
    if (++K.i < K.items.length) { K.pick = null; renderKo(app); return; }
    const c = K.ctx, r = { ok: K.ok, n: K.n }; K = null; c.end(r);
  };
}

// ---- risultato ----
function partsHTML(rec) {
  return `<div class="rp-parts">${rec.p.map(x => {
    const s = SECTIONS.find(y => y.id === x.id) || { k: '?', it: x.id };
    const w = x.skip ? 0 : Math.round((100 * x.ok) / Math.max(1, x.n));
    return `<div class="rp-part${x.skip ? ' skip' : ''}"><span class="k">${s.k}</span><span class="t">${esc(s.it)}</span>
      <span class="bar"><i style="width:${w}%"></i></span><span class="n">${x.skip ? '–' : `${x.ok}/${x.n}`}</span></div>`;
  }).join('')}</div>`;
}
function renderResult(app, rec) {
  app.innerHTML = `<div class="narrow rp-res">
    <div class="rp-sun ${rec.v ? tone(rec.v) : ''}"><span>${rec.v ?? '–'}</span></div>
    <div class="rp-score">${rec.ok} / ${rec.n}</div>
    ${partsHTML(rec)}
    <div class="sbar"><button class="btn" id="r-again">Nuovo test</button><button class="btn primary grow" id="r-cal">Calendario ${IC.next}</button></div>
  </div>`;
  $('#r-cal').onclick = () => openRipasso(go, FROM);
  $('#r-again').onclick = () => startRipassoTest(go);
}

// ---- calendario ----
const MESI = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];
let FROM = 'full';
export function openRipasso(g, from) {
  go = g || go; if (from) FROM = from; else if (typeof from === 'undefined' && g) FROM = 'full';
  const now = new Date();
  M = { y: now.getFullYear(), m: now.getMonth(), sel: dayKey(now) };
  go('fx', { render: renderCal, back: [FROM] });
}
function byDay() {
  const m = new Map();
  for (const x of S.tests || []) { if (!m.has(x.d)) m.set(x.d, []); m.get(x.d).push(x); }
  return m;
}
function renderCal(app) {
  if (!M) { const n = new Date(); M = { y: n.getFullYear(), m: n.getMonth(), sel: dayKey(n) }; }
  const days = byDay(), today = dayKey();
  const first = new Date(M.y, M.m, 1), lead = (first.getDay() + 6) % 7, len = new Date(M.y, M.m + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push('<span class="rp-day empty"></span>');
  for (let dd = 1; dd <= len; dd++) {
    const k = `${M.y}-${pad2(M.m + 1)}-${pad2(dd)}`, ts = days.get(k), v = ts ? ts[ts.length - 1].v : null;
    cells.push(`<button class="rp-day${k === today ? ' today' : ''}${k === M.sel ? ' sel' : ''}${ts ? ' has ' + tone(v) : ''}" data-d="${k}"><span class="dn">${dd}</span>${ts ? `<span class="v">${v}</span>` : ''}</button>`);
  }
  const list = days.get(M.sel) || [];
  const [sy, sm, sd] = M.sel.split('-').map(Number);
  app.innerHTML = `<div class="narrow rp-cal">
    <div class="topbar"><button class="icon-btn" id="b-back" aria-label="Indietro">${IC.back}</button><span class="title"><span class="jpt">復習</span> Ripasso</span><span class="spacer"></span></div>
    <button class="btn primary rp-new" id="c-new"><span class="rp-dot"></span>Nuovo test</button>
    <div class="rp-month"><button class="icon-btn plain" id="c-prev" aria-label="Mese prima">${IC.back}</button><b>${MESI[M.m]} ${M.y}</b><button class="icon-btn plain" id="c-next" aria-label="Mese dopo">${IC.chev}</button></div>
    <div class="rp-grid">${['L', 'M', 'M', 'G', 'V', 'S', 'D'].map(x => `<span class="wd">${x}</span>`).join('')}${cells.join('')}</div>
    <div class="rp-detail">
      <div class="rp-dh">${sd} ${MESI[sm - 1].toLowerCase()} ${sy}</div>
      ${list.length ? list.slice().reverse().map(x => { const h = new Date(x.t); return `<div class="rp-test"><div class="rp-th"><span class="rp-badge ${tone(x.v)}">${x.v}</span><span class="muted">${pad2(h.getHours())}:${pad2(h.getMinutes())} · ${x.ok}/${x.n}</span></div>${partsHTML(x)}</div>`; }).join('') : '<p class="muted">Nessun test</p>'}
    </div>
  </div>`;
  $('#b-back').onclick = () => go(FROM);
  $('#c-new').onclick = () => startRipassoTest(go);
  const shift = k => { const d = new Date(M.y, M.m + k, 1); M.y = d.getFullYear(); M.m = d.getMonth(); renderCal(app); };
  $('#c-prev').onclick = () => shift(-1);
  $('#c-next').onclick = () => shift(1);
  $$('.rp-day[data-d]', app).forEach(b => (b.onclick = () => { M.sel = b.dataset.d; renderCal(app); }));
}

export const RIPASSO = { id: 'rip', k: '復', it: 'Ripasso', ja: '復習', start: openRipasso, items: [{ id: 'rip-cal', k: '復', it: 'Ripasso', sub: 'Test e voti', start: openRipasso }] };

const CSS = `
.ttitle{justify-self:center;display:flex;flex-direction:column;align-items:center;line-height:1.2;min-width:0}
.ttitle b{font-size:1.02rem;font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.ttitle span{font-size:.8rem;color:var(--muted);font-variant-numeric:tabular-nums}
.rp-prog{display:flex;gap:6px;max-width:640px;margin:0 auto 12px}
.rp-seg{flex:1;display:flex;flex-direction:column;align-items:center;gap:3px;min-width:0}
.rp-seg i{display:block;width:100%;height:6px;border-radius:3px;background:var(--line)}
.rp-seg b{font-family:var(--f-kana);font-size:.82rem;font-weight:600;color:var(--muted);line-height:1}
.rp-seg.done i{background:var(--accent)}.rp-seg.done b{color:var(--accent)}
.rp-seg.cur i{background:var(--sun)}.rp-seg.cur b{color:var(--sun)}
.rp-seg.skip i{background:repeating-linear-gradient(90deg,var(--line) 0 4px,transparent 4px 7px)}
.rp-bar{max-width:640px;margin-left:auto;margin-right:auto}
.rp-scene{width:min(300px,80%);height:auto;margin:0 auto;display:block}
.rp-scene circle,.rp-scene path{fill:none;stroke:var(--muted);stroke-width:3;stroke-linecap:round}
.rp-scene .hz{stroke:var(--line);stroke-dasharray:4 5}
.rp-scene .obj{fill:var(--sun);stroke:none}
.rp-scene text{fill:var(--muted);stroke:none;font:500 15px var(--f-ui);text-anchor:middle}
.sopts.rp-3{grid-template-columns:1fr 1fr 1fr}
.rp-cal .rp-new{width:100%;min-height:58px;font-size:1.1rem;border-radius:16px;margin-bottom:18px}
.rp-dot{width:14px;height:14px;border-radius:50%;background:var(--sun);border:2px solid var(--accent-ink)}
.rp-month{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px}
.rp-month b{font-size:1.1rem;font-weight:650}
.rp-month .icon-btn.plain{border:none;background:none}
.rp-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:6px;background:var(--surface);border:1px solid var(--line);border-radius:18px;padding:12px}
.rp-grid .wd{text-align:center;font-size:.78rem;font-weight:600;color:var(--muted);padding-bottom:2px}
.rp-day{height:clamp(44px,12vw,62px);border-radius:12px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;background:none;border:1px solid transparent;padding:0;min-width:0;font-variant-numeric:tabular-nums}
.rp-day.empty{visibility:hidden}
.rp-day .dn{font-size:.9rem;color:var(--ink);line-height:1}
.rp-day.has .dn{font-size:.68rem;opacity:.8}
.rp-day .v{font-size:1.15rem;font-weight:750;line-height:1}
.rp-day.today{border-color:var(--sun)}
.rp-day.sel{border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent)}
.rp-day.g{background:var(--ok-soft);color:var(--ok)}.rp-day.m{background:var(--tip-soft);color:var(--tip)}.rp-day.b{background:var(--bad-soft);color:var(--bad)}
.rp-day.has .dn{color:inherit}
.rp-detail{margin-top:16px;display:flex;flex-direction:column;gap:10px}
.rp-dh{font-weight:650}
.rp-test{background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:12px 14px;display:flex;flex-direction:column;gap:10px}
.rp-th{display:flex;align-items:center;gap:10px}
.rp-badge{width:38px;height:38px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-weight:750;font-size:1.1rem}
.rp-badge.g{background:var(--ok-soft);color:var(--ok)}.rp-badge.m{background:var(--tip-soft);color:var(--tip)}.rp-badge.b{background:var(--bad-soft);color:var(--bad)}
.rp-parts{display:flex;flex-direction:column;gap:7px;width:100%}
.rp-part{display:grid;grid-template-columns:1.8rem minmax(0,8.5rem) 1fr 2.6rem;align-items:center;gap:8px;font-size:.88rem}
.rp-part .k{font-family:var(--f-kana);font-size:1.15rem;color:var(--accent);text-align:center}
.rp-part .t{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rp-part .bar{height:8px;border-radius:4px;background:var(--line);overflow:hidden}.rp-part .bar i{display:block;height:100%;background:var(--accent);border-radius:4px}
.rp-part .n{text-align:right;font-variant-numeric:tabular-nums;color:var(--muted)}
.rp-part.skip{opacity:.45}
.rp-res{display:flex;flex-direction:column;align-items:center;gap:16px;padding-top:2vh}
.rp-sun{width:min(46vw,190px);aspect-ratio:1;border-radius:50%;background:var(--sun);display:flex;align-items:center;justify-content:center;box-shadow:0 10px 30px color-mix(in srgb,var(--sun) 35%,transparent)}
.rp-sun span{color:#fff;font-size:min(22vw,92px);font-weight:750;line-height:1;font-variant-numeric:tabular-nums}
.rp-score{color:var(--muted);font-weight:600;font-variant-numeric:tabular-nums}
.rp-res .rp-parts{background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:14px}
.rp-res .sbar{width:100%}
.tile.wide#h-rip{background:var(--sun);border-color:var(--sun);color:#fff}.tile.wide#h-rip .lbl{color:#fff}
`;
if (typeof document !== 'undefined' && !document.getElementById('rp-css')) {
  const st = document.createElement('style'); st.id = 'rp-css'; st.textContent = CSS; document.head.appendChild(st);
}
// per i test automatici
if (typeof window !== 'undefined') window.JCA_RP = { T: () => T, P: () => P, K: () => K, M: () => M, sections: SECTION_IDS };

// Giapponese completo › Writing: Scrivi (frase italiana -> la scrivi a mano in giapponese, su una o più righe)
// e Audio (frase italiana -> la dici in giapponese col microfono, riusa Parla di talk.js).
import FRASI from '../data/frasi.json';
import { ROWS, toHira, toKata } from './data.js';
import { S, record, deal } from './store.js';
import { check, hasTpl } from './recog.js';
import { eraseBtn } from './tool.js';
import { fixHTML } from './fix.js';
import { Pad } from './pad.js';
import { speak, stopSpeech } from './speech.js';
import { lang } from './i18n.js';
import { $, esc, IC, toast } from './ui.js';
import { startTalk } from './talk.js';

const TX = {
  it: { cat: 'Writing', write: 'Scrivi', writeSub: 'Dall’italiano, a mano', audio: 'Audio', audioSub: 'Dall’italiano, a voce',
    ask: 'Scrivi in giapponese', check: 'Controlla', next: 'Avanti', retry: 'Riprova', skip: 'Salta', model: 'Modello', listen: 'Ascolta',
    great: 'Perfetto!', almost: 'Giusto!', first: 'Scrivi prima la frase.', missing: 'manca', line: 'riga', clear: 'Cancella', undo: 'Indietro', say: 'Dillo in giapponese' },
  ja: { cat: '書く', write: '書く', writeSub: 'イタリア語から 手で', audio: '話す', audioSub: 'イタリア語から こえで',
    ask: '日本語で 書いて', check: 'チェック', next: 'つぎへ', retry: 'もう一度', skip: 'つぎへ', model: 'おてほん', listen: 'きく',
    great: 'かんぺき！', almost: 'せいかい！', first: 'まず 書いてください。', missing: 'ない', line: 'ぎょう', clear: 'けす', undo: 'もどす', say: '日本語で 言って' },
};
const tw = k => (TX[lang()] || TX.it)[k] || TX.it[k];
const BACK = ['fullCat', { cat: 'writing' }];

// candidati per il riconoscimento: tutti i kana singoli (hiragana e katakana), piccoli e ー
let CANDS = null;
function cands() {
  if (CANDS) return CANDS;
  const s = new Set();
  for (const sc of ['hira', 'kata']) for (const r of ROWS[sc]) for (const c of r.chars) if ([...c].length === 1) s.add(c);
  for (const c of 'っゃゅょぁぃぅぇぉッャュョァィゥェォー') s.add(c);
  return (CANDS = [...s].filter(hasTpl));
}
// la frase in righe (a parole intere quando possibile), al massimo L caratteri per riga, righe bilanciate
export function splitLines(words, L) {
  const chars = words.reduce((a, w) => a + [...w].length, 0);
  const n = Math.max(1, Math.ceil(chars / L)), want = Math.ceil(chars / n);
  const out = []; let cur = '';
  for (const w0 of words) {
    let w = w0.replace(/[、。]/g, '');
    while (w) {
      const room = L - [...cur].length;
      if ([...w].length <= room && ([...cur].length < want || !cur)) { cur += w; w = ''; }
      else if (!cur) { const a = [...w]; cur = a.slice(0, L).join(''); w = a.slice(L).join(''); out.push(cur); cur = ''; }
      else { out.push(cur); cur = ''; }
    }
  }
  if (cur) out.push(cur);
  return out;
}

// ---- Scrivi ----
let W = null;
function nextW() {
  if (W.test) { Object.assign(W, { f: W.test.f, phase: 'draw', miss: false, recorded: false, msg: null, ghost: false, keep: null }); return; }
  const f = deal('frase.scrivi', FRASI.map(x => ({ key: 'frase:' + x.id, f: x })), p => p.key, p => p.key + '|scrivi').f;
  Object.assign(W, { f, phase: 'draw', miss: false, recorded: false, msg: null, ghost: false, keep: null });
}
// test (Ripasso): { f: {id, it, w, ja, ro}, title, top(): html, back(), end({ ok, n }) }
export function startWriteTest(test, go) {
  W = { go, recent: [], ok: 0, n: 0, test };
  nextW();
  go('fx', { render: renderW, leave: () => { stopSpeech(); W = null; } });
}
export function startWrite(go) {
  W = { go, recent: [], ok: 0, n: 0 };
  nextW();
  go('fx', { render: renderW, leave: () => { stopSpeech(); W = null; } });
}
function layoutCols(app) {
  const cw = Math.min(960, (app.clientWidth || innerWidth) - 0);
  const phone = innerWidth < 700;
  const L = Math.max(4, Math.min(10, Math.floor(cw / (phone ? 66 : 92))));
  return { cw: Math.floor(cw), L };
}
function renderW(app) {
  if (!W) return;
  css();
  const f = W.f, done = W.phase === 'done', bad = W.phase === 'bad';
  const { cw, L } = layoutCols(app);
  const lines = splitLines(f.w, L);
  if (!W.lines || W.lines.join('|') !== lines.join('|')) { W.lines = lines; W.keep = null; }
  const reveal = done ? `<div class="wr-sol"><div class="wr-ja" lang="ja">${esc(f.ja)}</div><div class="wr-kana" lang="ja">${esc(f.w.join(' '))}</div><div class="wr-ro">${esc(f.ro)}</div></div>` : '';
  const sec = done ? `<button class="btn" id="w-say">${IC.sound}<span>${esc(tw('listen'))}</span></button>`
    : bad ? `<button class="btn" id="w-skip">${esc(tw('skip'))}</button>`
    : `<button class="icon-btn" id="w-clear" aria-label="${esc(tw('clear'))}">${IC.clear}</button><button class="icon-btn" id="w-undo" aria-label="${esc(tw('undo'))}">${IC.undo}</button>${eraseBtn(lang() === 'ja' ? 'けしゴム' : 'Gomma')}${W.test ? '' : `<button class="btn" id="w-model">${IC.eye}<span>${esc(tw('model'))}</span></button>`}`;
  const pri = done ? `<button class="btn primary" id="w-next">${esc(tw('next'))} ${IC.next}</button>`
    : bad ? `<button class="btn primary" id="w-retry">${esc(tw('retry'))}</button>`
    : `<button class="btn primary" id="w-check">${IC.check} ${esc(tw('check'))}</button>`;
  app.innerHTML = `${W.test ? W.test.top() : ''}<div class="wr" style="--W:${cw}px">
    <div class="exbar"><button class="icon-btn" id="w-back" aria-label="back">${IC.back}</button>
      ${W.test ? `<div class="ttitle"><b>${esc(W.test.title)}</b><span>${esc(W.test.sub || '')}</span></div>` : `<div class="tabs one"><button aria-selected="true">${esc(tw('write'))}</button></div>`}
      <span class="count"><span class="c-ok">✓ ${W.ok + (W.test ? W.test.ok0 || 0 : 0)}</span><span class="c-bad">✗ ${W.n - W.ok + (W.test ? (W.test.n0 || 0) - (W.test.ok0 || 0) : 0)}</span></span></div>
    <section class="prompt wr-p"><div class="wr-it">${esc(f.it)}</div>${done ? reveal : `<div class="ask">${esc(tw('ask'))}</div>`}</section>
    <div class="fbslot" id="w-fb">${W.msg ? `<div class="fb ${W.msg.type}">${W.msg.lines.map(esc).join('<br>')}</div>` + fixHTML((W.keep || []).flatMap(k => k.cellFb || []), lang()) : ''}</div>
    <div class="wr-pads">${lines.map((l, i) => `<canvas class="pad wr-pad" id="w-pad${i}" aria-label="${esc(tw('line'))} ${i + 1}"></canvas>`).join('')}</div>
    <div class="wr-tools"><div class="wr-sec">${sec}</div>${pri}</div>
  </div>`;
  const per = cw / L, h = Math.floor(Math.max(62, Math.min(150, per * 1.08)));
  const keep = W.keep;
  W.pads = lines.map((l, i) => {
    const p = new Pad($('#w-pad' + i), [...l].length, { onPen: () => toast('✎') });
    p.free = true;
    if (keep && keep[i]) { p.strokes = keep[i].strokes; p.cellFb = keep[i].cellFb; p.order = keep[i].order; }
    p.ghost = W.ghost ? [...l].map((c, j) => (p.cellFb[j] && p.cellFb[j].state === 'ok' ? null : c)) : [];
    p.layoutFree(h, cw);
    p.locked = done || bad;
    p.c.addEventListener('pointerdown', () => { W.last = i; }, true);
    return p;
  });
  W.keep = null;
  const keepAll = () => (W.keep = W.pads.map(p => ({ strokes: p.strokes, cellFb: p.cellFb, order: p.order })));
  if (W.test) $('#w-back').onclick = () => { stopSpeech(); const T = W.test; W = null; T.back(); };
  else $('#w-back').onclick = () => { const g = W.go; if (W.n) toast(`${W.ok}/${W.n} ✓`); g(...BACK); };
  const on = (id, fn) => { const b = $(id); if (b) b.onclick = fn; };
  on('#w-clear', () => { W.pads.forEach(p => p.clear()); });
  on('#w-undo', () => { const p = W.pads[W.last ?? W.pads.length - 1] || W.pads[0]; if (p.strokes.length) p.undo(); else { const q = [...W.pads].reverse().find(x => x.strokes.length); if (q) q.undo(); } });
  on('#w-model', () => { W.miss = true; W.ghost = !W.ghost; keepAll(); renderW(app); });
  on('#w-check', () => doCheckW(app));
  on('#w-retry', () => { W.phase = 'draw'; W.msg = null; W.pads.forEach(p => { if (p.cellFb.some(c => c && c.state === 'bad')) p.clear(); }); keepAll(); renderW(app); });
  on('#w-skip', () => { finishW(false); keepAll(); renderW(app); });
  on('#w-next', () => { stopSpeech(); if (W.test) { const T = W.test, r = { ok: W.ok, n: W.n }; W = null; T.end(r); return; } nextW(); renderW(app); });
  on('#w-say', () => speak(f.ja));
}
function variants(c) { return [...new Set([c, toHira(c), toKata(c)])].filter(hasTpl); }
function checkLine(p, chars) {
  const run = groups => {
    const cf = [], lines = [], tips = []; let nOk = 0;
    chars.forEach((c, i) => {
      const g = groups[i];
      if (!g || !g.length) { cf[i] = { ch: c, state: 'bad', showTpl: true }; lines.push([i, c, tw('missing')]); return; }
      let r = null, used = c;
      for (const v of variants(c)) { const rr = check(g, v, { level: S.settings.level, candidates: cands(), lang: lang(), ro: x => x }); if (!r || rr.ok) { r = rr; used = v; } if (rr.ok) break; }
      if (r && r.ok) { nOk++; cf[i] = { ch: used, state: 'ok', hl: r.tips && r.tips.length ? r.hl : null }; if (r.tips && r.tips.length) tips.push([i, used, r.tips[0]]); }
      else { cf[i] = { ch: c, state: 'bad', showTpl: true, hl: r ? r.hl : [] }; lines.push([i, c, r ? r.msg : '']); }
    });
    return { cf, lines, tips, nOk, allOk: nOk === chars.length };
  };
  const [gf, gr] = p.groupsBoth();
  const a = run(gf), b = a.allOk ? null : run(gr);
  const best = b && b.nOk > a.nOk ? b : a;
  p.order = best === a ? 1 : -1; p._seg = null; p.cellFb = best.cf.slice();
  return best;
}
function doCheckW(app) {
  if (!W.pads.some(p => p.strokes.length)) { toast(tw('first')); return; }
  const lines = [], tips = []; let ok = true;
  W.lines.forEach((l, li) => {
    const r = checkLine(W.pads[li], [...l]);
    if (!r.allOk) ok = false;
    const pre = W.lines.length > 1 ? `${li + 1}ª ${tw('line')}, ` : '';
    for (const [i, c, m] of r.lines) lines.push(`${pre}${i + 1}° (${c}): ${m}`);
    for (const [i, c, m] of r.tips) tips.push(`${c}: ${m}`);
  });
  if (ok) { W.msg = { type: tips.length ? 'tip' : 'ok', lines: [tw(W.miss || tips.length ? 'almost' : 'great'), ...tips.slice(0, 2)] }; finishW(!W.miss); speak(W.f.ja); }
  else { W.miss = true; if (!W.recorded) { W.recorded = true; W.n++; record('frase:' + W.f.id + '|scrivi', false); } W.msg = { type: 'bad', lines: lines.slice(0, 4) }; W.phase = 'bad'; }
  W.keep = W.pads.map(p => ({ strokes: p.strokes, cellFb: p.cellFb, order: p.order }));
  renderW(app);
}
function finishW(ok) {
  if (!W.recorded) { W.recorded = true; W.n++; if (ok) W.ok++; record('frase:' + W.f.id + '|scrivi', ok); }
  W.phase = 'done';
}
let rzT = 0, lastW = typeof innerWidth === 'number' ? innerWidth : 0;
if (typeof window !== 'undefined') addEventListener('resize', () => {
  if (!W || innerWidth === lastW) return; lastW = innerWidth; clearTimeout(rzT);
  rzT = setTimeout(() => { const app = $('#view'); if (W && W.pads && app && $('.wr', app)) { W.keep = W.pads.map(p => ({ strokes: p.strokes, cellFb: p.cellFb, order: p.order })); W.lines = null; renderW(app); } }, 150);
});

// ---- Audio: si dice la frase in giapponese (Parla con la lista delle frasi) ----
export function startSpeak(go) {
  const items = FRASI.map(f => ({ key: 'frase:' + f.id, show: f.it, reads: [f.kana], forms: [f.ja, f.kana], ro: f.ro, it: '', ja: f.ja, say: f.ja }));
  startTalk('full', go, { items, title: tw('audio'), back: BACK, statSuffix: '|parla', sentence: true });
}

export const WRITING = {
  id: 'writing', k: '書', it: 'Writing', ja: '書く',
  items: [
    { id: 'w-write', k: '書', it: TX.it.write, sub: TX.it.writeSub, start: startWrite },
    { id: 'w-audio', k: '話', it: TX.it.audio, sub: TX.it.audioSub, start: startSpeak },
  ],
};

let cssDone = false;
function css() {
  if (cssDone) return; cssDone = true;
  const s = document.createElement('style');
  s.textContent = `
.wr{max-width:var(--W);margin:0 auto;display:flex;flex-direction:column;gap:12px;padding-bottom:max(12px,env(safe-area-inset-bottom))}
.wr .exbar{margin-bottom:2px}
.tabs.one{justify-content:center;width:auto;justify-self:center}.tabs.one button{flex:0 1 auto;padding:0 22px}
.wr-p{gap:8px}
.wr-it{font-size:clamp(1.35rem,5.2vw,2rem);font-weight:700;line-height:1.2}
.wr-sol{display:flex;flex-direction:column;gap:4px;padding-top:8px;border-top:1px solid var(--line)}
.wr-ja{font-family:var(--f-kana);font-size:clamp(1.6rem,6vw,2.4rem);line-height:1.25}
.wr-kana{font-family:var(--f-kana);color:var(--muted);font-size:1.05rem}
.wr-ro{color:var(--accent);font-weight:650}
.wr .fbslot{margin-top:0}
.wr .fb{padding:9px 13px;font-size:.95rem;line-height:1.35}
.wr-pads{display:flex;flex-direction:column;gap:10px;align-items:center}
.wr-pad{max-width:100%}
.wr-tools{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.wr-sec{display:flex;gap:8px;min-width:0}
.wr-sec>*{flex:1;min-width:0}
.wr-sec>#w-model{flex:1.6}
.wr-tools .btn,.wr-tools .icon-btn{min-height:52px;height:52px;width:auto;max-width:none}
.wr-tools .btn.primary:only-child{grid-column:1/-1}
@media (max-width:420px){.wr-sec>#w-model span{display:none}.wr-tools{grid-template-columns:auto 1fr;gap:8px}.wr-sec{gap:6px}.wr-tools .wr-sec>*{flex:none;width:46px}}
`;
  document.head.appendChild(s);
}
// per i test automatici
if (typeof window !== 'undefined') window.JCA_WR = () => W && { lines: W.lines, f: W.f, phase: W.phase, n: W.n, ok: W.ok };

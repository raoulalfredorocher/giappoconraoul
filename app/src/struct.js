// Giapponese completo › Particelle e ordine: Completamento (particelle e verbi) e Ricostruisci la frase (ordine SOV).
// Dati: app/data/completamento.json ({w, r, b: indice del buco, o: opzioni sbagliate, it, y: perché})
//       app/data/ordine.json ({w: blocchi in ordine giusto, r, it, y, alt: altri ordini corretti})
import CL from '../data/completamento.json';
import OR from '../data/ordine.json';
import { S, record, pick } from './store.js';
import { romaji } from './data.js';
import { speak } from './speech.js';
import { lang } from './i18n.js';
import { $, $$, esc, IC } from './ui.js';

const TX = {
  it: { cat: 'Particelle e ordine', cloze: 'Completa', clozeSub: 'Particelle e verbi', order: 'Ricostruisci la frase', orderSub: 'Ordine delle parole',
    next: 'Avanti', check: 'Controlla', retry: 'Riprova', play: 'Ascolta', clear: 'Cancella', was: 'Era', ok: 'Giusto!', bad: 'Non ancora.' },
  ja: { cat: '文型', cloze: '穴うめ', clozeSub: '助詞・動詞', order: '並べかえ', orderSub: '語順',
    next: '次へ', check: 'チェック', retry: 'もう一度', play: '聞く', clear: '消す', was: '正解', ok: '正解！', bad: 'ちがいます。' },
};
const tx = k => (TX[lang()] || TX.it)[k];
const PRO = { は: 'wa', を: 'o', へ: 'e' }; // particelle: si leggono diversamente
const roOf = w => PRO[w] || romaji(w);
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const sentence = w => w.join('');

let Q = null;
const BACK = ['fullCat', { cat: 'struct' }];

function bar(title) {
  return `<div class="exbar stx"><button class="icon-btn" id="x-back" aria-label="back">${IC.back}</button>
    <span class="stitle">${esc(title)}</span>
    <span class="count"><span class="c-ok">✓ ${Q.ok}</span><span class="c-bad">✗ ${Q.n - Q.ok}</span></span></div>`;
}
function nextFrom(data, kind) {
  const pool = data.map((d, i) => ({ d, key: `st:${kind}:${d.w.join('')}` }));
  const p = pick(pool, x => x.key, Q.recent);
  Q.recent.push(p.key); if (Q.recent.length > Math.min(8, pool.length - 1)) Q.recent.shift();
  return p;
}
function start(kind, go) {
  Q = { kind, ok: 0, n: 0, recent: [], go };
  (kind === 'cloze' ? newCloze : newOrder)();
  go('fx', { render: kind === 'cloze' ? renderCloze : renderOrder, leave: () => { Q = null; }, back: BACK });
}

// ---- Completamento ----
function newCloze() {
  const p = nextFrom(CL, 'c');
  Q.item = p.d; Q.key = p.key; Q.pick = null;
  Q.opts = shuffle([p.d.w[p.d.b], ...p.d.o]);
}
function renderCloze(app) {
  const it = Q.item, ans = it.w[it.b], done = Q.pick !== null, good = Q.pick === ans;
  const gap = done ? `<span class="gap ${good ? 'ok' : 'fix'}">${esc(ans)}</span>` : '<span class="gap"></span>';
  const jp = it.w.map((w, i) => (i === it.b ? gap : `<span>${esc(w)}</span>`)).join(' ');
  const ro = it.r.map((r, i) => (i === it.b ? (done ? `<b>${esc(r)}</b>` : '___') : esc(r))).join(' ');
  app.innerHTML = bar(tx('cloze')) + `<div class="stq">
    <section class="prompt sp"><div class="sit">${esc(it.it)}</div><div class="sjp">${jp}</div><div class="sro">${ro}</div></section>
    <div class="sopts">${Q.opts.map((o, i) => `<button class="sopt${done ? (o === ans ? ' ok' : o === Q.pick ? ' bad' : ' off') : ''}" data-i="${i}" ${done ? 'disabled' : ''}><span class="k">${esc(o)}</span><span class="r">${esc(roOf(o))}</span></button>`).join('')}</div>
    <div class="fbslot">${done ? `<div class="fb ${good ? 'ok' : 'bad'}">${good ? esc(tx('ok')) : `${esc(tx('was'))} ${esc(ans)}.`} ${esc(it.y)}</div>` : ''}</div>
    ${done ? `<div class="sbar"><button class="btn" id="x-say">${IC.sound}${esc(tx('play'))}</button><button class="btn primary grow" id="x-next">${esc(tx('next'))} ${IC.next}</button></div>` : ''}
  </div>`;
  wire(app);
  $$('.sopt', app).forEach(b => (b.onclick = () => {
    if (Q.pick !== null) return;
    Q.pick = Q.opts[+b.dataset.i]; const ok = Q.pick === ans;
    Q.n++; if (ok) Q.ok++; record(Q.key, ok);
    renderCloze(app); speak(sentence(it.w));
  }));
  const nx = $('#x-next', app); if (nx) nx.onclick = () => { newCloze(); renderCloze(app); };
}

// ---- Ricostruisci la frase ----
function newOrder() {
  const p = nextFrom(OR, 'o');
  Q.item = p.d; Q.key = p.key; Q.res = null;
  const ids = p.d.w.map((_, i) => i);
  let bank = shuffle(ids);
  for (let k = 0; k < 5 && bank.every((x, i) => x === i); k++) bank = shuffle(ids); // mai già in ordine
  Q.bank = bank; Q.line = [];
}
const validOrders = it => [it.w, ...(it.alt || [])].map(a => a.join(' '));
function renderOrder(app) {
  const it = Q.item, done = Q.res !== null;
  const chip = (i, where) => `<button class="chip" data-i="${i}" data-where="${where}" ${done ? 'disabled' : ''}><span class="k">${esc(it.w[i])}</span><span class="r">${esc(it.r[i])}</span></button>`;
  const right = it.w.map((w, i) => `<span class="rw"><span class="k">${esc(w)}</span><span class="r">${esc(it.r[i])}</span></span>`).join('');
  app.innerHTML = bar(tx('order')) + `<div class="stq">
    <section class="prompt sp"><div class="sit big2">${esc(it.it)}</div>
      <div class="sline${done ? (Q.res ? ' ok' : ' bad') : ''}" id="o-line">${Q.line.map(i => chip(i, 'line')).join('')}</div></section>
    <div class="sbank" id="o-bank" ${done ? 'hidden' : ''}>${Q.bank.map(i => chip(i, 'bank')).join('')}</div>
    <div class="fbslot">${done ? `<div class="fb ${Q.res ? 'ok' : 'bad'}">${esc(Q.res ? tx('ok') : tx('bad'))} ${esc(it.y)}</div>${Q.res ? '' : `<div class="sright">${right}</div>`}` : ''}</div>
    <div class="sbar">${done
      ? `<button class="btn" id="x-say">${IC.sound}${esc(tx('play'))}</button>${Q.res ? '' : `<button class="btn" id="x-retry">${esc(tx('retry'))}</button>`}<button class="btn primary grow" id="x-next">${esc(tx('next'))} ${IC.next}</button>`
      : `<button class="icon-btn" id="x-clear" aria-label="${esc(tx('clear'))}" ${Q.line.length ? '' : 'disabled'}>${IC.undo}</button><button class="btn primary grow" id="x-check" ${Q.bank.length ? 'disabled' : ''}>${IC.check} ${esc(tx('check'))}</button>`}</div>
  </div>`;
  wire(app);
  const move = (i, to, at) => {
    Q.line = Q.line.filter(x => x !== i); Q.bank = Q.bank.filter(x => x !== i);
    const arr = to === 'line' ? Q.line : Q.bank;
    arr.splice(at == null ? arr.length : Math.min(at, arr.length), 0, i);
    renderOrder(app);
  };
  if (!done) dragChips(app, move);
  const cl = $('#x-clear', app); if (cl) cl.onclick = () => { Q.bank = Q.bank.concat(Q.line); Q.line = []; renderOrder(app); };
  const ck = $('#x-check', app); if (ck) ck.onclick = () => {
    const ok = validOrders(it).includes(Q.line.map(i => it.w[i]).join(' '));
    Q.res = ok; Q.n++; if (ok) Q.ok++; record(Q.key, ok);
    renderOrder(app); speak(sentence(it.w));
  };
  const rt = $('#x-retry', app); if (rt) rt.onclick = () => { Q.res = null; Q.bank = shuffle(it.w.map((_, i) => i)); Q.line = []; renderOrder(app); };
  const nx = $('#x-next', app); if (nx) nx.onclick = () => { newOrder(); renderOrder(app); };
}
// tocco: il blocco passa dall'altra parte; trascinamento (dita o Apple Pencil): lo metti dove vuoi
function dragChips(app, move) {
  const line = $('#o-line', app), bank = $('#o-bank', app);
  const slotAt = (box, x, y) => { // posizione d'inserimento tra i blocchi del contenitore
    const cs = $$('.chip:not(.ghost)', box); let at = cs.length;
    for (let k = 0; k < cs.length; k++) { const r = cs[k].getBoundingClientRect(); if (y < r.bottom && (y < r.top || x < r.left + r.width / 2)) { at = k; break; } }
    return at;
  };
  const inside = (el, x, y) => { const r = el.getBoundingClientRect(); return x >= r.left - 12 && x <= r.right + 12 && y >= r.top - 12 && y <= r.bottom + 12; };
  $$('.chip', app).forEach(c => {
    c.onpointerdown = e => {
      if (e.button > 0) return;
      const i = +c.dataset.i, from = c.dataset.where, x0 = e.clientX, y0 = e.clientY;
      let fl = null;
      try { c.setPointerCapture(e.pointerId); } catch (er) {}
      c.onpointermove = m => {
        if (!fl && Math.hypot(m.clientX - x0, m.clientY - y0) < 8) return;
        if (!fl) { const r = c.getBoundingClientRect(); fl = c.cloneNode(true); fl.className = 'chip fly'; fl.style.width = r.width + 'px'; fl.dx = x0 - r.left; fl.dy = y0 - r.top; document.body.appendChild(fl); c.classList.add('ghost'); }
        fl.style.left = m.clientX - fl.dx + 'px'; fl.style.top = m.clientY - fl.dy + 'px';
        line.classList.toggle('hot', inside(line, m.clientX, m.clientY));
      };
      const end = u => {
        c.onpointermove = c.onpointerup = c.onpointercancel = null;
        if (!fl) { if (u.type === 'pointerup') move(i, from === 'line' ? 'bank' : 'line'); return; }
        fl.remove(); line.classList.remove('hot');
        if (u.type !== 'pointerup') { c.classList.remove('ghost'); return; }
        if (inside(line, u.clientX, u.clientY)) move(i, 'line', slotAt(line, u.clientX, u.clientY));
        else if (inside(bank, u.clientX, u.clientY) || from === 'line') move(i, 'bank', from === 'bank' ? slotAt(bank, u.clientX, u.clientY) : null);
        else c.classList.remove('ghost');
      };
      c.onpointerup = end; c.onpointercancel = end;
    };
    c.onclick = e => e.preventDefault();
  });
}

function wire(app) {
  $('#x-back', app).onclick = () => Q.go(...BACK);
  const s = $('#x-say', app); if (s) s.onclick = () => speak(sentence(Q.item.w));
}

// stile (solo per queste due schermate)
const CSS = `
.exbar.stx{max-width:640px;margin-left:auto;margin-right:auto}
.stitle{justify-self:center;font-weight:650;font-size:1.05rem;text-align:center}
.stq{max-width:640px;margin:0 auto;display:flex;flex-direction:column;gap:12px}
.prompt.sp{gap:10px;padding:20px 16px}
.sit{font-size:1.1rem;font-weight:600}.sit.big2{font-size:1.25rem}
.sjp{font-family:var(--f-kana);font-size:clamp(1.6rem,6.4vw,2.3rem);line-height:1.5;font-weight:600;display:flex;flex-wrap:wrap;justify-content:center;gap:0 .35em}
.gap{display:inline-block;min-width:2.4em;border-bottom:3px solid var(--accent);color:var(--accent);padding:0 .15em}
.gap.ok{color:var(--ok);border-color:var(--ok)}.gap.fix{color:var(--bad);border-color:var(--bad)}
.sro{color:var(--muted);font-size:.95rem}.sro b{color:var(--ink)}
.sopts{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.sopt{min-height:76px;border-radius:16px;background:var(--surface);border:1px solid var(--line);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:8px}
.sopt .k{font-family:var(--f-kana);font-size:clamp(1.4rem,5.6vw,1.9rem);font-weight:600;line-height:1.15;overflow-wrap:anywhere}
.sopt .r{font-size:.8rem;color:var(--muted)}
.sopt.ok{background:var(--ok-soft);border-color:var(--ok);color:var(--ok);opacity:1}.sopt.bad{background:var(--bad-soft);border-color:var(--bad);color:var(--bad);opacity:1}
.sopt.off{opacity:.35}
.sbar{display:flex;gap:10px}.sbar .btn.grow{flex:1;max-width:none;min-height:54px;font-size:1.05rem}.sbar>.btn:not(.grow){min-height:54px}.sbar .icon-btn{width:54px;height:54px}
.sline{min-height:84px;border:2px dashed var(--line);border-radius:14px;padding:8px;display:flex;flex-wrap:wrap;gap:8px;justify-content:center;align-content:center;transition:border-color .12s,background .12s}
.sline.hot{border-color:var(--accent);background:var(--accent-soft)}
.sline.ok{border-style:solid;border-color:var(--ok);background:var(--ok-soft)}.sline.bad{border-style:solid;border-color:var(--bad);background:var(--bad-soft)}
.sbank{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;min-height:68px;align-content:flex-start}
.chip{touch-action:none;min-height:60px;padding:6px 14px;border-radius:14px;background:var(--surface);border:1px solid var(--line);display:inline-flex;flex-direction:column;align-items:center;justify-content:center;box-shadow:0 1px 0 var(--line)}
.sline .chip{background:var(--bg)}
.chip .k{font-family:var(--f-kana);font-size:clamp(1.3rem,5vw,1.7rem);font-weight:600;line-height:1.15}
.chip .r{font-size:.75rem;color:var(--muted)}
.chip:disabled{opacity:1;cursor:default}
.chip.ghost{opacity:.25}
.chip.fly{position:fixed;z-index:60;pointer-events:none;margin:0;box-shadow:0 8px 24px rgba(0,0,0,.18);border-color:var(--accent)}
.sright{display:flex;flex-wrap:wrap;gap:6px 14px;justify-content:center;margin-top:10px}
.sright .rw{display:inline-flex;flex-direction:column;align-items:center}.sright .k{font-family:var(--f-kana);font-size:1.35rem;font-weight:600;color:var(--ok)}.sright .r{font-size:.75rem;color:var(--muted)}
@media (min-width:700px){.prompt.sp{padding:28px 22px}.sopt{min-height:92px}.chip{min-height:68px;padding:8px 18px}}
`;
if (typeof document !== 'undefined' && !document.getElementById('st-css')) {
  const st = document.createElement('style'); st.id = 'st-css'; st.textContent = CSS; document.head.appendChild(st);
}

export const STRUCT = {
  id: 'struct', k: '型', get it() { return tx('cat'); }, ja: '文型',
  items: [
    { id: 'cloze', k: 'を', get it() { return tx('cloze'); }, get sub() { return tx('clozeSub'); }, start: go => start('cloze', go) },
    { id: 'order', k: '並', get it() { return tx('order'); }, get sub() { return tx('orderSub'); }, start: go => start('order', go) },
  ],
};
// per i test automatici
if (typeof window !== 'undefined') window.JCA_ST = { q: () => Q, valid: () => Q && Q.item && validOrders(Q.item) };

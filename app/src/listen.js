// Giapponese completo › Ascolto: l'app dice una frase in giapponese e tu la scrivi
// a mano in giapponese (una casella per kana, su più righe) oppure in italiano.
import FRASI from '../data/frasi.json';
import { ROWS, toHira } from './data.js';
import { S, device, record, pick } from './store.js';
import { check, hasTpl } from './recog.js';
import { eraseBtn } from './tool.js';
import { fixHTML } from './fix.js';
import { Pad } from './pad.js';
import { speak, stopSpeech } from './speech.js';
import { lang } from './i18n.js';
import { $, esc, IC, toast } from './ui.js';

const TX = {
  it: { title: 'Ascolto', ja: 'Scrivi in giapponese', it: 'Scrivi in italiano', play: 'Ascolta', replay: 'Riascolta',
    ph: 'Cosa ha detto?', check: 'Controlla', next: 'Avanti', retry: 'Riprova', skip: 'Avanti', clear: 'Cancella', undo: 'Annulla',
    great: 'Ottimo!', good: 'Giusto!', near: 'Quasi: ecco la frase.', bad: 'Non ancora: ecco la frase.', write: 'Scrivi prima la frase.',
    missing: 'manca', ok: 'giuste', sub: 'Ascolta e scrivi' },
  ja: { title: '聞き取り', ja: '日本語で書く', it: 'イタリア語で書く', play: '聞く', replay: 'もう一度',
    ph: '何と言いましたか？', check: 'チェック', next: '次へ', retry: 'もう一度', skip: '次へ', clear: '消す', undo: '戻す',
    great: 'すばらしい！', good: '正解！', near: 'おしい！', bad: 'まだです。', write: 'まず書いてください。',
    missing: 'なし', ok: '正解', sub: '聞いて書く' },
};
const tx = k => (TX[lang()] || TX.it)[k];

// ---- frasi ----
const pickF = (o, ...ks) => { for (const k of ks) if (o[k]) return String(o[k]); return ''; };
const KANA = /[ぁ-ゖァ-ヺー]/;
const strip = s => [...s.normalize('NFKC')].filter(c => KANA.test(c)).join('');
const LIST = (Array.isArray(FRASI) ? FRASI : FRASI.frasi || []).map((f, i) => {
  const ja = pickF(f, 'ja', 'giapponese', 'jp');
  const kana = strip(pickF(f, 'kana', 'hira', 'hiragana', 'yomi') || ja);
  return { id: pickF(f, 'id') || String(i), it: pickF(f, 'it', 'italiano'), ja, kana, ro: pickF(f, 'ro', 'romaji'), alt: f.alt || f.alts || [] };
}).filter(f => f.it && f.ja && f.kana && [...f.kana].every(hasTpl));

// candidati per il riconoscimento: tutti i kana (hiragana e katakana)
let CANDS = null;
const cands = () => CANDS || (CANDS = ['hira', 'kata'].flatMap(s => ROWS[s].flatMap(r => r.chars)).filter(c => [...c].length === 1));
// si sente uguale: は/わ, へ/え, を/お, ぢ/じ, づ/ず (e lo stesso in katakana)
const SAME = { は: 'わ', わ: 'は', へ: 'え', え: 'へ', を: 'お', お: 'を', ぢ: 'じ', じ: 'ぢ', づ: 'ず', ず: 'づ' };
const sameSound = c => { const h = toHira(c), o = SAME[h]; if (!o) return []; return c === h ? [o] : [String.fromCharCode(o.charCodeAt(0) + 0x60)]; };

// ---- confronto tollerante dell'italiano ----
const STOP = new Set('il lo la i gli le un uno una di a da in con su per tra fra del dello della dei degli delle al allo alla ai agli alle dal dalla dai nel nella nei sul sulla e ed o che mi ti si ci vi me te io tu lui lei noi voi loro è sono'.split(' '));
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/['’]/g, ' ').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
const words = s => norm(s).split(' ').filter(w => w && !STOP.has(w));
function lev(a, b) { const m = a.length, n = b.length; if (!m) return n; if (!n) return m; let p = [...Array(n + 1).keys()]; for (let i = 1; i <= m; i++) { const c = [i]; for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[n]; }
// stessa parola: refusi, maschile/femminile, singolare/plurale, coniugazioni vicine (radice comune)
const near = (a, b) => a === b || (Math.min(a.length, b.length) >= 4 && (a.slice(0, Math.max(4, Math.min(a.length, b.length) - 2)) === b.slice(0, Math.max(4, Math.min(a.length, b.length) - 2)) || lev(a, b) <= Math.floor(Math.max(a.length, b.length) / 4)));
function score(ans, ref) {
  const R = words(ref), A = words(ans); if (!A.length) return 0; if (!R.length) return norm(ans) === norm(ref) ? 1 : 0;
  const used = new Set(); let hit = 0;
  for (const r of R) { const j = A.findIndex((a, i) => !used.has(i) && near(a, r)); if (j >= 0) { used.add(j); hit++; } }
  const extra = A.length - used.size;
  return hit / R.length - Math.max(0, extra - 1) * 0.1;
}
export function itScore(ans, f) {
  const refs = [f.it, ...(Array.isArray(f.alt) ? f.alt : [f.alt])].filter(Boolean).flatMap(r => String(r).split(/\s*\/\s*/));
  return Math.max(0, ...refs.map(r => score(ans, r)));
}

// ---- stato ----
let L = null, pad = null;
const BACK = ['fullCat', { cat: 'listen' }];
export function startListen(go, mode) {
  L = { go, mode, recent: [], ok: 0, n: 0 };
  nextItem();
  go('fx', { render: renderListen, leave: () => { stopSpeech(); L = null; pad = null; }, back: BACK });
}
export function listenItem() { return L && L.f; }
function nextItem() {
  const pool = L.mode === 'ja' ? LIST.filter(f => [...f.kana].length <= 16) : LIST;
  L.vals = ''; L.phase = 'idle'; L.msg = null; L.cellFb = []; L.recorded = false; L.miss = false; L.played = false; L.keep = false;
  if (!pool.length) { L.f = null; return; }
  const key = f => `full:listen:${f.id}|${L.mode}`;
  const f = pick(pool, key, L.recent.slice(-Math.min(6, pool.length - 1)));
  L.recent.push(key(f)); if (L.recent.length > 12) L.recent.shift();
  L.f = f; L.key = key(f);
}

export function renderListen(app) {
  if (!L) return;
  const f = L.f, done = L.phase === 'done', bad = L.phase === 'bad';
  const head = `<div class="exbar lsn-bar"><button class="icon-btn" id="l-back" aria-label="Indietro">${IC.back}</button>
    <span class="lsn-t">${esc(tx(L.mode))}</span>
    <span class="count"><span class="c-ok">✓ ${L.ok}</span><span class="c-bad">✗ ${L.n - L.ok}</span></span></div>`;
  if (!f) { app.innerHTML = head + `<p class="muted center" style="margin-top:12vh">…</p>`; wire(app); return; }
  const play = `<button class="playbig" id="l-play" aria-label="${esc(tx('play'))}">${IC.play}<span>${esc(tx(L.played ? 'replay' : 'play'))}</span></button>`;
  const inp = L.mode === 'it' ? `<textarea class="ans lsn-in" id="l-in" rows="2" autocomplete="off" autocapitalize="sentences" spellcheck="false" enterkeyhint="done" placeholder="${esc(tx('ph'))}" ${done ? 'readonly' : ''}>${esc(L.vals)}</textarea>` : '';
  const reveal = done ? `<div class="lsn-sol"><div class="j">${esc(f.ja)}</div>${f.ja !== f.kana ? `<div class="kn">${esc(f.kana)}</div>` : ''}<div class="r">${esc(f.ro)}</div><div class="i">${esc(f.it)}</div></div>` : '';
  const fb = L.msg ? `<div class="fb ${L.msg.type}">${L.msg.lines.map(esc).join('<br>')}</div>` + fixHTML(L.cellFb, lang()) : '';
  const sec = L.mode === 'ja' && !done && !bad ? `<button class="icon-btn" id="l-clear" aria-label="${esc(tx('clear'))}">${IC.clear}</button><button class="icon-btn" id="l-undo" aria-label="${esc(tx('undo'))}">${IC.undo}</button>${eraseBtn(lang() === 'ja' ? 'けしゴム' : 'Gomma')}` : '';
  const pri = done ? `<button class="btn primary grow" id="l-next">${esc(tx('next'))} ${IC.next}</button>`
    : bad ? `<button class="btn" id="l-skip">${esc(tx('skip'))}</button><button class="btn primary grow" id="l-retry">${esc(tx('retry'))}</button>`
    : `<button class="btn primary grow" id="l-check">${IC.check} ${esc(tx('check'))}</button>`;
  app.innerHTML = head + `<div class="lsn" id="l-box">
    <section class="prompt lsn-p">${play}${inp}</section>
    <div class="fbslot">${fb}</div>${reveal}
    ${L.mode === 'ja' ? `<div class="lsn-pad" id="l-wrap"><canvas class="pad" id="l-pad" aria-label="Foglio"></canvas></div>` : ''}
    <div class="tools lsn-tools">${sec ? `<div class="tsec">${sec}</div>` : ''}${pri}</div>
  </div>`;
  wire(app);
  if (L.mode === 'ja') {
    const n = [...f.kana].length, prev = L.keep && pad && pad.n === n ? pad.strokes : null;
    pad = new Pad($('#l-pad'), n, { onPen: () => {} }); pad.free = false;
    if (prev) pad.strokes = prev;
    pad.cellFb = L.cellFb.slice();
    fit();
    pad.locked = done || bad;
  } else pad = null;
  L.keep = false;
}
// foglio a quadretti (una casella per kana), largo quanto la colonna, su più righe se serve
function fit() {
  const wrap = $('#l-wrap'); if (!wrap || !pad) return;
  const tools = $('.lsn-tools'), th = tools ? tools.getBoundingClientRect().height + 14 : 80;
  const root = $('#app'), pb = root ? parseFloat(getComputedStyle(root).paddingBottom) || 0 : 0;
  const W = Math.max(200, wrap.clientWidth - 2), top = wrap.getBoundingClientRect().top + (window.scrollY || 0);
  const H = Math.max(160, window.innerHeight - top - th - pb);
  const n = pad.n, cap = W >= 700 ? 150 : 130;
  // più colonne possibile finché le caselle restano grandi; tutto il foglio deve stare nello schermo
  let best = { cell: 0, cols: n };
  for (let cols = 1; cols <= n; cols++) {
    const cell = Math.floor(Math.min(W / cols, H / Math.ceil(n / cols), cap));
    if (cell > best.cell + 2 || (cell >= best.cell - 2 && Math.ceil(n / cols) < Math.ceil(n / best.cols))) best = { cell, cols };
  }
  const f = { l: 1, m: 0.85, s: 0.7 }[device.padSize || 'l'] || 1;
  pad.layout(Math.max(56, Math.floor(best.cell * f)), best.cols);
}
function wire(app) {
  $('#l-back').onclick = () => { if (L.n) toast(`${L.ok}/${L.n} ${tx('ok')}`); L.go(...BACK); };
  const f = L.f; if (!f) return;
  const p = $('#l-play'); if (p) p.onclick = () => { L.played = true; speak(f.ja, 1); const s = p.querySelector('span'); if (s) s.textContent = tx('replay'); };
  const inp = $('#l-in'); if (inp) { inp.oninput = () => (L.vals = inp.value); inp.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); const b = $('#l-check') || $('#l-next') || $('#l-retry'); b && b.click(); } }; }
  const c = $('#l-check'); if (c) c.onclick = () => doCheck(app);
  const nx = $('#l-next'); if (nx) nx.onclick = () => { stopSpeech(); nextItem(); renderListen(app); setTimeout(() => { const b = $('#l-play'); if (b) b.click(); }, 60); };
  const sk = $('#l-skip'); if (sk) sk.onclick = () => { finish(false); L.keep = true; renderListen(app); };
  const rt = $('#l-retry'); if (rt) rt.onclick = () => { L.phase = 'idle'; L.msg = null; if (pad) { L.cellFb = L.cellFb.map(x => (x && x.state === 'ok' ? x : null)); pad.cellFb = L.cellFb.slice(); pad.strokes = pad.strokes.filter(s => { const x = L.cellFb[pad.cellOf(s)]; return x && x.state === 'ok'; }); L.keep = true; } renderListen(app); };
  const cl = $('#l-clear'); if (cl) cl.onclick = () => { pad.strokes = pad.strokes.filter(s => { const x = L.cellFb[pad.cellOf(s)]; return x && x.state === 'ok'; }); pad.draw(); };
  const ud = $('#l-undo'); if (ud) ud.onclick = () => pad.undo();
}
function doCheck(app) {
  const f = L.f;
  if (L.mode === 'it') {
    if (!L.vals.trim()) { toast(tx('write')); return; }
    const sc = itScore(L.vals, f);
    if (sc >= 0.75) { L.msg = { type: sc >= 0.99 ? 'ok' : 'tip', lines: [tx(sc >= 0.99 ? 'great' : 'good')] }; finish(true); }
    else { L.msg = { type: 'bad', lines: [tx(sc >= 0.4 ? 'near' : 'bad')] }; finish(false); }
    renderListen(app); return;
  }
  const chars = [...f.kana], g = pad.groups();
  if (!g.some(x => x.length)) { toast(tx('write')); return; }
  const cf = [], bad = [], tips = [];
  chars.forEach((c, i) => {
    if (L.cellFb[i] && L.cellFb[i].state === 'ok') { cf[i] = L.cellFb[i]; return; }
    if (!g[i].length) { cf[i] = { ch: c, state: 'bad', showTpl: true }; bad.push(`${i + 1}° (${c}): ${tx('missing')}`); return; }
    let r = null, used = c;
    for (const v of [c, ...sameSound(c)]) { if (!hasTpl(v)) continue; const rr = check(g[i], v, { level: S.settings.level, candidates: cands(), lang: lang(), ro: () => '' }); if (!r || rr.ok) { r = rr; used = v; } if (rr.ok) break; }
    if (r.ok) { cf[i] = { ch: used, state: 'ok', hl: r.tips && r.tips.length ? r.hl : null }; if (r.tips && r.tips.length && tips.length < 2) tips.push(`${i + 1}° (${used}): ${r.tips[0]}`); }
    else { cf[i] = { ch: c, state: 'bad', showTpl: true, hl: r.hl }; bad.push(`${i + 1}° (${c}): ${r.msg}`); }
  });
  L.cellFb = cf; L.keep = true;
  if (!bad.length) { L.msg = { type: tips.length ? 'tip' : 'ok', lines: [tx(L.miss ? 'good' : 'great'), ...tips] }; finish(!L.miss); }
  else {
    L.miss = true; if (!L.recorded) { record(L.key, false); L.recorded = true; L.n++; }
    L.msg = { type: 'bad', lines: bad.slice(0, 3) }; L.phase = 'bad';
  }
  renderListen(app);
}
function finish(ok) {
  if (!L.recorded) { record(L.key, ok); L.recorded = true; L.n++; if (ok) L.ok++; }
  L.phase = 'done';
}
let rzW = window.innerWidth, rzT = 0;
addEventListener('resize', () => { if (!L || !pad || window.innerWidth === rzW) return; rzW = window.innerWidth; clearTimeout(rzT); rzT = setTimeout(() => { if (L && pad && $('#l-pad')) { pad.draw(); fit(); } }, 150); });
// per i test automatici
if (typeof window !== 'undefined') window.JCA_LISTEN = { item: () => L && L.f, n: LIST.length, score: itScore };

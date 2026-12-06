// Giapponese completo › Lettura: frasi scritte in giapponese.
// 1) Capisci: si scrive il significato in italiano (confronto tollerante, parola per parola).
// 2) Leggi: si legge la frase ad alta voce col microfono (ja-JP, confronto tollerante).
import FR from '../data/frasi.json';
import { romaji, roNorm, toHira } from './data.js';
import { S, record, deal, setUi } from './store.js';
import { speak, stopSpeech } from './speech.js';
import { lang } from './i18n.js';
import { $, $$, esc, IC, toast } from './ui.js';
import { hear, micEnter, micLeave, micOk, IOS, STANDALONE } from './micro.js';
import { tt } from './talk.js';
import { tokensHTML, wireTokens, closeCard } from './kcard.js';
import { openPdf } from './foglio.js';

// ---- frasi (corpus condiviso app/data/frasi.json) ----
const pickF = (o, ...ks) => { for (const k of ks) if (o[k] != null && o[k] !== '') return o[k]; return ''; };
function norm(f, i) {
  const ja = String(pickF(f, 'giapponese', 'ja', 'jp')).trim();
  const kana = String(pickF(f, 'kana', 'lettura', 'hiragana', 'yomi')).trim();
  const ro = String(pickF(f, 'romaji', 'ro')).trim();
  let it = pickF(f, 'italiano', 'it');
  const alt = [].concat(pickF(f, 'alt', 'alternative', 'altri') || []);
  const its0 = [].concat(it).concat(alt).map(String).filter(Boolean);
  // "Ciao. (Buongiorno.)": valgono entrambe
  const its = [...new Set(its0.flatMap(x => [x, ...(/\(.+\)/.test(x) ? [x.replace(/\s*\([^)]*\)/g, ''), ...[...x.matchAll(/\(([^)]+)\)/g)].map(m => m[1])] : [])]).map(x => x.trim()).filter(Boolean))];
  const t = Array.isArray(f.t) ? f.t : null;
  const w = t ? t.map(x => x[1]) : Array.isArray(f.w) ? f.w : [], wj = t ? t.map(x => x[0]) : Array.isArray(f.wj) ? f.wj : [];
  const swap = wj.map((x, j) => [String(x), String(w[j] || '')]).filter(([a, b]) => a && b && a !== b && /\p{Script=Han}/u.test(a)).sort((a, b) => b[0].length - a[0].length);
  return { id: String(pickF(f, 'id') || i), ja, kana, ro: ro || (kana ? romaji(kana) : ''), it: its[0] || '', its, swap, t, w: f.w, wj: f.wj, lv: f.lv || 0 };
}
const RAW = Array.isArray(FR) ? FR : FR.frasi || FR.items || FR.sentences || [];
export const FRASI = RAW.map(norm).filter(f => f.ja && f.it);
// frasi semplici per alfabeto (app/data/lettura.json): caricate la prima volta
export const SETS = { kanji: FRASI, hira: null, kata: null, mix: null };
export const PDFS = { hira: 'pdf/lettura-hiragana.pdf', kata: 'pdf/lettura-katakana.pdf', mix: 'pdf/lettura-miste.pdf' };
let setsP = null;
const loadSets = () => setsP || (setsP = fetch('app/data/lettura.json', { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then(j => { for (const k of ['hira', 'kata', 'mix']) SETS[k] = j.filter(x => x.s === k).map(norm).filter(f => f.ja && f.it); return true; })
  .catch(() => { setsP = null; return false; }));
const pdfOk = {};
const checkPdf = k => { if (pdfOk[k] != null || !PDFS[k]) return; pdfOk[k] = false; fetch(PDFS[k], { method: 'HEAD', cache: 'no-cache' }).then(r => { pdfOk[k] = r.ok && /pdf/i.test(r.headers.get('content-type') || ''); if (pdfOk[k] && R && R.set === k && R.app) draw(R.app); }).catch(() => {}); };

const TX = {
  it: { read: 'Lettura', cap: 'Capisci', say: 'Leggi', ph: 'In italiano…', check: 'Controlla', next: 'Avanti', ok: 'Giusto!', bad: 'Non proprio.',
    was: 'Era giusto', tap: 'Tocca e leggi', listening: 'Ti ascolto…', again: 'Riprova', listen: 'Ascolta', skip: 'Salta', empty: 'Scrivi cosa significa.' },
  ja: { read: '読む', cap: 'りかい', say: '音読', ph: 'イタリア語で…', check: 'チェック', next: 'つぎへ', ok: 'せいかい！', bad: 'ちょっと ちがう。',
    was: 'あってた', tap: 'タップして 読む', listening: 'きいています…', again: 'もう一度', listen: 'きく', skip: 'つぎへ', empty: 'いみを 書いてください。' },
};
const lt = k => (TX[lang()] || TX.it)[k] || TX.it[k];
const MIC = '<svg viewBox="0 0 24 24"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0014 0"/><path d="M12 17v4"/><path d="M8 21h8"/></svg>';
const KANA = '<span class="rd-a" lang="ja">あ</span>';

// ---- confronto italiano: parole di contenuto, tollerante (accenti, articoli, piccole differenze) ----
const STOP = new Set(('il lo la i gli le l un uno una un di a da in con su per tra fra e ed del dello della dei degli delle al allo alla ai agli alle '
  + 'dal dallo dalla dai dagli dalle nel nello nella nei negli nelle sul sullo sulla sui sugli sulle io tu lui lei noi voi loro mi ti si ci vi ne c che').split(' '));
const words = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(w => w && !STOP.has(w));
function lev(a, b) { const m = a.length, n = b.length; if (!m) return n; if (!n) return m; let p = [...Array(n + 1).keys()]; for (let i = 1; i <= m; i++) { const c = [i]; for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[n]; }
const sameWord = (e, a) => e === a || (e.length >= 4 && a.length >= 4 && (lev(e, a) <= (e.length >= 8 ? 2 : 1) || (e.slice(0, Math.max(4, e.length - 2)) === a.slice(0, Math.max(4, e.length - 2)))));
export function itScore(ans, exp) {
  const A = words(ans), E = words(exp);
  if (!A.length) return 0;
  if (!E.length) return 1;
  const used = new Set(); let hit = 0;
  for (const e of E) { const j = A.findIndex((a, i) => !used.has(i) && sameWord(e, a)); if (j >= 0) { used.add(j); hit++; } }
  const extra = A.length - used.size;
  return hit / (E.length + Math.max(0, extra - 1) * 0.5);
}
export const itOk = (ans, f) => f.its.some(x => itScore(ans, x) >= 0.7);

// ---- confronto giapponese parlato ----
const jn = s => toHira(String(s || '').normalize('NFKC')).replace(/[\s、。，．,.!?！？・「」『』"“”〜~…ー]/g, '');
// un kanji diverso pesa come tre caratteri (私は学生です ≠ 私は先生です)
const HAN = /\p{Script=Han}/u;
function levJ(a, b) { a = [...a]; b = [...b]; const m = a.length, n = b.length, w = c => (HAN.test(c) ? 3 : 1); let p = [0]; for (let j = 1; j <= n; j++) p[j] = p[j - 1] + w(b[j - 1]);
  for (let i = 1; i <= m; i++) { const c = [p[0] + w(a[i - 1])]; for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + w(a[i - 1]), c[j - 1] + w(b[j - 1]), p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : Math.max(w(a[i - 1]), w(b[j - 1])))); p = c; } return p[n]; }
const sim = (a, b) => (!a || !b ? 0 : 1 - levJ(a, b) / Math.max([...a].length, [...b].length));
const roKey = s => roNorm(String(s || '').toLowerCase().replace(/[^a-zāīūēō]/g, ''));
export function saidOk(f, alts, final) {
  const need = final ? 0.75 : 0.9;
  const tj = jn(f.ja), tk = jn(f.kana), tr = roKey(f.ro);
  for (const raw of alts) {
    const h = jn(raw); if (!h) continue;
    if (sim(h, tj) >= need || (tk && sim(h, tk) >= need)) return true;
    // kanji della frase scritti dal riconoscitore: si confrontano in kana
    if (tk && HAN.test(h)) { let x = h; for (const [a, b] of f.swap) x = x.split(a).join(toHira(b)); if (x !== h && sim(x, tk) >= need) return true; }
    if (tr && !/\p{Script=Han}/u.test(h) && sim(roKey(romaji(h)), tr) >= need) return true;
  }
  return false;
}

// ---- stato ----
let R = null, advT = null;
function next() {
  const p = SETS[R.set] || [], k = f => `frase:${f.id}|${R.mode}`;
  R.item = p.length ? deal('frase.' + (R.set === 'kanji' ? '' : R.set + '.') + R.mode, p, k) : null;
  R.phase = 'ask'; R.val = ''; R.kana = false; R.recorded = false; R.state = 'idle'; R.heard = ''; R.tries = 0; R.reveal = false; R.msg = '';
}
function score(ok) { if (R.recorded || !R.item) return; R.recorded = true; R.n++; if (ok) R.ok++; record(`frase:${R.item.id}|${R.mode}`, ok); }

export function startRead(go, mode, set = 'kanji') {
  R = { go, set, mode: mode || (S.ui['full.read'] === 'say' ? 'say' : 'it'), recent: [], ok: 0, n: 0 };
  checkPdf(set);
  if (SETS[set]) next(); else { R.wait = true; const me = R; loadSets().then(ok => { if (R !== me) return; R.wait = false; if (!ok) SETS[set] = []; next(); if (R.app) draw(R.app); }); }
  go('fx', { render: app => renderRead(app), leave: leaveRead, rd: true });
}
export function leaveRead() { micLeave(); clearTimeout(advT); closeCard(); R = null; }

let viewName = () => 'fx';
export function renderRead(app) {
  if (!R) { app.innerHTML = ''; return; }
  if (R.mode === 'say') micEnter();
  draw(app);
}

function draw(app) {
  injectCss(); R.app = app;
  const f = R.item, say = R.mode === 'say';
  const head = `<div class="exbar rdbar"><button class="icon-btn" id="r-back" aria-label="back">${IC.back}</button>
    <div class="tabs" role="tablist">${['it', 'say'].map(m => `<button role="tab" data-rm="${m}" aria-selected="${R.mode === m}">${esc(lt(m === 'it' ? 'cap' : 'say'))}</button>`).join('')}</div>
    ${PDFS[R.set] ? `<button class="btn pdfbtn" id="r-pdf">PDF</button>` : ''}
    <span class="count"><span class="c-ok">✓ ${R.ok}</span><span class="c-bad">✗ ${R.n - R.ok}</span></span></div>`;
  if (!f) { app.innerHTML = head + (R.wait ? '<p class="muted center" style="margin-top:12vh">…</p>' : ''); wire(app); return; }
  const done = say ? R.state === 'ok' || R.reveal : R.phase !== 'ask';
  const showKana = R.kana || done;
  const len = [...f.ja.replace(/\s+/g, '')].length, size = len <= 8 ? 's1' : len <= 14 ? 's2' : 's3';
  const card = `<div class="rd-card ${say ? (R.state === 'ok' ? 'ok' : '') : R.phase}">
      <div class="rd-ja ${size}" lang="ja">${tokensHTML(f)}</div>
      <div class="rd-kana" lang="ja">${showKana && f.kana && f.kana !== f.ja.replace(/\s+/g, '') ? esc(f.kana) : '&nbsp;'}</div>
      <div class="rd-ro">${showKana && f.ro ? esc(f.ro) : '&nbsp;'}</div>
      <div class="rd-it">${done ? esc(f.it) : '&nbsp;'}</div></div>`;
  const tools = `<div class="rd-tools"><button class="btn" id="r-say">${IC.sound}${esc(lt('listen'))}</button>`
    + `<button class="btn" id="r-kana" aria-pressed="${showKana}" ${done ? 'disabled' : ''}>${KANA}</button>`
    + (say ? `<button class="btn" id="r-skip">${esc(lt('skip'))} ${IC.next}</button>` : '') + '</div>';
  let side;
  if (!say) {
    const fb = R.phase === 'ok' ? `<div class="fb ok">${esc(lt('ok'))}</div>` : R.phase === 'bad' ? `<div class="fb bad">${esc(lt('bad'))}</div>` : '';
    const act = R.phase === 'ask' ? `<button class="btn primary" id="r-check">${IC.check}${esc(lt('check'))}</button>`
      : `${R.phase === 'bad' ? `<button class="btn" id="r-was">${IC.check}${esc(lt('was'))}</button>` : ''}<button class="btn primary" id="r-next">${esc(lt('next'))} ${IC.next}</button>`;
    side = `<div class="rd-side">
      <textarea class="ans rd-in" id="r-in" rows="2" autocomplete="off" autocapitalize="sentences" spellcheck="false" enterkeyhint="done" placeholder="${esc(lt('ph'))}" ${R.phase !== 'ask' ? 'readonly' : ''}>${esc(R.val)}</textarea>
      ${fb}<div class="rd-act">${act}</div>${tools}</div>`;
  } else {
    const st = R.state;
    const lbl = st === 'listen' ? lt('listening') : st === 'prep' ? (R.load != null ? `${tt('loading')} ${R.load}%` : R.work ? tt('work') : '…') : st === 'ok' ? lt('ok') : st === 'retry' ? lt('again') : st === 'err' ? '' : lt('tap');
    side = `<div class="rd-side">
      <div class="t-heard rd-heard" id="r-heard" lang="ja">${R.heard ? esc(`「${R.heard}」`) : ''}</div>
      <div class="t-micwrap"><button class="t-mic rd-mic ${st}${st === 'prep' ? ' wait' : ''}" id="r-mic" aria-label="${esc(lt('tap'))}">${st === 'ok' ? IC.check : MIC}</button>
        <div class="t-lbl ${st}" role="status" aria-live="polite">${esc(lbl)}</div>
        ${R.msg ? `<div class="fb ${st === 'err' ? 'bad' : 'info'} t-msg">${esc(R.msg)}</div>` : ''}</div>
      ${tools}</div>`;
  }
  app.innerHTML = head + `<div class="rd ${say ? 'say' : 'cap'}">${card}${side}</div>`;
  wire(app);
  fit();
  if (!say && R.phase === 'ask' && !matchMedia('(pointer:coarse)').matches) { const i = $('#r-in'); if (i) i.focus(); }
}

function check(app) {
  const v = R.val.trim();
  if (!v) { toast(lt('empty')); return; }
  const ok = itOk(v, R.item);
  score(ok); R.phase = ok ? 'ok' : 'bad';
  draw(app);
}

async function listen(app) {
  if (!micOk()) { R.state = 'err'; R.msg = tt('noSR'); return draw(app); }
  if (R.state === 'prep' || R.state === 'listen' || R.state === 'ok') return;
  clearTimeout(advT);
  const f = R.item, me = R;
  R.heard = ''; R.msg = '';
  const res = await hear({
    test: (alts, fin) => saidOk(f, alts, fin), targets: [{ reads: [f.kana], form: f.ja }],
    onState: (s, pct) => { if (R === me && R.item === f) { R.state = s === 'listen' ? 'listen' : 'prep'; R.load = s === 'load' ? pct : null; R.work = s === 'work'; draw(app); } },
    onHeard: h => { if (R === me && R.item === f) { R.heard = h; const e = $('#r-heard'); if (e) e.textContent = `「${h}」`; } },
  });
  if (!res || R !== me || R.item !== f) return;
  if (res.ok) {
    score(R.tries === 0 && !R.reveal); R.state = 'ok'; draw(app);
    advT = setTimeout(() => { if (R === me && R.item === f && viewName() === 'fx' && R) { next(); draw(app); } }, 1800);
    return;
  }
  const c = res.code;
  if (c && c !== 'no-speech' && c !== 'aborted') {
    R.state = 'err';
    R.msg = c === 'load' ? tt('load') : c === 'nosr' ? tt('noSR') : c === 'not-allowed' || c === 'service-not-allowed'
      ? tt('denied')
      : c === 'audio-capture' ? tt('busy') : c === 'network' ? tt('net') : tt('none');
  } else {
    R.tries++; if (R.tries >= 2) R.reveal = true;
    if (res.got) score(false);
    R.state = 'retry'; R.msg = res.got ? '' : !res.audio ? tt('noAudio') : tt('none');
  }
  draw(app);
}

// la schermata riempie lo spazio sotto l'header, senza scorrere
function fit() {
  const el = $('.rd'); if (!el) return;
  el.style.minHeight = '3000px';
  const top = el.getBoundingClientRect().top + scrollY, below = document.documentElement.scrollHeight - (top + el.offsetHeight);
  const vh = (window.visualViewport && visualViewport.height) || innerHeight;
  el.style.minHeight = Math.max(360, Math.floor(vh - top - below)) + 'px';
}
if (typeof window !== 'undefined') addEventListener('resize', () => { if (R && !(document.activeElement && document.activeElement.id === 'r-in')) fit(); });

function wire(app) {
  $('#r-back').onclick = () => { const g = R.go; if (R.n) toast(`${R.ok}/${R.n} ✓`); leaveRead(); g('fullCat', { cat: 'read' }); };
  const pdf = $('#r-pdf'); if (pdf) pdf.onclick = e => { e.stopPropagation(); const g = R.go, set = R.set; leaveRead(); openPdf(g, set, 1, () => startRead(g, null, set)); };
  $$('[data-rm]').forEach(b => (b.onclick = () => { if (b.dataset.rm === R.mode) return; micLeave(); stopSpeech(); R.mode = b.dataset.rm; setUi('full.read', R.mode); next(); if (R.mode === 'say') micEnter(); draw(app); }));
  if (!R.item) return;
  wireTokens(app, R.item, () => { clearTimeout(advT); if (R.mode === 'say' && (R.state === 'listen' || R.state === 'prep')) { micLeave(); R.state = 'idle'; draw(app); } });
  const say = $('#r-say'); if (say) say.onclick = () => { if (R.mode === 'say') { micLeave(); if (R.state === 'listen' || R.state === 'prep') R.state = 'idle'; R.reveal = true; draw(app); } speak(R.item.ja); };
  const kn = $('#r-kana'); if (kn) kn.onclick = () => { R.kana = !R.kana; draw(app); };
  const sk = $('#r-skip'); if (sk) sk.onclick = () => { micLeave(); stopSpeech(); if (R.state !== 'ok' && R.tries) score(false); next(); draw(app); };
  const inp = $('#r-in');
  if (inp) {
    inp.oninput = () => (R.val = inp.value);
    inp.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (R.phase === 'ask') check(app); else { next(); draw(app); } } };
  }
  const ck = $('#r-check'); if (ck) ck.onclick = () => check(app);
  const nx = $('#r-next'); if (nx) nx.onclick = () => { next(); draw(app); };
  const was = $('#r-was'); if (was) was.onclick = () => { R.ok++; record(`frase:${R.item.id}|it`, true); R.phase = 'ok'; draw(app); };
  const mic = $('#r-mic'); if (mic) mic.onclick = () => listen(app); // mai stop(): la sessione chiude da sola
}

let cssDone = false;
function injectCss() {
  if (cssDone || typeof document === 'undefined') return; cssDone = true;
  const s = document.createElement('style');
  s.textContent = `
.rd{display:flex;flex-direction:column;gap:clamp(10px,2vh,18px);max-width:640px;margin:0 auto;padding-bottom:max(12px,env(safe-area-inset-bottom))}
.rdbar{max-width:640px;margin-left:auto;margin-right:auto}
.rd-card{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;border-radius:22px;background:var(--surface);border:1px solid var(--line);padding:clamp(16px,3vh,32px) 16px;min-height:180px;text-align:center;transition:border-color .2s,background .2s}
.rd-card.ok{border-color:var(--ok);background:var(--ok-soft)}.rd-card.bad{border-color:var(--bad)}
.rd-ja{font-family:var(--f-kana);font-weight:600;line-height:1.3;word-break:keep-all;overflow-wrap:anywhere}
.rd-ja.s1{font-size:clamp(2.2rem,9vw,3.6rem)}.rd-ja.s2{font-size:clamp(1.8rem,7vw,2.8rem)}.rd-ja.s3{font-size:clamp(1.5rem,5.6vw,2.2rem)}
.rd-kana{font-family:var(--f-kana);color:var(--muted);font-size:clamp(1.05rem,4vw,1.35rem);min-height:1.4em}
.rd-ro{color:var(--accent);font-weight:650;font-size:clamp(1rem,3.8vw,1.2rem);min-height:1.3em}
.rd-it{font-size:clamp(1.05rem,4vw,1.3rem);font-weight:600;min-height:1.3em}
.rd-side{display:flex;flex-direction:column;align-items:center;gap:12px;width:100%}
.rd-in{min-height:84px;padding:12px 14px;line-height:1.35;resize:none;text-align:center}
.rd-side .fb{width:100%;text-align:center}
.rd-act,.rd-tools{display:flex;gap:10px;width:100%}
.rd-act .btn{flex:1;min-height:54px;font-size:1.05rem}
.rd-tools .btn{flex:1}.rd-tools #r-kana{flex:0 0 64px;color:inherit;text-decoration:none}
.rd-a{font-family:var(--f-kana);font-size:1.35rem;line-height:1}
#r-kana[aria-pressed="true"]{background:var(--accent-soft);color:var(--accent);border-color:var(--accent)}
.rd-tools .btn[disabled]{opacity:.4}
.t-micwrap{display:flex;flex-direction:column;align-items:center;gap:10px;width:100%}
.t-mic{width:clamp(96px,26vw,124px);height:clamp(96px,26vw,124px);border-radius:50%;display:grid;place-items:center;background:var(--accent);color:var(--accent-ink);box-shadow:0 6px 20px rgba(0,0,0,.14);transition:transform .15s,background .2s}
.t-mic svg{width:46%;height:46%;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.t-mic:active{transform:scale(.95)}
.t-mic.listen{background:var(--sun,#d33);color:#fff;animation:tpulse 1.2s ease-in-out infinite}
.t-mic.ok{background:var(--ok);color:#fff}.t-mic.retry{background:var(--tip,#c80);color:#fff}.t-mic.wait{opacity:.5}
@keyframes tpulse{0%,100%{box-shadow:0 0 0 0 rgba(211,51,51,.45)}50%{box-shadow:0 0 0 18px rgba(211,51,51,0)}}
.t-lbl{font-weight:650;font-size:1.1rem;min-height:1.4em}.t-lbl.ok{color:var(--ok)}.t-lbl.retry{color:var(--tip)}
.t-msg{max-width:460px;text-align:center}
.rd-heard{min-height:1.5em;color:var(--muted);font-size:1.1rem;text-align:center;font-family:var(--f-kana)}
@media (max-height:700px){.rd-card{min-height:130px;padding:12px}.rd-mic{width:84px!important;height:84px!important}}
@media (min-width:700px){
  .rd,.rdbar{max-width:var(--rdw,760px)}
}
@media (orientation:landscape) and (min-width:700px){
  .rd,.rdbar{--rdw:1080px}
  .rd{display:grid;grid-template-columns:1fr 1fr;column-gap:28px;align-items:stretch}
  .rd-side{justify-content:center}
  .rd-card{height:100%}
}`;
  document.head.appendChild(s);
}
if (typeof window !== 'undefined') window.JCA_RD = () => R && { item: R.item, state: R.state };

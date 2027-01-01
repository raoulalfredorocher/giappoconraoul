// Scheda kanji sopra la lettura: si tocca una parola con kanji e si apre una scheda
// (parola: lettura, significato, audio, kanji che la compongono; kanji: tratti animati,
// letture on/kun, significato, audio, componenti). Non cambia schermata: l'esercizio resta com'è.
import { KMAP, WMAP, romaji, toKata, toHira } from './data.js';
import { tpl, hasTpl, loadExtraStrokes } from './recog.js';
import { S, setKanjiSel } from './store.js';
import { speak, stopSpeech } from './speech.js';
import { $, $$, esc, IC } from './ui.js';

const HAN = /[㐀-鿿一-鿿々]/;
export const hasHan = s => HAN.test(s);
const short = it => String(it || '').split(/[;(]/)[0].trim();

// significati delle parole del corpus che non stanno in words-kanji.json (forma usata nella frase)
const GL = {
  'お会計': 'il conto', 一度: 'una volta', 上: 'sopra', 二枚: 'due (fogli, biglietti)', 今: 'adesso', 何: 'che cosa', 傘: 'ombrello', 兄: 'fratello maggiore',
  六時: 'le sei', 分かりました: 'ho capito', 分かります: 'capisco', 分かりません: 'non capisco', 勉強します: 'studiare', 十一時: 'le undici', 四人: 'quattro persone',
  夜: 'sera; notte', 家: 'casa', 寝ます: 'dormire', 山: 'montagna', 帰ります: 'tornare a casa', 店: 'negozio', 弟: 'fratello minore', 書きます: 'scrivere',
  朝: 'mattina', 本: 'libro', 机: 'scrivania', 来ます: 'venire', 次: 'prossimo', 歩きます: 'camminare', 母: 'mamma (mia)', 水: 'acqua', 海: 'mare', 犬: 'cane',
  猫: 'gatto', 私: 'io', 空: 'cielo', 聞きます: 'ascoltare; chiedere', 肉: 'carne', 花: 'fiore', 行きたい: 'voglio andare', 行きます: 'andare', 見ました: 'ho visto',
  見ます: 'guardare; vedere', 話して: 'parla (per favore)', 話します: 'parlare', 読みます: 'leggere', 起きます: 'svegliarsi', 違います: 'è sbagliato; non è così',
  雨: 'pioggia', 食べたい: 'voglio mangiare', 食べます: 'mangiare', 食べません: 'non mangiare', 飲みます: 'bere', 駅: 'stazione',
};
const GLR = { '降ります|おります': 'scendere', '降ります|ふります': 'cadere (pioggia, neve)' };

// nomi dei componenti che non sono kanji a sé
const PART = {
  氵: 'acqua', 艹: 'erba', 亻: 'persona', 扌: 'mano', 辶: 'cammino', 宀: 'tetto', 忄: 'cuore', 隹: 'uccello', 冖: 'copertura', 亠: 'coperchio', 阝: 'collina',
  刂: 'coltello', 广: 'riparo', 灬: 'fuoco', 厂: 'scogliera', 夂: 'passo', 儿: 'gambe', 冂: 'recinto', 彳: 'passo', 厶: 'privato', 攴: 'colpire', 攵: 'colpire',
  冫: 'ghiaccio', 彐: 'muso', 罒: 'rete', 尸: 'corpo', 戈: 'alabarda', 囗: 'recinto', 卩: 'sigillo', 礻: 'altare', 殳: 'lancia', 犭: 'cane', '⺍': 'piccolo',
  勹: 'avvolgere', 疒: 'malattia', 匕: 'cucchiaio', 彡: 'capelli', 艮: 'fermo', 衤: 'abito', 廾: 'due mani', 幺: 'filo', 豕: 'maiale', 几: 'tavolino', 氺: 'acqua',
  飠: 'cibo', 聿: 'pennello', 匚: 'scatola', 虍: 'tigre', 凵: 'contenitore', 歹: 'morte', 韋: 'cuoio', 耂: 'vecchio', 毋: 'madre', 爫: 'artigli', 弋: 'freccia',
  釆: 'separare', 彑: 'muso', 纟: 'filo', 糹: 'filo', 訁: 'parola', 釒: 'metallo', 𧾷: 'piede', '⺌': 'piccolo', 罓: 'rete', 乚: 'gancio', 乙: 'gancio', 从: 'due persone', 戋: 'piccolo', 圣: 'santo',
};

// parti dei kanji: file a parte (KanjiVG), caricato la prima volta
let partsP = null, PARTS = null;
const loadParts = () => partsP || (partsP = fetch('data/kanji-parts.json').then(r => r.json()).then(j => (PARTS = j)).catch(() => { partsP = null; return null; }));

// token di una frase: [superficie, lettura, significato?]
export function tokensOf(f) {
  if (Array.isArray(f.t) && f.t.length && f.t.map(x => x[0]).join('') === String(f.ja).replace(/\s+/g, '')) return f.t.map(x => [String(x[0]), String(x[1] || ''), x[2] ? String(x[2]) : '']);
  if (Array.isArray(f.wj) && f.wj.length && f.wj.join('') === f.ja) return f.wj.map((s, i) => [s, (f.w || [])[i] || '', '']);
  // senza segmentazione: corse di kanji (con l'eventuale coda in hiragana) come una parola
  const out = []; const re = /([㐀-鿿々]+[ぁ-ゖ]*)|([^㐀-鿿々]+)/gu; let m;
  while ((m = re.exec(f.ja))) out.push([m[0], '', '']);
  return out;
}
// HTML della frase con le parole con kanji toccabili
// gli spazi della frase (hiragana/katakana divisi a parole) restano
export function tokensHTML(f) {
  const ja = [...String(f.ja)]; let j = 0;
  return tokensOf(f).map((t, i) => {
    let sp = ''; while (j < ja.length && /\s/.test(ja[j])) { sp += ' '; j++; }
    j += [...t[0]].length;
    return sp + (hasHan(t[0]) ? `<button class="kw" data-kw="${i}" lang="ja">${esc(t[0])}</button>` : `<span>${esc(t[0])}</span>`);
  }).join('') + (j < ja.length ? esc(ja.slice(j).join('')) : '');
}
export function wireTokens(root, f, onOpen) {
  const tk = tokensOf(f);
  $$('[data-kw]', root).forEach(b => (b.onclick = e => { e.stopPropagation(); const t = tk[+b.dataset.kw]; if (onOpen) onOpen(); openCard({ s: t[0], r: t[1], it: t[2] }); }));
}

function wordInfo(tok) {
  let w = WMAP.get(tok.s);
  // 音楽を, 日本に…: la parola senza la coda in kana
  for (let s = tok.s; !w && /[ぁ-ゖ]$/.test(s) && s.length > 1;) { s = s.slice(0, -1); w = WMAP.get(s) || (GL[s] ? { it: GL[s] } : null); }
  const r = tok.r || (w && w.yomi) || (tok.s.length === 1 && KMAP.get(tok.s) ? KMAP.get(tok.s).yomi : '');
  const it = tok.it || GLR[tok.s + '|' + toHira(r)] || GL[tok.s] || (w && w.it) || '';
  return { s: tok.s, r, it, ro: r ? romaji(r) : '' };
}

// ---- overlay ----
let ov = null, stack = [];
export function closeCard() { if (ov) { ov.remove(); ov = null; stack = []; document.removeEventListener('keydown', onKey); } }
const onKey = e => { if (e.key === 'Escape') closeCard(); };
export function openCard(tok) {
  injectCss();
  closeCard(); stopSpeech();
  ov = document.createElement('div'); ov.className = 'kc-ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
  ov.innerHTML = '<div class="kc-box"></div>';
  ov.onclick = e => { if (e.target === ov) closeCard(); };
  document.body.appendChild(ov); document.addEventListener('keydown', onKey);
  const kj = [...tok.s].filter(c => hasHan(c));
  stack = [];
  // una parola di un solo kanji (本, 猫…): la scheda del kanji con in testa la parola
  if (kj.length === 1 && [...tok.s].length <= 2) push({ k: kj[0], word: wordInfo(tok) });
  else push({ word: wordInfo(tok) });
  loadParts().then(() => ov && draw());
}
function push(p) { stack.push(p); draw(); }
function draw() {
  if (!ov) return;
  const p = stack[stack.length - 1], box = $('.kc-box', ov);
  const nav = `<div class="kc-top">${stack.length > 1 ? `<button class="icon-btn plain" id="kc-back" aria-label="back">${IC.back}</button>` : '<span></span>'}<button class="icon-btn plain" id="kc-x" aria-label="close">${IC.close}</button></div>`;
  box.innerHTML = nav + (p.k ? kanjiHTML(p) : wordHTML(p.word));
  $('#kc-x', ov).onclick = closeCard;
  const bk = $('#kc-back', ov); if (bk) bk.onclick = () => { stack.pop(); draw(); };
  $$('[data-sp]', ov).forEach(b => (b.onclick = () => speak(b.dataset.sp)));
  $$('[data-k]', ov).forEach(b => (b.onclick = () => push({ k: b.dataset.k })));
  const pk = $('#kc-pick', ov); if (pk) pk.onclick = () => {
    const c = pk.dataset.c, cur = S.sel.kanji.list.slice(), i = cur.indexOf(c);
    if (i >= 0) cur.splice(i, 1); else cur.push(c);
    setKanjiSel(cur); pk.setAttribute('aria-checked', i < 0); if (i < 0) loadExtraStrokes([c]);
  };
  if (p.k) strokes(p.k);
  box.scrollTop = 0;
}
const chip = k => { const x = KMAP.get(k); return `<button class="kc-chip" data-k="${esc(k)}"><span class="g" lang="ja">${esc(k)}</span><span class="m">${esc(x ? short(x.it) : '')}</span></button>`; };
function wordHTML(w) {
  const ks = [...new Set([...w.s].filter(c => hasHan(c) && KMAP.has(c)))];
  return `<div class="kc-word"><div class="kc-big" lang="ja">${esc(w.s)}</div>
    ${w.r && w.r !== w.s ? `<div class="kc-yomi" lang="ja">${esc(w.r)}</div>` : ''}${w.ro ? `<div class="kc-ro">${esc(w.ro)}</div>` : ''}
    ${w.it ? `<div class="kc-it">${esc(w.it)}</div>` : ''}
    <button class="btn kc-say" data-sp="${esc(w.r || w.s)}">${IC.sound}</button></div>
    ${ks.length ? `<div class="kc-chips">${ks.map(chip).join('')}</div>` : ''}`;
}
function kanjiHTML(p) {
  const k = KMAP.get(p.k), w = p.word;
  const parts = PARTS && PARTS[p.k] ? [...PARTS[p.k]] : [];
  const n = hasTpl(p.k) ? tpl(p.k).d.length : 0;
  const on = k ? k.on : [], kun = k ? k.kun : [];
  const rd = (lbl, arr, kata) => (arr.length ? `<div class="kc-rd"><span class="l">${lbl}</span>${arr.map(r => { const h = r.replace(/[.-]/g, ''); return `<button class="kc-r" data-sp="${esc(h)}" lang="ja">${esc(kata ? toKata(r) : r)}</button>`; }).join('')}</div>` : '');
  const sel = S.sel.kanji.list.includes(p.k);
  return `${w ? `<div class="kc-ctx"><span lang="ja">${esc(w.s)}</span>${w.r ? ` <span lang="ja" class="y">${esc(w.r)}</span>` : ''}${w.it ? ` · ${esc(w.it)}` : ''}</div>` : ''}
    <div class="kc-kanji"><div class="kc-svg" id="kc-svg" lang="ja">${esc(p.k)}</div>
      <div class="kc-info">${k ? `<div class="kc-it">${esc(k.it)}</div>` : ''}
        ${rd('on', on, true)}${rd('kun', kun, false)}
        <div class="kc-row"><button class="btn kc-say" data-sp="${esc(k ? k.yomi : p.k)}">${IC.sound}</button>${n ? `<span class="kc-n">${n} 画</span>` : ''}
        ${k ? `<button class="pick kpk" id="kc-pick" data-c="${esc(p.k)}" role="checkbox" aria-checked="${sel}" aria-label="${esc(p.k)}"><span></span></button>` : ''}</div></div></div>
    ${parts.length ? `<div class="kc-parts" lang="ja">${parts.map(c => (KMAP.has(c) ? chip(c) : `<span class="kc-chip off"><span class="g">${esc(c)}</span><span class="m">${esc(PART[c] || '')}</span></span>`)).join('<span class="plus">+</span>')}</div>` : ''}`;
}
// tratti KanjiVG animati in ordine; tocca per rivederli
function strokes(ch) {
  const el = $('#kc-svg', ov); if (!el) return;
  if (!hasTpl(ch)) { loadExtraStrokes([ch]).then(ok => { if (ok && hasTpl(ch) && ov && stack[stack.length - 1].k === ch) draw(); }); return; }
  const d = tpl(ch).d, T = 0.35;
  el.innerHTML = `<svg viewBox="0 0 109 109" aria-label="${esc(ch)}"><g class="gh">${d.map(x => `<path d="${x}"/>`).join('')}</g><g class="an">${d.map((x, i) => `<path d="${x}" pathLength="1" style="animation-delay:${(i * T).toFixed(2)}s"/>`).join('')}</g></svg>`;
  el.onclick = () => { const g = $('.an', el); const c = g.cloneNode(true); g.replaceWith(c); };
}

let cssDone = false;
function injectCss() {
  if (cssDone) return; cssDone = true;
  const s = document.createElement('style');
  s.textContent = `
.kw{font:inherit;color:inherit;background:none;border:0;padding:0 1px;margin:0;cursor:pointer;border-bottom:2px dotted var(--accent);border-radius:2px;line-height:inherit}
.kw:active,.kw:hover{background:var(--accent-soft)}
.kc-ov{position:fixed;inset:0;z-index:60;background:rgba(0,0,0,.35);display:flex;align-items:flex-end;justify-content:center;animation:kcf .15s}
@keyframes kcf{from{opacity:0}}
.kc-box{background:var(--bg,#fff);color:var(--ink,inherit);width:100%;max-width:560px;max-height:88vh;overflow:auto;border-radius:22px 22px 0 0;padding:8px 18px max(18px,env(safe-area-inset-bottom));box-shadow:0 -8px 30px rgba(0,0,0,.2);animation:kcu .2s ease-out}
@keyframes kcu{from{transform:translateY(40px)}}
@media (min-width:700px){.kc-ov{align-items:center}.kc-box{border-radius:22px;max-width:620px;padding:10px 26px 24px}}
.kc-top{display:flex;justify-content:space-between;align-items:center;min-height:44px}
.kc-word{display:flex;flex-direction:column;align-items:center;gap:4px;text-align:center;padding-bottom:6px}
.kc-big{font-family:var(--f-kana);font-size:clamp(3rem,14vw,4.6rem);line-height:1.1;color:var(--accent);font-weight:600}
.kc-yomi{font-family:var(--f-kana);font-size:1.4rem}
.kc-ro{color:var(--muted);font-size:1.05rem}
.kc-it{font-size:1.2rem;font-weight:650;overflow-wrap:anywhere}
.kc-say{min-width:64px;min-height:48px;margin-top:6px}
.kc-chips,.kc-parts{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;align-items:center;margin-top:14px}
.kc-chip{display:flex;flex-direction:column;align-items:center;gap:2px;min-width:78px;padding:10px 8px;border-radius:16px;border:1px solid var(--line);background:var(--surface);color:inherit;font:inherit;cursor:pointer}
.kc-chip .g{font-family:var(--f-kana);font-size:2.1rem;line-height:1.1}
.kc-chip .m{font-size:.82rem;color:var(--muted);max-width:96px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kc-chip.off{cursor:default;border-style:dashed}
.kc-parts .plus{color:var(--muted);font-size:1.2rem}
.kc-ctx{text-align:center;font-size:1.05rem;margin-bottom:8px;color:var(--muted)}.kc-ctx span:first-child{font-family:var(--f-kana);font-size:1.3rem;color:var(--ink,inherit)}
.kc-kanji{display:flex;gap:18px;align-items:center}
.kc-svg{flex:0 0 auto;width:clamp(130px,38vw,190px);aspect-ratio:1;border:1px solid var(--line);border-radius:18px;background:var(--surface);display:grid;place-items:center;font-family:var(--f-kana);font-size:5rem;color:var(--accent);cursor:pointer;
  background-image:linear-gradient(var(--line),var(--line)),linear-gradient(var(--line),var(--line));background-size:1px 100%,100% 1px;background-position:center;background-repeat:no-repeat}
.kc-svg svg{width:92%;height:92%;fill:none;stroke-linecap:round;stroke-linejoin:round}
.kc-svg .gh path{stroke:var(--line);stroke-width:4}
.kc-svg .an path{stroke:var(--accent);stroke-width:4;stroke-dasharray:1;stroke-dashoffset:1;animation:kcs .32s linear forwards}
@keyframes kcs{to{stroke-dashoffset:0}}
.kc-info{flex:1;min-width:0;display:flex;flex-direction:column;gap:8px}
.kc-rd{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.kc-rd .l{font-size:.78rem;color:var(--muted);min-width:30px;text-transform:uppercase;letter-spacing:.04em}
.kc-r{font:inherit;font-family:var(--f-kana);font-size:1.15rem;padding:4px 10px;border-radius:10px;border:1px solid var(--line);background:var(--surface);color:inherit;cursor:pointer}
.kc-row{display:flex;align-items:center;gap:12px}.kc-row .kc-say{margin:0}
.kc-n{color:var(--muted);font-family:var(--f-kana)}
.kc-row .kpk{margin-left:auto}
@media (max-width:420px){.kc-kanji{flex-direction:column;align-items:stretch}.kc-svg{align-self:center;width:min(58vw,220px)}}
`;
  document.head.appendChild(s);
}
if (typeof window !== 'undefined') window.JCA_KC = { openCard, closeCard, tokensOf };

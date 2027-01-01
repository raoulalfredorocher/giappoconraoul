// Dati: righe dell'alfabeto (hiragana e katakana), romaji, parole, kanji.
import WH from './words-hira.js';
import WK from './words-kata.js';
import KL from '../data/kanji-list.txt';
import SJ from '../data/strokes-kanji.json';

// Righe in hiragana: le righe katakana si ricavano spostando il codice Unicode (+0x60).
const HROWS = [
  { id: 'a', it: 'Vocali', cells: 'あいうえお' },
  { id: 'ka', cells: 'かきくけこ' },
  { id: 'sa', cells: 'さしすせそ' },
  { id: 'ta', cells: 'たちつてと' },
  { id: 'na', cells: 'なにぬねの' },
  { id: 'ha', cells: 'はひふへほ' },
  { id: 'ma', cells: 'まみむめも' },
  { id: 'ya', cells: 'や・ゆ・よ' },
  { id: 'ra', cells: 'らりるれろ' },
  { id: 'wa', cells: 'わを・・ん' },
  { id: 'ga', cells: 'がぎぐげご', d: 1 },
  { id: 'za', cells: 'ざじずぜぞ', d: 1 },
  { id: 'da', cells: 'だぢづでど', d: 1 },
  { id: 'ba', cells: 'ばびぶべぼ', d: 1 },
  { id: 'pa', cells: 'ぱぴぷぺぽ', d: 1 },
  { id: 'yoon', cells: 'きゃ きゅ きょ しゃ しゅ しょ ちゃ ちゅ ちょ にゃ にゅ にょ ひゃ ひゅ ひょ みゃ みゅ みょ りゃ りゅ りょ ぎゃ ぎゅ ぎょ じゃ じゅ じょ びゃ びゅ びょ ぴゃ ぴゅ ぴょ', y: 1 },
];
export const toKata = s => s.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
export const toHira = s => s.normalize('NFKC').replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));

function rowsFor(script) {
  const conv = script === 'kata' ? toKata : x => x;
  return HROWS.map(r => {
    const items = r.y ? r.cells.split(' ').map(conv) : [...r.cells].map(c => (c === '・' ? '' : conv(c)));
    if (r.extra) items.push(...[...r.extra].map(conv));
    return { id: r.id, d: !!r.d, y: !!r.y, items, chars: items.filter(Boolean) };
  });
}
export const ROWS = { hira: rowsFor('hira'), kata: rowsFor('kata') };

// romaji di un kana singolo (hiragana)
export const RO = { あ:'a',い:'i',う:'u',え:'e',お:'o',か:'ka',き:'ki',く:'ku',け:'ke',こ:'ko',さ:'sa',し:'shi',す:'su',せ:'se',そ:'so',
た:'ta',ち:'chi',つ:'tsu',て:'te',と:'to',な:'na',に:'ni',ぬ:'nu',ね:'ne',の:'no',は:'ha',ひ:'hi',ふ:'fu',へ:'he',ほ:'ho',
ま:'ma',み:'mi',む:'mu',め:'me',も:'mo',や:'ya',ゆ:'yu',よ:'yo',ら:'ra',り:'ri',る:'ru',れ:'re',ろ:'ro',わ:'wa',を:'wo',ん:'n',
が:'ga',ぎ:'gi',ぐ:'gu',げ:'ge',ご:'go',ざ:'za',じ:'ji',ず:'zu',ぜ:'ze',ぞ:'zo',だ:'da',ぢ:'ji',づ:'zu',で:'de',ど:'do',
ば:'ba',び:'bi',ぶ:'bu',べ:'be',ぼ:'bo',ぱ:'pa',ぴ:'pi',ぷ:'pu',ぺ:'pe',ぽ:'po',ゔ:'vu' };
const SMALL_Y = { ゃ: 'a', ゅ: 'u', ょ: 'o' }, SMALL_V = { ぁ: 'a', ぃ: 'i', ぅ: 'u', ぇ: 'e', ぉ: 'o' };
const MACRON = { a: 'ā', i: 'ī', u: 'ū', e: 'ē', o: 'ō' };

// romaji (Hepburn) di una parola in hiragana o katakana; ー allunga la vocale (ō, ī...)
export function romaji(word) {
  const a = [...toHira(word.replace(/ー/g, '\u0000'))];
  let out = '';
  for (let i = 0; i < a.length; i++) {
    const c = a[i], n = a[i + 1];
    if (c === '\u0000') { const v = out.slice(-1); if (MACRON[v]) out = out.slice(0, -1) + MACRON[v]; continue; }
    if (c === 'っ') { const nx = romaji(a.slice(i + 1).join('').replace(/\u0000/g, 'ー')); out += nx.startsWith('ch') ? 't' : (nx[0] || ''); continue; }
    if (n && SMALL_Y[n] && RO[c]) { const b = RO[c]; out += /^(shi|chi|ji)$/.test(b) ? b.slice(0, -1) + SMALL_Y[n] : b.slice(0, -1) + 'y' + SMALL_Y[n]; i++; continue; }
    if (n && SMALL_V[n] && RO[c]) { const b = RO[c], v = SMALL_V[n];
      const stem = b === 'fu' ? 'f' : b === 'te' ? 't' : b === 'de' ? 'd' : b === 'u' ? 'w' : b === 'vu' ? 'v' : /^(shi|chi|ji)$/.test(b) ? b.slice(0, -1) : b.slice(0, -1);
      out += stem + v; i++; continue; }
    if (SMALL_V[c]) { out += SMALL_V[c]; continue; }
    if (c === 'ん' && n && /^[aiueoy]/.test(RO[n] || '')) { out += "n'"; continue; }
    out += RO[c] || c;
  }
  return out;
}

// Normalizza il romaji scritto: accetta varianti (si/shi, tu/tsu, ō/oo/o...)
const RO_ALT = [[/shi/g,'si'],[/chi/g,'ti'],[/tsu/g,'tu'],[/fu/g,'hu'],[/ji/g,'zi'],[/sh(?=[aueo])/g,'sy'],[/ch(?=[aueo])/g,'ty'],[/j(?=[aueo])/g,'zy'],[/jy/g,'zy'],[/wo/g,'o'],[/dzu/g,'zu'],[/du/g,'zu'],[/di/g,'zi'],[/n'/g,'n'],[/m(?=[pbm])/g,'n']];
export function roNorm(r) {
  r = String(r || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[\s\-'’.,·・]/g, '');
  for (const [a, b] of RO_ALT) r = r.replace(a, b);
  return r.replace(/(.)\1+/g, '$1').replace(/ou/g, 'o').replace(/ei/g, 'e').replace(/(.)\1+/g, '$1');
}

// Parole
function parseWords(raw, script) {
  return raw.split('\n').filter(Boolean).map(l => { const [k, it, ro] = l.split('|'); return { k, it, ro: ro || romaji(k), chars: [...k], script }; });
}
export const WORDS = { hira: parseWords(WH, 'hira'), kata: parseWords(WK, 'kata') };

// Kanji per categoria: righe "# Nome|名前", poi simbolo|lettura (per la voce)|significato.
// Entrano solo i kanji con il modello dei tratti (servono per scrivere e correggere).
export const KCATS = [];
for (const l of KL.split('\n')) {
  if (!l.trim()) continue;
  if (l[0] === '#') { const [it, ja] = l.slice(1).trim().split('|'); KCATS.push({ id: 'c' + KCATS.length, it, ja, items: [] }); continue; }
  const [k, yomi, it] = l.split('|');
  if (!SJ[k]) continue;
  if (!KCATS.length) KCATS.push({ id: 'c0', it: 'Kanji', ja: '漢字', items: [] });
  KCATS[KCATS.length - 1].items.push({ k, yomi, it, ro: romaji(yomi) });
}
export const KANJI = KCATS.flatMap(c => c.items);

// Alfabeto Kanji: tutti i 2136 kanji jōyō (KANJIDIC2), letture on/kun e significato in italiano.
// I tratti dei kanji fuori da "Kanji principali" stanno in data/kanji-strokes.json (caricato quando serve).
const BASE = new Map(KANJI.map(k => [k.k, k]));
const fold = x => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
// + 806 kanji jinmeiyō (nomi propri e forme antiche, ext: true)
// Dizionario kanji e parole: file JSON a parte (non nel bundle), caricati subito dopo il primo disegno (loadKanjiData).
export let KALL = [], KMAP = new Map(), WALL = [], WMAP = new Map();
let kdP = null, kdReady = false;
const kdSubs = [];
export const kanjiReady = () => kdReady;
// f viene chiamata quando il dizionario è pronto (subito, se lo è già)
export function onKanjiData(f) { if (kdReady) f(); else kdSubs.push(f); }
function buildKanji(KD, KX, WJ) {
  KALL = [...KD, ...KX.map(r => [...r, 1])].map(([k, yomi, it, on, kun, ext]) => {
    const b = BASE.get(k);
    const o = b || { k, yomi, it, ro: romaji(yomi) };
    o.on = on ? on.split(' ') : []; o.kun = kun ? kun.split(' ') : []; o.base = !!b; o.ext = !!ext;
    o.rk = [...new Set([o.yomi, ...o.on, ...o.kun].filter(Boolean).map(r => roNorm(romaji(r))))];
    o.ik = fold(o.it).split(/[;,()]/).map(x => x.trim()).filter(Boolean);
    return o;
  });
  KMAP = new Map(KALL.map(k => [k.k, k]));
  // Parole e composti comuni (JMdict): scrittura, lettura in kana, significato in italiano
  WALL = WJ.map(([k, yomi, it], i) => ({ k, yomi, it, ro: romaji(yomi), word: true, n: i, rk: roNorm(romaji(yomi)), kana: toHira(yomi),
    ik: fold(it).split(/[;,()]/).map(x => x.trim()).filter(Boolean) }));
  WMAP = new Map(WALL.map(w => [w.k, w]));
}
const getJ = f => fetch(f + '?v=__DV__').then(r => { if (!r.ok) throw new Error(f + ' ' + r.status); return r.json(); });
export function loadKanjiData() {
  return kdP || (kdP = Promise.all(['app/data/kanji-dict.json', 'app/data/kanji-extra.json', 'app/data/words-kanji.json'].map(getJ))
    .then(([KD, KX, WJ]) => { buildKanji(KD, KX, WJ); kdReady = true; for (const f of kdSubs.splice(0)) try { f(); } catch (e) {} return true; })
    .catch(e => { kdP = null; throw e; }));
}
// un elemento scelto: kanji o parola
export const itemOf = c => KMAP.get(c) || WMAP.get(c);
const prep = q => { q = String(q || '').trim(); const kana = /[ぁ-ヿ]/.test(q); return { q, kana, r: roNorm(kana ? romaji(q) : q), f: fold(q).replace(/\s+/g, ' ') }; };
const itScore = (ik, f) => { let s = 9; for (const m of ik) { if (m === f) return 0; if (f.length >= 2 && (m.startsWith(f) || m.split(' ').some(w => w.startsWith(f)))) s = Math.min(s, 2); } return s; };
// cerca in romaji (on/kun, anche senza accenti o con varianti si/shi...), in italiano, in kana o col kanji stesso
export function kanjiSearch(q0) {
  const { q, kana, r, f } = prep(q0); if (!q) return [];
  const chars = [...q].filter(c => KMAP.has(c));
  if (chars.length) return [...new Set(chars)].map(c => KMAP.get(c));
  const out = [];
  for (const k of KALL) {
    let s = 9;
    if (r && k.rk.includes(r)) s = 0;
    s = Math.min(s, itScore(k.ik, f));
    if (s > 1 && r.length >= 2 && !kana && k.rk.some(x => x.startsWith(r))) s = Math.min(s, 3);
    if (s < 9) out.push([s + (k.base ? 0 : k.ext ? 0.7 : 0.5), k]);
  }
  return out.sort((a, b) => a[0] - b[0]).slice(0, 80).map(x => x[1]);
}
// parole: romaji o kana della lettura (anche solo l'inizio), italiano, oppure scrittura che contiene il testo cercato
export function wordSearch(q0) {
  const { q, kana, r, f } = prep(q0); if (!q) return [];
  const out = [];
  const hasK = /[\u3400-\u9fff]/.test(q), qh = toHira(q.replace(/\s+/g, ''));
  for (const w of WALL) {
    let s = 9;
    if (hasK || kana) { if (w.k === q || w.kana === qh) s = 0; else if (w.k.includes(q)) s = 1; else if (kana && w.kana.startsWith(qh)) s = 2; }
    else {
      if (r && w.rk === r) s = 0;
      s = Math.min(s, itScore(w.ik, f));
      if (s > 2 && r.length >= 3 && w.rk.startsWith(r)) s = 3;
    }
    if (s < 9) out.push([s + w.n / 1e5, w]);
  }
  return out.sort((a, b) => a[0] - b[0]).slice(0, 60).map(x => x[1]);
}

// A quale riga appartiene un kana (per filtrare le parole in base alle righe scelte)
const ROW_OF = {};
for (const sc of ['hira', 'kata']) for (const r of ROWS[sc]) if (!r.y) for (const c of r.chars) ROW_OF[c] = r.id;
const SMALL_ROW = { っ: 'ta', ッ: 'ta', ゃ: 'yoon', ゅ: 'yoon', ょ: 'yoon', ャ: 'yoon', ュ: 'yoon', ョ: 'yoon', ァ: 'a', ィ: 'a', ゥ: 'a', ェ: 'a', ォ: 'a', ぁ: 'a', ぃ: 'a', ぅ: 'a', ぇ: 'a', ぉ: 'a' };
export function rowOf(c) { return c === 'ー' ? null : (SMALL_ROW[c] || ROW_OF[c] || null); }

// kana che si pronunciano uguali: nell'audio valgono entrambi
const SAME = [['じ', 'ぢ'], ['ず', 'づ'], ['お', 'を']];
export function homophones(s) {
  const alts = new Set([s]);
  for (const [a, b] of SAME) for (const [x, y] of [[a, b], [b, a], [toKata(a), toKata(b)], [toKata(b), toKata(a)]]) for (const v of [...alts]) if (v.includes(x)) alts.add(v.split(x).join(y));
  return [...alts];
}

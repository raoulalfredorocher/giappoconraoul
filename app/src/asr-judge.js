// Decide se la risposta detta è giusta, partendo dalle probabilità del modello (asr-core.js).
// 1) trascrizione libera confrontata come prima (match); 2) punteggio mirato della risposta attesa:
//    - sillabe singole: deve battere (con tolleranza) tutte le altre sillabe;
//    - con alternative sbagliate note (dialoghi, altre parole): deve battere quelle;
//    - altrimenti: deve essere quasi probabile quanto la trascrizione migliore.
import { ctcScore, charIds, encode, greedy } from './asr-core.js';
import { toHira, toKata } from './data.js';

const KANA = [...'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんがぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ']
  .concat('きゃ きゅ きょ しゃ しゅ しょ ちゃ ちゅ ちょ にゃ にゅ にょ ひゃ ひゅ ひょ みゃ みゅ みょ りゃ りゅ りょ ぎゃ ぎゅ ぎょ じゃ じゅ じょ びゃ びゅ びょ ぴゃ ぴゅ ぴょ'.split(' '));
const SAME = { を: 'お', お: 'を', ぢ: 'じ', じ: 'ぢ', づ: 'ず', ず: 'づ' };
export const norm = s => toHira(String(s || '').normalize('NFKC')).replace(/[\s、。，．,.!?！？・「」『』"“”'’〜~…]/g, '');
const isKana = s => /^[ぁ-ゖー]+$/.test(s);
function variants(r) {
  const h = norm(r), out = new Set([h]);
  if (h === 'ん') out.add('うん');
  if ([...h].length > 2) { out.add(h.replace(/は/g, 'わ')); out.add(h.replace(/へ/g, 'え')); out.add(h.replace(/を/g, 'お')); }
  return [...out].filter(Boolean);
}
export function scorer(P, vocab) {
  const memo = new Map();
  return s => {
    if (memo.has(s)) return memo.get(s);
    let b = -Infinity;
    for (const x of [s, toKata(s)]) for (const ids of [charIds(x, vocab), encode(x, vocab)]) if (ids.length) b = Math.max(b, ctcScore(P, ids));
    memo.set(s, b); return b;
  };
}
// targets: [{ reads: [kana...], form? }]  distractors: [testo...]
// ritorna { ok, text, pick (indice del target), why }
export function judge(P, tokens, vocab, { match = () => false, targets = [], distractors = [] } = {}) {
  const g = greedy(P, tokens), text = g.text;
  if (text && match([text])) return { ok: true, text, pick: -1, why: 'testo' };
  if (!targets.length) return { ok: false, text, why: 'nessun target' };
  const sc = scorer(P, vocab), len = s => Math.max(1, [...s].length);
  const T = targets.map(t => {
    let best = -Infinity, read = '';
    for (const r of t.reads || []) for (const v of variants(r)) { const x = sc(v); if (x > best) { best = x; read = v; } }
    return { best, read };
  });
  let bi = 0; T.forEach((t, i) => { if (t.best > T[bi].best) bi = i; });
  const ts = T[bi].best, read = T[bi].read, gap = (g.best - ts) / len(read);
  if (!isFinite(ts)) return { ok: false, text, why: 'target vuoto' };
  const reads = new Set(targets.flatMap(t => (t.reads || []).flatMap(variants)));
  const short = [...reads].every(r => /^[ぁ-ゖ][ゃゅょ]?$/.test(r) || r === 'うん');
  let D = distractors.map(norm).filter(d => d && !reads.has(d));
  if (short) D = D.concat(KANA.filter(k => !reads.has(k) && !reads.has(SAME[k] || '')));
  let ok, why;
  if (D.length) {
    let ds = -Infinity, dw = ''; for (const d of D) { const x = sc(d); if (x > ds) { ds = x; dw = d; } }
    ok = ts >= ds - (short ? 2.0 : 0.5) && gap <= (short ? 8 : 3);
    why = `${read} ${ts.toFixed(1)} vs ${dw} ${ds.toFixed(1)} · gap ${gap.toFixed(2)}`;
  } else {
    ok = gap <= 2.0;
    why = `${read} gap ${gap.toFixed(2)}`;
  }
  if (ok) { const f = targets[bi].form || targets[bi].reads[0]; match([f]); }
  return { ok, text, pick: bi, why };
}

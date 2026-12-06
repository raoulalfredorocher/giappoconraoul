// Verifica app/data/lettura.json: token = frase, alfabeti giusti, kanji presenti nell'app, letture coerenti.
// Uso: node test/lettura-frasi.js
const fs = require('fs'), path = require('path');
const R = p => JSON.parse(fs.readFileSync(path.join(__dirname, '..', p), 'utf8'));
const L = R('app/data/lettura.json');
const KS = new Set();
for (const ln of fs.readFileSync(path.join(__dirname, '../app/data/kanji-list.txt'), 'utf8').split('\n')) if (ln && !ln.startsWith('#')) KS.add(ln.split('|')[0]);
const DICT = new Set([...R('app/data/kanji-dict.json'), ...R('app/data/kanji-extra.json')].map(x => x[0]));
const WK = new Map(R('app/data/words-kanji.json').map(x => [x[0], x[1]]));
const hira = s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
let ok = 0, bad = 0; const fail = m => { bad++; console.log('✗', m); };
const ids = new Set(), main = new Set(), extra = new Set();
for (const f of L) {
  if (ids.has(f.id)) fail(`${f.id} id doppio`); ids.add(f.id);
  for (const k of ['id', 's', 'lv', 'ja', 'kana', 'ro', 'it', 't']) if (f[k] == null || f[k] === '') fail(`${f.id} manca ${k}`);
  if (f.t.map(t => t[0]).join('') !== f.ja.replace(/ /g, '')) fail(`${f.id} token ≠ frase`);
  if (f.kana !== f.t.map(t => hira(t[1])).join('')) fail(`${f.id} kana`);
  const body = f.ja.replace(/[ 、。]/g, '');
  if (f.s === 'hira' && !/^[ぁ-ゖ]+$/.test(body)) fail(`${f.id} non solo hiragana`);
  if (f.s === 'kata' && (!/^[ァ-ヺーぁ-ゖ？]+$/.test(body) || !/[ァ-ヺ]/.test(body))) fail(`${f.id} non katakana`);
  if (!/[。？]$/.test(f.ja)) fail(`${f.id} non è una frase (manca 。)`);
  if (f.s !== 'mix' && !/(です|ます|ましょう|ました|ください|します|か)。$|。$/.test(f.ja)) fail(`${f.id} frase?`);
  if (f.s === 'mix' && !/\p{Script=Han}/u.test(f.ja)) fail(`${f.id} senza kanji`);
  for (const t of f.t) {
    const han = [...t[0]].filter(c => /\p{Script=Han}/u.test(c));
    if (han.length && (!t[2] || !/^[ぁ-ゖ]+$/.test(t[1]))) fail(`${f.id} ${t[0]} senza lettura/significato`);
    if (!han.length && t[2]) fail(`${f.id} ${t[0]} significato su token senza kanji`);
    for (const c of han) { if (!DICT.has(c)) fail(`${f.id} ${c} non nell'app`); (KS.has(c) ? main : extra).add(c); }
    // okurigana: la parte in kana della superficie deve stare alla fine della lettura
    const tail = t[0].replace(/^.*\p{Script=Han}/u, '');
    if (han.length && tail && !t[1].endsWith(tail)) fail(`${f.id} ${t[0]} lettura ${t[1]}`);
    if (WK.has(t[0]) && !WK.get(t[0]).split(/[,、;・ ]/).includes(t[1]) && WK.get(t[0]) !== t[1]) console.log(`  nota: ${t[0]} ${t[1]} (dizionario: ${WK.get(t[0])})`);
  }
  ok++;
}
const by = s => L.filter(f => f.s === s).map(f => f.lv);
for (const s of ['hira', 'kata', 'mix']) { const v = by(s); if (v.length < 40) fail(`${s}: solo ${v.length}`); if (L.some(f => f.s === s && !(f.ex >= 1 && f.ext && f.exj))) fail(`${s}: esercizio mancante`); }
console.log(`${ok} frasi, kanji: ${main.size} tra i principali, ${extra.size} dall'alfabeto (${[...extra].join('')})`);
console.log(bad ? `${bad} errori` : 'tutto ok'); process.exit(bad ? 1 : 0);

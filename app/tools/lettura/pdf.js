// Genera pdf/lettura-hiragana.pdf, lettura-katakana.pdf, lettura-miste.pdf da app/data/lettura.json.
// Uso: node app/tools/lettura/pdf.js [cartella font]  La cartella (default /tmp/kfont) contiene f.css di Google Fonts
// (Klee One + Inter) con i woff2 scaricati accanto e gli url riscritti in locale.
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '../../..');
const L = JSON.parse(fs.readFileSync(path.join(ROOT, 'app/data/lettura.json'), 'utf8'));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SETS = [
  { s: 'hira', file: 'lettura-hiragana.pdf', title: 'Lettura · Hiragana', jp: 'ひらがな' },
  { s: 'kata', file: 'lettura-katakana.pdf', title: 'Lettura · Katakana', jp: 'カタカナ' },
  { s: 'mix', file: 'lettura-miste.pdf', title: 'Lettura · Frasi miste', jp: '漢字かなまじり' },
];
const LV = { 1: 'Livello 1 · facile', 2: 'Livello 2 · medio', 3: 'Livello 3 · più lungo' };
function html(set) {
  const items = L.filter(f => f.s === set.s);
  const vocab = new Map();
  for (const f of items) for (const t of f.t) if (t[2] && !vocab.has(t[0])) vocab.set(t[0], t);
  let body = '', n = 0;
  for (const lv of [1, 2, 3]) {
    const xs = items.filter(f => f.lv === lv); if (!xs.length) continue;
    body += `<h2>${LV[lv]}</h2><table class="${set.s === 'mix' ? '' : 'hk'}"><thead><tr><th class="n"></th><th>Giapponese</th><th>${set.s === 'mix' ? 'Lettura · Romaji' : 'Romaji'}</th><th>Italiano</th></tr></thead><tbody>`;
    for (const f of xs) {
      n++;
      body += `<tr><td class="n">${n}</td><td class="ja" lang="ja">${esc(f.ja)}</td>
        <td class="ro">${set.s === 'mix' ? `<div lang="ja" class="kana">${esc(f.t.map(t => (/\p{Script=Han}/u.test(t[0]) ? t[1] : t[0])).join(''))}</div>` : ''}${esc(f.ro)}</td><td class="itx">${esc(f.it)}</td></tr>`;
    }
    body += '</tbody></table>';
  }
  if (vocab.size) {
    body += `<h2 class="pb">Parole con kanji</h2><div class="voc">` + [...vocab.values()].map(t =>
      `<div><span lang="ja" class="vk">${esc(t[0])}</span> <span lang="ja" class="vr">${esc(t[1])}</span> <span class="vm">${esc(t[2])}</span></div>`).join('') + '</div>';
  }
  return `<!doctype html><html lang="it"><head><meta charset="utf-8">
<link rel="stylesheet" href="f.css">
<style>
@page{size:A4;margin:16mm 16mm 18mm}
body{font-family:Inter,sans-serif;color:#2b2622;margin:0;font-size:10.5pt}
[lang=ja]{font-family:'Klee One',sans-serif}
header{display:flex;align-items:baseline;justify-content:space-between;border-bottom:2px solid #c0392b;padding-bottom:6px;margin-bottom:4px}
h1{font-size:20pt;margin:0;font-weight:600} header .jp{font-family:'Klee One';font-size:16pt;color:#c0392b}
.how{color:#7a716a;font-size:9pt;margin:6px 0 4px}
h2{font-size:11.5pt;color:#c0392b;margin:16px 0 6px;font-weight:600;break-after:avoid}
.pb{break-before:page}
.n{width:18px;color:#a39a92;font-size:8.5pt;text-align:right;padding-right:6px}
table{width:100%;border-collapse:collapse;table-layout:fixed}
thead{display:table-header-group} th{text-align:left;font-size:8.5pt;color:#7a716a;font-weight:600;border-bottom:1.5px solid #d9cfc5;padding:4px 8px}
th:nth-child(2){width:47%} th:nth-child(3){width:27%} th:nth-child(4){width:26%} th.n{width:22px}
td{vertical-align:middle;padding:7px 8px;border-bottom:1px solid #eee7df} tr{break-inside:avoid}
td+td{border-left:1px solid #eee7df}
.ja{font-size:15pt;font-weight:600;line-height:1.35} .hk .ja{word-break:keep-all}
.ro{font-size:9.5pt;font-style:italic;color:#4a433d} .kana{font-style:normal;font-size:10pt;color:#4a433d;margin-bottom:2px}
.itx{font-size:9.5pt}
.voc{columns:2;column-gap:24px} .voc div{break-inside:avoid;padding:3px 0;border-bottom:1px solid #f1ebe4}
.vk{font-size:15pt;font-weight:600} .vr{color:#7a716a;font-size:10.5pt} .vm{font-size:9.5pt}
</style></head><body>
<header><h1>${esc(set.title)}</h1><span class="jp">${esc(set.jp)}</span></header>
<div class="how">Copri le colonne a destra, leggi ad alta voce la frase giapponese, poi scopri romaji e italiano per controllare.</div>
${body}</body></html>`;
}
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  for (const set of SETS) {
    const FD = process.argv[2] || '/tmp/kfont'; fs.writeFileSync(path.join(FD, 'page.html'), html(set));
    await p.goto('file://' + path.join(FD, 'page.html'), { waitUntil: 'networkidle' });
    const ok = await p.evaluate(async () => { const tx = document.body.innerText;
      await Promise.all([document.fonts.load('600 20px "Klee One"', tx), document.fonts.load('400 20px "Klee One"', tx)]); await document.fonts.ready;
      return [...document.fonts].filter(f => f.family.includes('Klee') && f.status === 'loaded').length; });
    console.log('faces Klee caricate:', ok);
    if (!ok) throw new Error('font Klee One non caricato');
    await p.pdf({ path: path.join(ROOT, 'pdf', set.file), format: 'A4', printBackground: true,
      displayHeaderFooter: true, headerTemplate: '<span></span>',
      footerTemplate: '<div style="font-size:8px;color:#999;width:100%;text-align:center;font-family:sans-serif"><span class="pageNumber"></span> / <span class="totalPages"></span></div>' });
    console.log(set.file, fs.statSync(path.join(ROOT, 'pdf', set.file)).size);
  }
  await b.close();
})();

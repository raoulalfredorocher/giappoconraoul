// Genera pdf/lettura-hiragana.pdf, lettura-katakana.pdf, lettura-miste.pdf da app/data/lettura.json,
// nello stile del quaderno di esempio di Raoul: legenda colori, esercizi a tema, tabella
// Giapponese | Romaji | Traduzione con spazio sopra le frasi per scrivere a mano.
// Uso: node app/tools/lettura/pdf.js [cartella font]  La cartella (default /tmp/kfont) contiene f.css di Google Fonts
// (Klee One + Inter + Source Serif 4) con i woff2 scaricati accanto e gli url riscritti in locale.
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '../../..');
const L = JSON.parse(fs.readFileSync(path.join(ROOT, 'app/data/lettura.json'), 'utf8'));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SETS = [
  { s: 'hira', file: 'lettura-hiragana.pdf', kicker: 'Quaderno di lettura — solo hiragana', col: 'Hiragana' },
  { s: 'kata', file: 'lettura-katakana.pdf', kicker: 'Quaderno di lettura — solo katakana', col: 'Katakana' },
  { s: 'mix', file: 'lettura-miste.pdf', kicker: 'Quaderno di lettura — misto (kanji, hiragana, katakana)', col: 'Giapponese' },
];
// vocale finale di un kana (per riconoscere gli allungamenti)
const V = {}; for (const [v, cs] of Object.entries({ a: 'あかさたなはまやらわがざだばぱゃぁアカサタナハマヤラワガザダバパャァ', i: 'いきしちにひみりぎじぢびぴぃイキシチニヒミリギジヂビピィ',
  u: 'うくすつぬふむゆるぐずづぶぷゅぅウクスツヌフムユルグズヅブプュゥヴ', e: 'えけせてねへめれげぜでべぺぇエケセテネヘメレゲゼデベペェ', o: 'おこそとのほもよろをごぞどぼぽょぉオコソトノホモヨロヲゴゾドボポョォ' })) for (const c of cs) V[c] = v;
const SMALL = /[ゃゅょャュョァィゥェォ]/;
const LONG = { a: 'あ', i: 'い', u: 'う', e: 'い', o: 'うお' };
function color(tok, first) {
  const [s] = tok;
  if (!first && (s === 'は' || s === 'ハ')) return `<span class="pa">${s}</span>`;
  const cs = [...s]; let out = '', prev = '';
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i], n = cs[i + 1];
    if (n && SMALL.test(n) && V[c]) { out += `<span class="yo">${c}${n}</span>`; prev = V[n]; i++; continue; }
    if (c === 'ー' || (prev && (LONG[prev] || '').includes(c) && /[ぁ-ゖ]/.test(c))) { out += `<span class="lo">${c}</span>`; continue; }
    out += esc(c); prev = V[c] || '';
  }
  return out;
}
const LEGEND = {
  hira: `<b class="pa">は</b> <b>(VERDE)</b> = particella: si legge <b>wa</b> (non ha). Quando は è nero fa parte della parola e si legge ha.<br>
<b class="lo">う / い / あ / お</b> <b>(BLU)</b> = allungamento: la vocale prima dura il doppio (es. おう si legge ō, えい si legge ē).<br>
<b class="yo">きゃ / しゅ / ちょ…</b> <b>(ROSSO)</b> = suono contratto (yōon): consonante e piccola ゃ ゅ ょ si leggono in <b>un solo battito</b>.`,
  kata: `<b class="lo">ー</b> <b>(BLU)</b> = allungamento: la vocale prima dura il doppio (コーヒー = kōhī).<br>
<b class="yo">シャ / ジュ / チョ / ティ / ファ…</b> <b>(ROSSO)</b> = suono contratto: la lettera piccola si fonde con quella prima in <b>un solo battito</b>.<br>
<b class="pa">は</b> <b>(VERDE)</b> = particella: si legge <b>wa</b>. Particelle e verbi restano in hiragana, come nel giapponese vero.`,
  mix: `<b class="pa">は</b> <b>(VERDE)</b> = particella: si legge <b>wa</b> (non ha).<br>
<b class="lo">う / い / あ / お / ー</b> <b>(BLU)</b> = allungamento della vocale prima.<br>
<b class="yo">きゃ / しゅ / ちょ…</b> <b>(ROSSO)</b> = suono contratto (yōon) in un solo battito. Nella colonna Romaji c'è anche la lettura in kana; in fondo il glossario dei kanji.`,
};
function html(set) {
  const items = L.filter(f => f.s === set.s);
  const exs = []; for (const f of items) { let e = exs.find(x => x.n === f.ex); if (!e) exs.push(e = { n: f.ex, t: f.ext, j: f.exj, xs: [] }); e.xs.push(f); }
  let body = '';
  for (const e of exs) {
    body += `<h2>Esercizio ${e.n}: ${esc(e.t)} <span lang="ja">(${esc(e.j)})</span></h2>
<table><thead><tr><th>${set.col}</th><th>Romaji</th><th>Traduzione</th></tr></thead><tbody>`;
    for (const f of e.xs) {
      let ja = '', first = true;
      for (const t of f.t) { ja += (f.s !== 'mix' && f.ja.includes(' ') && t.sp ? ' ' : '') + color(t, first); first = false; }
      // spazi tra le parole come nella frase originale
      let k = 0, rich = '';
      const parts = f.t.map((t, i) => color(t, i === 0));
      let pos = 0; for (let i = 0; i < f.t.length; i++) { const s = f.t[i][0]; while (f.ja[pos] === ' ') { rich += ' '; pos++; } rich += parts[i]; pos += s.length; }
      const kana = f.s === 'mix' ? `<div lang="ja" class="kana">${esc(f.t.map(t => (/\p{Script=Han}/u.test(t[0]) ? t[1] : t[0])).join(''))}</div>` : '';
      body += `<tr><td class="ja" lang="ja">${rich}</td><td class="ro">${kana}${esc(f.ro)}</td><td class="it">${esc(f.it)}</td></tr>`;
    }
    body += '</tbody></table>';
  }
  if (set.s === 'mix') {
    const vocab = new Map(); for (const f of items) for (const t of f.t) if (t[2] && !vocab.has(t[0])) vocab.set(t[0], t);
    body += `<h2 class="pb">Glossario dei kanji</h2><div class="voc">` + [...vocab.values()].map(t =>
      `<div><span lang="ja" class="vk">${esc(t[0])}</span> <span lang="ja" class="vr">${esc(t[1])}</span> <span class="vm">${esc(t[2])}</span></div>`).join('') + '</div>';
  }
  return `<!doctype html><html lang="it"><head><meta charset="utf-8"><link rel="stylesheet" href="f.css">
<style>
@page{size:A4;margin:14mm 14mm 16mm}
body{font-family:'Source Serif 4',Georgia,serif;color:#1f1f1f;margin:0;font-size:10pt}
[lang=ja]{font-family:'Klee One',sans-serif}
.kick{font-family:Inter,sans-serif;letter-spacing:.18em;text-transform:uppercase;font-size:8pt;color:#555;font-weight:600}
h1{font-size:19pt;margin:4px 0 2px;font-weight:700}
.sub{color:#555;font-size:9.5pt;padding-bottom:8px;border-bottom:1px solid #333;margin-bottom:10px}
.leg{background:#f4f6f8;border:1px solid #dde3e8;border-radius:4px;padding:8px 12px;font-size:9pt;line-height:1.6;margin-bottom:6px}
.leg b[lang],.leg .pa,.leg .lo,.leg .yo{font-family:'Klee One',sans-serif}
.pa{color:#1e9e3e;font-weight:700} .lo{color:#1f5fd6;font-weight:700} .yo{color:#d62828;font-weight:700}
h2{font-size:12.5pt;margin:18px 0 6px;padding-left:8px;border-left:4px solid #1f2a36;break-after:avoid}
h2 span{font-weight:600}
.pb{break-before:page}
table{width:100%;border-collapse:collapse;table-layout:fixed}
thead{display:table-header-group}
th{background:#1f2a36;color:#fff;text-align:left;font-family:Inter,sans-serif;font-size:8.5pt;font-weight:600;padding:6px 8px}
th:nth-child(1){width:45%} th:nth-child(2){width:27%} th:nth-child(3){width:28%}
td{vertical-align:bottom;border-bottom:1px solid #d5d9dd;padding:6px 8px 8px} tr{break-inside:avoid}
td.ja{font-size:17pt;font-weight:600;line-height:2.5;padding-top:16px;word-break:keep-all;overflow-wrap:anywhere}
td.ro{font-style:italic;color:#555;font-size:9.5pt;line-height:1.4} .kana{font-style:normal;font-size:9.5pt;margin-bottom:2px}
td.it{font-size:9.5pt;line-height:1.4}
.voc{columns:2;column-gap:24px} .voc div{break-inside:avoid;padding:3px 0;border-bottom:1px solid #eee}
.vk{font-size:14pt;font-weight:600} .vr{color:#666} .vm{font-size:9pt}
</style></head><body>
<div class="kick">${esc(set.kicker)}</div>
<h1>${exs.length} esercizi di lettura graduati con guida cromatica</h1>
<div class="sub">${items.length} frasi, dalla più semplice alla più lunga: leggi la colonna di sinistra, scrivi sopra a mano la lettura, poi controlla romaji e traduzione.</div>
<div class="leg"><b>Legenda dei colori nel testo giapponese:</b><br>${LEGEND[set.s]}</div>
${body}</body></html>`;
}
(async () => {
  const FD = process.argv[2] || '/tmp/kfont';
  const b = await chromium.launch(); const p = await b.newPage();
  for (const set of SETS) {
    fs.writeFileSync(path.join(FD, 'page.html'), html(set));
    await p.goto('file://' + path.join(FD, 'page.html'), { waitUntil: 'networkidle' });
    const ok = await p.evaluate(async () => { const tx = document.body.innerText;
      await Promise.all(['400', '600', '700'].map(w => document.fonts.load(`${w} 20px "Klee One"`, tx))); await document.fonts.ready;
      return [...document.fonts].filter(f => f.family.includes('Klee') && f.status === 'loaded').length; });
    if (!ok) throw new Error('font Klee One non caricato');
    await p.pdf({ path: path.join(ROOT, 'pdf', set.file), format: 'A4', printBackground: true, displayHeaderFooter: true, headerTemplate: '<span></span>',
      footerTemplate: `<div style="font-size:8px;color:#777;width:100%;padding:0 14mm;display:flex;justify-content:space-between;font-family:Georgia,serif"><span>${esc(set.kicker)}</span><span>Pagina <span class="pageNumber"></span> di <span class="totalPages"></span></span></div>` });
    console.log(set.file, fs.statSync(path.join(ROOT, 'pdf', set.file)).size);
  }
  await b.close();
})();

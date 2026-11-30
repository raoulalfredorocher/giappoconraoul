// Correzione affiancata: per ogni carattere con tratti da sistemare, due riquadri accanto al foglio
// (modello scritto a mano con i tratti da correggere evidenziati + carattere digitale). Il foglio resta pulito.
import { tpl } from './recog.js';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// cells: elenco di cellFb (anche più fogli); mostra al massimo 3 caratteri
export function fixHTML(cells, lang = 'it') {
  const L = lang === 'ja' ? ['てがき', 'デジタル'] : ['Scritto', 'Digitale'];
  const out = [];
  for (const f of cells || []) {
    if (!f || !f.hl || !f.hl.length || out.length >= 3) continue;
    const t = tpl(f.ch); if (!t) continue;
    const paths = t.d.map((d, i) => `<path d="${esc(d)}"${f.hl.includes(i) ? ' class="hl"' : ''}/>`).join('');
    out.push(`<div class="fix"><figure><svg viewBox="0 0 109 109" aria-hidden="true">${paths}</svg><figcaption>${L[0]}</figcaption></figure>`
      + `<figure><div class="fixd" lang="ja">${esc(f.ch)}</div><figcaption>${L[1]}</figcaption></figure></div>`);
  }
  return out.length ? `<div class="fixes">${out.join('')}</div>` : '';
}

// Riconoscimento indipendente da dimensione e posizione: ogni kana (hiragana e katakana) e ogni kanji
// scritto grande, piccolo (25-40% del foglio) e spostato in un angolo deve risultare giusto; alcune lettere
// sbagliate devono restare sbagliate. Contiene anche la て piccola di Raoul (iPad, 28/11).
// Uso: node test/kana-scale.js   (non serve il server)
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const root = path.join(__dirname, '..');
const entry = path.join(os.tmpdir(), 'jca-scale-entry.js'), out = path.join(os.tmpdir(), 'jca-scale.js');
fs.writeFileSync(entry, `import { check } from '${root}/app/src/recog.js'; import { KANJI } from '${root}/app/src/data.js';
import SH from '${root}/app/data/strokes-hira.json'; import SK from '${root}/app/data/strokes-kata.json'; import SJ from '${root}/app/data/strokes-kanji.json';
window.T = { check, KANJI, SH, SK, SJ };`);
execSync(`${process.env.ESBUILD || 'npx --yes esbuild@0.24.2'} ${entry} --bundle --format=iife --loader:.txt=text --outfile=${out} --log-level=error`, { cwd: root, stdio: 'inherit' });

// て di Raoul ricostruita dallo screenshot (casella 109, un tratto: orizzontale corto, giù a sinistra, curva stretta, coda a destra)
const TE_RAOUL2 = [[[31, 39], [45, 39], [60, 39], [72.5, 39], [71, 40], [57, 44], [42.5, 50], [35, 57.5], [32.5, 64], [35, 70], [44, 73], [57.5, 71], [68, 69.5], [79, 68]]];
const TE_RAOUL = [[[32, 40], [45, 39.6], [58, 39.3], [70, 39.4], [71.5, 40.2], [66, 42.5], [56, 46.5], [46, 51], [39, 55], [35, 58.5], [33, 62.5], [33.5, 66], [36, 69], [40, 71], [47, 72], [57, 71.6], [67, 70.6], [75, 69.6], [79.5, 69.2]]];

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setContent('<html><body></body></html>');
  await page.addScriptTag({ path: out });
  const res = await page.evaluate(({ TE_RAOUL, TE_RAOUL2, only }) => {
    const { check, KANJI, SH, SK, SJ } = window.T;
    const single = o => Object.keys(o).filter(c => [...c].length === 1);
    const sets = { hira: [SH, single(SH)], kata: [SK, single(SK)], kanji: [SJ, KANJI.map(k => k.k).filter(k => SJ[k])] };
    const sample = d => { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d);
      const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.appendChild(p); document.body.appendChild(s);
      const L = p.getTotalLength(), n = Math.max(6, Math.ceil(L / 4)), pts = []; for (let i = 0; i <= n; i++) { const q = p.getPointAtLength(L * i / n); pts.push([q.x, q.y]); } s.remove(); return pts; };
    // scala f attorno al centro, poi sposta di (dx,dy); tremolio proporzionale alla scala (mano piccola = tremolio piccolo ma non zero)
    const VAR = [['grande', 0.92, 0, 0], ['piccola 40%', 0.4, 0, 0], ['piccola 25%', 0.25, 0, 0], ['30% in alto a sx', 0.3, -30, -30], ['30% in basso a dx', 0.3, 28, 30], ['35% a sx', 0.35, -28, 5]];
    const out = { fail: [], n: 0, raoul: {}, wrong: [], pairs: 0 };
    const BASE = 'かきくけこさしすせそたちつてとはひふへほカキクケコサシスセソタチツテトハヒフヘホ', DK = 'がぎぐげござじずぜぞだぢづでどばびぶべぼガギグゲゴザジズゼゾダヂヅデドバビブベボ', SM = 'っゃゅょぁぃぅぇぉゎッャュョァィゥェォヮ', BG = 'つやゆよあいうえおわツヤユヨアイウエオワ';
    const fam = c => { let i = DK.indexOf(c); if (i >= 0) return BASE[i]; i = SM.indexOf(c); if (i >= 0) return BG[i]; return c; };
    const eqvT = (a, b) => fam(a) === fam(b) || 'ぱぴぷぺぽパピプペポ'.indexOf(a) >= 0 || 'ぱぴぷぺぽパピプペポ'.indexOf(b) >= 0 || /[へヘ]/.test(a) && /[へヘ]/.test(b) || /[りリ]/.test(a) && /[りリ]/.test(b);
    for (const [name, [SD, list]] of Object.entries(sets)) {
      if (only && only !== name) continue;
      const cands = list;
      for (const ch of list) {
        const raw = SD[ch].map(sample);
        for (const [vn, f, dx, dy] of VAR) {
          let seed = ch.charCodeAt(0) * 7 + Math.round(f * 100); const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280 - 0.5; };
          const j = Math.max(1.2, 2.5 * f);
          const U = raw.map(s => s.map(([x, y]) => [54.5 + (x - 54.5) * f + dx + rnd() * j, 54.5 + (y - 54.5) * f + dy + rnd() * j]));
          const r = check(U, ch, { level: 'easy', candidates: cands, lang: 'it' }); out.n++;
          if (!r.ok) out.fail.push(`${name} ${ch} ${vn}: ${r.msg}`);
        }
      }
    }
    // la て di Raoul, a varie dimensioni e posizioni, con entrambi i livelli
    const hc = single(SH);
    for (const [vn, f, dx, dy] of [['come l\'ha scritta', 1, 0, 0], ['ancora più piccola', 0.5, 0, 0], ['ingrandita', 1.8, -10, -5], ['in un angolo', 0.6, -25, -25]])
      for (const level of ['easy', 'normal']) for (const [tn, TE] of [['A', TE_RAOUL], ['B', TE_RAOUL2]]) {
        const U = TE.map(s => s.map(([x, y]) => [54.5 + (x - 54.5) * f + dx, 54.5 + (y - 54.5) * f + dy]));
        const r = check(U, 'て', { level, candidates: hc, lang: 'it' });
        out.raoul[tn + ' ' + vn + ' / ' + level] = r.ok ? 'ok' : r.msg;
      }
    // lettere sbagliate devono restare sbagliate (anche piccole)
    const WRONG = [['ひ', 'て'], ['ち', 'さ'], ['め', 'ぬ'], ['ね', 'れ'], ['わ', 'れ'], ['は', 'ほ'], ['る', 'ろ'], ['い', 'こ'], ['シ', 'ツ'], ['ソ', 'ン'], ['ク', 'ケ'], ['ア', 'マ'], ['く', 'し'], ['つ', 'し'], ['あ', 'お']];
    for (const [drawn, target] of WRONG) {
      const SD = SH[drawn] ? SH : SK, cands = single(SD);
      for (const f of [0.92, 0.3]) {
        const U = SD[drawn].map(sample).map(s => s.map(([x, y]) => [54.5 + (x - 54.5) * f + 10 * (1 - f), 54.5 + (y - 54.5) * f]));
        const r = check(U, target, { level: 'easy', candidates: cands, lang: 'it' });
        if (r.ok) out.wrong.push(`${drawn} scritta (${f}) accettata come ${target}`);
      }
    }
    // ogni kana scritto (grande e piccolo) non deve passare per un altro kana con lo stesso numero di tratti
    for (const SD of [SH, SK]) { const cs = single(SD); for (const drawn of cs) { const raw = SD[drawn].map(sample);
      for (const f of [0.9, 0.3]) { const U = raw.map(s => s.map(([x, y]) => [54.5 + (x - 54.5) * f, 54.5 + (y - 54.5) * f]));
        for (const target of cs) { if (target === drawn || 'ケヶ'.includes(target) && 'ケヶ'.includes(drawn) || SD[target].length !== SD[drawn].length || eqvT(drawn, target)) continue;
          const r = check(U, target, { level: 'easy', candidates: cs, lang: 'it' }); out.pairs++; if (r.ok) out.wrong.push(`${drawn} (${f}) accettata come ${target}`); } } } }
    return out;
  }, { TE_RAOUL, TE_RAOUL2, only: process.argv[2] || null });
  console.log(`varianti provate: ${res.n}`);
  console.log(res.fail.length ? `${res.fail.length} NON riconosciute:\n  ` + res.fail.join('\n  ') : 'tutte riconosciute (grandi, piccole, spostate)');
  console.log('て di Raoul:'); for (const [k, v] of Object.entries(res.raoul)) console.log(`  ${v === 'ok' ? '✓' : '✗'} ${k}${v === 'ok' ? '' : ': ' + v}`);
  console.log(`coppie sbagliate provate: ${res.pairs}`);
  console.log(res.wrong.length ? `SBAGLIATE accettate:\n  ` + res.wrong.join('\n  ') : 'lettere sbagliate tutte respinte');
  console.log(errors.length ? 'errori JS: ' + errors.join(' | ') : 'nessun errore JavaScript');
  await browser.close();
  const bad = res.fail.length || res.wrong.length || errors.length || Object.values(res.raoul).some(v => v !== 'ok');
  process.exit(bad ? 1 : 0);
})();

// Mazzo: copertura equa, niente ripetizioni subito, sbagliati che tornano presto, sequenze diverse tra sessioni.
// Uso: node test/deck.mjs
import { draw, again, emptyDeck, leitnerWeight } from '../app/src/deck.js';
let fails = 0, passes = 0;
const ok = (c, m) => { if (c) { passes++; console.log('  ✓', m); } else { fails++; console.log('  ✗', m); } };
const HIRA = [...'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん'];
const count = seq => seq.reduce((m, k) => (m[k] = (m[k] || 0) + 1, m), {});

// 1) 120 estrazioni senza errori su 46 kana: ogni giro completo, conteggi bilanciati
{
  const d = emptyDeck(), seq = [];
  for (let i = 0; i < 120; i++) seq.push(draw(d, HIRA));
  const c = count(seq), v = Object.values(c);
  ok(HIRA.every(k => seq.slice(0, 46).includes(k)), 'le prime 46 estrazioni coprono tutti i 46 kana');
  ok(HIRA.every(k => seq.slice(46, 92).includes(k)), 'anche il secondo giro li copre tutti');
  ok(Math.max(...v) - Math.min(...v) <= 1, `distribuzione bilanciata (min ${Math.min(...v)}, max ${Math.max(...v)})`);
  ok(seq.every((k, i) => i === 0 || k !== seq[i - 1]), 'mai lo stesso due volte di fila');
}
// 2) caso di Raoul: 40 interazioni su 20 sillabe, nessuna mancante e nessuna 4 volte
{
  const P = HIRA.slice(0, 20); let worst = 0, missing = 0;
  for (let s = 0; s < 500; s++) { const d = emptyDeck(), seq = []; for (let i = 0; i < 40; i++) seq.push(draw(d, P)); const c = count(seq); missing += P.filter(k => !c[k]).length; worst = Math.max(worst, ...Object.values(c)); }
  ok(missing === 0, `500 sessioni × 40 estrazioni su 20 sillabe: sillabe mai uscite = ${missing}`);
  ok(worst <= 2, `massimo uscite per sillaba = ${worst} (prima arrivava a 4)`);
}
// 3) sequenze diverse tra sessioni (giorni diversi)
{
  const seqs = new Set();
  for (let s = 0; s < 50; s++) { const d = emptyDeck(), seq = []; for (let i = 0; i < 10; i++) seq.push(draw(d, HIRA.slice(0, 10))); seqs.add(seq.join('')); }
  ok(seqs.size >= 49, `50 sessioni: ${seqs.size} sequenze diverse`);
  const firsts = new Set(); for (let s = 0; s < 200; s++) firsts.add(draw(emptyDeck(), HIRA.slice(0, 10)));
  ok(firsts.size === 10, `il primo simbolo varia (${firsts.size}/10 diversi in 200 sessioni)`);
}
// 4) sbagliato: torna dopo 2-4 estrazioni, senza togliere il posto agli altri
{
  const P = HIRA.slice(0, 10); let back = [], cover = true;
  for (let s = 0; s < 300; s++) {
    const d = emptyDeck(), seq = [draw(d, P)]; again(d, seq[0]);
    for (let i = 0; i < 12; i++) seq.push(draw(d, P));
    const j = seq.indexOf(seq[0], 1); back.push(j);
    if (!P.every(k => seq.slice(0, 11).includes(k))) cover = false;
  }
  ok(back.every(j => j >= 2 && j <= 4), `lo sbagliato torna dopo ${Math.min(...back)}-${Math.max(...back)} estrazioni`);
  ok(cover, 'con un errore, in 11 estrazioni escono comunque tutti i 10');
}
// 4b) sbagliando SEMPRE: i nuovi continuano ad arrivare (uno sbagliato ogni due al massimo)
{
  const P = HIRA.slice(0, 10); let worst = 0;
  for (let s = 0; s < 300; s++) { const d = emptyDeck(), seq = []; for (let i = 0; i < 20; i++) { const k = draw(d, P); seq.push(k); again(d, k); } worst = Math.max(worst, P.filter(k => !seq.includes(k)).length); }
  ok(worst === 0, `tutto sbagliato, 20 estrazioni su 10: mancanti al massimo ${worst}`);
}
// 5) persistenza: il giro continua dopo il salvataggio (JSON) e la selezione può cambiare
{
  const P = HIRA.slice(0, 10); let d = emptyDeck(); const seq = [];
  for (let i = 0; i < 6; i++) seq.push(draw(d, P));
  d = JSON.parse(JSON.stringify(d));
  for (let i = 0; i < 4; i++) seq.push(draw(d, P));
  ok(new Set(seq).size === 10, 'dopo il riavvio il giro riprende: 10 su 10 senza ripetere');
  const P2 = HIRA.slice(0, 15), more = []; for (let i = 0; i < 5; i++) more.push(draw(d, P2));
  ok(HIRA.slice(10, 15).every(k => more.includes(k)), 'righe aggiunte: i nuovi escono subito nel giro corrente');
  const P3 = HIRA.slice(0, 3), few = []; for (let i = 0; i < 6; i++) few.push(draw(d, P3));
  ok(few.every(k => P3.includes(k)), 'righe tolte: escono solo quelli scelti');
}
// 6) pesi Leitner: nuovi e sbagliati prima dei sicuri
{
  const now = Date.now(), DAY = 864e5;
  const st = { new: null, bad: { n: 5, ok: 1, box: 0, last: now - 1e3 }, sure: { n: 8, ok: 8, box: 5, last: now - 3600e3 }, due: { n: 6, ok: 6, box: 3, last: now - 5 * DAY } };
  const w = Object.fromEntries(Object.entries(st).map(([k, s]) => [k, leitnerWeight(s, now)]));
  ok(w.bad > w.new && w.new > w.sure && w.due > w.sure, `pesi: sbagliato ${w.bad}, nuovo ${w.new}, da ripassare ${w.due}, sicuro ${w.sure}`);
  let early = 0; for (let s = 0; s < 400; s++) { const d = emptyDeck(); if (draw(d, Object.keys(st), k => w[k]) !== 'sure') early++; }
  ok(early / 400 > 0.9, `il sicuro esce per primo solo ${400 - early}/400 volte`);
}
console.log(`\n${passes} ok, ${fails} falliti`); process.exit(fails ? 1 : 0);

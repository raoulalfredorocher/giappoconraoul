// Estrazione "a mazzo": in ogni giro ogni elemento della selezione esce UNA volta prima che qualcuno si ripeta.
// Dentro il giro l'ordine è casuale (crypto) ma pesato: prima i nuovi, gli sbagliati e quelli da ripassare (Leitner).
// Un elemento sbagliato torna presto (dopo 2-4 estrazioni) come extra, senza togliere posto agli altri.
// Stato del mazzo: { d: [chiavi già uscite nel giro], a: [[chiave, estrazione]], n: estrazioni, last, t }.
// Funzioni pure: il salvataggio (account) lo fa store.js.

export function rnd() {
  try { const u = new Uint32Array(1); crypto.getRandomValues(u); return (u[0] + 0.5) / 4294967296; } catch (e) { return Math.random(); }
}
export function emptyDeck() { return { d: [], a: [], n: 0, last: null, t: 0 }; }

// keys: chiavi della selezione attuale; weightOf(k) > 0; restituisce la chiave estratta e aggiorna deck
export function draw(deck, keys, weightOf = () => 1, R = rnd) {
  if (!keys.length) return null;
  const inPool = new Set(keys);
  deck.n = (deck.n || 0) + 1;
  deck.d = (deck.d || []).filter(k => inPool.has(k));
  deck.a = (deck.a || []).filter(([k]) => inPool.has(k));
  let k = null;
  // 1) uno sbagliato da rivedere (mai lo stesso di prima)
  //    al massimo uno ogni due estrazioni, così anche sbagliando sempre arrivano quelli nuovi
  const ai = deck.fromA ? -1 : deck.a.findIndex(([x, at]) => at <= deck.n && x !== deck.last);
  deck.fromA = ai >= 0;
  if (ai >= 0) { k = deck.a[ai][0]; deck.a.splice(ai, 1); }
  else {
    const done = new Set(deck.d);
    let rem = keys.filter(x => !done.has(x));
    if (!rem.length) { deck.d = []; rem = keys.slice(); } // giro finito: si rimescola tutto
    if (rem.length > 1) rem = rem.filter(x => x !== deck.last);
    // estrazione pesata senza reinserimento (= rimescolata pesata)
    const ws = rem.map(x => Math.max(0.05, weightOf(x)));
    let t = ws.reduce((s, w) => s + w, 0) * R();
    k = rem[rem.length - 1];
    for (let i = 0; i < rem.length; i++) { t -= ws[i]; if (t <= 0) { k = rem[i]; break; } }
    deck.d.push(k);
  }
  deck.last = k; deck.t = Date.now();
  return k;
}
// sbagliato: torna dopo 2-4 estrazioni (una sola volta in coda)
export function again(deck, key, R = rnd) {
  deck.a = (deck.a || []).filter(([k]) => k !== key);
  deck.a.push([key, (deck.n || 0) + 2 + Math.floor(R() * 3)]);
  deck.t = Date.now();
}

// peso Leitner: box 0..5, intervalli 0/1/2/4/8/16 giorni
const DAY = 86400e3, IV = [0, 1, 2, 4, 8, 16];
export function leitnerWeight(s, now = Date.now()) {
  if (!s || !s.n) return 4;                       // mai visto
  const box = s.box || 0;
  let w = box <= 1 ? 5 : box === 2 ? 3 : 1.5;      // poco sicuro = prima
  if (s.ok / s.n < 0.7) w += 2;                    // sbaglia spesso
  const due = (s.last || 0) + IV[Math.min(5, box)] * DAY;
  if (now >= due) w += 2; else if (box >= 3) w *= 0.5; // da ripassare oggi / ancora fresco
  return w;
}

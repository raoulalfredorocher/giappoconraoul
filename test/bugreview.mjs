// Bug review 2027-01-01: un test per difetto. Falliscono sul codice attuale, passano con i fix proposti.
// Uso: node test/bugreview.mjs   (nessuna rete, nessun browser: esbuild da npx in cache, DOM e Firestore finti)
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'app/src');
let fails = 0, passes = 0;
const ok = (c, m) => { if (c) { passes++; console.log('  ✓', m); } else { fails++; console.log('  ✗', m); } };

// ---- ambiente finto del browser (niente rete, orologio fisso) ----
const STUB = `
const noop = () => {}; const el = { style: {}, dataset: {}, setAttribute: noop, appendChild: noop, classList: { add: noop, toggle: noop } };
const mem = new Map();
globalThis.window = globalThis; globalThis.innerWidth = 1000; globalThis.addEventListener = noop;
globalThis.localStorage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
globalThis.document = { addEventListener: noop, createElement: () => el, createElementNS: () => el, head: el, body: el, getElementById: () => null,
  querySelector: () => null, querySelectorAll: () => [], documentElement: { dataset: {}, style: {} }, visibilityState: 'visible' };
globalThis.matchMedia = () => ({ matches: false });
Date.now = () => 1767225600000; // 2026-01-01T00:00:00Z
`;
const dir = mkdtempSync(path.join(tmpdir(), 'jca-bugreview-'));
writeFileSync(path.join(dir, 'stub.js'), STUB);
function bundle(name, code) {
  const entry = path.join(dir, name + '.entry.js'), out = path.join(dir, name + '.mjs');
  writeFileSync(entry, code);
  execFileSync('npx', ['--yes', 'esbuild@0.24.2', entry, '--bundle', '--format=esm', '--platform=node', '--loader:.txt=text',
    '--inject:' + path.join(dir, 'stub.js'), '--outfile=' + out, '--log-level=error'], { stdio: 'inherit' });
  return import(pathToFileURL(out).href);
}
const L = await bundle('lib', `export { meaningOk } from ${JSON.stringify(path.join(SRC, 'exercise.js'))}; export { loadKanjiData } from ${JSON.stringify(path.join(SRC, 'data.js'))};`);
// il dizionario kanji/parole è un file a parte: fetch finta che legge i file del repo
globalThis.fetch = async u => ({ ok: true, json: async () => JSON.parse(readFileSync(path.join(ROOT, String(u).split('?')[0]), 'utf8')) });
await L.loadKanjiData();
const ST = await bundle('store', `export * from ${JSON.stringify(path.join(SRC, 'store.js'))};`);

// ---- BUG-01: significati fatti solo di articoli/preposizioni ----
console.log('\nBUG-01 meaningOk: parole che coincidono con un articolo');
ok(L.meaningOk('uno', 'uno'), '一 "uno": la risposta esatta "uno" è accettata');
ok(L.meaningOk('uno', 'uno (cosa)'), '一つ "uno (cosa)": "uno" è accettato');
ok(L.meaningOk('di là', 'di là'), 'あちら "di là": la risposta esatta è accettata');
ok(!L.meaningOk('due', 'uno'), '"due" resta sbagliato per "uno"');
ok(L.meaningOk('il cane', 'cane') && L.meaningOk("l'acqua", 'acqua'), 'gli articoli davanti alla risposta restano ignorati');

// ---- BUG-02: tolleranza ai refusi che accetta un'altra parola ----
console.log('\nBUG-02 meaningOk: un refuso non può essere un\'altra parola vera');
ok(!L.meaningOk('sale', 'giorno; sole'), '日: "sale" (significato di 塩) non vale come "sole"');
ok(!L.meaningOk('oro', 'grano, orzo'), '麦: "oro" (significato di 金) non vale come "orzo"');
ok(!L.meaningOk('stazione', 'paese, nazione'), '国: "stazione" (significato di 駅) non vale come "nazione"');
ok(!L.meaningOk('pezzo', 'metà, mezzo'), '半: "pezzo" (significato di 個) non vale come "mezzo"');
ok(!L.meaningOk('inverno', 'dentro, interno'), '内: "inverno" (significato di 冬) non vale come "interno"');
ok(L.meaningOk('gato', 'gatto') && L.meaningOk('acua', 'acqua'), 'i refusi veri restano accettati (gato, acua)');
ok(L.meaningOk('sole', 'giorno; sole'), 'la risposta giusta resta giusta');

// ---- BUG-03: "Azzera le statistiche" annullato dalla sincronizzazione con un altro dispositivo ----
console.log('\nBUG-03 store: l\'azzeramento fatto su un altro dispositivo vince sulle statistiche vecchie');
{
  // questo dispositivo (B) ha statistiche e un mazzo vecchi
  for (let i = 0; i < 5; i++) ST.record('hira:c:あ|letters', true);
  ST.deal('hira.train.letters', [{ key: 'hira:c:あ' }], x => x.key);
  const before = JSON.parse(JSON.stringify(ST.S));
  // l'altro dispositivo (A) ha azzerato dopo: account = stato azzerato
  const remote = JSON.parse(JSON.stringify(before));
  remote.stats = {}; remote.decks = {}; remote.resetAt = before.updatedAt + 1000; remote.updatedAt = before.updatedAt + 1000;
  let written = null;
  const DB = { get: async () => ({ json: JSON.stringify(remote) }), set: async d => { written = JSON.parse(d.json); } };
  await ST.connect(DB);
  await new Promise(r => setTimeout(r, 0));
  ok(!ST.S.stats['hira:c:あ|letters'], 'dopo la sincronizzazione le statistiche azzerate restano azzerate');
  ok(!written || !written.stats['hira:c:あ|letters'], 'il dispositivo non rimanda all\'account le statistiche vecchie');
  ok(ST.S.sel.hira.rows.length === before.sel.hira.rows.length, 'righe scelte invariate');
  ST.disconnect();
}
{
  // statistica registrata DOPO l'azzeramento: va tenuta
  ST.record('kata:c:ア|letters', false);
  const mine = ST.S.stats['kata:c:ア|letters'];
  const remote = JSON.parse(JSON.stringify(ST.S)); remote.stats = {}; remote.resetAt = mine.last - 1;
  await ST.connect({ get: async () => ({ json: JSON.stringify(remote) }), set: async () => {} });
  ok(!!ST.S.stats['kata:c:ア|letters'], 'una statistica più recente dell\'azzeramento non si perde');
  ST.disconnect();
}

// ---- BUG-04: service worker, controllo aggiornamenti che riempie la cache ----
console.log('\nBUG-04 sw.js: "index.html?u=<ora>" non si accumula nella cache');
{
  const store = new Map(), handlers = {};
  const cache = { match: async (r, o = {}) => { const u = typeof r === 'string' ? r : r.url; if (store.has(u)) return store.get(u); if (o.ignoreSearch) for (const [k, v] of store) if (k.split('?')[0] === u.split('?')[0]) return v; return undefined; },
    put: async (r, res) => { store.set(typeof r === 'string' ? r : r.url, res); }, addAll: async () => {} };
  const res = () => ({ ok: true, type: 'basic', clone() { return this; } });
  const self = { addEventListener: (t, f) => (handlers[t] = f), skipWaiting: () => {}, clients: { claim: async () => {} } };
  vm.runInNewContext(readFileSync(path.join(ROOT, 'sw.js'), 'utf8'), { self, caches: { open: async () => cache, keys: async () => [], delete: async () => {} },
    location: { origin: 'https://x.test' }, URL, fetch: async () => res(), Response: { error: () => null }, addEventListener: (t, f) => (handlers[t] = f) });
  for (const u of ['index.html?u=1', 'index.html?u=2', 'index.html?u=3']) {
    let p = null; handlers.fetch({ request: { method: 'GET', url: 'https://x.test/' + u }, respondWith: x => (p = x) }); await p;
  }
  ok([...store.keys()].filter(k => k.includes('?u=')).length === 0, `nessuna copia di index.html?u=... salvata (ora: ${store.size})`);
}

console.log(`\n${passes} ok, ${fails} falliti`);
process.exit(fails ? 1 : 0);

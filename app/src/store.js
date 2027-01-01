// Stato, salvataggio locale (subito) e sincronizzazione con Firebase (account).
// Righe scelte e impostazioni hanno ciascuna la propria data di modifica: in caso di conflitto vince la più recente,
// così una modifica fatta su un dispositivo non viene mai cancellata da uno stato vecchio di un altro.
import { draw, again as deckAgain, emptyDeck, leitnerWeight } from './deck.js';
const KEY = 'jca-v1', DEV_KEY = 'jca-device-v1';
const OLD_KEY = 'hiragana-mano-v1';

export const DEFAULT_ROWS = { hira: ['a', 'ka'], kata: ['a', 'ka'] };
function fresh() {
  return {
    v: 1, updatedAt: 0,
    settings: { theme: 'light', lang: 'it', level: 'easy', hints: 'auto', rate: 'normal', t: 0 },
    sel: { hira: { rows: DEFAULT_ROWS.hira.slice(), t: 0 }, kata: { rows: DEFAULT_ROWS.kata.slice(), t: 0 }, kanji: { list: [], t: 0 } },
    ui: { t: 0 },
    stats: {},
    decks: {},
    resetAt: 0, // "Azzera le statistiche": statistiche e mazzi più vecchi di questa data non tornano da altri dispositivi
    tests: [], // Ripasso: { t, d: 'AAAA-MM-GG', v: voto 1-10, ok, n, p: [{ id, ok, n } | { id, skip: 1 }] }
  };
}
function migrate(s) {
  const f = fresh();
  if (!s || typeof s !== 'object') return f;
  s = { ...f, ...s };
  s.settings = { ...f.settings, ...(s.settings || {}) };
  if (s.settings.theme === 'auto') s.settings.theme = 'light'; // tema chiaro di default (18/11)
  s.sel = { ...f.sel, ...(s.sel || {}) };
  for (const k of ['hira', 'kata']) if (!s.sel[k] || !Array.isArray(s.sel[k].rows)) s.sel[k] = f.sel[k];
  if (!s.sel.kanji || !Array.isArray(s.sel.kanji.list)) s.sel.kanji = f.sel.kanji;
  s.ui = { ...f.ui, ...(s.ui || {}) };
  s.stats = s.stats || {};
  s.decks = s.decks && typeof s.decks === 'object' ? s.decks : {};
  s.tests = Array.isArray(s.tests) ? s.tests : [];
  return s;
}
// Dalla vecchia app "Hiragana a mano": righe sbloccate e impostazioni
function fromOld() {
  try {
    const o = JSON.parse(localStorage.getItem(OLD_KEY) || 'null'); if (!o) return null;
    const s = fresh();
    const order = ['a', 'ka', 'sa', 'ta', 'na', 'ha', 'ma', 'ya', 'ra', 'wa'], n = Math.max(1, Math.min(13, o.unlocked || 2));
    const rows = order.slice(0, Math.min(n, 10));
    if (n > 10) rows.push('ga', 'za'); if (n > 11) rows.push('da', 'ba', 'pa'); if (n > 12) rows.push('yoon');
    s.sel.hira = { rows, t: 1 };
    const st = o.settings || {};
    if (st.level === 'normal') s.settings.level = 'normal';
    if (st.hints === 'always') s.settings.hints = 'always';
    if (st.rate && st.rate < 0.75) s.settings.rate = 'slow';
    s.settings.t = 1;
    return s;
  } catch (e) { return null; }
}

export let S = fresh();
try {
  const raw = localStorage.getItem(KEY);
  if (raw) S = migrate(JSON.parse(raw)); else { const o = fromOld(); if (o) { S = o; writeLocal(); } }
} catch (e) { /* storage non disponibile: resta in memoria */ }

export let device = { padSize: 'l', pencilOnly: false, penSeen: false };
try {
  const d = JSON.parse(localStorage.getItem(DEV_KEY) || 'null');
  if (d) device = { ...device, ...d };
  else { const o = JSON.parse(localStorage.getItem(OLD_KEY + '-device') || 'null'); if (o) device = { ...device, padSize: o.padSize || 'l', pencilOnly: !!o.pencilOnly, penSeen: !!o.penSeen }; }
} catch (e) {}
export function saveDevice() { try { localStorage.setItem(DEV_KEY, JSON.stringify(device)); } catch (e) {} }

function writeLocal() { try { localStorage.setItem(KEY, JSON.stringify(S)); return true; } catch (e) { return false; } }

const listeners = new Set();
export function onRemoteChange(fn) { listeners.add(fn); }

// ---- remoto ----
let DB = null, pushTimer = null, pushing = false, again = false;
export const sync = { state: 'local' };
async function push() {
  if (!DB) return;
  if (pushing) { again = true; return; }
  pushing = true; clearTimeout(pushTimer); pushTimer = null;
  try { await DB.set({ json: JSON.stringify(S), updatedAt: S.updatedAt }); sync.state = 'ok'; retryMs = 0; }
  catch (e) { sync.state = 'err'; retryLater(); }
  pushing = false;
  if (again) { again = false; push(); }
}
// salvataggio sull'account non riuscito (rete assente): si ritenta da soli, 15 s poi sempre più piano (max 2 min), e al ritorno della rete
let retryMs = 0, retryTimer = null;
function retryLater() {
  if (!DB || retryTimer) return;
  retryMs = Math.min(120e3, retryMs ? retryMs * 2 : 15e3);
  retryTimer = setTimeout(() => { retryTimer = null; push(); }, retryMs);
}
addEventListener('online', () => { if (DB && sync.state === 'err') { clearTimeout(retryTimer); retryTimer = null; push(); } });
function schedulePush(now) {
  if (!DB) return;
  if (now) { push(); return; }
  clearTimeout(pushTimer); pushTimer = setTimeout(push, 1500);
}
// salva: locale subito; remoto subito per scelte importanti (righe, impostazioni), con calma per le statistiche
// statistiche e mazzi (a ogni domanda): scrittura locale raggruppata in 400 ms; flush() scrive comunque alla chiusura
let localTimer = null;
export function save(important = false) {
  S.updatedAt = Date.now();
  if (important) { clearTimeout(localTimer); localTimer = null; writeLocal(); }
  else if (!localTimer) localTimer = setTimeout(() => { localTimer = null; writeLocal(); }, 400);
  schedulePush(important);
}
export function setRows(script, rows) { S.sel[script] = { rows: [...new Set(rows)], t: Date.now() }; save(true); }
// kanji scelti nell'Alfabeto Kanji (solo questi negli esercizi)
export function setKanjiSel(list) { S.sel.kanji = { list: [...new Set(list)], t: Date.now() }; save(true); }
export function setSetting(k, v) { S.settings[k] = v; S.settings.t = Date.now(); save(true); }
// Ripasso: un test finito resta nello storico (unione per data, mai sovrascritto da un altro dispositivo)
export function addTest(rec) { S.tests.push(rec); save(true); }
export function setUi(k, v) { S.ui[k] = v; S.ui.t = Date.now(); save(false); }

function merge(a, b) { // a = locale, b = remoto
  const m = migrate(JSON.parse(JSON.stringify(a)));
  if ((b.settings && b.settings.t || 0) > (m.settings.t || 0)) m.settings = { ...m.settings, ...b.settings };
  for (const k of ['hira', 'kata', 'kanji']) if (b.sel && b.sel[k] && (b.sel[k].t || 0) > (m.sel[k].t || 0)) m.sel[k] = { ...b.sel[k] };
  if (b.ui && (b.ui.t || 0) > (m.ui.t || 0)) m.ui = { ...b.ui };
  const rA = a.resetAt || 0, rB = b.resetAt || 0; m.resetAt = Math.max(rA, rB);
  if (rB > rA) { for (const k of Object.keys(m.stats)) if ((m.stats[k].last || 0) <= rB) delete m.stats[k]; for (const k of Object.keys(m.decks)) if ((m.decks[k].t || 0) <= rB) delete m.decks[k]; }
  for (const [k, v] of Object.entries(b.stats || {})) { if ((v.last || 0) <= m.resetAt) continue; const l = m.stats[k]; if (!l || (v.n || 0) > (l.n || 0) || ((v.n || 0) === (l.n || 0) && (v.last || 0) > (l.last || 0))) m.stats[k] = v; }
  for (const [k, v] of Object.entries(b.decks || {})) { if ((v.t || 0) <= m.resetAt) continue; const l = m.decks[k]; if (!l || (v.t || 0) > (l.t || 0)) m.decks[k] = v; }
  { const have = new Set(m.tests.map(x => x.t)); for (const x of (b.tests || [])) if (x && !have.has(x.t)) m.tests.push(x); m.tests.sort((x, y) => x.t - y.t); }
  m.updatedAt = Math.max(a.updatedAt || 0, b.updatedAt || 0);
  return m;
}
export async function pull() {
  if (!DB) return;
  try {
    const d = await DB.get();
    const remote = d && d.json ? migrate(JSON.parse(d.json)) : null;
    if (!remote) { if (S.updatedAt) push(); sync.state = 'ok'; return; }
    const before = JSON.stringify(S), merged = merge(S, remote);
    const changedLocal = JSON.stringify(merged) !== before;
    S = merged; writeLocal();
    if (JSON.stringify(merged) !== JSON.stringify(remote)) push();
    sync.state = 'ok';
    if (changedLocal) listeners.forEach(f => f());
  } catch (e) { sync.state = 'err'; }
}
// "Salva alfabeto": scrive e RILEGGE (dispositivo e account) per dare una conferma vera
export async function saveNow() {
  S.updatedAt = Date.now();
  let local = false;
  try { writeLocal(); const back = JSON.parse(localStorage.getItem(KEY) || 'null'); local = !!back && JSON.stringify(back.sel) === JSON.stringify(S.sel); } catch (e) {}
  let remote = null;
  if (DB) {
    clearTimeout(pushTimer); pushTimer = null;
    try {
      await DB.set({ json: JSON.stringify(S), updatedAt: S.updatedAt });
      const d = await DB.get();
      remote = !!(d && d.json) && JSON.stringify(migrate(JSON.parse(d.json)).sel) === JSON.stringify(S.sel);
      sync.state = remote ? 'ok' : 'err';
    } catch (e) { remote = false; sync.state = 'err'; }
  }
  return { local, remote };
}
// chiede al browser di non cancellare i dati dell'app
try { navigator.storage && navigator.storage.persist && navigator.storage.persist().catch(() => {}); } catch (e) {}
export function connect(db) { DB = db; return pull(); }
export function disconnect() { DB = null; sync.state = 'local'; }
export function connected() { return !!DB; }
export function resetAll() { const keep = { settings: S.settings, sel: S.sel, tests: S.tests }; S = fresh(); S.settings = keep.settings; S.sel = keep.sel; S.tests = keep.tests; S.resetAt = Date.now(); save(true); }

// Alla chiusura o quando l'app va in background: scrive tutto subito
function flush() { clearTimeout(localTimer); localTimer = null; writeLocal(); if (DB && (pushTimer || again)) push(); }
addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); else pull(); });

// ---- statistiche per scegliere gli esercizi (più spesso quelli sbagliati o nuovi) ----
export function stat(key) { return S.stats[key]; }
export function record(key, ok) {
  const s = S.stats[key] || (S.stats[key] = { n: 0, ok: 0, last: 0, box: 0 });
  s.n++; if (ok) { s.ok++; s.box = Math.min(5, (s.box || 0) + 1); } else s.box = Math.max(0, (s.box || 0) - 2);
  s.last = Date.now(); save(false);
}
// ---- mazzo salvato nell'account: ogni elemento esce prima che qualcuno si ripeta (vedi deck.js) ----
// id = esercizio (es. "hira.train.letters"); statOf(item) = chiave delle statistiche Leitner
export function deal(id, arr, keyOf, statOf = keyOf) {
  if (!arr.length) return null;
  const deck = S.decks[id] || (S.decks[id] = emptyDeck());
  const map = new Map(arr.map(x => [keyOf(x), x]));
  const k = draw(deck, [...map.keys()], key => leitnerWeight(S.stats[statOf(map.get(key))]));
  save(false);
  return map.get(k);
}
export function dealAgain(id, key) { const deck = S.decks[id] || (S.decks[id] = emptyDeck()); deckAgain(deck, key); save(false); }

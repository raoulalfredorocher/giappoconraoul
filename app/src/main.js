// Avvio: tema, sincronizzazione con l'account, PDF disponibili, prima schermata.
import { S, connect, disconnect, onRemoteChange } from './store.js';
import { render, applyTheme, view, pdfAvail } from './views.js';
import { exItem } from './exercise.js';
import { audioFor, speak } from './speech.js';
import { toolMode, setTool } from './tool.js';
import { loadKanjiData } from './data.js';

applyTheme();
render();
// dizionario kanji e parole (file a parte): si carica subito dopo il primo disegno
setTimeout(() => loadKanjiData().catch(() => {}), 0);

onRemoteChange(() => { applyTheme(); if (!['ex', 'sheet', 'fx', 'talk'].includes(view.name) && !(document.activeElement && document.activeElement.id === 'ka-q')) render(); });
addEventListener('jca-sync-ready', () => { if (window.JCA_SYNC) connect(window.JCA_SYNC).then(() => { if (view.name === 'settings') render(); }); });
addEventListener('jca-signed-out', () => { disconnect(); if (view.name === 'settings') render(); });
if (window.JCA_SYNC) connect(window.JCA_SYNC);

// PDF (alfabeto e kanji): compaiono quando i file vengono aggiunti nella cartella pdf/
for (const [k, f] of Object.entries({ hira: 'pdf/hiragana.pdf', kata: 'pdf/katakana.pdf', kanji: 'pdf/kanji.pdf' })) {
  fetch(f, { method: 'HEAD', cache: 'no-cache' }).then(r => { const ok = r.ok && /pdf/i.test(r.headers.get('content-type') || ''); if (ok) { pdfAvail[k] = true; if (['alpha', 'kanjiHome', 'kanjiMenu', 'kanjiList'].includes(view.name)) render(); } }).catch(() => {});
}
// per i test automatici
window.JCA = { S: () => S, view: () => view, item: () => exItem(), audio: audioFor, speak, tool: toolMode, setTool };

// Aggiornamento automatico: se sul sito c'è una versione nuova dell'app, si ricarica da sola
// (all'avvio e ogni volta che l'app torna in primo piano; mai a metà di un esercizio).
const CUR = '__VER__';
let newer = false;
async function checkUpdate() {
  if (newer || location.protocol !== 'https:') return;
  try {
    const h = await fetch('index.html?u=' + Date.now(), { cache: 'no-store' }).then(r => (r.ok ? r.text() : ''));
    const v = (h.match(/app\.js\?v=([a-z0-9]+)/) || [])[1];
    if (v && v !== CUR) { newer = true; reloadWhenFree(); }
  } catch (e) {}
}
function reloadWhenFree() {
  if (['ex', 'fx', 'talk', 'sheet', 'wsheet'].includes(view.name)) { setTimeout(reloadWhenFree, 1500); return; }
  try { navigator.serviceWorker && navigator.serviceWorker.getRegistration().then(r => r && r.update()).catch(() => {}); } catch (e) {}
  location.reload();
}
checkUpdate();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkUpdate(); });
addEventListener('pageshow', e => { if (e.persisted) checkUpdate(); });
setInterval(checkUpdate, 10 * 60e3);

// service worker (prima era uno script inline in index.html)
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

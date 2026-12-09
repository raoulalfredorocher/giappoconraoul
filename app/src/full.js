// Giapponese completo: registro delle categorie.
// Ogni categoria aggiunge SOLO la sua riga di import e la sua voce in FULL (ordine del menu).
// Voce: { id, k: '書', it: 'Writing', ja: '書く', items: [{ id, k, it, sub, start(go) }] }
// start(go) apre l'esercizio, di solito con go('fx', { render(app){...}, leave(){...}, back: ['fullCat', { cat: id }] }).
import { WRITING } from './writing.js';
import { startListen } from './listen.js';
import { startRead } from './lettura.js';
import { STRUCT } from './struct.js';
import { DIALOGHI } from './dialog.js';
import { openSheets, openPdf } from './foglio.js';
import { RIPASSO } from './ripasso.js';
export const FULL = [
  RIPASSO,
  WRITING,
  { id: 'listen', k: '聞', it: 'Listening', ja: '聞く', items: [
    { id: 'lja', k: 'あ', it: 'Ascolta e scrivi in giapponese', sub: 'A mano', start: go => startListen(go, 'ja') },
    { id: 'lit', k: 'I', it: 'Ascolta e scrivi in italiano', sub: 'Traduzione', start: go => startListen(go, 'it') },
  ] },
  { id: 'read', k: '読', it: 'Lettura', ja: '読む', pdfs: [['PDF Hiragana', go => openPdf(go, 'hira')], ['PDF Katakana', go => openPdf(go, 'kata')], ['PDF Miste', go => openPdf(go, 'mix')]], items: [
    { id: 'read-hira', k: 'あ', it: 'Hiragana', sub: 'Frasi semplici', start: go => startRead(go, null, 'hira') },
    { id: 'read-kata', k: 'ア', it: 'Katakana', sub: 'Frasi semplici', start: go => startRead(go, null, 'kata') },
    { id: 'read-mix', k: '混', it: 'Miste', sub: 'Hiragana · katakana · kanji', start: go => startRead(go, null, 'mix') },
    { id: 'read-it', k: '漢', it: 'Frasi con kanji', sub: 'Tocca un kanji per la scheda', start: go => startRead(go, null, 'kanji') },
  ] },
  STRUCT,
  DIALOGHI,
  { id: 'draw', k: '筆', it: 'Foglio libero', ja: '手書き', start: openSheets, items: [{ id: 'd-sheets', k: '筆', it: 'Fogli', sub: 'Penna e gomma', start: openSheets }] },
];

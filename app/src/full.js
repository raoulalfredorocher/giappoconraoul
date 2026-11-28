// Giapponese completo: registro delle categorie.
// Ogni categoria aggiunge SOLO la sua riga di import e la sua voce in FULL (ordine del menu).
// Voce: { id, k: '書', it: 'Writing', ja: '書く', items: [{ id, k, it, sub, start(go) }] }
// start(go) apre l'esercizio, di solito con go('fx', { render(app){...}, leave(){...}, back: ['fullCat', { cat: id }] }).
import { WRITING } from './writing.js';
import { startListen } from './listen.js';
import { startRead } from './lettura.js';
import { STRUCT } from './struct.js';
import { DIALOGHI } from './dialog.js';
import { openSheets } from './foglio.js';
export const FULL = [
  WRITING,
  { id: 'listen', k: '聞', it: 'Listening', ja: '聞く', items: [
    { id: 'lja', k: 'あ', it: 'Ascolta e scrivi in giapponese', sub: 'A mano', start: go => startListen(go, 'ja') },
    { id: 'lit', k: 'I', it: 'Ascolta e scrivi in italiano', sub: 'Traduzione', start: go => startListen(go, 'it') },
  ] },
  { id: 'read', k: '読', it: 'Lettura', ja: '読む', items: [
    { id: 'read-it', k: '意', it: 'Capisci', sub: 'Frase giapponese → italiano', start: go => startRead(go, 'it') },
    { id: 'read-say', k: '音', it: 'Leggi ad alta voce', sub: 'Frase giapponese → microfono', start: go => startRead(go, 'say') },
  ] },
  STRUCT,
  DIALOGHI,
  { id: 'draw', k: '筆', it: 'Foglio libero', ja: '手書き', start: openSheets, items: [{ id: 'd-sheets', k: '筆', it: 'Fogli', sub: 'Penna e gomma', start: openSheets }] },
];

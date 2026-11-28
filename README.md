# Japan con Alfredo — ジャパン・コン・アルフレード

App personale per imparare il giapponese scrivendo a mano: iPhone, iPad (anche con Apple Pencil) e computer.
Sito statico su GitHub Pages; account e progressi su Firebase (piano gratuito).

- **Home**: ひらがな, カタカナ, 漢字, 文法 e 総合日本語 (Giapponese completo).
- **Hiragana / Katakana**: Alfabeto (righe scelte salvate), Allenamento (Lettere, Audio), Vocabolario (Scrittura, Audio).
- **Kanji**: kanji di base (o il PDF), Allenamento (Scrivi il kanji, Simbolo, Audio). Grammatica e Giapponese completo: in arrivo.
- **Impostazioni**: tema chiaro/scuro, lingua italiano/日本語, correzione, foglio, aiuti, solo Apple Pencil, voce lenta/normale.

## Struttura

| File | Cosa fa |
|---|---|
| `index.html` | Pagina, stile, login e collegamento a Firebase. |
| `app.js` | Generato da `app/build.sh`: non modificarlo a mano. |
| `app/src/*.js` | Sorgenti (moduli separati: niente nomi in conflitto). `exercise.js` esercizi, `recog.js` riconoscimento, `pad.js` foglio, `store.js` salvataggio, `views.js` schermate. |
| `app/data/` | Tratti KanjiVG (hiragana, katakana, kanji) ed elenco dei kanji. |
| `pdf/` | PDF opzionali: `hiragana.pdf`, `katakana.pdf`, `kanji.pdf`. |
| `test/e2e.js` | Test nel browser con tocco e Apple Pencil simulati. |
| `config.js`, `firestore.rules` | Configurazione Firebase e regole (dati in `users/{uid}/hiragana/japan`). |

## Modificare

```bash
sh app/build.sh                       # ricostruisce app.js
python3 -m http.server 8765 &         # poi, in un altro terminale:
node test/e2e.js                      # test completo
```

Salvataggio: righe scelte e impostazioni vanno subito in `localStorage` e subito sull'account; ognuna ha la sua data di modifica,
quindi uno stato vecchio di un altro dispositivo non le sovrascrive mai.

## Crediti

Tratti: [KanjiVG](https://kanjivg.tagaini.net) di Ulrich Apel, licenza CC BY-SA 3.0 (`app/data/strokes-*.json` ne derivano, stessa licenza).

Dizionari: KANJIDIC2 e JMdict © [EDRDG](https://www.edrdg.org/edrdg/licence.html), CC BY-SA 4.0. `app/data/kanji-dict.json` (2136 jōyō), `app/data/kanji-extra.json` (806 jinmeiyō) e `app/data/words-kanji.json` (1525 parole, letture verificate su JMdict) ne derivano; i significati italiani sono tradotti a mano. Tratti extra: `data/kanji-strokes.json`, `data/kanji-strokes-2.json` (KanjiVG). Test: `node test/kanji-words.js`.

Voce: audio in `audio/` generato con [VOICEVOX](https://voicevox.hiroshiba.jp) — **VOICEVOX:No.7** (stile アナウンス), normale e lenta.
Per rigenerarlo dopo aver cambiato parole o kanji: `app/tools/voce/gen.py` (VOICEVOX core 0.16; poi copiare l'elenco degli hash in `app/src/voice-index.js`); i testi senza file usano la voce del sistema.

Microfono: modulo unico `app/src/voice-in.js`. Su iPhone/iPad registra con un solo stream (getUserMedia) e riconosce sul dispositivo
con **SenseVoiceSmall** int8 (FunAudioLLM, export ONNX di k2-fsa/sherpa-onnx, licenza in `asr/LICENSE-SenseVoice.txt`) su
**onnxruntime-web** 1.22 (`asr/ort/`, MIT); il modello è diviso in `asr/sv.onnx.part*` e resta nella cache dopo il primo scaricamento.
Su Chrome/Edge usa Web Speech. Impostazioni › Diagnostica microfono mostra stato e registro. Test: `node test/mic-local.js`.

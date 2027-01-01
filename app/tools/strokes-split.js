// Divide i tratti extra (data/kanji-strokes.json + data/kanji-strokes-2.json) in 32 blocchi data/strokes/NN.json
// (gruppo = codepoint % 32, come strokeChunk in app/src/recog.js). Lo lancia app/build.sh.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', '..');
const all = Object.assign({}, ...['data/kanji-strokes.json', 'data/kanji-strokes-2.json'].map(f => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'))));
const out = {};
for (const [k, v] of Object.entries(all)) { const id = String(k.codePointAt(0) % 32).padStart(2, '0'); (out[id] = out[id] || {})[k] = v; }
const dir = path.join(root, 'data', 'strokes'); fs.mkdirSync(dir, { recursive: true });
for (let i = 0; i < 32; i++) { const id = String(i).padStart(2, '0'); fs.writeFileSync(path.join(dir, id + '.json'), JSON.stringify(out[id] || {})); }
console.log('tratti extra:', Object.keys(all).length, 'kanji in 32 blocchi');

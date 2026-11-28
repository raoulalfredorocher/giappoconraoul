// Giapponese completo › Dialoghi: mini scene (ristorante, stazione...). L'interlocutore parla (voce VOICEVOX
// pre-registrata), tu rispondi col microfono; aiuto (traduzione + risposta suggerita) e risposta a scelta.
import SCENES from '../data/dialoghi.json';
import DLG_VOICES from './dialog-voices.js';
import { S, setUi } from './store.js';
import { speak, stopSpeech, addVoices } from './speech.js';
import { toHira } from './data.js';
import { lang } from './i18n.js';
import { $, $$, esc, IC, toast } from './ui.js';
import { SR, IOS, STANDALONE, listen, micOn, micOff, cancelListen } from './mic.js';

addVoices(DLG_VOICES);
const TX = {
  it: { title: 'Dialoghi', tap: 'Tocca e rispondi', listening: 'Ti ascolto…', ok: 'Giusto!', again: 'Riprova', help: 'Aiuto', choose: 'Scegli',
    mic: 'Microfono', replay: 'Riascolta', says: 'Ti dice', answer: 'Rispondi', restart: 'Ricomincia', other: 'Altre scene', wrong: 'No, riprova.',
    noSR: 'Qui il microfono non va: scegli la risposta.', denied: 'Il microfono non è permesso. Consentilo per questo sito, oppure scegli la risposta.',
    pwa: 'Dall’icona Home il microfono può non funzionare: apri il sito in Safari.', dict: 'Su iPhone/iPad attiva Dettatura: Impostazioni › Generali › Tastiera.',
    busy: 'Il microfono è usato da un’altra app.', net: 'Il riconoscimento vocale ha bisogno di internet.', noAudio: 'Il microfono non si è acceso. Tocca di nuovo.', none: 'Non ho sentito. Riprova.', load: 'Non riesco a preparare il riconoscimento vocale. Controlla internet e riprova.', loading: 'Preparo il microfono…', work: 'Elaboro…' },
  ja: { title: '会話', tap: 'タップして こたえる', listening: 'きいています…', ok: 'せいかい！', again: 'もう一度', help: 'ヒント', choose: 'えらぶ',
    mic: 'マイク', replay: 'もう一度 きく', says: '', answer: '', restart: 'もう一度', other: 'ほかの 場面', wrong: 'ちがいます。',
    noSR: 'こたえを えらんでください。', denied: 'マイクを 許可してください。', pwa: 'Safari で ひらいてください。', dict: '音声入力を オンにしてください。',
    busy: 'マイクが つかわれています。', net: 'インターネットが ひつようです。', noAudio: 'マイクが つきませんでした。', none: 'きこえませんでした。', load: 'じゅんびが できませんでした。', loading: 'じゅんび中…', work: '…' },
};
const tx = k => (TX[lang()] || TX.it)[k] ?? TX.it[k];
const MIC = '<svg viewBox="0 0 24 24"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0014 0"/><path d="M12 17v4"/><path d="M8 21h8"/></svg>';
const HELP = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 114 2c-.9.6-1.5 1.1-1.5 2.2"/><path d="M12 17h.01"/></svg>';
const LIST = '<svg viewBox="0 0 24 24"><path d="M8 6h12"/><path d="M8 12h12"/><path d="M8 18h12"/><path d="M4 6h.01"/><path d="M4 12h.01"/><path d="M4 18h.01"/></svg>';
const say = s => s.replace(/\s+/g, '');

// ---- confronto tollerante ----
const norm = s => toHira(String(s || '').normalize('NFKC').toLowerCase()).replace(/[\s、。，．,.!?！？・「」『』"'“”〜~…]/g, '');
function lev(a, b) { const m = a.length, n = b.length; if (!m) return n; if (!n) return m; let p = [...Array(n + 1).keys()]; for (let i = 1; i <= m; i++) { const c = [i]; for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[n]; }
// la risposta passa se ogni gruppo di parole chiave compare (kana o kanji), oppure se la frase è quasi uguale
export function matchAnswer(ans, alts) {
  const want = norm(ans.ja);
  for (const raw of alts) {
    const s = norm(raw); if (!s) continue;
    if ((ans.k || []).length && ans.k.every(g => g.split('|').some(x => s.includes(norm(x))))) return true;
    if (s === want || (want.length >= 4 && lev(s, want) <= Math.floor(want.length / 4))) return true;
  }
  return false;
}
export const findAnswer = (turn, alts) => turn.you.find(a => matchAnswer(a, alts)) || null;

// ---- stato ----
let D = null, advT = null, goFn = null;
const best = id => S.ui['dlg.' + id] || '';
function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

function startScene(sc, go) {
  goFn = go;
  D = null;
  go('fx', { render: draw, leave, back: ['fullCat', { cat: 'dlg' }] });
  D = { sc, i: 0, log: [], st: 'idle', tries: 0, help: false, choose: !SR, heard: '', msg: '', ok: 0, n: 0, opts: null, bad: null };
  micOn();
  npcTurn();
}
// uscita (anche verso Impostazioni): si ferma tutto, la scena resta per il ritorno
function leave() { clearTimeout(advT); cancelListen(); stopSpeech(); micOff(); if (D && (D.st === 'listen' || D.st === 'prep')) D.st = 'idle'; if (D && D.st === 'ok') D.st = 'idle'; }
function turn() { return D.sc.turns[D.i]; }
function npcTurn() {
  const t = turn();
  D.log.push({ who: 'npc', ...t.npc });
  D.st = 'idle'; D.tries = 0; D.help = false; D.heard = ''; D.msg = ''; D.bad = null; D.counted = false;
  D.opts = shuffle([...t.you.slice(0, 2), ...t.no.slice(0, 2)]).slice(0, 4);
  redraw();
  speak(say(t.npc.ja));
}
function answered(a, clean) {
  if (!D.counted) { D.counted = true; D.n++; if (clean) D.ok++; }
  D.log.push({ who: 'you', ...a });
  D.st = 'ok'; D.msg = ''; redraw();
  const me = D;
  advT = setTimeout(() => {
    if (D !== me) return;
    D.i++;
    if (D.i < D.sc.turns.length) return npcTurn();
    D.log.push({ who: 'npc', ...D.sc.end }); D.st = 'end'; D.help = false;
    setUi('dlg.' + D.sc.id, `${D.ok}/${D.n}`);
    redraw(); speak(say(D.sc.end.ja));
  }, 1000);
}
function miss() { D.tries++; if (D.tries >= 2) D.help = true; }

async function mic() {
  if (!D || D.st === 'prep' || D.st === 'listen' || D.st === 'ok' || D.st === 'end') return;
  const me = D, t = turn();
  D.st = 'prep'; D.heard = ''; D.msg = ''; redraw();
  let found = null;
  const r = await listen({
    match: alts => { found = findAnswer(t, alts); return !!found; },
    targets: t.you.map(a => ({ reads: [a.ja], form: a.ja })), distractors: (t.no || []).map(a => a.ja), sentence: true,
    onState: (s, pct) => { if (D !== me) return; D.st = s === 'listen' ? 'listen' : 'prep'; D.load = s === 'load' ? pct : null; D.work = s === 'work'; redraw(); },
    onHeard: h => { if (D !== me) return; D.heard = h; const el = $('#d-heard'); if (el) el.textContent = h ? `「${h}」` : ''; },
  });
  if (D === me) { D.load = null; D.work = false; }
  if (D !== me || r.err === 'cancel') return;
  if (r.ok && found) return answered(found, D.tries === 0 && !D.help);
  if (r.err && r.err !== 'none' && r.err !== 'noAudio') {
    D.st = 'err';
    D.msg = tx(r.err);
    if (r.err === 'noSR' || r.err === 'denied') D.choose = true;
    return redraw();
  }
  if (r.got) miss();
  D.st = 'retry'; D.msg = r.got ? '' : tx(r.err || 'none'); redraw();
}

// ---- schermata ----
function redraw() { const app = $('#view'); if (app && D) draw(app); }
function bubble(m, k) {
  return `<div class="d-row ${m.who}"><button class="d-bub ${m.who}" data-say="${k}" lang="ja"><span class="d-ja">${esc(m.ja)}</span></button></div>`;
}
function draw(app) {
  injectCss();
  if (!D) { app.innerHTML = ''; return; }
  micOn();
  const t = D.st === 'end' ? null : turn(), st = D.st;
  const head = `<div class="exbar"><button class="icon-btn" id="d-back" aria-label="back">${IC.back}</button>
    <div class="d-title"><span class="jpt" lang="ja">${esc(D.sc.ja)}</span>${lang() === 'ja' ? '' : `<span class="muted small">${esc(D.sc.it)}</span>`}</div>
    <span class="count"><span class="c-ok">✓ ${D.ok}</span><span class="c-bad">✗ ${D.n - D.ok}</span></span></div>`;
  const chat = `<div class="d-chat" id="d-chat">${D.log.map(bubble).join('')}</div>`;
  let ctl;
  if (st === 'end') {
    ctl = `<div class="d-ctl"><div class="d-end"><div class="d-score">✓ ${D.ok}/${D.n}</div></div>
      <div class="d-tools"><button class="btn" id="d-other">${IC.back}${esc(tx('other'))}</button><button class="btn primary" id="d-again">${esc(tx('restart'))}</button></div></div>`;
  } else {
    const help = D.help ? `<div class="d-help">
        ${D.log.length ? `<div class="d-it">${tx('says') ? esc(tx('says')) + ': ' : ''}<i>${esc(t.npc.it)}</i></div>` : ''}
        ${t.you.map((a, i) => `<div class="d-sug"><button class="icon-btn plain" data-sug="${i}" aria-label="${esc(tx('replay'))}">${IC.sound}</button>
          <div><div class="d-ja" lang="ja">${esc(a.ja)}</div><div class="muted small">${esc(a.ro)} · ${esc(a.it)}</div></div></div>`).join('')}</div>` : '';
    const lbl = st === 'listen' ? tx('listening') : st === 'prep' ? (D.load != null ? `${tx('loading')} ${D.load}%` : D.work ? tx('work') : '…') : st === 'ok' ? tx('ok') : st === 'retry' ? tx('again') : st === 'err' ? '' : tx('tap');
    const main = D.choose
      ? `<div class="d-opts">${D.opts.map((a, i) => `<button class="d-opt ${D.bad === i ? 'bad' : ''} ${st === 'ok' && D.log[D.log.length - 1].ja === a.ja ? 'ok' : ''}" data-opt="${i}" lang="ja"><span class="d-ja">${esc(a.ja)}</span><span class="muted small">${esc(a.ro)}</span></button>`).join('')}</div>`
      : `<div class="d-heard" id="d-heard" lang="ja">${D.heard ? esc(`「${D.heard}」`) : ''}</div>
        <button class="d-mic ${st}${st === 'prep' ? ' wait' : ''}" id="d-mic" aria-label="${esc(tx('tap'))}">${st === 'ok' ? IC.check : MIC}</button>
        <div class="d-lbl ${st}" role="status" aria-live="polite">${esc(lbl)}</div>`;
    ctl = `<div class="d-ctl">${help}${main}
      ${D.msg ? `<div class="fb ${st === 'err' ? 'bad' : 'info'} d-msg">${esc(D.msg)}</div>` : ''}
      <div class="d-tools"><button class="btn" id="d-replay" aria-label="${esc(tx('replay'))}">${IC.sound}</button>
        <button class="btn" id="d-help" aria-pressed="${D.help}">${HELP}${esc(tx('help'))}</button>
        ${SR ? `<button class="btn" id="d-mode">${D.choose ? MIC + esc(tx('mic')) : LIST + esc(tx('choose'))}</button>` : ''}</div></div>`;
  }
  app.innerHTML = head + `<div class="dlg${D.help && st !== 'end' ? ' hashelp' : ''}">${chat}${ctl}</div>`;
  wire();
  fit();
  const c = $('#d-chat'); if (c) c.scrollTop = c.scrollHeight;
}
function fit() {
  const el = $('.dlg'); if (!el) return;
  el.style.height = '3000px';
  const top = el.getBoundingClientRect().top + scrollY, below = document.documentElement.scrollHeight - (top + el.offsetHeight);
  const vh = (window.visualViewport && visualViewport.height) || innerHeight;
  el.style.height = Math.max(420, Math.floor(vh - top - below)) + 'px';
}
if (typeof window !== 'undefined') addEventListener('resize', () => { if (D) fit(); });
function wire() {
  $('#d-back').onclick = () => goFn('fullCat', { cat: 'dlg' });
  $$('[data-say]').forEach(b => (b.onclick = () => { const m = D.log[+b.dataset.say]; if (m) { cancelListen(); if (D.st === 'listen' || D.st === 'prep') D.st = 'idle'; speak(say(m.ja)); } }));
  const q = id => $('#' + id);
  if (q('d-other')) q('d-other').onclick = () => goFn('fullCat', { cat: 'dlg' });
  if (q('d-again')) q('d-again').onclick = () => startScene(D.sc, goFn);
  if (q('d-mic')) q('d-mic').onclick = () => mic();
  if (q('d-replay')) q('d-replay').onclick = () => { cancelListen(); if (D.st === 'listen' || D.st === 'prep') { D.st = 'idle'; redraw(); } speak(say(turn().npc.ja)); };
  if (q('d-help')) q('d-help').onclick = () => { D.help = !D.help; redraw(); };
  if (q('d-mode')) q('d-mode').onclick = () => { cancelListen(); D.choose = !D.choose; if (D.st !== 'ok') { D.st = 'idle'; D.msg = ''; } redraw(); };
  $$('[data-sug]').forEach(b => (b.onclick = () => { cancelListen(); if (D.st === 'listen' || D.st === 'prep') { D.st = 'idle'; redraw(); } speak(say(turn().you[+b.dataset.sug].ja)); }));
  $$('[data-opt]').forEach(b => (b.onclick = () => {
    if (D.st === 'ok') return;
    const a = D.opts[+b.dataset.opt], t = turn();
    if (t.you.includes(a)) return answered(a, D.tries === 0 && !D.help);
    D.bad = +b.dataset.opt; miss(); D.st = 'retry'; D.msg = tx('wrong'); redraw();
  }));
}

let cssDone = false;
function injectCss() {
  if (cssDone || typeof document === 'undefined') return; cssDone = true;
  const s = document.createElement('style');
  s.textContent = `
.d-title{display:flex;flex-direction:column;align-items:center;line-height:1.2;min-width:0}.d-title .jpt{font-size:1.15rem;font-weight:650}
.dlg{display:flex;flex-direction:column;gap:12px;max-width:640px;margin:0 auto;padding-bottom:max(8px,env(safe-area-inset-bottom))}
.d-chat{flex:1;min-height:120px;overflow-y:auto;display:flex;flex-direction:column;gap:10px;padding:4px 2px;-webkit-overflow-scrolling:touch}
.d-row{display:flex}.d-row.you{justify-content:flex-end}
.d-bub{max-width:86%;text-align:left;padding:12px 16px;border-radius:20px;border:1px solid var(--line);background:var(--surface);font-family:var(--f-kana);font-size:clamp(1.15rem,4.4vw,1.45rem);line-height:1.45;color:inherit}
.d-bub.npc{border-bottom-left-radius:6px}
.d-bub.you{border-bottom-right-radius:6px;background:var(--accent);border-color:var(--accent);color:var(--accent-ink)}
.d-ctl{display:flex;flex-direction:column;align-items:center;gap:10px;width:100%}
.d-help{width:100%;border-radius:16px;background:var(--tip-soft);padding:10px 12px;display:flex;flex-direction:column;gap:6px}
.d-help .d-it{color:var(--ink)}.d-sug{display:flex;align-items:center;gap:8px}.d-sug .d-ja{font-family:var(--f-kana);font-size:1.15rem;font-weight:600}
.d-heard{min-height:1.4em;color:var(--muted);font-size:1.05rem;text-align:center}
.d-mic{width:clamp(84px,22vw,112px);height:clamp(84px,22vw,112px);flex:none;border-radius:50%;display:grid;place-items:center;background:var(--accent);color:var(--accent-ink);box-shadow:0 6px 20px rgba(0,0,0,.14);transition:transform .15s,background .2s}
.d-mic svg{width:46%;height:46%;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.d-mic:active{transform:scale(.95)}.d-mic.wait{opacity:.5}
.d-mic.listen{background:var(--sun);color:#fff;animation:dpulse 1.2s ease-in-out infinite}
.d-mic.ok{background:var(--ok);color:#fff}.d-mic.retry{background:var(--tip);color:#fff}
@keyframes dpulse{0%,100%{box-shadow:0 0 0 0 rgba(211,51,51,.45)}50%{box-shadow:0 0 0 18px rgba(211,51,51,0)}}
.d-lbl{font-weight:650;font-size:1.05rem;min-height:1.4em}.d-lbl.ok{color:var(--ok)}.d-lbl.retry{color:var(--tip)}
.d-msg{max-width:460px;text-align:center}
.d-tools{display:flex;gap:10px;width:100%;justify-content:center}.d-tools .btn{flex:1;max-width:220px}.d-tools #d-replay{flex:0 0 56px}
.d-tools .btn svg,.d-sug svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.d-tools .btn[aria-pressed="true"]{background:var(--tip-soft);border-color:var(--tip)}
.d-opts{display:grid;grid-template-columns:1fr 1fr;gap:10px;width:100%}
.d-opt{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;min-height:76px;padding:10px;border-radius:16px;border:1px solid var(--line);background:var(--surface);text-align:center;color:inherit}
.d-opt .d-ja{font-family:var(--f-kana);font-size:1.1rem;font-weight:600;line-height:1.35}
.d-opt.bad{border-color:var(--bad);background:var(--bad-soft)}.d-opt.ok{border-color:var(--ok);background:var(--ok-soft)}
.d-end{padding:10px 0}.d-score{font-size:2.4rem;font-weight:700;color:var(--ok);text-align:center}
.dlg.hashelp .d-mic{width:76px;height:76px}.dlg.hashelp .d-heard{min-height:0}
@media (max-height:760px){.d-chat{min-height:90px}.d-help{padding:8px 10px;gap:4px}.d-help .small{font-size:.78rem}.d-tools .btn{min-height:44px}}
@media (max-width:420px){.d-opts{grid-template-columns:1fr}.d-opt{min-height:60px}}
@media (orientation:landscape) and (min-width:700px){
  .dlg{display:grid;grid-template-columns:1fr 1fr;column-gap:28px;max-width:1040px;width:100%}
  .dlg>.d-chat{height:100%}.dlg>.d-ctl{justify-content:center;height:100%;overflow-y:auto}
}`;
  document.head.appendChild(s);
}

// voce del menu Giapponese completo (full.js): una riga per scena, con il miglior risultato
export const DIALOGHI = {
  id: 'dlg', k: '話', it: 'Dialoghi', ja: '会話',
  items: SCENES.map(sc => ({ id: 'dlg-' + sc.id, k: sc.k, it: sc.it, get sub() { const b = best(sc.id); return sc.ja + (b ? ` · ✓ ${b}` : ''); }, start: go => startScene(sc, go) })),
};
if (typeof window !== 'undefined') window.JCA_DLG = () => D && { turn: turn(), st: D.st };

// Impostazioni › Diagnostica microfono: stato dello stream e registro degli eventi di ogni tentativo,
// così su iPad si vede l'errore vero (tap, start, audiostart, result, error, end).
import { listen, micEnter, micLeave, diagLog, diagState, onDiag, enginePref, setEnginePref, getLevel } from './voice-in.js';
import { matches } from './talkmatch.js';
import { $, $$, esc, IC, toast } from './ui.js';

let off = null;
const WORD = { show: 'こんにちは', reads: ['こんにちは'] };
const hh = t => new Date(t).toTimeString().slice(0, 8);
export function leaveMicDiag() { if (off) off(); off = null; micLeave(); }
export function renderMicDiag(app, back) {
  leaveMicDiag();
  micEnter();
  const p = enginePref();
  app.innerHTML = `<div class="narrow">
    <div class="topbar"><button class="icon-btn" id="md-back" aria-label="back">${IC.back}</button><span class="title">Diagnostica microfono</span><span class="spacer"></span></div>
    <div class="seg" style="margin:6px 0 12px">${[['auto', 'Automatico'], ['local', 'Sul dispositivo'], ['web', 'Browser']].map(([v, l]) => `<button data-eng="${v}" aria-pressed="${p === v}">${l}</button>`).join('')}</div>
    <div id="md-state" class="md-state"></div>
    <div class="md-meter"><div id="md-lvl"></div></div>
    <div class="center" style="margin:14px 0"><button class="btn primary" id="md-try">Prova: di' 「こんにちは」</button></div>
    <div id="md-out" class="center muted" style="min-height:1.4em"></div>
    <div class="center" style="margin:8px 0"><button class="btn" id="md-copy">Copia registro</button></div>
    <ol id="md-log" class="md-log"></ol></div>
  <style>.md-state{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;font-size:.92rem}.md-state b{font-weight:650}
  .md-meter{height:10px;border-radius:5px;background:var(--line);overflow:hidden;margin-top:12px}.md-meter div{height:100%;width:0;background:var(--ok);transition:width .08s}
  .md-log{font:12px/1.45 ui-monospace,Menlo,monospace;list-style:none;padding:0;margin-top:10px;word-break:break-word}.md-log .err{color:#c33}.md-log .ok{color:var(--ok)}</style>`;
  const st = $('#md-state'), lv = $('#md-lvl'), log = $('#md-log'), out = $('#md-out');
  const line = e => `<li class="${/error|errore|rifaccio|ended|muto/.test(e.ev + ' ' + e.d) ? 'err' : /GIUSTO|pronto/.test(e.d + e.ev) ? 'ok' : ''}">${hh(e.t)} #${e.r} <b>${esc(e.ev)}</b> ${esc(e.d)}</li>`;
  const draw = () => {
    const s = diagState();
    st.innerHTML = [['Motore', `${s.engine || 'nessuno'} (${s.pref})`], ['Stream', s.stream], ['Microfono', s.label || '-'], ['Audio', s.ctx], ['Sessione', s.session], ['Modello', s.model], ['Tentativi', s.rounds], ['iPad/iPhone', s.ios ? (s.standalone ? 'sì, da icona Home' : 'sì, Safari') : 'no']]
      .map(([k, v]) => `<b>${esc(k)}</b><span>${esc(String(v))}</span>`).join('');
  };
  log.innerHTML = diagLog().reverse().map(line).join('');
  const unsub = onDiag(e => { log.insertAdjacentHTML('afterbegin', line(e)); draw(); });
  draw();
  const t1 = setInterval(() => { lv.style.width = Math.round(getLevel() * 100) + '%'; }, 80), t2 = setInterval(draw, 700);
  off = () => { unsub(); clearInterval(t1); clearInterval(t2); };
  $('#md-back').onclick = back;
  $$('[data-eng]').forEach(b => (b.onclick = () => { setEnginePref(b.dataset.eng); renderMicDiag(app, back); }));
  $('#md-try').onclick = async () => {
    out.textContent = '…';
    const r = await listen({
      match: a => matches(WORD, a), targets: [{ reads: ['こんにちは'] }],
      onState: (s, pct) => { out.textContent = s === 'load' ? `Preparo il microfono… ${pct}%` : s === 'listen' ? 'Ti ascolto…' : s === 'work' ? 'Elaboro…' : '…'; },
    });
    if (r.err === 'cancel') return;
    out.textContent = r.ok ? `Giusto! 「${r.heard}」` : r.err ? `Errore: ${r.err}${r.heard ? ` 「${r.heard}」` : ''}` : `Ho capito 「${r.heard}」`;
  };
  $('#md-copy').onclick = () => {
    const txt = JSON.stringify(diagState()) + '\n' + diagLog().map(e => `${hh(e.t)} #${e.r} ${e.ev} ${e.d}`).join('\n') + '\n' + navigator.userAgent;
    (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => toast('Copiato'), () => toast('Non copiato'));
  };
}

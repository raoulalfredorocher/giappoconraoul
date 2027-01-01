// Giapponese completo › Foglio libero: pagina a mano libera (penna + gomma), fogli salvati e ripresi.
// Penna come negli esercizi (stesso tratto morbido), gomma a tratti. Doppio tocco con la punta della Pencil = penna/gomma.
import { device, saveDevice } from './store.js';
import { lang } from './i18n.js';
import { $, $$, esc, IC, toast } from './ui.js';
import * as FS from './fogli-store.js';

const PW = 1000, PH = 1414; // pagina A4 verticale, coordinate salvate in queste unità
const INK = 3.6, ER = 16;
const TX = {
  it: { cat: 'Mano libera', open: 'Fogli', openSub: 'Penna e gomma, salvati', title: 'Fogli', name: 'Foglio', pen: 'Penna', eraser: 'Gomma', undo: 'Annulla', redo: 'Ripeti',
    rename: 'Rinomina', del: 'Elimina', sure: 'Eliminare?', yes: 'Elimina', no: 'No', newS: 'Nuovo foglio', saved: 'Salvato', savedLocal: 'Salvato sul dispositivo', saving: 'Salvataggio…', more: 'Altro', tapTip: 'Doppio tocco con la penna: gomma' },
  ja: { cat: '手書き', open: 'ノート', openSub: 'ペンと けしゴム', title: 'ノート', name: 'ノート', pen: 'ペン', eraser: 'けしゴム', undo: 'もどす', redo: 'やりなおす',
    rename: 'なまえ', del: 'けす', sure: 'けしますか？', yes: 'けす', no: 'いいえ', newS: 'あたらしい ノート', saved: 'ほぞん しました', savedLocal: 'この きかいに ほぞん', saving: 'ほぞん中…', more: 'その他', tapTip: 'ペンで ダブルタップ: けしゴム' },
};
const tx = k => (TX[lang()] || TX.it)[k] || TX.it[k];
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const ICP = {
  pen: '<svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 013 3L7 19l-4 1 1-4z"/></svg>',
  eraser: '<svg viewBox="0 0 24 24"><path d="M20 20H9L4 15a2 2 0 010-2.8L13.2 3a2 2 0 012.8 0L21 8a2 2 0 010 2.8L11 20"/><path d="M8.5 9.5l6 6"/></svg>',
  redo: '<svg viewBox="0 0 24 24"><path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 000 11H13"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14"/><path d="M5 12h14"/></svg>',
  more: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/></svg>',
  cloud: '<svg viewBox="0 0 24 24"><path d="M7 18a5 5 0 01-.6-10A6 6 0 0118 9a4.5 4.5 0 01-.5 9z"/><path d="M9.5 13l2 2 3.5-3.5"/></svg>',
  dev: '<svg viewBox="0 0 24 24"><rect x="5" y="2.5" width="14" height="19" rx="2.5"/><path d="M9.5 12l2 2 3.5-3.5"/></svg>',
};

// tratto morbido come gli esercizi (quadratiche sui punti medi)
function ink(x, s, color, w) {
  if (!s.length) return; x.strokeStyle = color; x.fillStyle = color; x.lineWidth = w; x.lineCap = 'round'; x.lineJoin = 'round';
  if (s.length === 1) { x.beginPath(); x.arc(s[0][0], s[0][1], w / 2, 0, 7); x.fill(); return; }
  x.beginPath(); x.moveTo(s[0][0], s[0][1]);
  for (let i = 1; i < s.length - 1; i++) { const mx = (s[i][0] + s[i + 1][0]) / 2, my = (s[i][1] + s[i + 1][1]) / 2; x.quadraticCurveTo(s[i][0], s[i][1], mx, my); }
  const l = s[s.length - 1]; x.lineTo(l[0], l[1]); x.stroke();
}
// distanza punto-segmento e segmento-segmento (per la gomma)
function dps(px, py, ax, ay, bx, by) { const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy; let t = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; return Math.hypot(px - ax - t * dx, py - ay - t * dy); }
function dss(a, b, c, d) {
  const cr = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const d1 = cr(c, d, a), d2 = cr(c, d, b), d3 = cr(a, b, c), d4 = cr(a, b, d);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0;
  return Math.min(dps(a[0], a[1], c[0], c[1], d[0], d[1]), dps(b[0], b[1], c[0], c[1], d[0], d[1]), dps(c[0], c[1], a[0], a[1], b[0], b[1]), dps(d[0], d[1], a[0], a[1], b[0], b[1]));
}
const BB = new WeakMap();
function bbox(s) { let b = BB.get(s); if (b) return b; b = [Infinity, Infinity, -Infinity, -Infinity]; for (const [x, y] of s) { if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; } BB.set(s, b); return b; }
function hits(s, a, b, r) {
  const bb = bbox(s), m = r + INK / 2;
  if (Math.max(a[0], b[0]) < bb[0] - m || Math.min(a[0], b[0]) > bb[2] + m || Math.max(a[1], b[1]) < bb[1] - m || Math.min(a[1], b[1]) > bb[3] + m) return false;
  if (s.length === 1) return dps(s[0][0], s[0][1], a[0], a[1], b[0], b[1]) < m;
  for (let i = 0; i < s.length - 1; i++) if (dss(s[i], s[i + 1], a, b) < m) return true;
  return false;
}
// miniatura (inchiostro scuro su trasparente; nel tema scuro la pagina la inverte)
function thumbOf(strokes) {
  const c = document.createElement('canvas'), w = 150, h = Math.round(w * PH / PW); c.width = w; c.height = h;
  const x = c.getContext('2d'); x.scale(w / PW, w / PW); for (const s of strokes) ink(x, s, '#1C1D24', INK * 2.2);
  try { return c.toDataURL('image/png'); } catch (e) { return ''; }
}
const fmtDate = t => { try { return new Date(t).toLocaleDateString(lang() === 'ja' ? 'ja-JP' : 'it-IT', { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return ''; } };

// ---- elenco dei fogli ----
let L = null; // stato dell'elenco
export function openSheets(go) {
  L = { go, menu: null, confirm: null, renaming: null, thumbs: {} };
  const onSync = () => { FS.pullIdx().then(ch => { if (ch && L) rerender(); }); };
  L.onSync = onSync; addEventListener('jca-sync-ready', onSync);
  onSync();
  go('fx', { render: renderList, leave: () => { if (L) removeEventListener('jca-sync-ready', L.onSync); L = null; } });
}
let lastApp = null;
const rerender = () => { if (lastApp && L) renderList(lastApp); };
function renderList(app) {
  if (!L) return; lastApp = app; style();
  const items = FS.sheets();
  const card = m => {
    const th0 = L.thumbs[m.id] || FS.localThumb(m.id), th = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(th0) ? th0 : '';
    const id = esc(m.id);
    const body = L.confirm === m.id
      ? `<div class="fg-act"><span class="fg-q">${esc(tx('sure'))}</span><button class="btn fg-no" data-id="${id}">${esc(tx('no'))}</button><button class="btn fg-yes" data-id="${id}">${esc(tx('yes'))}</button></div>`
      : L.menu === m.id
        ? `<div class="fg-act"><button class="btn fg-ren" data-id="${id}">${esc(tx('rename'))}</button><button class="btn fg-del" data-id="${id}">${esc(tx('del'))}</button></div>`
        : `<div class="fg-meta">${L.renaming === m.id ? `<input class="fg-in" id="fg-in" maxlength="60" value="${esc(m.name)}" aria-label="${esc(tx('rename'))}">` : `<span class="nm">${esc(m.name)}</span>`}<span class="dt">${esc(fmtDate(m.t))}</span></div>`;
    return `<div class="fg-card" data-id="${id}">
      <button class="fg-th" data-id="${id}" aria-label="${esc(m.name)}">${th ? `<img src="${th}" alt="">` : ''}</button>
      <div class="fg-row">${body}<button class="icon-btn plain fg-more" data-id="${id}" aria-label="${esc(tx('more'))}">${L.menu === m.id || L.confirm === m.id ? IC.close : ICP.more}</button></div>
    </div>`;
  };
  app.innerHTML = `<div class="fg-list">
    <div class="topbar"><button class="icon-btn" id="b-back" aria-label="back">${IC.back}</button><span class="title"><span class="jpt">手書き</span></span><span class="spacer"></span></div>
    <div class="fg-grid">
      <div class="fg-card"><button class="fg-th fg-new" id="fg-new" aria-label="${esc(tx('newS'))}">${ICP.plus}</button><div class="fg-row"><div class="fg-meta"><span class="nm">${esc(tx('newS'))}</span></div></div></div>
      ${items.map(card).join('')}
    </div></div>`;
  $('#b-back').onclick = () => L.go('full');
  $('#fg-new').onclick = () => {
    const n = FS.sheets().length + 1; const m = FS.create(`${tx('name')} ${n}`); openEditor(L.go, m.id);
  };
  $$('.fg-th[data-id]').forEach(b => { b.onclick = () => openEditor(L.go, b.dataset.id); });
  $$('.fg-more').forEach(b => { b.onclick = () => { const id = b.dataset.id; if (L.menu === id || L.confirm === id) { L.menu = L.confirm = null; } else { L.menu = id; L.confirm = null; } L.renaming = null; renderList(app); }; });
  $$('.fg-ren').forEach(b => { b.onclick = () => { L.renaming = b.dataset.id; L.menu = null; renderList(app); const i = $('#fg-in'); if (i) { i.focus(); i.select(); } }; });
  $$('.fg-del').forEach(b => { b.onclick = () => { L.confirm = b.dataset.id; L.menu = null; renderList(app); }; });
  $$('.fg-no').forEach(b => { b.onclick = () => { L.confirm = null; renderList(app); }; });
  $$('.fg-yes').forEach(b => { b.onclick = () => { const id = b.dataset.id; L.confirm = null; FS.remove(id); renderList(app); }; });
  const inp = $('#fg-in');
  if (inp) {
    const done = ok => { if (!L || L.renaming === null) return; const id = L.renaming; L.renaming = null; const v = inp.value.trim(); if (ok && v) FS.rename(id, v); renderList(app); };
    inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); done(true); } else if (e.key === 'Escape') done(false); };
    inp.onblur = () => done(true);
  }
  // miniature che mancano sul dispositivo: dall'account
  for (const m of items) if (!FS.localThumb(m.id) && !(m.id in L.thumbs)) { L.thumbs[m.id] = ''; FS.remoteThumb(m.id).then(t => { if (t && L) { L.thumbs[m.id] = t; rerender(); } }); }
}

// ---- PDF della Lettura: pagine come sfondo, si scrive sopra (tratti salvati per pagina) ----
export const PDFDOCS = {
  hira: { name: 'Hiragana', file: 'pdf/lettura-hiragana.pdf', img: 'pdf/pagine/hiragana-', n: 7 },
  kata: { name: 'Katakana', file: 'pdf/lettura-katakana.pdf', img: 'pdf/pagine/katakana-', n: 8 },
  mix: { name: 'Miste', file: 'pdf/lettura-miste.pdf', img: 'pdf/pagine/miste-', n: 9 },
};
export function openPdf(go, set, page = 1, back) {
  const d = PDFDOCS[set]; if (!d) return;
  const p = Math.min(Math.max(1, page), d.n);
  openEditor(go, `pdf-${set}-${p}`, { set, page: p, doc: d, bg: `${d.img}${p}.jpg`, back: back || (() => go('fullCat', { cat: 'read' })) });
}

// ---- foglio ----
let E = null; // stato del foglio aperto
export function openEditor(go, id, pdf = null) {
  E = { go, id, pdf, strokes: [], hist: [], redo: [], tool: 'pen', cur: null, active: null, activeType: null, erasing: null, last: null, tap: null, status: '', loaded: false, dirty: false, timer: null };
  const e0 = E;
  if (pdf) { const im = new Image(); im.onload = () => { if (E !== e0) return; E.bgImg = im; if (E.c) { redrawBase(); draw(); } }; im.src = pdf.bg; }
  FS.load(id).then(r => { if (E !== e0) return; E.strokes = r.strokes; E.loaded = true; layout(); });
  const onVis = () => { if (document.visibilityState === 'hidden') saveNow(); };
  const onResize = () => { if (E) layout(); };
  E.off = () => { document.removeEventListener('visibilitychange', onVis); removeEventListener('resize', onResize); removeEventListener('pagehide', onVis); };
  document.addEventListener('visibilitychange', onVis); addEventListener('resize', onResize); addEventListener('pagehide', onVis);
  go('fx', { render: renderEditor, leave: () => { if (!e0) return; e0.off(); const cur = E; E = e0; saveNow(); E = cur === e0 ? null : cur; } });
}
function renderEditor(app) {
  if (!E) return; style();
  const tb = (id, ic, lbl, on) => `<button class="icon-btn fg-tool" id="${id}" aria-label="${esc(lbl)}" ${on !== undefined ? `aria-pressed="${on}"` : ''}>${ic}</button>`;
  app.innerHTML = `<div class="fg-ed">
    <div class="fg-bar">
      <button class="icon-btn" id="g-back" aria-label="back">${IC.back}</button>
      <div class="fg-tools">${tb('g-pen', ICP.pen, tx('pen'), E.tool === 'pen')}${tb('g-er', ICP.eraser, tx('eraser'), E.tool === 'erase')}<span class="fg-sep"></span>${tb('g-undo', IC.undo, tx('undo'))}${tb('g-redo', ICP.redo, tx('redo'))}</div>
      <span class="fg-st" id="g-st" role="status"></span>
    </div>${E.pdf ? `<div class="fg-pdfbar"><button class="btn" id="g-prev" ${E.pdf.page <= 1 ? 'disabled' : ''}>‹</button><span class="fg-pg"><b>PDF ${esc(E.pdf.doc.name)}</b> ${E.pdf.page} / ${E.pdf.doc.n}</span><button class="btn" id="g-next" ${E.pdf.page >= E.pdf.doc.n ? 'disabled' : ''}>›</button><a class="btn" id="g-dl" href="${E.pdf.doc.file}" target="_blank" rel="noopener" download>Scarica</a></div>` : ''}
    <div class="fg-wrap" id="g-wrap"><canvas class="fg-page" id="g-cv"></canvas></div>
  </div>`;
  $('#g-back').onclick = () => { if (E.pdf) { E.pdf.back(); return; } const g = E.go; openSheets(g); };
  if (E.pdf) {
    const pg = d => { const { go, pdf } = E; openPdf(go, pdf.set, pdf.page + d, pdf.back); };
    $('#g-prev').onclick = () => pg(-1); $('#g-next').onclick = () => pg(1);
  }
  $('#g-pen').onclick = () => setTool('pen');
  $('#g-er').onclick = () => setTool('erase');
  $('#g-undo').onclick = undo; $('#g-redo').onclick = redo;
  E.c = $('#g-cv'); E.ctx = E.c.getContext('2d'); E.base = document.createElement('canvas');
  wire(E.c);
  layout(); setStatus(E.status); tools();
}
function tools() {
  if (!E || !$('#g-pen')) return;
  $('#g-pen').setAttribute('aria-pressed', E.tool === 'pen'); $('#g-er').setAttribute('aria-pressed', E.tool === 'erase');
  $('#g-undo').disabled = !E.hist.length; $('#g-redo').disabled = !E.redo.length;
  E.c.classList.toggle('erase', E.tool === 'erase');
}
function setTool(t) { E.tool = t; tools(); }
function setStatus(s) {
  if (!E) return; E.status = s; const el = $('#g-st'); if (!el) return;
  el.innerHTML = s === 'ok' ? ICP.cloud : s === 'local' ? ICP.dev : s === 'saving' ? '<span class="fg-dot"></span>' : '';
  el.title = s === 'ok' ? tx('saved') : s === 'local' ? tx('savedLocal') : s === 'saving' ? tx('saving') : '';
  el.className = 'fg-st ' + s;
}
function layout() {
  if (!E || !E.c || !E.c.isConnected) return;
  const wrap = $('#g-wrap'), w = Math.max(200, wrap.clientWidth);
  const top = wrap.getBoundingClientRect().top + scrollY;
  const h = Math.max(260, innerHeight - Math.max(0, top) - 14);
  // con la Pencil: pagina larga quanto lo schermo e le dita scorrono (come un quaderno); senza: pagina intera visibile
  const scroll = device.pencilOnly && w / PW > (h / PH) * 1.15;
  E.c.classList.toggle('scroll', scroll);
  const sc = scroll ? Math.min(w, 960) / PW : Math.min(w / PW, h / PH), cw = Math.floor(PW * sc), ch = Math.floor(PH * sc), dpr = devicePixelRatio || 1;
  E.c.style.width = cw + 'px'; E.c.style.height = ch + 'px';
  E.c.width = Math.round(cw * dpr); E.c.height = Math.round(ch * dpr);
  E.base.width = E.c.width; E.base.height = E.c.height; E.k = E.c.width / PW;
  redrawBase(); draw();
}
function redrawBase() {
  const x = E.base.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, E.base.width, E.base.height);
  if (E.pdf) { x.fillStyle = '#fff'; x.fillRect(0, 0, E.base.width, E.base.height); if (E.bgImg) x.drawImage(E.bgImg, 0, 0, E.base.width, E.base.height); }
  x.setTransform(E.k, 0, 0, E.k, 0, 0); const col = inkCol(); for (const s of E.strokes) ink(x, s, col, INK);
}
const inkCol = () => (E && E.pdf ? '#1B3A8C' : css('--ink'));
function addBase(s) { const x = E.base.getContext('2d'); x.setTransform(E.k, 0, 0, E.k, 0, 0); ink(x, s, inkCol(), INK); }
function draw() {
  if (!E || !E.ctx) return; const x = E.ctx; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, E.c.width, E.c.height);
  x.drawImage(E.base, 0, 0);
  x.setTransform(E.k, 0, 0, E.k, 0, 0);
  if (E.cur) ink(x, E.cur, inkCol(), INK);
  if (E.erasing && E.last) { x.save(); x.strokeStyle = css('--muted'); x.lineWidth = 1.5; x.beginPath(); x.arc(E.last[0], E.last[1], ER, 0, 7); x.stroke(); x.restore(); }
}
function change(prev) { E.hist.push(prev); if (E.hist.length > 300) E.hist.shift(); E.redo = []; tools(); dirty(); }
function undo() { if (!E.hist.length) return; E.redo.push(E.strokes); E.strokes = E.hist.pop(); redrawBase(); draw(); tools(); dirty(); }
function redo() { if (!E.redo.length) return; E.hist.push(E.strokes); E.strokes = E.redo.pop(); redrawBase(); draw(); tools(); dirty(); }
function dirty() { E.dirty = true; setStatus('saving'); clearTimeout(E.timer); E.timer = setTimeout(saveNow, 1500); }
function saveNow() {
  const e = E; if (!e || !e.dirty || !e.loaded) return; clearTimeout(e.timer); e.dirty = false;
  const strokes = e.strokes;
  return FS.store(e.id, strokes, e.pdf ? '' : thumbOf(strokes)).then(r => { if (E === e && !e.dirty) setStatus(r); });
}
function wire(c) {
  const pt = ev => { const r = c.getBoundingClientRect(); const k = PW / r.width; return [Math.round((ev.clientX - r.left) * k * 2) / 2, Math.round((ev.clientY - r.top) * k * 2) / 2]; };
  const eraseSeg = (a, b) => {
    const keep = E.strokes.filter(s => !hits(s, a, b, ER));
    if (keep.length !== E.strokes.length) { if (!E.erasing.prev) E.erasing.prev = E.strokes; E.strokes = keep; redrawBase(); }
  };
  c.addEventListener('pointerdown', e => {
    if (!E.loaded) return;
    const touch = e.pointerType === 'touch';
    if (touch && (device.pencilOnly || E.activeType === 'pen')) return; // appoggio del palmo con la Pencil
    if (e.pointerType === 'pen' && !device.pencilOnly && !device.penSeen) { device.penSeen = true; device.pencilOnly = true; saveDevice(); toast(tx('tapTip')); E.relayout = true; }
    if (E.active !== null) {
      if (e.pointerType === 'pen' && E.activeType === 'touch') { E.cur = null; if (E.erasing && E.erasing.prev) { E.strokes = E.erasing.prev; redrawBase(); } E.erasing = null; E.active = null; }
      else { if (touch && E.activeType === 'touch') { E.cur = null; E.active = null; E.activeType = null; draw(); } return; } // seconda dita: non disegna
    }
    e.preventDefault();
    E.active = e.pointerId; E.activeType = e.pointerType;
    try { c.setPointerCapture(e.pointerId); } catch (_) {}
    const p = pt(e); E.last = p; E.down = { t: performance.now(), p, far: 0, snap: E.strokes, hlen: E.hist.length };
    const er = E.tool === 'erase' || (e.buttons & 32); // tasto gomma delle penne per PC
    if (er) { E.erasing = { prev: null }; eraseSeg(p, p); } else E.cur = [p];
    draw();
  });
  c.addEventListener('pointermove', e => {
    if (e.pointerId !== E.active) return; e.preventDefault();
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of (evs.length ? evs : [e])) {
      const p = pt(ev); E.down.far = Math.max(E.down.far, Math.hypot(p[0] - E.down.p[0], p[1] - E.down.p[1]));
      if (E.erasing) eraseSeg(E.last, p); else if (E.cur) { const l = E.cur[E.cur.length - 1]; if (l[0] !== p[0] || l[1] !== p[1]) E.cur.push(p); }
      E.last = p;
    }
    draw();
  });
  const end = e => {
    if (e.pointerId !== E.active) return;
    const cancel = e.type === 'pointercancel', d = E.down;
    if (E.erasing) { if (E.erasing.prev) change(E.erasing.prev); E.erasing = null; }
    else if (E.cur && !cancel) { const s = E.cur; const prev = E.strokes; E.strokes = prev.concat([s]); addBase(s); change(prev); }
    E.cur = null; E.active = null; const type = E.activeType; E.activeType = null;
    // doppio tocco con la punta della Pencil: penna <-> gomma (i due tocchi non lasciano segni)
    if (type === 'pen' && !cancel && d && performance.now() - d.t < 260 && d.far < 9) {
      const now = performance.now(), tp = E.tap;
      if (tp && now - tp.t < 420 && Math.hypot(d.p[0] - tp.p[0], d.p[1] - tp.p[1]) < 70) {
        E.tap = null; E.strokes = tp.snap; E.hist.length = Math.min(E.hist.length, tp.hlen); E.redo = [];
        redrawBase(); setTool(E.tool === 'erase' ? 'pen' : 'erase'); dirty();
      } else E.tap = { t: now, p: d.p, snap: d.snap, hlen: d.hlen };
    } else E.tap = null;
    if (E.relayout) { E.relayout = false; layout(); }
    draw();
  };
  c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
  ['touchstart', 'touchmove'].forEach(t => c.addEventListener(t, e => { if (!c.classList.contains('scroll') || [...e.changedTouches].some(t => t.touchType === 'stylus')) e.preventDefault(); }, { passive: false }));
  c.addEventListener('contextmenu', e => e.preventDefault());
}

let cssDone = false;
function style() {
  if (cssDone) return; cssDone = true;
  const s = document.createElement('style');
  s.textContent = `
.fg-list{max-width:940px;margin:0 auto}
.fg-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:16px}
@media (min-width:700px){.fg-grid{grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:20px}}
.fg-card{display:flex;flex-direction:column;gap:6px;min-width:0}
.fg-th{display:flex;align-items:center;justify-content:center;aspect-ratio:1000/1414;width:100%;border-radius:14px;background:var(--surface);border:1px solid var(--line);overflow:hidden;padding:0}
.fg-th img{width:100%;height:100%;object-fit:contain;display:block}
:root[data-theme="dark"] .fg-th img{filter:invert(.92)}
.fg-new{color:var(--accent);border-style:dashed}.fg-new svg{width:40px;height:40px}
.fg-row{display:flex;align-items:center;gap:4px;min-height:44px}
.fg-row .icon-btn{width:40px;height:40px}
.fg-meta{flex:1;min-width:0;display:flex;flex-direction:column;line-height:1.2;padding-left:2px}
.fg-meta .nm{font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fg-meta .dt{font-size:.8rem;color:var(--muted)}
.fg-in{width:100%;min-height:36px;border-radius:10px;border:1px solid var(--accent);background:var(--bg);color:var(--ink);font:inherit;padding:0 8px}
.fg-act{flex:1;min-width:0;display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.fg-act .btn{min-height:36px;padding:0 10px;font-size:.88rem}
.fg-act .fg-del,.fg-act .fg-yes{color:var(--bad)}
.fg-q{font-size:.88rem;font-weight:600}
.fg-ed{display:flex;flex-direction:column;gap:10px;margin-top:-14px}
.fg-bar{display:grid;grid-template-columns:48px 1fr 48px;align-items:center;gap:8px}
.fg-tools{justify-self:center;display:flex;align-items:center;gap:6px;padding:4px;border-radius:16px;background:var(--surface);border:1px solid var(--line)}
.fg-tools .icon-btn{border-color:transparent;background:transparent}
.fg-tools .icon-btn[aria-pressed="true"]{background:var(--accent);color:var(--accent-ink)}
.fg-sep{width:1px;height:28px;background:var(--line);margin:0 2px}
.fg-st{display:flex;align-items:center;justify-content:center;width:48px;height:48px;color:var(--muted)}
.fg-st.ok{color:var(--ok)}
.fg-dot{width:8px;height:8px;border-radius:50%;background:var(--muted);opacity:.6}
.fg-wrap{display:flex;justify-content:center}
canvas.fg-page{display:block;background:var(--surface);border:1px solid var(--line);border-radius:10px;box-shadow:0 2px 14px rgba(0,0,0,.06);touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;cursor:crosshair}
canvas.fg-page.erase{cursor:cell}
.fg-pdfbar{display:flex;align-items:center;justify-content:center;gap:8px;flex-wrap:wrap}.fg-pdfbar .btn{min-height:44px;min-width:48px;font-size:1.1rem;text-decoration:none;color:inherit}.fg-pdfbar #g-dl{color:var(--accent);font-weight:700}.fg-pg{min-width:150px;text-align:center}
canvas.fg-page.scroll{touch-action:pan-y}
`;
  document.head.appendChild(s);
}
// per i test automatici
window.JCA_FS = FS;
window.JCA_FG = () => E && { id: E.id, n: E.strokes.length, tool: E.tool, hist: E.hist.length, redo: E.redo.length, status: E.status, loaded: E.loaded };

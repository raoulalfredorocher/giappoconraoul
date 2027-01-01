// Offline e avvio veloce.
// - app.js?v=<hash> e i dati con ?v=<hash>: URL immutabili, dalla cache (rete solo la prima volta).
// - font e Firebase (gstatic): dalla cache KEEP, che NON si svuota a ogni versione dell'app.
// - pagina e il resto: dalla rete con timeout di 3 s (aggiornamenti subito), poi dalla cache se la rete manca o è lenta.
const V='jca-b2619875';
const KEEP='jca-static-938c9784';
const SHELL=['./','index.html','app.js','config.js','auth.js','manifest.webmanifest','icons/icon-192.png'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL)).catch(()=>{}));});
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k!==V&&k!==KEEP&&!k.startsWith('jca-asr'))await caches.delete(k);await self.clients.claim();})()));
const withTimeout=(p,ms)=>Promise.race([p,new Promise((_,rej)=>setTimeout(()=>rej(new Error('timeout')),ms))]);
async function cacheFirst(name,r){const c=await caches.open(name);const hit=await c.match(r);if(hit)return hit;const res=await fetch(r);if(res.ok||res.type==='opaque')c.put(r,res.clone());return res;}
async function netFirst(r,u){const c=await caches.open(V),keep=!u.searchParams.has('u'); /* ?u= = controllo aggiornamenti: non si salva */
  const net=fetch(r,{cache:'no-cache'});
  try{const res=await withTimeout(net,3000);if(res.ok&&keep)c.put(r,res.clone());return res;}
  catch(x){const hit=(await c.match(r,{ignoreSearch:true}))||(r.mode==='navigate'&&await c.match('index.html'));
    if(hit){net.then(res=>{if(res.ok&&keep)c.put(r,res);}).catch(()=>{});return hit;}
    return net;}}
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET')return;const u=new URL(r.url);
  const lib=u.hostname==='www.gstatic.com'||u.hostname==='fonts.googleapis.com'||u.hostname==='fonts.gstatic.com';
  if(u.origin!==location.origin&&!lib)return;
  if(u.pathname.endsWith('.pdf')||u.pathname.includes('/audio/')||u.pathname.includes('/asr/'))return; // audio: lo gestisce il browser (Safari vuole le richieste parziali)
  if(lib){e.respondWith(cacheFirst(KEEP,r));return;}
  const ver=u.searchParams.has('v');
  if(ver&&u.pathname.endsWith('/app.js')){e.respondWith(cacheFirst(V,r));return;}
  if(ver&&/\/(app\/data|data\/strokes)\/[^/]+\.json$/.test(u.pathname)){e.respondWith(cacheFirst(KEEP,r));return;}
  e.respondWith(netFirst(r,u));});

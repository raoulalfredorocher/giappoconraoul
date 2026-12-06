// PDF della Lettura dentro l'app: pagine, scrittura sopra, salvataggio, Indietro. Uso: python3 -m http.server 8765, poi node test/lettura-pdf.js
const { chromium } = require('playwright');
(async () => { const b = await chromium.launch(); let fail=0; const ok=(c,m)=>{console.log(c?'  ✓':'  ✗',m); if(!c)fail++;};
for (const [n, vp, touch] of [['iphone',{width:390,height:664},true],['ipad',{width:820,height:1106},true],['pc',{width:1366,height:800},false]]) {
 const ctx = await b.newContext({viewport:vp, hasTouch:touch}); await ctx.route(/gstatic|googleapis/, r=>r.abort()); await ctx.addInitScript(()=>{window.HIRA_FIREBASE=null});
 const pg = await ctx.newPage(); const errs=[]; pg.on('pageerror',e=>errs.push(e.message)); console.log(n);
 await pg.goto('http://localhost:8765/'); await pg.click('#h-full'); await pg.click('#f-read'); await pg.waitForSelector('#fp-0');
 await pg.click('#fp-0'); await pg.waitForSelector('#g-cv'); await pg.waitForTimeout(600);
 ok((await pg.textContent('.fg-pg')).includes('1 / 7'), 'PDF Hiragana pagina 1/7 dentro l\'app');
 const px = await pg.evaluate(()=>{const c=document.querySelector('#g-cv');const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let dark=0;for(let i=0;i<d.length;i+=40)if(d[i]<120)dark++;return dark});
 ok(px>100, 'pagina del PDF disegnata ('+px+')');
 await pg.screenshot({path:`/tmp/s/${n}-pdf1.png`});
 const r = await pg.$eval('#g-cv', c=>{const b=c.getBoundingClientRect();return {x:b.x,y:b.y,w:b.width,h:b.height}});
 await pg.mouse.move(r.x+r.w*0.3, r.y+r.h*0.5); await pg.mouse.down(); for(let i=1;i<10;i++) await pg.mouse.move(r.x+r.w*(0.3+i*0.02), r.y+r.h*(0.5+i*0.01)); await pg.mouse.up();
 await pg.waitForTimeout(300); ok((await pg.evaluate(()=>window.JCA_FG().n))===1, 'tratto scritto sopra');
 await pg.click('#g-next'); await pg.waitForSelector('#g-cv'); await pg.waitForTimeout(300);
 ok((await pg.textContent('.fg-pg')).includes('2 / 7'), 'pagina 2');
 ok(!!(await pg.evaluate(()=>localStorage.getItem('jca-foglio-pdf-hira-1'))), 'tratti pagina 1 salvati');
 await pg.click('#g-prev'); await pg.waitForTimeout(500); ok((await pg.evaluate(()=>window.JCA_FG().n))===1, 'tratto ritrovato su pagina 1');
 ok(await pg.$eval('#g-dl', a=>a.getAttribute('href')==='pdf/lettura-hiragana.pdf'), 'Scarica presente');
 await pg.click('#g-back'); await pg.waitForSelector('#fp-0'); ok(true, 'Indietro torna al menu Lettura');
 await pg.click('#fi-read-kata'); await pg.waitForSelector('#r-pdf'); await pg.click('#r-pdf'); await pg.waitForSelector('.fg-pg');
 ok((await pg.textContent('.fg-pg')).includes('Katakana'), 'PDF dalla sezione Katakana');
 await pg.click('#g-back'); await pg.waitForSelector('#r-pdf'); ok(true,'Indietro torna alla sezione');
 ok(!errs.length, 'nessun errore '+errs.join('|'));
 await pg.click('#r-back'); await pg.waitForSelector('#fp-0'); await pg.screenshot({path:`/tmp/s/${n}-menu.png`});
 await ctx.close(); }
await b.close(); console.log('fail',fail); })();

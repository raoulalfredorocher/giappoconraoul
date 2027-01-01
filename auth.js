// Accesso con Google e sincronizzazione Firestore (file esterno: la Content Security Policy non ammette script inline).
// Account Firebase: progetto "giappoconraoul". Dati in users/{uid}/hiragana/japan
const cfg=window.HIRA_FIREBASE;
if(cfg&&cfg.apiKey){
  const V='https://www.gstatic.com/firebasejs/12.19.0/';
  const $=id=>document.getElementById(id),box=$('login'),err=$('login-err');
  try{
    const [{initializeApp},A,F]=await Promise.all([import(V+'firebase-app.js'),import(V+'firebase-auth.js'),import(V+'firebase-firestore-lite.js')]);
    const app=initializeApp(cfg),auth=A.getAuth(app),db=F.getFirestore(app);
    const MSG={'auth/invalid-credential':'Email o password sbagliate.','auth/wrong-password':'Password sbagliata.','auth/user-not-found':'Nessun account con questa email.','auth/email-already-in-use':'Esiste già un account con questa email: usa Accedi.','auth/weak-password':'Password troppo corta: almeno 6 caratteri.','auth/invalid-email':'Email non valida.','auth/network-request-failed':'Sei senza rete. Riprova, o continua senza account.','auth/too-many-requests':'Troppi tentativi. Riprova tra qualche minuto.'};
    // Google. iPad e app dall'icona Home: Safari isola la memoria di firebaseapp.com (popup/redirect di Firebase
    // falliscono con "missing initial state"), quindi accesso Google diretto che torna su questa stessa pagina.
    // Altrove: popup (redirect solo se il popup è bloccato).
    const GMSG={'auth/operation-not-allowed':'Accesso con Google non ancora attivo.','auth/unauthorized-domain':'Accesso con Google non ancora attivo per questo sito.','auth/network-request-failed':MSG['auth/network-request-failed'],'auth/popup-blocked':'Il browser ha bloccato la finestra di Google. Tocca di nuovo.'};
    const gErr=x=>{if(['auth/popup-closed-by-user','auth/cancelled-popup-request','auth/user-cancelled'].includes(x.code))return;err.textContent=GMSG[x.code]||MSG[x.code]||'Non riuscito ('+(x.code||'errore')+').';};
    const UA=navigator.userAgent,IPAD=/iPad/.test(UA)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1),IOS=IPAD||/iP(hone|od)/.test(UA);
    const HOME=(()=>{try{return navigator.standalone===true||matchMedia('(display-mode: standalone)').matches;}catch(e){return false;}})();
    const DIRECT=!!cfg.googleClientId&&(IPAD||(IOS&&HOME));
    const OK='jca-oauth',RET=location.origin+location.pathname;
    const rnd=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
    const direct=()=>{const st={state:rnd(),nonce:rnd(),t:Date.now()};try{localStorage.setItem(OK,JSON.stringify(st));}catch(e){}
      const q=new URLSearchParams({client_id:cfg.googleClientId,redirect_uri:RET,response_type:'id_token',scope:'openid email profile',nonce:st.nonce,state:st.state,prompt:'select_account'});
      location.assign('https://accounts.google.com/o/oauth2/v2/auth?'+q);};
    const back=new URLSearchParams(location.hash.slice(1));
    if(back.has('state')&&(back.has('id_token')||back.has('error'))){
      history.replaceState(null,'',RET+location.search);
      let st=null;try{st=JSON.parse(localStorage.getItem(OK));localStorage.removeItem(OK);}catch(e){}
      const tok=back.get('id_token');
      if(!tok){if(back.get('error')!=='access_denied')err.textContent='Non riuscito ('+back.get('error')+').';}
      else if(!st||st.state!==back.get('state')||Date.now()-st.t>6e5)err.textContent='Accesso scaduto. Tocca di nuovo.';
      else{let n=null;try{n=JSON.parse(atob(tok.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).nonce;}catch(e){}
        if(n!==st.nonce)err.textContent='Accesso non valido. Tocca di nuovo.';
        else A.signInWithCredential(auth,A.GoogleAuthProvider.credential(tok)).catch(gErr);}
    }
    $('login-google').onclick=async()=>{err.textContent='';if(DIRECT)return direct();
      const g=new A.GoogleAuthProvider();g.setCustomParameters({prompt:'select_account'});
      try{await A.signInWithPopup(auth,g);}catch(x){
        if(!IOS&&['auth/popup-blocked','auth/operation-not-supported-in-this-environment','auth/web-storage-unsupported'].includes(x.code)){try{await A.signInWithRedirect(auth,g);}catch(y){gErr(y);}}
        else gErr(x);}};
    if(!DIRECT)A.getRedirectResult(auth).catch(gErr);
    $('login-form').onsubmit=e=>e.preventDefault();
    window.JCA_AUTH={email:null,show:()=>{box.hidden=false;},signOut:()=>A.signOut(auth)};
    A.onAuthStateChanged(auth,u=>{
      window.JCA_AUTH.email=u?u.email:null;
      if(u){const ref=F.doc(db,'users',u.uid,'hiragana','japan');
        window.JCA_SYNC={get:async()=>{const s=await F.getDoc(ref);return s.exists()?s.data():null;},set:d=>F.setDoc(ref,d)};
        const dref=id=>F.doc(db,'users',u.uid,'hiragana',id);
        window.JCA_DOCS={get:async id=>{const s=await F.getDoc(dref(id));return s.exists()?s.data():null;},set:(id,d)=>F.setDoc(dref(id),d),del:id=>F.deleteDoc(dref(id))};
        box.hidden=true;dispatchEvent(new Event('jca-sync-ready'));}
      else{window.JCA_SYNC=null;window.JCA_DOCS=null;dispatchEvent(new Event('jca-signed-out'));box.hidden=false;}
    });
  }catch(e){console.warn('Firebase non raggiungibile: si lavora sul dispositivo',e);}
}

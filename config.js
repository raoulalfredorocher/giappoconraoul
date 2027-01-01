// Anti-clickjacking: l'app non si apre dentro un iframe di un altro sito.
if (window.top !== window.self) { document.documentElement.style.display = 'none'; try { window.top.location = window.self.location.href; } catch (e) {} }
// Configurazione web di Firebase (non è un segreto: serve al browser; i dati sono protetti dalle regole Firestore).
// Se è null l'app funziona senza account, con i progressi solo sul dispositivo.
window.HIRA_FIREBASE = {
  apiKey: "AIzaSyB83_N6j9L0NDu7a6cg0Hh6WSDwd0g2-g0",
  authDomain: "giappoconraoul.firebaseapp.com",
  projectId: "giappoconraoul",
  storageBucket: "giappoconraoul.firebasestorage.app",
  messagingSenderId: "894282248955",
  appId: "1:894282248955:web:27c3b3ed178c74123e765e",
  // Client OAuth web di Google (pubblico) per l'accesso diretto su iPad / app dall'icona Home.
  googleClientId: "894282248955-g0kjgjpl9tvfn6a3faa9a6u0iea5atsr.apps.googleusercontent.com"
};

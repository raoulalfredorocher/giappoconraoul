// Lettura: adattatore sul modulo unico del microfono (voice-in.js).
// hear() risolve con { ok, got, audio, code } oppure null se nel frattempo la schermata è cambiata.
import { listen, micEnter, micLeave as leave, micOk, IOS, STANDALONE } from './voice-in.js';
export { micEnter, micOk, IOS, STANDALONE };
export function micLeave() { leave(); }
const CODE = { denied: 'not-allowed', busy: 'audio-capture', net: 'network', noSR: 'nosr', load: 'load' };
export async function hear({ test, onState = () => {}, onHeard = () => {}, targets = [], sentence = true }) {
  const r = await listen({ match: (alts, fin) => test(alts, fin !== false), targets, sentence, onState, onHeard });
  if (r.err === 'cancel') return null;
  return { ok: r.ok, got: r.got, audio: r.audio, code: CODE[r.err] || '' };
}

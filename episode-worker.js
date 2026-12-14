// Web Worker (module) that builds a 3D episode off the page's thread: building takes seconds to tens of seconds (it generates many 3D conformers).
// The page sends { type: 'build', smiles, reagent, opts } and gets back { type: 'progress', text } while it works, then one of
//   { type: 'done', episode }   { type: 'unsupported', message }   { type: 'error', message }
// To cancel, the page terminates the worker. The chemistry is episode-core.js; this file only loads OpenChemLib and the data files.
import * as OCL from './openchemlib.js';
import { buildEpisode, Unsupported } from './episode-core.js';

let ready = null;
function load(){
  if (!ready) ready = (async () => {
    await OCL.Resources.registerFromUrl(new URL('./resources.json', import.meta.url).href);
    const get = (p) => fetch(new URL(p, import.meta.url)).then((r) => r.json());
    const [rules, cat, additions, texts] = await Promise.all(['./data/rules.json', './data/reagents.json', './data/additions.json', './data/mech-text.json'].map(get));
    return { rules, cat, additions, texts };
  })();
  return ready;
}

self.onmessage = async (e) => {
  const m = e.data;
  if (!m || m.type !== 'build') return;
  try {
    self.postMessage({ type: 'progress', text: 'Loading the engine' });
    const data = await load();
    const episode = await buildEpisode(OCL, data, m.smiles, m.reagent, { ...m.opts, onProgress: (text) => self.postMessage({ type: 'progress', text }) });
    self.postMessage({ type: 'done', episode });
  } catch (err) {
    self.postMessage(err instanceof Unsupported ? { type: 'unsupported', message: err.message } : { type: 'error', message: String(err && err.message || err) });
  }
};

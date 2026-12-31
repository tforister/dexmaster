import { init, DB, load, rotationsNow } from './db.js';
import { $, $$, esc, closeAll, toast } from './ui.js';
import { store } from './store.js';
import home from './views/home.js'; import battle from './views/battle.js'; import meta from './views/meta.js'; import add from './views/add.js'; import box from './views/box.js'; import ask from './views/ask.js'; import more from './views/more.js';
const V = { home, battle, meta, add, ask, box, more };
const view = $('#view'); let cur;
export function go(h) { if (location.hash === '#' + h) route(); else location.hash = h; }
function route() {
  closeAll();
  const [v, ...rest] = (location.hash.slice(1) || 'home').split('-'), k = V[v] ? v : 'home';
  $$('#nav a').forEach(a => a.dataset.v === (k === 'meta' ? 'battle' : k) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  cur?.leave?.(); cur = V[k]; document.documentElement.removeAttribute('data-lg'); view.innerHTML = ''; scrollTo(0, 0);
  Promise.resolve(cur.show(view, rest.join('-'))).then(() => $('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--lg').trim()).catch(fail);
}
function fail(e) { console.error(e); view.innerHTML = `<div class="empty" style="padding-top:26vh"><h3>This screen didn’t load</h3><p>${esc(e.message || e)}</p><button class="btn pri" onclick="location.reload()">Try again</button></div>`; }
store.onfull = () => toast('This browser is out of storage. Export a backup from Tools.');
init().then(() => {
  addEventListener('hashchange', route); route();
  // Save this week's and next week's formats for offline use, one at a time, once the first screen is up.
  setTimeout(async () => { const { cur, next } = rotationsNow(), f = new Set([cur, next[0]].filter(Boolean).flatMap(r => r.formats).filter(x => DB.formats.has(x))); for (const x of [...[...f].map(i => `formats/${i}.json`), 'raids.json', 'events.json', 'rocket.json', 'guide.json', 'guide-notes.json', 'field.json']) await load(x).catch(() => { }); }, 5000);
}).catch(fail);
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').then(r => {
    r.addEventListener('updatefound', () => { const n = r.installing; n?.addEventListener('statechange', () => { if (n.state === 'installed' && navigator.serviceWorker.controller) toast('DexMaster was updated. Reopen it to use the new version.'); }); });
  }).catch(() => { });
}
navigator.storage?.persist?.().catch?.(() => { });

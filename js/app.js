import { init, DB, load, rotationsNow } from './db.js';
import { $, $$, esc, closeAll, toast, sheet } from './ui.js';
import { VERSION, NEWS } from './news.js';
import { caught } from './report.js';
import { store } from './store.js'; import { tagName } from './boxlogic.js'; import { rename } from './storage.js'; import { watch } from './backup.js'; import { evalSoon } from './views/box.js';
import home from './views/home.js'; import battle from './views/battle.js'; import meta from './views/meta.js'; import add from './views/add.js'; import box from './views/box.js'; import ask from './views/ask.js'; import more from './views/more.js'; import raids from './views/raids.js';
const V = { home, battle, meta, raids, add, ask, box, more };
const view = $('#view'); let cur;
export function go(h) { if (location.hash === '#' + h) route(); else location.hash = h; }
function route() {
  closeAll(); const old = location.hash.match(/^#(?:battle-(raids|max|raid~\w+|max~\w+)|more-(raids))$/); if (old) { const x = old[1] || ''; history.replaceState(null, '', '#raids' + (x.startsWith('raid~') ? '-boss' + x.slice(4) : x.startsWith('max') ? '-' + x : '')); } // links from before Raids had its own page
  const [v, ...rest] = (location.hash.slice(1) || 'home').split('-'), k = V[v] ? v : 'home';
  $$('#nav a').forEach(a => a.dataset.v === (k === 'meta' || k === 'raids' ? 'battle' : k) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  cur?.leave?.(); cur = V[k]; document.documentElement.removeAttribute('data-lg'); view.innerHTML = ''; scrollTo(0, 0);
  Promise.resolve(cur.show(view, rest.join('-'))).then(() => $('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--lg').trim()).catch(fail);
}
addEventListener('error', e => { if (e.message && !/ResizeObserver/.test(e.message)) caught(e.error || e.message); }); addEventListener('unhandledrejection', e => { if (e.reason?.name !== 'AbortError') caught(e.reason); }); // kept for a report, on this phone only
function fail(e) { console.error(e); caught(e); view.innerHTML = `<div class="empty" style="padding-top:26vh"><h3>This screen didn’t load</h3><p>${esc(e.message || e)}</p><button class="btn pri" onclick="location.reload()">Try again</button><button class="btn" id="rp" style="margin-top:10px">Report it</button></div>`; $('#rp', view).onclick = () => import('./views/report.js').then(m => m.reportSheet({ kind: 'crash' })); }
/* Tags read wrong from a screenshot, and a switch from 6.7 that meant the opposite of what it looked like. */
function tidyTags() { const T = store.settings.tags, map = Object.fromEntries(T.filter(t => tagName(t.n) !== t.n).map(t => [t.n, tagName(t.n)])); if (!Object.keys(map).length && !store.settings.goTags) return; delete store.settings.goTags; rename(map); }
watch(); store.onfull = () => toast('This browser is out of storage. Save a backup from Tools.');
init().then(() => {
  DB.candy = store.candy; tidyTags();
  addEventListener('hashchange', route); route(); if (!store.settings.seen && !store.box.length && !store.mem.length) { store.settings.seen = VERSION; store.save('settings'); } setTimeout(() => { if (!location.hash || location.hash === '#home') whatsNew(); }, 900);
  if (store.box.length) setTimeout(() => evalSoon(), 300); // ready before Box or Battle is opened
  // Save this week's and next week's formats for offline use, one at a time, once the first screen is up.
  setTimeout(async () => { const { cur, next } = rotationsNow(), f = new Set([cur, next[0]].filter(Boolean).flatMap(r => r.formats).filter(x => DB.formats.has(x))); for (const x of [...[...f].map(i => `formats/${i}.json`), 'raids.json', 'events.json', 'rocket.json', 'guide.json', 'guide-notes.json', 'field.json']) await load(x).catch(() => { }); }, 5000);
}).catch(fail);
/* An update downloads in the background. This says so, and offers to switch right away. */
let asked = false;
function updateReady() { if (asked) return; asked = true; const show = () => sheet('A new version is ready', `<div class="pad" style="display:grid;gap:12px"><p>Close DexMaster completely and open it again to get it. Swipe up from the bottom of the screen, then swipe the app away. Or do it from here.</p><button class="btn pri" id="un">Update now</button><button class="btn" data-close>Later</button></div>`, s => { $('#un', s.el).onclick = () => location.reload(); }); const quiet = () => !$('#sheet-root').children.length && !$('#stop') && !document.activeElement?.matches?.('input,textarea'); if (quiet()) show(); else { const t = setInterval(() => { if (quiet()) { clearInterval(t); show(); } }, 3000); } } // never in the middle of a scan or a message
/* After the switch: what's new and where it is. Someone brand new doesn't need a list of changes. */
export function whatsNew(all) {
  const seen = store.settings.seen, num = v => String(v || '0').split('.').reduce((s, x) => s * 1000 + +x, 0); if (!all) { if (seen === VERSION) return; store.settings.seen = VERSION; store.save('settings'); }
  const l = NEWS.filter(n => all || num(n.v) > num(seen)).slice(0, all ? 9 : 2); if (!l.length) return;
  sheet(`What’s new in ${l[0].v}`, l.map((n, k) => `${k ? `<div class="sec"><h2>${n.v}</h2></div>` : ''}<div class="rows">${n.items.map(([t, d, go, at]) => `<a class="sp" href="${go}"><span class="t"><b>${esc(t)}</b><small>${esc(d)}</small><small class="where">${esc(at)}</small></span><span class="tag b">Show me</span></a>`).join('')}</div>`).join('') + '<div class="pad" style="margin-top:14px"><button class="btn block" data-close>Got it</button></div>');
}
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').then(r => {
    const watch = n => n?.addEventListener('statechange', () => { if (n.state === 'installed' && navigator.serviceWorker.controller) updateReady(); });
    watch(r.installing); r.addEventListener('updatefound', () => watch(r.installing));
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') r.update().catch(() => { }); }); // iPhones keep the app in memory for days
  }).catch(() => { });
}
navigator.storage?.persist?.().catch?.(() => { });

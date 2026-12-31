/* Offline support. App files: cached copy first, refreshed in the background. Data: network first so rankings stay current. */
const V = 'dm-v5.0.0', DATA = 'dm-data';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'css/app.css', 'js/app.js', 'js/db.js', 'js/calc.js', 'js/team.js', 'js/boxlogic.js', 'js/store.js', 'js/ui.js', 'js/sim.js', 'js/sim-core.js', 'js/worker.js', 'js/scan.js', 'js/raid.js', 'js/views/battle.js', 'js/views/meta.js', 'js/views/species.js', 'js/views/add.js', 'js/views/box.js', 'js/views/more.js',
  'vendor/pvpoke/shim.js', 'vendor/pvpoke/DamageCalculator.js', 'vendor/pvpoke/TimelineEvent.js', 'vendor/pvpoke/TimelineAction.js', 'vendor/pvpoke/ActionLogic.js', 'vendor/pvpoke/Pokemon.js', 'vendor/pvpoke/Battle.js',
  'vendor/fonts/barlow-condensed-latin-700-italic.woff2', 'vendor/fonts/barlow-condensed-latin-800-italic.woff2', 'vendor/fonts/barlow-latin-500-normal.woff2', 'vendor/fonts/barlow-latin-600-normal.woff2', 'vendor/fonts/barlow-latin-700-normal.woff2', 'icons/icon-180.png', 'icons/icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('dm-v') && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.includes('/data/')) {
    e.respondWith((async () => {
      const c = await caches.open(DATA), hit = await c.match(e.request, { ignoreSearch: true });
      const net = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
      if (!hit) return net; net.catch(() => { });
      return Promise.race([net.then(r => r.ok ? r : hit).catch(() => hit), new Promise(ok => setTimeout(ok, 3500, hit))]).then(r => r.bodyUsed ? hit : r);
    })());
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).then(r => { if (r.ok) { const x = r.clone(); caches.open(V).then(c => c.put(e.request, x)); } return r; })));
});

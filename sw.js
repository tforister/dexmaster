/* Offline support. App files: cached copy first, refreshed in the background. Data: network first so rankings stay current. */
const V = 'dm-v6.10.0', DATA = 'dm-data', ART = 'dm-art';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'css/app.css', 'js/app.js', 'js/db.js', 'js/calc.js', 'js/team.js', 'js/boxlogic.js', 'js/keep.js', 'js/candy.js', 'js/assess.js', 'js/store.js', 'js/backup.js', 'js/today.js', 'js/ui.js', 'js/sim.js', 'js/sim-core.js', 'js/worker.js', 'js/scan.js', 'js/list.js', 'js/roster.js', 'js/account.js', 'js/audit.js', 'js/plan.js', 'js/storage.js', 'js/cp.js', 'js/raid.js', 'js/max.js', 'js/gym.js', 'js/guide.js', 'js/ask.js', 'js/voice.js', 'js/gesture.js', 'js/news.js', 'js/views/ask.js', 'js/views/setup.js', 'js/views/tags.js', 'js/views/clean.js', 'js/views/backup.js', 'js/views/move.js', 'js/views/raids.js', 'js/views/scanguide.js', 'js/views/party.js', 'js/views/tester.js', 'js/views/home.js', 'js/views/battle.js', 'js/views/meta.js', 'js/views/species.js', 'js/views/add.js', 'js/views/list.js', 'js/views/account.js', 'js/views/audit.js', 'js/views/who.js', 'js/views/report.js', 'js/seen.js', 'js/report.js', 'js/views/sort.js', 'js/views/box.js', 'js/views/more.js',
  'vendor/pvpoke/shim.js', 'vendor/pvpoke/DamageCalculator.js', 'vendor/pvpoke/TimelineEvent.js', 'vendor/pvpoke/TimelineAction.js', 'vendor/pvpoke/ActionLogic.js', 'vendor/pvpoke/Pokemon.js', 'vendor/pvpoke/Battle.js',
  'vendor/fonts/barlow-condensed-latin-700-italic.woff2', 'vendor/fonts/barlow-condensed-latin-800-italic.woff2', 'vendor/fonts/barlow-latin-500-normal.woff2', 'vendor/fonts/barlow-latin-600-normal.woff2', 'vendor/fonts/barlow-latin-700-normal.woff2', 'icons/dex-180.png', 'icons/dex-192.png', 'icons/dex.webp', 'icons/dex-face.webp'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('dm-v') && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
/* Pokémon pictures come from PokeAPI, costumes from PokeMiners (small already). Keep a 320px copy on the phone so each one downloads once. */
async function picture(url) {
  const c = await caches.open(ART), hit = await c.match(url); if (hit) return hit;
  const r = await fetch(url, { mode: 'cors', credentials: 'omit' }); if (!r.ok) return r;
  const b = await r.blob(); let o = b;
  if (!url.includes('/PokeMiners/')) try { const m = await createImageBitmap(b, { resizeWidth: 320, resizeHeight: 320, resizeQuality: 'high' }), v = new OffscreenCanvas(320, 320); v.getContext('2d').drawImage(m, 0, 0, 320, 320); const s = await v.convertToBlob({ type: 'image/webp', quality: .86 }); if (s.size < b.size) o = s; } catch { }
  const out = new Response(o, { headers: { 'content-type': o.type || 'image/png' } }); c.put(url, out.clone()).catch(() => { }); return out;
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (u.host === 'raw.githubusercontent.com' && /^\/(PokeAPI\/sprites|PokeMiners\/pogo_assets)\//.test(u.pathname)) { e.respondWith(picture(u.origin + u.pathname)); return; }
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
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

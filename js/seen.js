// What the app saw: for everyone read from a recording of the list, the little picture it went by and how sure it was. It's only ever used to look back at, so losing it
// costs nothing, and nothing here may stop a reading. Kept in the browser's own database, because 4,000 pictures are far too much for localStorage. Never leaves the phone by itself.
const NAME = 'dm5_seen', WIDE = 158;
let db = null, wait = [], n = 0, base = '';
const open = () => db ||= new Promise((ok, no) => { const r = indexedDB.open(NAME, 1); r.onupgradeneeded = () => r.result.createObjectStore('s'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }).catch(() => { db = null; return null; });
const run = async (mode, f) => { const d = await open(); if (!d) return null; return new Promise(ok => { try { const t = d.transaction('s', mode), s = t.objectStore('s'), r = f(s); t.oncomplete = () => ok(r?.result ?? r ?? null); t.onerror = t.onabort = () => ok(null); } catch { ok(null); } }); };
/* A short key that nobody had before: when the reading started, then a running number. */
export const begin = (at = Date.now()) => { base = Math.floor((at - 17985e8) / 1000).toString(36) + '.'; n = 0; };
const flush = async () => { const l = wait; wait = []; if (l.length) await run('readwrite', s => { for (const [k, v] of l) s.put(v, k); }); };
/* v: { img, s, lead, t, alt, at }. Gives the key. */
export function saw(v) { if (!base) begin(); const k = base + (n++).toString(36); wait.push([k, v]); if (wait.length >= 60) flush(); return k; }
export const done = flush;
/* Map of key → what was seen, for the ones that are still there. */
export async function look(keys) { await flush(); const out = new Map(), l = [...new Set(keys)].filter(Boolean); if (!l.length) return out; await run('readonly', s => { for (const k of l) { const r = s.get(k); r.onsuccess = () => { if (r.result) out.set(k, r.result); }; } }); return out; }
/* Everything nobody points to anymore goes. */
export async function sweep(keep) { await flush(); const K = new Set(keep); return run('readwrite', s => { const r = s.openKeyCursor(); r.onsuccess = () => { const c = r.result; if (!c) return; if (!K.has(c.key)) s.delete(c.key); c.continue(); }; }); }
export const forget = () => run('readwrite', s => { s.clear(); });
/* Cuts one cell out of a strip of rows: CP, picture and name, as small as it can be and still be read. */
let big = null, small = null;
export function cell(im, x0, y0, w, h) {
  big ||= document.createElement('canvas'); small ||= document.createElement('canvas'); big.width = w; big.height = h; big.getContext('2d', { willReadFrequently: true }).putImageData(im instanceof ImageData ? im : new ImageData(im.data, im.width, im.height), -x0, -y0); small.width = WIDE; small.height = Math.round(h * WIDE / w); const g = small.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(big, 0, 0, small.width, small.height); return small.toDataURL('image/jpeg', .66);
}
/* Puts the pictures into the page once it stands: every <img data-see="key">. The ones without a picture disappear. */
export async function show(el) { const l = [...el.querySelectorAll('img[data-see]:not([src])')]; if (!l.length) return; const m = await look(l.map(i => i.dataset.see)); for (const i of l) { const v = m.get(i.dataset.see); if (v?.img) i.src = v.img; else (i.closest('[data-sw]') || i).remove(); } }

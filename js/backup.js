// Backups. One file you can save anywhere, or automatic copies in the trainer's own private GitHub repo.
// The GitHub key lives in dm5_cloud on this phone, goes only to api.github.com and is never part of a backup.
import { store } from './store.js';
export const REPO = 'dexmaster-backup'; const FILE = 'box.json.gz', API = 'https://api.github.com', K = 'dm5_cloud', DAY = 864e5;
export const NEW_REPO = `https://github.com/new?name=${REPO}&visibility=private&description=Backups+of+my+DexMaster+box`;
export const NEW_KEY = `https://github.com/settings/personal-access-tokens/new?name=DexMaster+backup&description=Lets+DexMaster+save+my+box+to+${REPO}&expires_in=365&contents=write`;
const blank = () => ({ key: '', repo: '', sha: '', sum: '', n: 0, at: 0, since: 0, err: '', bad: 0, hold: 0 });
export const cloud = Object.assign(blank(), (() => { try { return JSON.parse(localStorage.getItem(K)) || {}; } catch { return {}; } })());
const keep = () => { try { localStorage.setItem(K, JSON.stringify(cloud)); } catch { } };
export const on = () => !!(cloud.key && cloud.repo);
export function disconnect() { Object.assign(cloud, blank()); try { localStorage.removeItem(K); } catch { } }

/* ---------- packing ---------- */
const pipe = async (data, S) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(S)).arrayBuffer());
export const pack = async t => typeof CompressionStream === 'undefined' ? new TextEncoder().encode(t) : pipe(t, new CompressionStream('gzip'));
export const unpack = async u => new TextDecoder().decode(u[0] === 31 && u[1] === 139 ? await pipe(u, new DecompressionStream('gzip')) : u);
export const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
/* Changes whenever something worth saving does. Looking around in the app doesn't count. */
export function mark() { const t = JSON.stringify([store.box, store.teams, store.log, store.rating, store.mem, store.candy, store.party, store.list, store.settings.tags, store.card?.img?.length]); let a = 2166136261, b = 5381; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = (Math.imul(b, 33) + c) | 0; } return `${t.length}.${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`; }

/* ---------- GitHub ---------- */
export class Trouble extends Error { constructor(m, code) { super(m); this.code = code; } }
async function gh(path, { method = 'GET', body, raw, key = cloud.key } = {}) {
  let r; try { r = await fetch(API + path, { method, cache: 'no-store', credentials: 'omit', headers: { Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', Authorization: 'Bearer ' + key, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); } catch { throw new Trouble('No connection to GitHub right now.', 0); }
  if (r.ok) return raw ? new Uint8Array(await r.arrayBuffer()) : r.json();
  const limit = r.status === 429 || (r.status === 403 && r.headers.get('x-ratelimit-remaining') === '0');
  throw new Trouble(limit ? 'GitHub asks for a break. Try again in an hour.' : r.status === 401 ? 'GitHub doesn’t accept this key. It may have expired, or a piece is missing.' : r.status === 403 ? 'This key may look but not save. It needs Contents: Read and write.' : r.status >= 500 ? 'GitHub has a problem right now. Try again later.' : `GitHub said no (${r.status}).`, limit ? 429 : r.status);
}
const at = (x = '') => `/repos/${cloud.repo}/contents/${FILE}${x}`;
/* Checks a key and remembers it. Returns the newest backup that's already there, or null. */
export async function connect(key) {
  key = key.replace(/\s+/g, ''); if (!/^(github_pat_|ghp_)\w{20,}$/.test(key)) throw new Trouble('That doesn’t look like a GitHub key. It starts with github_pat_.', 'form');
  const me = (await gh('/user', { key })).login; let r; try { r = await gh(`/repos/${me}/${REPO}`, { key }); } catch (e) { if (e.code === 404 || e.code === 403) throw new Trouble(`The key works, but it can’t open ${REPO}. Make the repo first, then pick it under Only select repositories.`, 'repo'); throw e; }
  if (!r.private) throw new Trouble(`${REPO} is public, so anyone could read your box. Make it private in the repo’s settings first.`, 'public');
  Object.assign(cloud, blank(), { key, repo: r.full_name, since: Date.now() }); keep(); return (await versions(1))[0] || null;
}
/* Newest first: { ref, at, n } */
export async function versions(per = 30) {
  let l; try { l = await gh(`/repos/${cloud.repo}/commits?path=${FILE}&per_page=${per}`); } catch (e) { if (e.code === 404 || e.code === 409) return []; throw e; } // 409: the repo is still empty
  return l.map(c => ({ ref: c.sha, at: Date.parse(c.commit.committer.date), n: +(c.commit.message.match(/^([\d,]+) Pok/) || [0, '0'])[1].replace(/,/g, '') }));
}
export async function fetchVersion(ref) { const t = await unpack(await gh(at('?ref=' + encodeURIComponent(ref)), { raw: true })), d = JSON.parse(t); if (d.app !== 'DexMaster' || !Array.isArray(d.box)) throw new Trouble('That file isn’t a DexMaster backup.', 'file'); return { text: t, n: d.box.length, teams: d.teams?.length || 0, at: d.at }; }
/* After a restore the phone and the newest copy may differ; the next backup sorts it out. */
export function restored() { cloud.hold = 0; cloud.n = store.box.length; cloud.sum = ''; keep(); }

let busy = null;
/* 'done', 'same' (nothing new) or 'held': the box shrank a lot, so it asks before replacing the newest copy. Older copies always stay. */
export function backupNow(force = false) { return busy ||= run(force).finally(() => { busy = null; }); }
async function run(force) {
  if (!on()) return 'off'; const sum = mark(), n = store.box.length; if (!force && sum === cloud.sum) return 'same';
  if (!force && cloud.n >= 20 && n < cloud.n / 2) { if (!cloud.hold) { cloud.hold = 1; keep(); } return 'held'; }
  try {
    const content = b64(await pack(store.backup())), put = () => gh(at(), { method: 'PUT', body: { message: `${n.toLocaleString('en-US')} Pokémon, ${store.teams.length} teams`, content, ...(cloud.sha ? { sha: cloud.sha } : {}) } });
    let r; try { r = await put(); } catch (e) { if (e.code !== 409 && e.code !== 422) throw e; try { cloud.sha = (await gh(at())).sha; } catch (x) { if (x.code !== 404) throw x; cloud.sha = ''; } r = await put(); } // saved from somewhere else since
    Object.assign(cloud, { sha: r.content.sha, sum, n, at: Date.now(), err: '', bad: 0, hold: 0 }); keep(); return 'done';
  } catch (e) { if (e.code !== 0) { cloud.err = e.message; cloud.bad ||= Date.now(); keep(); } throw e; }
}
/* ---------- by itself ---------- */
let timer = 0, first = 0; const WAIT = 40e3, MOST = 5 * 60e3;
function soon(ms = WAIT) { if (!on()) return; first ||= Date.now(); clearTimeout(timer); timer = setTimeout(go, Math.max(0, Math.min(ms, first + MOST - Date.now()))); }
function go() { clearTimeout(timer); first = 0; if (on() && navigator.onLine !== false) backupNow().catch(() => { }); }
export function watch() {
  const save = store.save; store.save = function (...k) { save.apply(this, k); if (k.some(x => !['ai', 'chat', 'scan', 'settings'].includes(x))) soon(); };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && first) go(); }); // leaving the app: don't wait
  addEventListener('online', () => soon(4000)); setTimeout(() => soon(0), 7000); // catches whatever the last visit didn't get to send
}
/* ---------- the one-tap file ---------- */
export async function saveFile() {
  const d = new Date(), n = `DexMaster-backup-${new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10)}.json`, f = new File([store.backup()], n, { type: 'application/json' }), ok = () => { Object.assign(store.settings, { lastBackup: Date.now(), lastBackupN: store.box.length, lastSum: mark() }); store.save('settings'); return true; };
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return ok(); } catch (e) { if (e.name === 'AbortError') return false; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = n; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); return ok();
}
/* Does Home need to say something? 'held', 'bad', 'old' (key runs out soon), 'never', 'stale' or null. */
export function need(now = Date.now()) {
  const s = store.settings; if (on()) { if (cloud.hold) return 'held'; if (cloud.err && now - cloud.bad > 12 * 36e5) return 'bad'; if (cloud.since && now - cloud.since > 350 * DAY) return 'old'; return null; }
  if (store.box.length < 10 || now < (s.bkLater || 0)) return null; if (!s.lastBackup) return 'never'; return now - s.lastBackup > 7 * DAY && mark() !== s.lastSum ? 'stale' : null;
}
/* ---------- to a new icon ---------- */
/* Unlike a backup this holds the keys too. It's made when the trainer asks, goes onto the clipboard and is never saved or sent. */
const MOVE = 'DEXMOVE1.'; export const moveCode = async () => MOVE + b64(await pack(JSON.stringify({ app: 'DexMasterMove', backup: JSON.parse(store.backup()), chat: store.chat, ai: store.ai, cloud: on() ? { key: cloud.key, repo: cloud.repo, since: cloud.since } : null })));
export async function readMove(t) {
  t = String(t || '').replace(/\s+/g, ''); if (!t.startsWith(MOVE)) throw new Trouble(t ? 'That isn’t your box. Tap Copy my box in the old DexMaster again, then come straight back.' : 'Nothing is copied yet. Tap Copy my box in the old DexMaster first.', 'move');
  let d; try { const bin = atob(t.slice(MOVE.length)); d = JSON.parse(await unpack(Uint8Array.from(bin, c => c.charCodeAt(0)))); } catch { throw new Trouble('Part of it is missing. Copy it again in the old DexMaster.', 'move'); }
  if (d.app !== 'DexMasterMove' || !Array.isArray(d.backup?.box)) throw new Trouble('That isn’t a DexMaster box.', 'move'); return d;
}
export function takeMove(d) {
  const str = (v, n = 400) => typeof v === 'string' ? v.slice(0, n) : ''; store.restore(JSON.stringify(d.backup)); if (Array.isArray(d.chat)) store.chat = d.chat; if (d.ai && typeof d.ai === 'object') Object.assign(store.ai, { by: d.ai.by === 'google' ? 'google' : 'claude', key: str(d.ai.key), gkey: str(d.ai.gkey), model: str(d.ai.model, 60) || store.ai.model, cap: +d.ai.cap || 0, m: str(d.ai.m, 10), usd: +d.ai.usd || 0 });
  store.save('chat', 'ai'); if (d.cloud?.key && /^[\w.-]+\/[\w.-]+$/.test(d.cloud.repo)) { Object.assign(cloud, blank(), { key: str(d.cloud.key), repo: d.cloud.repo, since: +d.cloud.since || Date.now(), n: store.box.length }); keep(); }
}

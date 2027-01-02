// One file that shows what the app knew when something was wrong, made on a tap and handed to the person, who sends it to whoever fixes the app. Nothing is sent from here.
import { sp, name, DB } from './db.js';
import { store } from './store.js';
import { look } from './seen.js';
import { pack } from './roster.js';
/* What goes along from the settings. A list of what may, so a new setting stays out until somebody puts it here. */
const MAY = ['theme', 'maxLv', 'protect', 'shiny', 'keepOnly', 'apart', 'ones', 'play', 'tags', 'tagAt', 'tagOk', 'listAt', 'untagged', 'newTag', 'noSift', 'seen', 'lastFmt', 'counts'];
const pick = (o, l) => Object.fromEntries(l.filter(k => o?.[k] !== undefined).map(k => [k, o[k]])), dex = id => sp(id)?.dex ?? 0;
/* Everything that could hold a key or something private is left out by name too, in case it ever ends up somewhere else. */
export const SECRET = /sk-ant-|AIza[\w-]{10}|gh[pousr]_\w{10}|github_pat_/;
export const errors = () => store.oops || [];
export function caught(e, where = location.hash) { const m = String(e?.message || e || '').slice(0, 300); if (!m || SECRET.test(m)) return; const at = String(e?.stack || '').split('\n').slice(0, 4).map(l => l.trim().replace(/https?:\/\/[^/\s]+/g, '').slice(0, 140)), l = store.oops ||= [], last = l[l.length - 1]; if (last?.m === m && last.h === where) { last.n = (last.n || 1) + 1; last.t = new Date().toISOString(); } else l.push({ t: new Date().toISOString(), h: where, m, at }); store.oops = l.slice(-20); store.save('oops'); }
/* A recording that was read: what it was and what came out. */
export function noted(r) { store.reads = [...(store.reads || []), { at: new Date().toISOString(), ...r }].slice(-15); store.save('reads'); }
/* about: { x: what was on the screen, e: the entry of the box, o: what the list shows of it, why: what the app said, kind: which screen }, note: what the person wrote, whole: with the box and the list.
   items: everyone in the list right now. Gives the text of the file. */
export async function report({ about = {}, note = '', whole = true, items = [], version = '' }) {
  const { x, e, o, why, kind } = about, me = x || e || o, near = me?.id && me.cp ? [...store.box.filter(y => y !== e), ...items.filter(y => y !== o && y !== x)].filter(y => y.id && y.cp && dex(y.id) === dex(me.id) && Math.abs(y.cp - me.cp) <= Math.max(5, me.cp * .01)).slice(0, 20) : [], dim = items.filter(y => y.hazy || !y.id).slice(0, 40), keys = [...new Set([me?.p, o?.p, ...near.map(y => y.p), ...dim.map(y => y.p)].filter(Boolean))], seen = await look(keys), says = y => y && { ...y, ...(y.id ? { name: name(y.id) } : {}) };
  const s = { app: 'DexMaster report', f: 1, v: version, at: new Date().toISOString(), zone: Intl.DateTimeFormat().resolvedOptions().timeZone, screen: location.hash, kind: kind || null, note: note.slice(0, 2000), phone: { ua: navigator.userAgent, lang: navigator.language, w: screen.width, h: screen.height, dpr: devicePixelRatio, home: !!(navigator.standalone || matchMedia?.('(display-mode: standalone)').matches) }, data: DB.meta?.built || null,
    about: me ? { shown: says(x), box: says(e), list: says(o), why: why || null, near: near.map(says) } : null, unclear: dim.map(says), seen: Object.fromEntries(seen), reads: store.reads || [], errors: errors(), settings: pick(store.settings, MAY), sizes: { box: store.box.length, list: store.list?.m?.length || 0, round: store.acct?.v?.map(v => [v.g, v.of, v.l.length]) || null } };
  if (whole) s.state = { box: store.box, list: store.list && { ...store.list, m: items.length ? pack(items, store.list.t) : store.list.m }, acct: store.acct, candy: store.candy, scan: store.scan && { ...pick(store.scan, ['name', 'size', 't']), found: (store.scan.found || []).slice(0, 30), run: store.scan.run && { ...store.scan.run, was: undefined, u: undefined, seen: undefined } } }; const t = JSON.stringify(s); if (SECRET.test(t)) throw new Error('Something in there looked like a key, so no file was made.'); return t;
}
export const fileName = (d = new Date()) => `DexMaster-report-${new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16).replace(/:/g, '').replace('T', '-')}.json`;

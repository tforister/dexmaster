// Everything the person saves lives in this browser only.
const K = 'dm5_';
const get = (k, d) => { try { const v = localStorage.getItem(K + k); return v ? JSON.parse(v) : d; } catch { return d; } };
let warned = false;
import { DB } from './db.js';
export const store = {
  box: get('box', []), teams: get('teams', []), log: get('log', []), rating: get('rating', []), card: get('card', null), scan: get('scan', null), reads: get('reads', []), oops: get('oops', []), candy: get('candy', {}), list: get('list', null), acct: get('acct', null), party: get('party', []), chat: get('chat', []), mem: get('mem', []), ai: Object.assign({ by: 'claude', key: '', gkey: '', model: 'claude-haiku-5-5', cap: 5, m: '', usd: 0 }, (a => { if (!a.by) delete a.model; return a; })(get('ai', {}))), // 5.2 saved a pricier default model
  settings: Object.assign({ theme: 'light', maxLv: 50, protect: true, shiny: true, lastFmt: null, lastBackup: 0, dust: null, talk: false, batches: {}, keepOnly: true, tags: [], rareC: null, rareX: null, apart: true }, get('settings', {})),
  onfull: null,
  save(...keys) {
    for (const k of keys) try { localStorage.setItem(K + k, JSON.stringify(this[k])); } catch { if (!warned) { warned = true; this.onfull?.(); } }
  },
  /* Rare Candy and Rare XL Candy, in the shape dustBar() wants. */
  bag() { return { c: this.settings.rareC, x: this.settings.rareX }; }, setBag(k, v) { this.settings[k === 'c' ? 'rareC' : 'rareX'] = v; this.save('settings'); },
  /* A fresh box. What Dex knows, tags, settings, teams and the photo stay. */
  freshBox() { this.box = []; this.scan = null; this.list = null; this.acct = null; delete this.settings.listAt; delete this.settings.tagAt; delete this.settings.tagOk; this.candy = {}; DB.candy = this.candy; this.party = []; this.chat = []; this.reads = []; this.settings.dust = null; this.settings.batches = {}; this.settings.counts = {}; this.save('box', 'scan', 'list', 'acct', 'candy', 'party', 'chat', 'reads', 'settings'); },
  /* Everything this app ever saved, keys included. */
  wipe() { for (const k of Object.keys(localStorage)) if (k.startsWith(K)) localStorage.removeItem(k); },
  uid: () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
  /* ai (the keys), chat and an unfinished scan are left out of backups on purpose. mem is what the trainer told the coach. */
  backup() { return JSON.stringify({ app: 'DexMaster', v: 5, at: new Date().toISOString(), box: this.box, teams: this.teams, log: this.log, rating: this.rating, card: this.card, mem: this.mem, candy: this.candy, party: this.party, list: this.list, settings: this.settings }); },
  restore(t) {
    const d = JSON.parse(t); if (d.app !== 'DexMaster' || !Array.isArray(d.box)) throw new Error('This is not a DexMaster backup.');
    for (const k of ['box', 'teams', 'log', 'rating']) this[k] = Array.isArray(d[k]) ? d[k] : []; if (d.card?.img?.startsWith('data:image/') && /^#[0-9a-f]{6}$/i.test(d.card.accent)) this.card = d.card; unweigh(this.box);
    if (d.candy && typeof d.candy === 'object') this.candy = Object.fromEntries(Object.entries(d.candy).filter(([k, v]) => /^\d+$/.test(k) && v && typeof v === 'object').map(([k, v]) => [k, Object.fromEntries(['c', 'x', 'm', 'at'].filter(q => v[q] !== undefined).map(q => [q, +v[q] || 0]))])); DB.candy = this.candy; if (d.list && Array.isArray(d.list.m) && Array.isArray(d.list.spans)) this.list = { at: String(d.list.at || '').slice(0, 10), total: +d.list.total || null, n: +d.list.n || 0, sorted: !!d.list.sorted, spans: d.list.spans.map(s => [+s[0], +s[1]]), ...(+d.list.r ? { r: +d.list.r } : {}), ...(d.list.u ? { u: 1 } : {}), ...(Array.isArray(d.list.t) ? { t: d.list.t.filter(t => typeof t === 'string').map(t => t.replace(/[<>\[\]]/g, '').slice(0, 24)).slice(0, 200) } : {}), ...(Array.isArray(d.list.d) ? { d: d.list.d.filter(t => typeof t === 'string').map(t => t.replace(/[<>\[\]]/g, '').slice(0, 24)).slice(0, 200) } : {}), ...(d.list.full ? { full: 1 } : {}), ...(d.list.foot ? { foot: 1 } : {}), ...(Array.isArray(d.list.b) ? { b: d.list.b.slice(0, 500).map(x => [+x[0] || 0, +x[1] || 0, +x[2] || 0]) } : {}), ...(Array.isArray(d.list.q) ? { q: d.list.q.slice(0, 3).map(x => x && { of: +x.of || null, hi: +x.hi || 0, lo: +x.lo || 0, end: !!x.end }) } : {}), m: d.list.m.filter(t => typeof t === 'string' && !/[<>"&]/.test(t)).slice(0, 20000) }; if (Array.isArray(d.party)) this.party = d.party.filter(t => typeof t?.boss === 'string' && Array.isArray(t.m)); if (Array.isArray(d.mem)) this.mem = d.mem.filter(m => typeof m?.t === 'string').slice(0, 40).map((m, i) => ({ id: 'r' + i + Date.now().toString(36), t: m.t.replace(/[\[\]<>\n\r]+/g, ' ').slice(0, 160), at: +m.at || Date.now(), ...(m.me ? { me: 1 } : {}), ...(/^[a-z]{2,12}$/.test(m.k) ? { k: m.k } : {}) }));
    reform(this); const s = { ...d.settings }; if (!s.themeV) delete s.theme; Object.assign(this.settings, s);
    this.save('box', 'teams', 'log', 'rating', 'card', 'mem', 'candy', 'party', 'list', 'settings'); return d;
  }
};
/* Up to 6.4 a weight that lost its decimal point was kept as a whole number, and the wrong weight made one Pokémon look like two. */
export function unweigh(box) { let n = 0; for (const e of box) if (Number.isInteger(e.kg)) { delete e.kg; n++; } return n; }
if (unweigh(store.box)) store.save('box');
/* Up to 6.9.2 the Galarian Corsola of Spring 2026 was taken for a normal one, because its picture's name doesn't say where it's from. */
export function reform(s) { let n = 0; for (const e of s.box) if (e.id === 'corsola' && /^fSPRING_2026/.test(e.co || '')) { e.id = 'corsola_galarian'; n++; } const fix = l => l.map(t => t.startsWith('corsola|') && t.split('|')[3]?.startsWith('fSPRING_2026') ? (n++, 'corsola_galarian' + t.slice(7)) : t); if (s.list?.m) s.list.m = fix(s.list.m); for (const v of s.acct?.v || []) v.l = fix(v.l); return n; }
if (reform(store)) store.save('box', 'list', 'acct');
/* Light became the default in 5.1. Earlier versions saved “dark” without anyone choosing it. */
if (!store.settings.themeV) { store.settings.theme = 'light'; store.settings.themeV = 1; store.save('settings'); }
/* Notes pasted with their gaps still empty (“My main goal: ___”) only confuse the coach. */
if (store.mem.some(m => /_{2,}/.test(m.t))) { store.mem = store.mem.filter(m => !/_{2,}/.test(m.t)); store.save('mem'); }
export const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };

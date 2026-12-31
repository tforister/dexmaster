// Everything the person saves lives in this browser only.
const K = 'dm5_';
const get = (k, d) => { try { const v = localStorage.getItem(K + k); return v ? JSON.parse(v) : d; } catch { return d; } };
let warned = false;
export const store = {
  box: get('box', []), teams: get('teams', []), log: get('log', []), rating: get('rating', []), card: get('card', null), scan: get('scan', null), chat: get('chat', []), mem: get('mem', []), ai: Object.assign({ by: 'claude', key: '', gkey: '', model: 'claude-haiku-5-5', cap: 5, m: '', usd: 0 }, (a => { if (!a.by) delete a.model; return a; })(get('ai', {}))), // 5.2 saved a pricier default model
  settings: Object.assign({ theme: 'light', maxLv: 50, protect: true, shiny: true, lastFmt: null, lastBackup: 0, dust: null, talk: false, batches: {} }, get('settings', {})),
  onfull: null,
  save(...keys) {
    for (const k of keys) try { localStorage.setItem(K + k, JSON.stringify(this[k])); } catch { if (!warned) { warned = true; this.onfull?.(); } }
  },
  uid: () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
  /* ai (the keys), chat and an unfinished scan are left out of backups on purpose. mem is what the trainer told the coach. */
  backup() { return JSON.stringify({ app: 'DexMaster', v: 5, at: new Date().toISOString(), box: this.box, teams: this.teams, log: this.log, rating: this.rating, card: this.card, mem: this.mem, settings: this.settings }); },
  restore(t) {
    const d = JSON.parse(t); if (d.app !== 'DexMaster' || !Array.isArray(d.box)) throw new Error('This is not a DexMaster backup.');
    for (const k of ['box', 'teams', 'log', 'rating']) this[k] = Array.isArray(d[k]) ? d[k] : []; if (d.card?.img?.startsWith('data:image/') && /^#[0-9a-f]{6}$/i.test(d.card.accent)) this.card = d.card;
    if (Array.isArray(d.mem)) this.mem = d.mem.filter(m => typeof m?.t === 'string').slice(0, 40).map((m, i) => ({ id: 'r' + i + Date.now().toString(36), t: m.t.replace(/[\[\]<>\n\r]+/g, ' ').slice(0, 160), at: +m.at || Date.now(), ...(m.me ? { me: 1 } : {}), ...(/^[a-z]{2,12}$/.test(m.k) ? { k: m.k } : {}) }));
    const s = { ...d.settings }; if (!s.themeV) delete s.theme; Object.assign(this.settings, s);
    this.save('box', 'teams', 'log', 'rating', 'card', 'mem', 'settings'); return d;
  }
};
/* Light became the default in 5.1. Earlier versions saved “dark” without anyone choosing it. */
if (!store.settings.themeV) { store.settings.theme = 'light'; store.settings.themeV = 1; store.save('settings'); }
export const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };

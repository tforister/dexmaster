// Everything the person saves lives in this browser only.
const K = 'dm5_';
const get = (k, d) => { try { const v = localStorage.getItem(K + k); return v ? JSON.parse(v) : d; } catch { return d; } };
let warned = false;
export const store = {
  box: get('box', []), teams: get('teams', []), log: get('log', []), rating: get('rating', []), card: get('card', null), chat: get('chat', []), ai: Object.assign({ key: '', model: 'claude-sonnet-5-6', cap: 5, m: '', usd: 0 }, get('ai', {})),
  settings: Object.assign({ theme: 'light', maxLv: 50, protect: true, shiny: true, lastFmt: null, lastBackup: 0 }, get('settings', {})),
  onfull: null,
  save(...keys) {
    for (const k of keys) try { localStorage.setItem(K + k, JSON.stringify(this[k])); } catch { if (!warned) { warned = true; this.onfull?.(); } }
  },
  uid: () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
  /* ai (the API key) and chat are left out of backups on purpose. */
  backup() { return JSON.stringify({ app: 'DexMaster', v: 5, at: new Date().toISOString(), box: this.box, teams: this.teams, log: this.log, rating: this.rating, card: this.card, settings: this.settings }); },
  restore(t) {
    const d = JSON.parse(t); if (d.app !== 'DexMaster' || !Array.isArray(d.box)) throw new Error('This is not a DexMaster backup.');
    for (const k of ['box', 'teams', 'log', 'rating']) this[k] = Array.isArray(d[k]) ? d[k] : []; if (d.card?.img?.startsWith('data:image/') && /^#[0-9a-f]{6}$/i.test(d.card.accent)) this.card = d.card;
    const s = { ...d.settings }; if (!s.themeV) delete s.theme; Object.assign(this.settings, s);
    this.save('box', 'teams', 'log', 'rating', 'card', 'settings'); return d;
  }
};
/* Light became the default in 5.1. Earlier versions saved “dark” without anyone choosing it. */
if (!store.settings.themeV) { store.settings.theme = 'light'; store.settings.themeV = 1; store.save('settings'); }
export const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };

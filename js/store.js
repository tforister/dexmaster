// Everything the person saves lives in this browser only.
const K = 'dm5_';
const get = (k, d) => { try { const v = localStorage.getItem(K + k); return v ? JSON.parse(v) : d; } catch { return d; } };
let warned = false;
export const store = {
  box: get('box', []), teams: get('teams', []), log: get('log', []), rating: get('rating', []),
  settings: Object.assign({ theme: 'dark', maxLv: 50, protect: true, shiny: true, lastFmt: null, lastBackup: 0 }, get('settings', {})),
  onfull: null,
  save(...keys) {
    for (const k of keys) try { localStorage.setItem(K + k, JSON.stringify(this[k])); } catch { if (!warned) { warned = true; this.onfull?.(); } }
  },
  uid: () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
  backup() { return JSON.stringify({ app: 'DexMaster', v: 5, at: new Date().toISOString(), box: this.box, teams: this.teams, log: this.log, rating: this.rating, settings: this.settings }); },
  restore(t) {
    const d = JSON.parse(t); if (d.app !== 'DexMaster' || !Array.isArray(d.box)) throw new Error('This is not a DexMaster backup.');
    for (const k of ['box', 'teams', 'log', 'rating']) this[k] = Array.isArray(d[k]) ? d[k] : []; Object.assign(this.settings, d.settings || {});
    this.save('box', 'teams', 'log', 'rating', 'settings'); return d;
  }
};
export const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };

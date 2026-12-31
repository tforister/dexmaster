import { DB, format, rotationsNow, lgKey, sp, full, name, plain } from '../db.js';
import { $, $$, esc, nm, orb, mvs } from '../ui.js';
import { store } from '../store.js';
import { own } from '../boxlogic.js';
import { openSpecies } from './species.js';
const S = { id: null, q: '', role: -1, own: '', n: 60 };
const ROLES = [[-1, 'Overall'], [0, 'Leads'], [2, 'Safe swaps'], [1, 'Closers'], [4, 'Attackers'], [5, 'Consistent']];
export default {
  async show(root, arg) {
    const { cur } = rotationsNow(); S.id = DB.formats.has(arg) ? arg : S.id || (DB.formats.has(store.settings.lastFmt) ? store.settings.lastFmt : cur?.formats[0]) || 'all-1500';
    const F = await format(S.id), f = F.info; document.documentElement.dataset.lg = lgKey(f); const live = new Set(cur?.formats || []);
    const opts = [...DB.formats.values()].sort((a, b) => live.has(b.id) - live.has(a.id) || b.live - a.live);
    root.innerHTML = `<header class="field slim"><div class="kick"><a href="#battle-${f.id}" style="color:inherit">Back to teams</a></div><h1>Rankings</h1><p class="sub">${f.n.toLocaleString()} Pokémon ranked by PvPoke simulations${f.estimated ? ', filtered to this cup’s rules' : ''}.</p></header>
    <div class="pad" style="margin-top:12px"><label class="f">Format<select id="f">${opts.map(o => `<option value="${o.id}" ${o.id === S.id ? 'selected' : ''}>${esc(o.name)}${live.has(o.id) ? ' (live)' : ''}</option>`).join('')}</select></label><input type="search" id="q" placeholder="Search name, type or move" value="${esc(S.q)}" aria-label="Search rankings" style="margin-bottom:12px"></div>
    <div class="scroll">${ROLES.map(([k, l]) => `<button class="chip" data-r="${k}" aria-pressed="${S.role === k}">${l}</button>`).join('')}</div>${store.box.length ? `<div class="scroll">${[['', 'All'], ['y', 'I own'], ['n', 'I don’t own']].map(([k, l]) => `<button class="chip" data-w="${k}" aria-pressed="${S.own === k}">${l}</button>`).join('')}</div>` : ''}<div id="l"></div>`;
    const ownC = new Map(), st = id => ownC.get(id) ?? ownC.set(id, own(store.box, id, f, store.settings.maxLv).st).get(id);
    const list = () => {
      const q = S.q.trim().toLowerCase(); let l = F.rank;
      if (q) l = l.filter(r => full(r.id).toLowerCase().includes(q) || sp(r.id).types.includes(q) || r.mv.some(m => DB.mv.get(m)?.name.toLowerCase().includes(q)));
      if (S.role >= 0) l = [...l].sort((a, b) => b.s[S.role] - a.s[S.role] || b.v - a.v);
      if (S.own && store.box.length) l = l.slice(0, S.own === 'n' ? 400 : 1200).filter(r => (st(r.id) !== 'none') === (S.own === 'y'));
      $('#l', root).innerHTML = l.length ? `<div class="rows">${l.slice(0, S.n).map((r, i) => { const o = store.box.length ? st(r.id) : ''; return `<button class="sp" data-i="${r.id}"><span class="rk">${S.role >= 0 ? i + 1 : r.r}</span>${orb(r.id)}<span class="t"><b>${nm(r.id)}</b><small>${mvs(r.id, r.mv)}</small></span><span class="v">${Math.round(S.role >= 0 ? r.s[S.role] : r.v)}${o && o !== 'none' ? `<small class="${o === 'ready' ? 'good' : 'warn'}">${o === 'ready' ? 'ready' : 'own'}</small>` : ''}</span></button>`; }).join('')}</div>${l.length > S.n ? '<div class="pad"><button class="btn block" id="m">Show 100 more</button></div>' : ''}` : '<div class="empty"><h3>No matches</h3><p>Try a shorter name, a type like “steel”, or a move.</p></div>';
      $$('[data-i]', root).forEach(b => b.onclick = () => openSpecies(b.dataset.i, F)); const m = $('#m', root); if (m) m.onclick = () => { S.n += 100; list(); };
    };
    $('#f', root).onchange = e => { S.n = 60; location.hash = 'meta-' + e.target.value; }; $('#q', root).oninput = e => { S.q = e.target.value; S.n = 60; list(); };
    $$('[data-r]', root).forEach(b => b.onclick = () => { S.role = +b.dataset.r; $$('[data-r]', root).forEach(x => x.setAttribute('aria-pressed', x === b)); list(); });
    $$('[data-w]', root).forEach(b => b.onclick = () => { S.own = b.dataset.w; $$('[data-w]', root).forEach(x => x.setAttribute('aria-pressed', x === b)); list(); });
    list();
  }
};

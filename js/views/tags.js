// Tag helper: sorts the whole box into groups worth a tag, and gives a search for each so the game can tag them all in one go.
import { $, $$, esc, sheet, copy, toast, n0, orb, orbOf } from '../ui.js';
import { store } from '../store.js';
import { sp, name } from '../db.js';
import { specId, safeBatches } from '../boxlogic.js';
import { canMax, isMax, maxTag } from '../max.js';
import { defenders, gymTag, gymRank } from '../gym.js';
import { keepTag } from './setup.js';

const league = cp => (e, r) => !!r.lead && r.lead.cp === cp && !r.lead.mega && r.lead.job?.tier > 0 && r.v !== 'keep', has = (e, n) => (e.tg || []).some(t => t.toLowerCase() === n.toLowerCase());
/* rx finds the tag a trainer already uses for it. live groups change as the box does, so their tags can go stale. */
const ALL = [
  { k: 'raid', n: 'Raid', rx: /raid/i, t: 'Raid attackers', d: 'Your six best of each type.', live: 1, who: (e, r) => !!r.raid && r.v !== 'move' },
  { k: 'battle', n: 'Battle', rx: /^(battle|pvp|gbl)/i, t: 'Battle League', d: 'Ready or worth building for a league.', live: 1, who: (e, r) => [500, 1500, 2500, 10000].some(c => league(c)(e, r)) },
  { k: 'great', n: 'Great', rx: /great|^gl$/i, t: 'Great League', d: 'Ready or worth building for it.', live: 1, who: league(1500) },
  { k: 'ultra', n: 'Ultra', rx: /ultra(?! ?beast)|^ul$/i, t: 'Ultra League', d: 'Ready or worth building for it.', live: 1, who: league(2500) },
  { k: 'master', n: 'Master', rx: /master|^ml$/i, t: 'Master League', d: 'Ready or worth building for it.', live: 1, who: league(10000) },
  { k: 'mega', n: 'Mega', rx: /mega/i, t: 'To Mega Evolve', d: 'The best base you have for each Mega with a league to play in.', live: 1, who: (e, r) => !!r.lead?.mega && r.v !== 'keep' },
  { k: 'max', n: 'D&G', rx: { test: maxTag }, t: 'Max Battles', d: 'Dynamax and Gigantamax, and the three that may join them.', who: e => canMax(e) },
  { k: 'gym', n: 'Gym', rx: { test: gymTag }, t: 'Gym defenders', d: 'Your bulkiest with nothing else to do, up to four of a kind. A Gym takes only one of each species, so a mix gets you in more often.' },
  { k: 'build', n: 'Build', rx: /work ?on|build|power ?up/i, t: 'Worth building', d: 'These need power-ups, an attack or an evolution.', live: 1, who: (e, r) => r.v === 'build' },
  { k: 'look', n: 'Check', rx: /^check|maybe/i, t: 'Your call', d: 'Probably spare, with a reason to think twice.', live: 1, who: (e, r) => r.v === 'look' }
];
const starts = (t, n) => t.toLowerCase().startsWith(n.toLowerCase());
/* Which groups there are, who belongs in each, who has the tag already and who shouldn't have it any more. */
export function tagGroups(box, ev, settings) {
  const T = settings.tags || [], map = settings.tagMap || {}, mine = g => map[g.k] || (T.filter(t => g.rx.test(t.n)).sort((a, b) => starts(b.n, g.n) - starts(a.n, g.n) || a.n.length - b.n.length)[0]?.n) || g.n, known = g => T.some(t => g.rx.test(t.n)), one = known(ALL[1]) && !ALL.slice(2, 5).some(known), R = e => ev.res.get(e.u);
  const guards = new Set(defenders(box, { free: e => !isMax(e) && ['keep', 'look'].includes(R(e).v) }).map(e => e.u));
  return ALL.filter(g => g.k === 'battle' ? one : /great|ultra|master/.test(g.k) ? !one : true).map(g => { const tag = mine(g), all = box.filter(e => g.k === 'gym' ? guards.has(e.u) || has(e, tag) : g.who(e, R(e))).sort(g.k === 'gym' ? (a, b) => (gymRank(a.id) || 999) - (gymRank(b.id) || 999) : () => 0), set = new Set(all.map(e => e.u)); return { ...g, tag, all, todo: all.filter(e => !has(e, tag)), stale: g.live ? box.filter(e => has(e, tag) && !set.has(e.u)) : [] }; }).filter(g => g.all.length || g.stale.length);
}
const plain = t => /^[\p{L}\p{N} ]+$/u.test(t);
export function tagHelper(ev, open) {
  let more = {}; const s = sheet('Tag helper', '<div id="tb"></div>');
  const draw = () => {
    const G = tagGroups(store.box, ev(), store.settings), names = store.settings.tags.map(t => t.n), el = $('#tb', s.el); if (!G.length) { el.innerHTML = '<div class="empty"><h3>Nothing to sort yet</h3><p>Scan some Pokémon first.</p></div>'; return; }
    el.innerHTML = `<div class="panel"><h3>How it works</h3><ol class="steps"><li>Copy a search and paste it into the search bar of your Pokémon in the game.</li><li>Hold one down to select several, pick them all, then tap Tag.</li><li>Come back and tap Tagged, so the app knows too. Scanning them again does the same.</li></ol></div>${G.map((g, i) => {
      const { batches: B, twins } = safeBatches(g.todo, store.box, 40), all = g.k === 'max', end = plain(g.tag) ? `&!#${g.tag}` : '', n = more[g.k] || 2, opt = [...new Set([g.tag, g.n, ...names])];
      return `<div class="panel" data-g="${i}"><div class="row" style="align-items:start"><div class="grow"><h3 style="margin:0">${g.t}</h3><p class="sm mut" style="margin:2px 0 10px">${g.d}</p></div><b class="num">${n0(g.all.length)}</b></div><div class="scroll mons" style="padding:0 0 10px;margin:0">${g.all.slice(0, 12).map(e => `<button data-e="${e.u}">${orbOf(e)}<span>${esc(name(e.id))}</span><small>CP ${e.cp}</small></button>`).join('')}</div>
      <label class="f">Your tag for these<select data-tag>${opt.map(t => `<option ${t === g.tag ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
      ${!g.todo.length ? '<p class="sm good">All of them have this tag.</p>' : `<p class="sm" style="margin-bottom:8px">${n0(g.todo.length)} still ${g.todo.length > 1 ? 'need' : 'needs'} the tag.</p>${all ? '<div class="row cpr"><div class="code grow">dynamax,gigantamax</div><button class="btn small" data-c="-1">Copy</button></div><p class="sm mut">This one finds every one you own, scanned or not.</p>' : B.slice(0, n).map((b, k) => `<div class="row cpr"><div class="code grow">${esc(b.s + end)}</div><button class="btn small" data-c="${k}">Copy ${b.n}</button></div>`).join('') + (B.length > n ? `<button class="lnk" data-more>Show ${B.length - n} more searches</button>` : '') + (twins.length ? `<p class="sm mut">${n0(twins.length)} can’t be told apart from a look-alike by search. Tag ${twins.length > 1 ? 'those' : 'that one'} by hand: ${esc(twins.slice(0, 4).map(e => `${name(e.id)} CP ${e.cp}`).join(', '))}${twins.length > 4 ? '…' : ''}</p>` : '')}<button class="btn block" data-ok style="margin-top:10px">Tagged</button>`}
      ${g.stale.length ? `<p class="sm" style="margin:12px 0 8px">${n0(g.stale.length)} ${g.stale.length > 1 ? 'have' : 'has'} this tag but ${g.stale.length > 1 ? 'don’t' : 'doesn’t'} fit this group: ${esc(g.stale.slice(0, 3).map(e => `${name(e.id)} CP ${e.cp}`).join(', '))}${g.stale.length > 3 ? '…' : ''}. If that’s on purpose, leave ${g.stale.length > 1 ? 'them' : 'it'}.</p><button class="btn small" data-st>Copy a search for ${g.stale.length > 1 ? 'them' : 'it'}</button>` : ''}</div>`; }).join('')}`;
    $$('[data-e]', el).forEach(b => b.onclick = () => open(store.box.find(e => e.u === b.dataset.e)));
    $$('[data-g]', el).forEach(p => {
      const g = G[+p.dataset.g], B = safeBatches(g.todo, store.box, 40).batches, end = plain(g.tag) ? `&!#${g.tag}` : '', on = (q, f) => { const b = $(q, p); if (b) b.onclick = f; };
      $('[data-tag]', p).onchange = e => { (store.settings.tagMap ||= {})[g.k] = e.target.value; store.save('settings'); draw(); };
      $$('[data-c]', p).forEach(b => b.onclick = () => copy(+b.dataset.c < 0 ? 'dynamax,gigantamax' : B[+b.dataset.c].s + end, 'Copied. Paste it into the game’s search bar.')); on('[data-more]', () => { more[g.k] = 99; draw(); });
      on('[data-st]', () => copy(safeBatches(g.stale, store.box, 60).batches[0]?.s || g.stale.map(e => `${sp(e.id).dex}&cp${e.cp}`)[0], 'Copied. Paste it into the game’s search bar.'));
      /* A tag for a job comes and goes with the job, so it never protects a Pokémon from the transfer list by itself. */
      on('[data-ok]', () => { if (!store.settings.tags.some(t => t.n.toLowerCase() === g.tag.toLowerCase())) store.settings.tags.push({ n: g.tag, keep: g.live ? 0 : keepTag(g.tag) ? 1 : 0 }); g.todo.forEach(e => { e.tg = [...new Set([...(e.tg || []), g.tag])]; }); store.rev = (store.rev || 0) + 1; store.save('box'); store.save('settings'); toast(`${n0(g.todo.length)} marked ${g.tag} in the app`); draw(); });
    });
  }; draw();
}

// Keep or transfer. Every Pokémon is checked against every job the app knows: each league and cup (as itself, as anything it
// evolves into, and as a Mega), raids by type, and themed cups that may come back. Each job goes to the best copy you own.
// A different attack set for the same league is a separate job, so a second copy is kept and told which attacks to have.
// What's left over is a transfer, and `look` marks the ones worth a second look first.
import { DB, sp, name, mvName, isElite, fname } from './db.js';
import { ivRank, leagueByCp } from './calc.js';
import { line, uses } from './boxlogic.js';
import { raidSquad, raidTop } from './raid.js';

const setKey = mv => mv[0] + '>' + mv.slice(1).filter(Boolean).sort().join('+'), OPEN = /^(all|mega|little)-/;
const memo = new Map(); let memoFor = null;
/* The jobs one species (or its Shadow or Mega) can do. tier: core = a real pick, solid = playable, niche = one of the best of its type. */
export function jobs(sid) {
  if (memoFor !== DB.uses) { memo.clear(); memoFor = DB.uses; } if (memo.has(sid)) return memo.get(sid); const D = DB.uses, out = []; memo.set(sid, out); if (!D) return out;
  const L = (D.uses[sid] || []).map(([k, r, v, mv]) => ({ ...D.formats[k], rank: r, score: v, mv: mv.map(i => D.moves[i]) })), caps = [...new Set(L.map(f => f.cp))];
  for (const cp of caps) {
    const l = L.filter(f => f.cp === cp), main = l.find(f => f.id.startsWith('all-')) || l.find(f => OPEN.test(f.id)) || l[0], g = new Map([[setKey(main.mv), { sid, cp, mv: main.mv, fm: [] }]]);
    for (const f of l) { const k = setKey(f.mv), cup = !OPEN.test(f.id), strong = f.score >= 84 && f.rank <= 40; if (g.has(k)) g.get(k).fm.push(f); else if (cup && strong) g.set(k, { sid, cp, mv: f.mv, fm: [f], second: main.mv }); else g.get(setKey(main.mv)).fm.push(f); }
    for (const j of g.values()) { j.fm.sort((a, b) => a.rank - b.rank); const t = f => cp === 10000 ? (f.score >= 80 ? 2 : f.score >= 72 ? 1 : 0) : OPEN.test(f.id) ? (f.rank <= 100 && f.score >= 83 ? 2 : f.rank <= 220 && f.score >= 81 ? 1 : 0) : (f.rank <= 30 && f.score >= 83 ? 2 : f.rank <= 70 && f.score >= 80 ? 1 : 0); const tier = Math.max(0, ...j.fm.map(t)); if (!tier) continue; const top = j.fm.filter(f => t(f) === tier); j.best = top.find(f => OPEN.test(f.id)) || top[0]; j.fm.sort((a, b) => (b === j.best) - (a === j.best)); /* name the league that's always on first */ j.tier = tier; j.v = tier * 100 + j.best.score - j.best.rank / 200 - (cp === 500 ? 40 : 0) - (j.second ? 5 : 0); out.push(j); }
    const m = out.find(j => j.cp === cp && !j.second); if (m) for (const j of out) if (j.cp === cp && j.second && m.tier >= j.tier) j.v = Math.min(j.v, m.v - 1); // the main set gets the better copy
  }
  for (const [cp, t, place, score, mv] of D.types[sid] || []) if (place <= 4 && !out.some(j => j.cp === cp)) out.push({ sid, cp, mv: mv.map(i => D.moves[i]), fm: [], tier: 0, type: t, place, best: { rank: null, score }, v: score - place - (cp === 500 ? 40 : 0) });
  return out;
}
const T = s => s[0].toUpperCase() + s.slice(1), ord = n => n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th');
export const jobPlace = j => j.fm.length ? fname(j.best.id) : `${leagueByCp(j.cp).name} League`;
/* Which of the wanted attacks does it still lack? null when its attacks were never scanned. */
export const lacks = (e, mv) => { const has = (e.mv || []).filter(Boolean); return has.length < 2 ? null : mv.filter(Boolean).filter(m => !has.includes(m)); };

/* How to get an attack: some need an Elite TM, and only a purified Pokémon can know Return. */
export const mvHow = (e, id, m) => mvName(m) + (m === 'RETURN' && e.sh !== 2 ? ' (purified ones only)' : isElite(id, m) ? ' (Elite TM)' : '');

export function evaluate(box, { maxLv = 50, protect = true, keepOnly = true, tags = [] } = {}) {
  const res = new Map(), slots = new Map(), all = new Map(), kept = new Map(), copies = {}, guard = new Set(tags.filter(t => t.keep).map(t => t.n.toLowerCase()));
  for (const e of box) copies[e.id + (e.sh === 1 ? '*' : '')] = (copies[e.id + (e.sh === 1 ? '*' : '')] || 0) + 1;
  /* 1. everyone applies for every job they could do */
  const US = new Map(); for (const e of [...box].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)) { // by species, so the IV tables can be reused and then dropped
    const mine = []; all.set(e.u, mine); US.set(e.u, uses(e, maxLv));
    for (const { id, path } of line(e.id)) {
      const forms = [e.sh === 1 && DB.sp.has(id + '_shadow') ? id + '_shadow' : id, ...(e.sh === 1 ? [] : (DB.megas.get(id) || []).filter(m => sp(m).released))];
      for (const sid of forms) for (const j of jobs(sid)) {
        if (j.cp === 500 && (path.length || !sp(id).family?.evolutions || sp(id).family.parent)) continue; const p = sp(sid), mega = p.mega, r = ivRank(p.baseStats, e.iv, j.cp, maxLv), over = !mega && r.level < e.lv;
        const miss = path.length ? null : lacks(e, j.mv), u = { id: mega ? sid : id, sid, path, ...r, at: r.cp, cp: j.cp, L: leagueByCp(j.cp), over, meta: Math.round(j.best.score), metaRank: j.best.rank, where: jobPlace(j), job: j, mega };
        mine.push(u); if (over) continue; const elite = miss?.some(m => isElite(id, m)), q = r.pct * (j.cp === 10000 ? 1.6 : 1) + (path.length ? 0 : .15) + (!path.length && e.lv >= r.level - 1 ? 2.5 : 0) + (miss && !miss.length ? 1.2 : 0) - (elite || (j.mv.includes('RETURN') && e.sh !== 2) ? 1.5 : 0);
        const k = sid + '|' + j.cp + (j.second ? '|' + setKey(j.mv) : ''); (slots.get(k) || slots.set(k, []).get(k)).push({ e, u, q });
      }
    }
  }
  /* 2. fill the strongest jobs first; one Pokémon holds one job */
  for (const s of slots.values()) s.sort((a, b) => b.q - a.q);
  const order = [...slots.values()].sort((a, b) => b[0].u.job.v - a[0].u.job.v), holder = new Map();
  for (const s of order) { const w = s.find(x => !kept.has(x.e.u)); holder.set(s[0].u.job, w || s[0]); if (w) kept.set(w.e.u, w.u); }
  const squad = raidSquad(box, line), wide = raidSquad(box, line, 12), stars = new Map(); for (const [t, l] of raidTop()) for (const id of l) stars.set(id, t);
  const twice = u => !!u.job.second && [...kept.values()].some(o => o !== u && o.sid === u.sid && o.cp === u.cp && !o.job.second);
  /* 3. verdicts */
  for (const e of box) {
    const us = US.get(e.u), mine = all.get(e.u), u = kept.get(e.u), p = sp(e.id), special = p.tags?.some(t => ['legendary', 'mythical', 'ultrabeast'].includes(t)), sum = e.iv[0] + e.iv[1] + e.iv[2], sq = squad.get(e.u), tag = (e.tg || []).find(t => guard.has(t.toLowerCase())), only = copies[e.id + (e.sh === 1 ? '*' : '')] === 1;
    let v, why, look = false, job = null; const say = [];
    if (u) {
      const j = u.job, me = u.id === e.id || u.mega, fit = u.pct >= (u.cp === 10000 ? 95 : 94), at = me && e.lv >= Math.min(u.level, 50) - 1, miss = me && !u.path.length ? lacks(e, j.mv) : null, who = u.mega ? `${name(u.sid)}` : name(u.id), places = j.fm.slice(0, 3).map(f => fname(f.id)).join(', ');
      const second = twice(u); job = { mv: j.mv, miss, where: u.where, second, more: j.fm.slice(1, 5).map(f => fname(f.id)) };
      if (j.tier === 2 && (fit || at)) { v = at && !miss?.length ? 'ready' : 'build'; why = second ? `A second ${who} for ${u.where} (#${u.metaRank}), with different attacks from your main one.` : `Best ${who} you own for ${u.where}: #${u.metaRank} there, IV rank ${u.rank}.`; }
      else if (j.tier) { v = 'keep'; why = second ? `A second ${who} for ${u.where} (#${u.metaRank}), with different attacks from your main one.${fit ? '' : ` Its IVs are only rank ${u.rank}, so swap it when a better one turns up.`}` : j.tier === 2 ? `The best ${who} you have for ${u.where} (#${u.metaRank}), but its IVs are only rank ${u.rank}. Swap it when a better one turns up.` : `Your ${who} for ${places || u.where} (#${u.metaRank}).`; }
      else { v = 'keep'; why = `${ord(j.place)}-best ${T(j.type)} type at the ${u.cp === 10000 ? 'Master' : u.cp.toLocaleString('en-US') + ' CP'} level. Cups that limit types can make it useful.`; }
      if (miss?.length) say.push(`Change its attacks: it needs ${miss.map(m => mvHow(e, u.id, m)).join(' and ')}.`);
    }
    if (sq) { if (!v || (v === 'keep' && u?.job.tier === 0)) { v = 'keep'; why = `One of your six best ${T(sq)} attackers for raids.`; } else say.push(`Also one of your six best ${T(sq)} raid attackers.`); }
    if (!v) {
      if (sum === 45) { v = 'keep'; why = 'Perfect 15/15/15.'; } else if (sum === 0) { v = 'keep'; why = 'A rare 0/0/0.'; } else if (e.keep) { v = 'keep'; why = 'You marked this as a keeper.'; } else if (tag) { v = 'keep'; why = `You tagged it ${tag}.`; } else if (e.bb) { v = 'keep'; why = 'Your Best Buddy.'; } else if (e.sy) { v = 'keep'; why = 'Shiny.'; }
      else if ((protect && (e.lk || special)) || (keepOnly && only)) { v = 'keep'; why = e.lk ? 'Lucky.' : special ? 'Legendary, Mythical or Ultra Beast.' : `The only ${name(e.id)}${e.sh === 1 ? ' (Shadow)' : ''} in your box.`; }
    }
    if (!v) {
      const built = x => !x.over && !x.path.length && !x.mega && x.cp < 10000 && e.lv >= x.level - 1 && x.pct >= 93, rel = mine.filter(x => x.job.tier || x.job.type).sort((a, b) => built(b) - built(a) || a.over - b.over || (b.job.tier > 0) - (a.job.tier > 0) || b.pct - a.pct), b = rel[0], h = b && holder.get(b.job);
      const wait = h && h.e !== e && built(b) && b.job.tier && !(!h.u.path.length && h.e.lv >= h.u.level - 1); // a better copy exists but isn't built yet
      if (wait) { res.set(e.u, { v: 'keep', why: `Already built for ${b.where}. Keep it until your CP ${h.e.cp} ${name(h.e.id)} (IV rank ${h.u.rank} against ${b.rank}) is powered up.`, look: false, job: { mv: b.job.mv, miss: lacks(e, b.job.mv), where: b.where, second: false, more: [] }, raid: null, lead: b, best: [b], us }); continue; }
      v = 'move';
      if (!b) why = `No league, cup or raid job for ${line(e.id).length > 1 ? 'it or anything it evolves into' : 'it'}.`;
      else if (b.over) why = `Already over the CP cap for ${b.where}, its one job.`;
      else if (h && h.e !== e) why = h.u.rank <= b.rank ? `Your CP ${h.e.cp} ${name(h.e.id)} is better for its job, ${b.where} (IV rank ${h.u.rank} against ${b.rank}).` : `Your CP ${h.e.cp} ${name(h.e.id)} is already built for its job, ${b.where}, and nearly as good (IV rank ${h.u.rank} against ${b.rank}).`; else why = 'Every job it could do is covered by a better one.';
      /* worth a second look before it goes */
      const gem = (e.mv || []).filter(Boolean).find(m => line(e.id).some(l => l.id === e.id && isElite(l.id, m)) && (rel.some(x => x.job.mv.includes(m)) || [...stars.keys()].some(k => k === e.id))), star = line(e.id).map(l => stars.get(e.sh === 1 && DB.sp.has(l.id + '_shadow') ? l.id + '_shadow' : l.id)).find(Boolean), unseen = !e.mv?.some(Boolean) && rel.some(x => !x.path.length && !x.over && x.job.tier === 2 && x.job.mv.some(m => isElite(x.id, m)));
      if (gem) { look = true; say.push(`It knows ${mvName(gem)}, which takes an Elite TM to get back.`); } else if (e.lv >= 35) { look = true; say.push(`You’ve already powered it up to level ${e.lv}.`); } else if (star && wide.has(e.u) && e.iv[0] >= 13) { look = true; say.push(`It’s just outside your six best ${T(star)} raid attackers.`); } else if (unseen) { look = true; say.push('Its attacks haven’t been scanned. If it has an Elite TM attack, keep it.'); }
      else if (b && !b.over && !b.path.length && b.job.tier === 2 && h && b.pct >= 98.5 && b.pct >= h.u.pct - .2) { look = true; say.push('It’s as good as the one you’re keeping, so pick the one with better attacks.'); }
    }
    const best = mine.filter(x => !x.over && x.job.tier).sort((a, b) => b.job.v - a.job.v); res.set(e.u, { v, why: [why, ...say].join(' '), look, job, raid: sq || null, lead: u || null, best, us });
  }
  return { res, slots };
}
/* Which capped league is this one finished for? Raising its CP or changing its attacks would spoil it there. */
export const heldFor = (e, r) => r?.v === 'ready' && r.lead && r.lead.cp < 10000 && !r.lead.mega ? { where: r.lead.where, mv: r.job?.mv || [] } : null;

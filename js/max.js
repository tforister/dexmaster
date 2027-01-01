// Max Battles at Power Spots. Only Pokémon caught as Dynamax or Gigantamax can go in, plus Crowned Zacian, Crowned Zamazenta and
// Eternatus. Everywhere else a Max Pokémon is an ordinary one: raids, Gyms and leagues all take it. So it can stand in for a normal
// one, but a normal one can never stand in for it.
import { DB, sp, name, mvName, isElite, candyKey, find } from './db.js';
import { cpmAt, eff, TYPES } from './calc.js';
import { line } from './boxlogic.js';

export const KIND = ['', 'Dynamax', 'Gigantamax', 'Dynamax or Gigantamax', 'Max Battle ready'];
/* Max Attack power at levels 1 to 3. Not in the game file: these match the damage GO Hub publishes for 60 Pokémon. */
const POWER = { 1: [250, 300, 350], 2: [350, 400, 450], 4: [250, 300, 350] }, powerOf = (id, k, n = 3) => (id === 'eternatus' ? POWER[2] : POWER[k === 3 ? 2 : k])[Math.max(1, n) - 1];
/* Max Guard adds this much HP as a shield, Max Spirit heals this share of its HP for everyone. */
export const GUARD = [20, 40, 60], SPIRIT = [8, 12, 16];
const TAG = /^(d ?[&/+]? ?g|g ?[&/+] ?d|d-?max|g-?max|dyna(max)?|giga(ntamax)?|max (battles?|pok[eé]mon)|dynamax ?[&/+] ?gigantamax)$/i;
export const maxTag = t => TAG.test(String(t).trim());
export const gmax = id => DB.max?.giga[id] || DB.max?.giga[id + '_amped'] || null, own = id => DB.max?.own[id] || null;
/* What is it? 0 a normal Pokémon, 1 Dynamax, 2 Gigantamax, 3 tagged for Max Battles but it could be either, 4 one of the three that
   get in as they are. The page in the game or the trainer's own answer (mx) settles it; otherwise a tag such as “D&G” does. */
export function maxOf(e) {
  if (own(e.id)) return 4; if (/^(zacian|zamazenta)/.test(e.id)) return 0; if (e.mx != null) return e.mx; const t = (e.tg || []).filter(maxTag); if (!t.length) return 0;
  return t.some(x => /^g(-?max|iga)/i.test(x)) && gmax(e.id) ? 2 : t.some(x => /^d(-?max|yna)[a-z]*$/i.test(x)) ? 1 : gmax(e.id) ? 3 : 1;
}
/* Caught as a Max Pokémon: judged for Max Battles, apart from the normal ones. */
export const isMax = e => { const k = maxOf(e); return k > 0 && k < 4; };
export const canMax = e => maxOf(e) > 0;
/* Could this species be one at all? Unknown until the data is there. */
export const couldMax = id => !DB.max || !!gmax(id) || line(id).some(x => DB.max.dyna.includes(x.id)) || DB.max.dyna.some(d => line(d).some(x => x.id === id));
const fastOf = e => (e.mv || []).filter(Boolean).find(m => DB.mv.get(m)?.energyGain > 0) || null, quickest = m => (DB.pve[m]?.[1] || 1000) <= 500;
export const isQuick = quickest;
/* Hidden Power counts as Normal here, whatever its type says, and nobody can choose that type, so it's never suggested. */
const typeOf = m => /^HIDDEN_POWER/.test(m || '') ? 'normal' : DB.mv.get(m)?.type;
/* Its Max Attack: a Gigantamax always has its own, a Dynamax one takes the type of its fast attack. */
export function maxMove(e, id = e.id, fast = fastOf(e)) {
  const k = maxOf(e), g = k === 4 ? own(id) : k > 1 ? gmax(id) : null; if (g) return { type: g[0], name: g[1], fixed: true }; const t = typeOf(fast); return t ? { type: t, name: DB.max?.moves[t] || 'Max Attack', fixed: false } : null;
}
/* What the next level costs: which is 0 for the attack, 1 and 2 for Max Guard and Max Spirit. */
export function levelCost(id, which, to) { const c = DB.max?.cost[DB.max.group[id] || 1]?.[which ? 'b' : 'a']?.[to - 1]; return c ? { mp: c[0], candy: c[1], xl: c[2], dust: c[3] || 0 } : null; }
export const costText = c => !c ? '' : [c.mp > 1 && `${c.mp.toLocaleString('en-US')} Max Particles`, c.candy > 1 && `${c.candy.toLocaleString('en-US')} Candy`, c.xl && `${c.xl} XL Candy`, c.dust > 1 && `${c.dust.toLocaleString('en-US')} Stardust`].filter(Boolean).join(' and ');

/* ---------- how good is it? ---------- */
const hit = (id, k, type, iv, lv, n) => { const p = sp(id); return (p.baseStats.atk + iv[0]) * cpmAt(Math.min(51, lv)) * powerOf(id, k, n) * (p.types.includes(type) ? 1.2 : 1); };
/* Share of its HP one attack takes, averaged over the attack types it may face. A boss hits with about 290 Attack. */
const loss = (id, iv, lv, types = TYPES) => { const p = sp(id), m = cpmAt(Math.min(51, lv)), d = (p.baseStats.def + iv[1]) * m, hp = Math.floor((p.baseStats.hp + iv[2]) * m); return types.reduce((s, t) => s + Math.floor(50 * 290 / d * eff(t, p.types)) + 1, 0) / types.length / hp; };
let memo = null, memoOf = null; const PERFECT = [15, 15, 15];
/* The strongest there is for each type at level 40, and the toughest tank, as the yardstick. */
function best() {
  if (memoOf === DB.max && memo) return memo; memoOf = DB.max; const top = {}, put = (t, v, id, k) => { if (!(top[t]?.v >= v)) top[t] = { v, id, k }; }; if (!DB.max) return memo = { top, most: 1, tank: 1 };
  for (const id of DB.max.dyna) if (sp(id)?.released) for (const t of new Set(sp(id).fastMoves.map(typeOf))) if (t) put(t, hit(id, 1, t, PERFECT, 40), id, 1);
  for (const [id, g] of Object.entries(DB.max.giga)) if (g[2] && sp(id)?.released) put(g[0], hit(id, 2, g[0], PERFECT, 40), id, 2); for (const [id, g] of Object.entries(DB.max.own)) put(g[0], hit(id, 4, g[0], PERFECT, 40), id, 4);
  return memo = { top, most: Math.max(...Object.values(top).map(x => x.v)), tank: sp('blissey') ? loss('blissey', PERFECT, 40) : .28 };
}
export const strongest = () => best().top;
export const tankScore = (id, iv = PERFECT, lv = 40) => 100 * best().tank / loss(id, iv, lv);
/* Every part it could play, as it is or evolved. share: how close it comes to the strongest there is of that type. worth: how good
   a use of this Pokémon it is, where plain damage counts for more, and so does what it already knows. */
function parts(e) {
  const k = maxOf(e), B = best(), out = [], lv = Math.max(40, e.lv), now = fastOf(e), L = k === 1 ? line(e.id) : [{ id: e.id, path: [] }];
  for (const { id, path } of L) {
    if (path.length && !sp(id)?.released) continue; const p = sp(id), pool = p.fastMoves.filter(m => m === now || !(isElite(id, m) || /^HIDDEN_POWER/.test(m))), add = (type, f) => { const v = hit(id, k, type, e.iv, lv), s = Math.min(1, v / ((B.top[type]?.v || v) * cpmAt(Math.min(51, lv)) / cpmAt(40))); out.push({ role: 'atk', type, id, path, f, v, share: s, worth: (s * .4 + v / B.most * .6) * (type === 'normal' ? .6 : 1) + (!path.length && (!f || f.includes(now)) ? .04 : 0) }); }; // nothing is weak to Normal
    const g = k === 4 ? own(id) : k > 1 ? gmax(id) : null; if (g) add(g[0], null); else for (const t of new Set(pool.map(typeOf))) if (t) add(t, pool.filter(m => typeOf(m) === t).sort((a, b) => (b === now) - (a === now) || quickest(b) - quickest(a)));
    const fast = pool.filter(quickest).sort((a, b) => (b === now) - (a === now)), s = tankScore(id, e.iv, lv); out.push({ role: 'tank', id, path, f: fast.length ? fast : null, slow: !fast.length, share: s / 100, worth: Math.min(1, s / 75) * (fast.length ? 1 : .85) });
  }
  return out;
}
const WORTH = .72, LV = 40, TANKS = 3, T = s => s[0].toUpperCase() + s.slice(1), n0 = n => Math.round(n).toLocaleString('en-US'), either = l => l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} or ${l.at(-1)}`;
/* What's left to do before a part is finished. open: what the app can't know until it has been scanned. */
function todo(e, x) {
  const l = [], open = [], now = fastOf(e), k = maxOf(e), lv = e.xm?.[0];
  if (x.path.length) l.push(`evolve it into ${name(x.id)}`); if (e.lv < LV) l.push(`power it up to level ${LV}`);
  if (x.f && !x.path.length) { if (!now) open.push('attacks'); else if (!x.f.includes(now)) l.push(`change its fast attack to ${either(x.f.slice(0, 3).map(mvName))}${x.role === 'atk' ? `, which makes its Max Move ${DB.max.moves[x.type]}` : ', which fills the Max Meter twice as fast'}`); }
  if (x.role === 'atk') { if (lv == null) open.push('levels'); else if (lv < 3) { const c = levelCost(x.id, 0, lv + 1), m = maxMove(e, x.id, x.f?.[0] || now); l.push(`raise ${m?.name || 'its Max Attack'} to level ${lv + 1}${c ? ` (${costText(c)})` : ''}`); } }
  return { l, open, k };
}
/* Sorts a trainer's Max Pokémon into who does what: the two best attackers of each type and the three best tanks. Each one is
   counted for the part that suits it most, so a good Steel attacker isn't sent off to be a Bug one because Steel is taken. */
export function maxJobs(box) {
  const all = box.filter(canMax), P = new Map(all.map(e => [e.u, parts(e)])), lead = new Map(), also = new Map(), types = new Map(), pick = (e, r) => { const l = P.get(e.u).filter(x => x.role === r).sort((a, b) => b.worth - a.worth), now = r === 'atk' && l.find(x => !x.path.length && x.f?.includes(fastOf(e))); return now && now.share >= WORTH && now.v >= l[0].v * .95 ? now : l[0]; } /* no new attack for the same damage */, own1 = new Map(all.map(e => [e.u, pick(e, 'atk')]).filter(x => x[1]));
  for (const e of all) { const x = own1.get(e.u); if (x) (types.get(x.type) || types.set(x.type, []).get(x.type)).push({ e, x }); } for (const l of types.values()) l.sort((a, b) => b.x.v - a.x.v || b.e.lv - a.e.lv);
  const tanks = all.map(e => ({ e, x: pick(e, 'tank') })).filter(t => t.x?.share >= .5).sort((a, b) => b.x.worth - a.x.worth || b.x.share - a.x.share || b.e.lv - a.e.lv).slice(0, TANKS);
  for (const l of types.values()) { let n = 0; for (const { e, x } of l) { if (n > 1 || x.share < WORTH) break; if (n && candyKey(l[0].e.id) === candyKey(e.id) && (x.path.length || e.lv < LV)) continue; /* a second one of the same kind only counts once it's built */ lead.set(e.u, { ...x, nth: ++n }); } }
  tanks.forEach(({ e, x }, i) => { const t = { ...x, nth: i + 1 }, a = lead.get(e.u); if (!a || t.worth > a.worth) { lead.set(e.u, t); if (a) also.set(e.u, a); } else also.set(e.u, t); });
  return { all, own: own1, lead, also, types, tanks };
}
const ORD = ['', 'best', 'second-best', 'third-best'];
/* The verdict for each Max Pokémon. Never “transfer”: the app can't see everything that was put into one, and they're hard to replace. */
export function judgeMax(box, { guard = new Set(), shiny = () => false } = {}) {
  const out = new Map(); if (!DB.max) { for (const e of box.filter(isMax)) out.set(e.u, { v: 'keep', why: 'Kept for Max Battles. Open the app once with a connection to load the rest.', kind: maxOf(e), lead: null, also: null, todo: [], open: [], move: null, quick: null }); return out; } // its data file hasn't loaded yet
  const J = maxJobs(box);
  for (const e of J.all) {
    const k = maxOf(e), does = J.lead.get(e.u) || null, a = J.also.get(e.u) || null, mv = maxMove(e), top = J.own.get(e.u), say = []; let v, why, t = { l: [], open: [] };
    const who = id => `${k < 3 ? KIND[k] + ' ' : ''}${name(id)}`;
    if (k === 3) { v = 'keep'; why = 'Tagged for Max Battles. Is it Dynamax or Gigantamax? Choose below, or scan its page again and the app reads it.'; }
    else if (does) {
      t = todo(e, does); v = t.l.length ? 'build' : t.open.includes('attacks') ? 'keep' : 'ready';
      why = `${v === 'ready' ? 'Ready for Max Battles: your' : 'Your'} ${does.role === 'tank' ? `${ORD[does.nth]} tank there` : `${ORD[does.nth]} ${T(does.type)} attacker${v === 'ready' ? ' there' : ' for Max Battles'}`}${does.path.length ? ` once it’s ${who(does.id)}` : ''}.`;
      if (t.l.length) say.push(`Next: ${t.l.join(', then ')}.`); if (t.open.includes('attacks')) say.push('Scan its attacks to see if it’s finished.');
      if (does.role === 'atk' && mv?.fixed) say.push(k === 4 ? `It uses ${mv.name} there, whatever its attacks are.` : `A Gigantamax always uses ${mv.name}, whatever its fast attack is.`);
      if (does.role === 'tank' && e.xm && !e.xm[1] && !e.xm[2]) { const c = levelCost(e.id, 1, 1); say.push(`A tank gets more out of Max Guard or Max Spirit, and both are still locked${c ? ` (${costText(c)} each)` : ''}.`); }
      if (a) say.push(a.role === 'tank' ? `Also your ${ORD[a.nth]} tank.` : `It could also attack there as a ${T(a.type)} type${a.f && !a.f.includes(fastOf(e)) ? ` with ${either(a.f.slice(0, 2).map(mvName))}` : ''}.`);
    } else {
      const twin = J.all.find(o => o !== e && maxOf(o) === k && candyKey(o.id) === candyKey(e.id) && line(o.id).some(l => line(e.id).some(q => q.id === l.id)) && o.iv.every((n, i) => n >= e.iv[i]) && (o.iv.join() !== e.iv.join() || o.cp > e.cp || (o.cp === e.cp && o.u < e.u))), sum = e.iv[0] + e.iv[1] + e.iv[2];
      const safe = shiny(e) || e.lk || e.bb || e.keep || e.lb || sum === 45 || sum === 0 || e.lv >= 35 || (e.xm || []).some((n, i) => n > (i ? 0 : 1)) || sp(e.id).tags?.some(q => /legendary|mythical|ultrabeast/.test(q)) || (e.tg || []).some(q => !maxTag(q) && guard.has(q.toLowerCase()));
      if (twin && !safe) { v = 'look'; why = `Your CP ${n0(twin.cp)} ${who(twin.id)} does everything this one can, with better IVs. Max Moves are raised one Pokémon at a time, so check this one’s before you let it go.`; }
      else { v = 'keep'; why = top && top.share >= WORTH ? `A backup ${T(top.type)} attacker for Max Battles. ${J.types.get(top.type).slice(0, 2).map(o => `CP ${n0(o.e.cp)} ${name(o.e.id)}`).join(' and ')} hit harder.` : `No strong part in Max Battles${top ? `: at best a ${T(top.type)} attacker with ${Math.round(top.share * 100)}% of the top damage` : ''}.`; }
    }
    out.set(e.u, { v, why: [why, ...say].join(' '), kind: k, lead: does, also: a, todo: t.l, open: t.open, move: does?.role === 'atk' && !does.path.length && does.f ? maxMove(e, does.id, does.f[0]) : mv, quick: fastOf(e) ? quickest(fastOf(e)) : null });
  }
  return out;
}

/* ---------- a team for one boss ---------- */
/* Three go in. The usual plan: tanks with a quick fast attack fill the Max Meter, then the attacker comes in for the Max Moves. */
export function maxParty(boss, box, n = 3) {
  const b = sp(boss); if (!b || !DB.max) return []; const T0 = b.types, blows = [...new Set([...b.chargedMoves, ...(b.extraChargedMoves || [])].map(m => DB.mv.get(m)?.type).filter(Boolean))], face = blows.length ? blows.flatMap(t => b.types.includes(t) ? [t, t] : [t]) : TYPES, rows = [];
  for (const e of box) {
    const k = maxOf(e); if (!k) continue; const now = fastOf(e), lvl = e.xm?.[0], p = sp(e.id), pool = p.fastMoves.filter(m => m === now || !isElite(e.id, m)), dmg = f => { const m = maxMove(e, e.id, f); return m ? { f, m, v: hit(e.id, k, m.type, e.iv, e.lv, lvl ?? 3) * eff(m.type, T0) } : null; };
    const cur = dmg(now), opts = cur?.m.fixed || k === 4 ? [cur].filter(Boolean) : pool.map(dmg).filter(Boolean).sort((x, y) => y.v - x.v), top = opts[0], use = cur && (!top || cur.v >= top.v * .87) ? cur : top; if (!use) continue;
    const quick = now ? quickest(now) : pool.some(quickest), fastest = pool.filter(quickest), l = loss(e.id, e.iv, e.lv, face);
    rows.push({ e, id: e.id, k, move: use.m, atk: use.v, eff: eff(use.m.type, T0), change: now && use.f !== now && !use.m.fixed ? use.f : null, known: !!now, lvl: lvl ?? null, tank: 1 / l * (quick ? 1 : .8), hits: 1 / l, quick, faster: now && !quick && fastest.length ? fastest[0] : null });
  }
  const A = [...rows].sort((x, y) => y.atk - x.atk || y.tank - x.tank), D = [...rows].sort((x, y) => y.tank - x.tank), out = []; if (A[0]) out.push({ ...A[0], role: 'atk' });
  for (const x of D) { if (out.length >= n) break; if (!out.some(o => o.e === x.e)) out.push({ ...x, role: 'tank', change: null }); }
  const spare = A.filter(x => !out.some(o => o.e === x.e) && x.eff > 1).slice(0, 3).map(x => ({ ...x, role: 'atk' })); return Object.assign(out, { spare });
}
/* The bosses LeekDuck lists for the coming weeks, soonest first. */
export function maxBosses(events, now = Date.now()) {
  const day = t => new Date(t).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }), out = []; for (const e of events || []) {
    if (!/^max-/.test(e.type) || Date.parse(e.end) < now) continue; for (const m of e.name.matchAll(/(Dynamax|Gigantamax) ((?:Alolan |Galarian |Hisuian |Paldean )?[A-Z][\w.'’é-]*(?: [A-Z][\w.'’é-]*)*?)(?= during| Max |,| and|$)/g)) { const reg = m[2].match(/^(Alolan|Galarian|Hisuian|Paldean) (.+)/), id = find(reg ? `${reg[2]} (${reg[1].toLowerCase()})` : m[2], 1)[0]; if (id && !out.some(o => o.id === id && o.kind === (m[1] === 'Dynamax' ? 1 : 2))) out.push({ id, kind: m[1] === 'Dynamax' ? 1 : 2, at: Date.parse(e.start), when: Date.parse(e.start) <= now ? 'On now' : day(e.start) }); }
  } return out.sort((a, b) => a.at - b.at).slice(0, 8);
}

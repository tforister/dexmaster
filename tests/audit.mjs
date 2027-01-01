import * as D from '../js/db.js'; import * as C from '../js/calc.js'; import { line } from '../js/boxlogic.js';
/* Caught as Dynamax or Gigantamax: says so, or carries the trainer's tag for it. Written out here again on purpose. */
const big = e => !/^(zacian|zamazenta|eternatus)/.test(e.id) && (e.mx != null ? e.mx > 0 : (e.tg || []).some(t => /^(d&g|dynamax|gigantamax)$/i.test(t)));
/* An auditor that shares no code with keep.js: it works out every form, league and stat product itself, and checks that each
   Pokémon on the transfer list really is covered by others that stay, one apiece, for everything it could be used for. */
const EDGES = { 500: 250, 1500: 500, 2500: 350, 10000: 160 };
export function audit(box, res, maxLv = 50) {
  const forms = (id, fixed) => { const out = new Set(), go = i => { if (out.has(i) || !D.sp(i)) return; out.add(i); for (const k of [...(D.sp(i).family?.evolutions || []), ...Object.keys(D.DB.evo[i] || {})]) { const b = k.replace(/_shadow$/, '').replace(/^toxtricity_.*/, 'toxtricity'); // the rankings file both Toxtricity forms under one name
    if (D.sp(b) && !D.sp(b).mega) go(b); } }; if (fixed) out.add(id); else go(id); return [...out].filter(i => i === id || D.sp(i).released); };
  const prod = (i, iv, cap) => { const b = D.sp(i).baseStats; let l = 1; for (let x = 1; x <= maxLv; x += .5) if (cap >= 10000 || C.cpAt(b, iv, x) <= cap) l = x; else break; const m = C.cpmAt(l); return { l, v: (b.atk + iv[0]) * m * (b.def + iv[1]) * m * Math.max(10, Math.floor((b.hp + iv[2]) * m)) }; };
  const cls = e => (big(e) ? 'm' : '') + (e.sh === 1 ? 's' : '') + (e.sy ? 'y' : ''), cup = {}, real = {}; for (const [sid, l] of Object.entries(D.DB.uses.uses)) for (const [k, r, v] of l) { const f = D.DB.uses.formats[k], w = sid + '|' + f.cp; if (r <= 150) cup[w] = true; if (r <= 60 && v >= 84) real[w] = true; } for (const [sid, l] of Object.entries(D.DB.uses.types)) for (const [cp, , place] of l) if (place <= 4) cup[sid + '|' + cp] = true;
  const M = { L: 500, G: 1500, U: 2500 }, does = e => { const out = []; for (const i of forms(e.id, /NOEVOLVE/i.test(e.co || ''))) for (const cap of [500, 1500, 2500, 10000]) { const sid = e.sh === 1 && D.DB.sp.has(i + '_shadow') ? i + '_shadow' : i, first = i === e.id && D.sp(i).family?.evolutions && !D.sp(i).family.parent, mark = M[e.lb?.[0]] === cap && e.lb[1] === i; if (cap === 500 && !first && !mark) continue; if (cap < 10000 && C.cpAt(D.sp(i).baseStats, e.iv, e.lv) > cap) continue; const p = prod(i, e.iv, cap); out.push({ i, sid, cap, ...p, mark, used: mark || real[sid + '|' + cap] || ((D.DB.ranks[cap]?.[sid]?.[0] <= EDGES[cap] || cup[sid + '|' + cap]) && C.ivRank(D.sp(i).baseStats, e.iv, cap, maxLv).pct >= 86), /* a rarely used one with poor IVs is not worth holding */ done: i === e.id && cap < 10000 && e.lv >= Math.min(p.l, 50) - 1 }); } return out; };
  const all = new Map(box.map(e => [e.u, does(e)])), stay = box.filter(e => res.get(e.u).v !== 'move'), wrong = [];
  for (const e of box) {
    if (res.get(e.u).v !== 'move') continue; const say = t => wrong.push(`${e.id} CP ${e.cp} ${e.iv.join('/')} ${e.lb || ''}: ${t}`), sum = e.iv[0] + e.iv[1] + e.iv[2];
    if (big(e)) say('a Max Pokémon is never a transfer'); if (e.sy || e.lk || e.bb || e.keep || e.co || e.bg || sum === 45 || sum === 0 || D.sp(e.id).tags?.some(t => /legendary|mythical|ultrabeast/.test(t))) say('should be protected'); if (!stay.some(k => k.id === e.id && cls(k) === cls(e))) say('last of its kind');
    const mine = all.get(e.u), done = mine.filter(x => x.done && x.used), need = mine.filter(x => x.used && (!done.length || done.some(d => d.cap === x.cap)));
    const can = need.map(x => stay.filter(k => cls(k) === cls(e) && all.get(k.u).some(y => y.sid === x.sid && y.cap === x.cap && y.v >= x.v * .9997))), who = new Map(); // one keeper per job
    const put = (i, seen) => can[i].some(k => { if (seen.has(k.u)) return false; seen.add(k.u); if (!who.has(k.u) || put(who.get(k.u), seen)) { who.set(k.u, i); return true; } return false; }); need.forEach((x, i) => { if (!put(i, new Set())) say(`nobody covers ${x.sid} at ${x.cap}`); });
  }
  return wrong;
}
const dice = seed => { let s = seed; return n => (s = s * 48271 % 2147483647) % n; };
/* A made-up box: a few evolution families, all levels, some Shadow, shiny, Lucky and league-marked. */
export function randomBox(n, size = 90) {
  const heads = [...D.DB.sp.values()].filter(p => p.released && !p.shadow && !p.mega && !p.dup && !p.family?.parent && line(p.speciesId).length > 1).map(p => p.speciesId), r = dice(n * 7919), fam = Array.from({ length: 6 }, () => heads[r(heads.length)]);
  return Array.from({ length: size }, (_, i) => { const l = line(fam[r(6)]), id = l[r(l.length)].id, sh = r(6) === 0 && D.DB.sp.has(id + '_shadow') ? 1 : 0, iv = r(3) ? [r(6), 9 + r(7), 9 + r(7)] : [r(16), r(16), r(16)], lv = 1 + r(99) / 2, b = D.sp(id).baseStats, e = { u: 'q' + i, id, iv, lv, sh, cp: C.cpAt(b, iv, lv), hp: C.hpAt(b, iv, lv), mv: [D.sp(id).fastMoves[0], D.sp(id).chargedMoves[0], undefined] }; if (r(9) === 0) e.sy = 1; if (r(20) === 0) e.lk = 1; if (i % 17 === 5) e.co = i % 2 ? 'cHOLIDAY_2016' : 'cAPRIL_2020_NOEVOLVE'; if (i % 41 === 7) e.bg = 1 + i % 2; if (r(7) === 0 && !sh) { if (r(3)) e.mx = 1 + r(2); else e.tg = ['D&G']; } if (r(3) === 0) { const f = line(id), L = ['L', 'G', 'U'][r(3)]; e.lb = [L, L === 'L' ? id : f[r(f.length)].id]; } return e; });
}

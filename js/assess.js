// Rates one Pokémon for every league, the way Poké Genie does: which evolution to use, its IV rank out of 4,096, the
// percentage, the stat product and what it costs. Everything is worked out here from the CP, HP and IVs that were scanned.
import { KIND, maxOf } from './max.js';
import { DB, sp, name, bare, mvName } from './db.js';
import { LEAGUES, beats, cut, leagueByCp, ivRank } from './calc.js';
import { uses, costTo, line } from './boxlogic.js';
import { markOf } from './keep.js';

export const pc = v => cut(v) + '%';
/* One row per league, with the evolution that suits it best. all: every evolution for that league. r: its verdict, if known. */
export function assess(e, r, maxLv = 50) {
  const base = r?.us || uses(e, maxLv), L5 = LEAGUES[0], small = line(e.id).filter(x => !base.some(u => u.cp === 500 && u.id === x.id)).map(({ id, path }) => { const k = ivRank(sp(id).baseStats, e.iv, 500, maxLv); return { id, sid: id, path, ...k, at: k.cp, cp: 500, L: L5, over: k.level < e.lv, metaRank: null, meta: 0 }; }); // cups under 500 CP can allow evolved ones too
  const us = [...base, ...small].map(u => ({ ...u, beats: beats(u.rank) })), mk = markOf(e);
  const rows = LEAGUES.map(L => {
    const all = us.filter(u => u.cp === L.cp).sort((a, b) => a.over - b.over || (a.metaRank ?? 9e3) - (b.metaRank ?? 9e3) || b.pct - a.pct); if (!all.length) return null;
    const u = all.find(x => mk?.cp === L.cp && x.id === mk.id) || all.find(x => r?.lead?.cp === L.cp && !r.lead.mega && x.id === r.lead.id) || all[0]; return { ...u, key: L.key, league: L.cp === 500 ? 'Little Cup' : `${L.name} League`, all, marked: mk?.cp === L.cp, cost: u.over ? null : costTo(e, u) };
  }).filter(Boolean), open = rows.filter(x => !x.over), lead = r?.lead && rows.find(x => x.cp === r.lead.cp && !x.over);
  return { rows, best: lead || open.slice().sort((a, b) => (b.meta || 40) + (b.beats - 90) * .4 - (a.meta || 40) - (a.beats - 90) * .4)[0] || null };
}
/* “Great 94.5% as Typhlosion, Ultra 98.9%, Master 41.2%” */
export const brief = (e, a) => a.rows.filter(x => !x.over).map(x => `${leagueByCp(x.cp).name} ${pc(x.beats)}${x.id !== e.id ? ` as ${name(x.id)}` : ''}`).join(', ');

/* ---------- the whole box as a table, in Poké Genie's columns, with every league filled in ---------- */
const HEAD = ['Index', 'Name', 'Form', 'Pokemon Number', 'Gender', 'CP', 'HP', 'Atk IV', 'Def IV', 'Sta IV', 'IV Avg', 'Level Min', 'Level Max', 'Quick Move', 'Charge Move', 'Charge Move 2', 'Scan Date', 'Original Scan Date', 'Catch Date', 'Weight', 'Height', 'Lucky', 'Shadow/Purified', 'Favorite', 'Dust'], PER = ['Rank %', 'Rank #', 'Stat Prod', 'Dust Cost', 'Candy Cost', 'Name', 'Form', 'Sha/Pur'];
const REGION = { alolan: 'Alola', galarian: 'Galar', hisuian: 'Hisui', paldean: 'Paldea' }, formOf = id => { const f = (sp(id).speciesName.match(/\((.*?)\)/)?.[1] || '').replace(/^Shadow$/, ''); return REGION[f.toLowerCase()] || f; };
export function toCSV(box, ev, maxLv) {
  const q = v => { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : /^[=+@-]/.test(v) && isNaN(v) ? `'${v}` : v; }, day = d => d ? d.replace(/^(\d+)-0?(\d+)-0?(\d+)$/, '$2/$3/$1') : '', V = { ready: 'Ready', build: 'Build', keep: 'Bench', look: 'Your call', move: 'Transfer' }, KEYS = ['G', 'U', 'L', 'M'];
  const head = [...HEAD, ...['G', 'U', 'L'].flatMap(k => PER.map(p => `${p} (${k})`)), 'Marked for PvP use', ...PER.map(p => `${p} (M)`), 'XL Candy Cost (G)', 'XL Candy Cost (U)', 'XL Candy Cost (L)', 'XL Candy Cost (M)', 'Best league', 'Verdict', 'Why', 'Shiny', 'Best Buddy', 'Tags', 'Dynamax/Gigantamax', 'Max Move levels'];
  const rows = box.map((e, i) => {
    const r = ev?.res.get(e.u), a = assess(e, r, maxLv), by = Object.fromEntries(a.rows.map(x => [x.key, x])), cell = k => { const x = by[k]; return !x || x.over ? PER.map(() => '') : [x.beats.toFixed(2) + '%', x.rank, x.pct.toFixed(2) + '%', x.cost.dust, x.cost.candy, bare(x.id), formOf(x.id), e.sh || 0]; }, mv = e.mv || [];
    return [i + 1, bare(e.id), formOf(e.id), sp(e.id).dex, '', e.cp, e.hp, ...e.iv, ((e.iv[0] + e.iv[1] + e.iv[2]) / 45 * 100).toFixed(1), e.lv, e.lv, ...[0, 1, 2].map(k => mv[k] ? mvName(mv[k]) : ''), e.at && isNaN(e.at) ? e.at : '', '', day(e.cd), e.kg || '', '', e.lk ? 1 : 0, e.sh || 0, e.fav || 0, '', ...['G', 'U', 'L'].flatMap(cell), e.lb?.[0] || a.best?.key || '', ...cell('M'), ...KEYS.map(k => by[k] && !by[k].over ? by[k].cost.xl : ''), a.best ? `${a.best.league}${a.best.id !== e.id ? ` as ${name(a.best.id)}` : ''}` : '', V[r?.v] || '', r?.why || '', e.sy ? 1 : 0, e.bb ? 1 : 0, (e.tg || []).join('; '), KIND[maxOf(e)], maxOf(e) && e.xm ? e.xm.map(x => x ?? '?').join('/') : ''].map(q).join(',');
  });
  return '\ufeff' + [head.join(','), ...rows].join('\n') + '\n';
}

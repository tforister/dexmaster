// "Do this today": the few things worth doing now, from the events, the raids and the trainer's own box. Nothing here is
// written by an AI. Each item: k (stays the same all day, so it can be ticked off), t, d, go (a hash) or u (a box entry), e (for the picture).
import { sp, full, name, mvName, find, fname, short, DB, isElite } from './db.js';
import { maxBosses, KIND } from './max.js';
const H = 36e5, hour = t => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', ...(new Date(t).getMinutes() ? { minute: '2-digit' } : {}) }), dayOf = t => new Date(t).toDateString();
export const dayKey = (now = Date.now()) => { const d = new Date(now); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const SHORT = /^(community-day|raid-day|raid-hour|pokemon-spotlight-hour|max-mondays|max-battles|hatch-day|research-day|elite-raids|pokemon-go-fest|pokemon-go-tour|wild-area)$/;
/* Who is an event about? "Mega Latios Raid Hour" and "Raikou, Entei, and Suicune Raid Hour" name their bosses. */
export const bossesIn = n => n.replace(/^(.+?) Super Mega Raid Day$/, 'Mega $1').replace(/\b(Super Mega )?(Raid (Hour|Day)|in 5-star.*)$/i, '').split(/,\s*(?:and\s+)?|\s+and\s+/).map(x => x.trim()).filter(x => x.length > 2).map(x => { const m = x.match(/^Mega (.+?)( [XY])?$/), q = m ? m[1] : x, id = find(q, 1)[0]; if (!id || !name(id).toLowerCase().startsWith(q.toLowerCase().slice(0, 4))) return null; if (!m) return id; return (DB.megas.get(id) || []).find(g => !m[2] || g.endsWith(m[2].trim().toLowerCase())) || id; }).filter(Boolean);
const teamLine = l => { if (!l.length) return ''; const fix = l.filter(x => x.change.length).length; return fix ? `Change ${fix} attack${fix > 1 ? 's' : ''} in your team first` : 'Your team is ready'; };
export function todayList({ box, res, raids = [], events = [], cur, next = [], plan = [], settings = {}, party, maxParty, useful = 0, listed = 0, now = Date.now() }) {
  const out = [], on = events.filter(e => SHORT.test(e.type) && !/Z$/.test(e.start) && Date.parse(e.end) > now && (dayOf(e.start) === dayOf(now) || Date.parse(e.start) < now) && Date.parse(e.end) - Date.parse(e.start) < 34 * H).sort((a, b) => Date.parse(a.start) - Date.parse(b.start)).slice(0, 2); let raided = false;
  for (const e of on) {
    const s = Date.parse(e.start), at = s <= now ? `On now, until ${hour(e.end)}` : `${hour(e.start)} to ${hour(e.end)}`, it = { k: 'ev:' + (e.link || e.name).split('/').filter(Boolean).pop(), t: e.name, d: at, go: 'more-events' };
    if (/^raid|^elite/.test(e.type)) { const ids = bossesIn(e.name), id = ids[0]; if (id) { it.go = 'raids-boss~' + id; it.id = id; raided = true; if (box.length) it.d += '. ' + teamLine(party(id)); } }
    else if (/^max-/.test(e.type)) { const b = maxBosses([e], now)[0]; if (b) { it.go = 'raids-max~' + b.id; it.id = b.id; const n = box.length ? maxParty(b.id, box).length : 0; if (n) it.d += `. You have ${n} ready to go in`; } }
    else { const bonus = e.about?.match(/Bonus(?:es)?: (.+)$/)?.[1]; if (bonus) it.d += `. ${bonus.split(', ').slice(0, 2).join(', ')}`; }
    out.push(it);
  }
  if (cur) { const left = Date.parse(cur.end) - now, f = cur.formats.filter(x => DB.formats.has(x)), l = f.map(short), names = l.length > 2 ? l.slice(0, -1).join(', ') + ' and ' + l.at(-1) : l.join(' and '), day = new Date(cur.end).toLocaleDateString('en-US', { weekday: 'long' }); if (f.length && cur.dust4x) out.push({ k: 'gbl:' + cur.start, t: 'Battle for 4× Stardust', d: `From wins, until ${left < 24 * H ? (dayOf(cur.end) === dayOf(now) ? 'today at ' : 'tomorrow at ') + hour(cur.end) : day}. ${names}`, go: 'battle-box' }); else if (f.length && left < 24 * H) out.push({ k: 'gbl:' + cur.start, t: `Last day for ${names}`, d: `Ends ${dayOf(cur.end) === dayOf(now) ? 'today' : 'tomorrow'} at ${hour(cur.end)}`, go: 'battle-box' }); }
  if (box.length) {
    if (!raided) { const b = raids.filter(r => r.id && /5|6|Mega|Elite/.test(r.tier)).map(r => ({ r, l: party(r.id) })).filter(x => x.l.length > 2).sort((a, b) => a.l.filter(x => x.change.length).length - b.l.filter(x => x.change.length).length || b.l.reduce((s, x) => s + x.dps, 0) - a.l.reduce((s, x) => s + x.dps, 0))[0]; if (b) out.push({ k: 'raid:' + b.r.id, t: `Raid ${b.r.name}`, d: `${teamLine(b.l)}${b.r.shiny ? '. It can be shiny' : ''}`, go: 'raids-boss~' + b.r.id, id: b.r.id }); }
    /* One ordinary TM away from finished. */
    const tm = box.map(e => ({ e, r: res?.get(e.u) })).filter(({ e, r }) => { const miss = r?.job?.miss || r?.atk?.miss; return r?.v === 'build' && miss?.length === 1 && (r.lead ? r.lead.set : r.atk?.set) && !isElite(e.id, miss[0]) && miss[0] !== 'RETURN'; }).sort((a, b) => (b.r.lead?.meta || 0) - (a.r.lead?.meta || 0))[0];
    if (tm) { const miss = (tm.r.job?.miss || tm.r.atk.miss)[0], where = tm.r.job?.where || 'raids', p = sp(tm.e.id), fast = p.fastMoves.includes(miss), kind = fast ? 'Fast' : 'Charged', n = (fast ? p.fastMoves : p.chargedMoves).filter(m => !isElite(tm.e.id, m) && !(tm.e.mv || []).includes(m)).length; /* an ordinary TM picks at random from what it doesn't know */ out.push({ k: 'tm:' + tm.e.u, t: `Teach ${name(tm.e.id)} ${mvName(miss)}`, d: `${n < 2 ? `One ${kind} TM does it` : `${kind} TMs are random, 1 in ${n} here`}. Then your CP ${tm.e.cp} is ready for ${where}`, u: tm.e.u }); }
    const D = settings.dust, g = plan.find(g => (D == null || g.o.cost.dust <= D) && (!g.cov || g.cov.ok)); if (g) { const c = g.o.cost, ev = g.r.id.replace('_shadow', '') !== g.o.e.id; out.push({ k: 'up:' + g.o.e.u, t: `${ev ? 'Evolve and power' : 'Power'} up your CP ${g.o.e.cp} ${name(g.o.e.id)}`, d: `${[`${c.dust.toLocaleString('en-US')} Stardust`, c.candy && `${c.candy} Candy`, c.xl && `${c.xl} XL Candy`].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' and $1').replace(/(\d) and (\d{3} Stardust)/, '$1,$2')}${ev ? ` as ${name(g.r.id)}` : ''}, for ${g.fs[0]}`, u: g.o.e.u }); }
    const spare = listed + box.filter(e => res?.get(e.u)?.v === 'move').length; if (spare > 4) out.push({ k: 'clean', t: `Let go of ${spare.toLocaleString('en-US')} spares`, d: 'A copy you keep is at least as good at everything', go: 'box-clean' });
    if (useful > 2) out.push({ k: 'scan', t: `Scan attacks for ${useful.toLocaleString('en-US')} Pokémon`, d: 'They’re worth battling with, but their attacks aren’t in yet', go: 'add-guide' });
  }
  /* The list changes with every catch, trade and transfer, so it's worth reading again now and then. */
  const seen = settings.listAt ? (now - Date.parse(settings.listAt)) / 864e5 : null; if (box.length && (seen === null || seen > 30)) out.push({ k: 'list', t: seen === null ? 'Scan your whole storage list' : 'Read your storage list again', d: seen === null ? 'Scroll through it once. It finds everyone, costumes included' : `The last time was ${Math.floor(seen)} days ago`, go: 'add-list' });
  return out.slice(0, 5);
}
/* What was ticked off today. Tomorrow starts fresh. */
export const ticked = (s, now) => s.today?.d === dayKey(now) ? s.today.l : [];
export function tick(s, k, now) { const l = ticked(s, now); s.today = { d: dayKey(now), l: l.includes(k) ? l.filter(x => x !== k) : [...l, k] }; return s.today.l; }

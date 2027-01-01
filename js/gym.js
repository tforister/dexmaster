// Gym defenders. What counts there is bulk, HP times Defense, the way GO Hub ranks them. Legendary, Mythical and Ultra Beasts stay out.
import { DB, sp } from './db.js';
import { TYPES, eff } from './calc.js';
let rank = null, from = null;
const out = p => (p.tags || []).some(t => /^(legendary|mythical|ultrabeast)$/.test(t));
export const bulkOf = id => { const b = sp(id)?.baseStats; return b ? b.hp * b.def : 0; };
function table() {
  if (from === DB.sp.size && rank) return rank; from = DB.sp.size; const seen = new Set(); rank = new Map();
  [...DB.sp.values()].filter(p => p.released && !p.shadow && !p.mega && !p.dup && !out(p)).sort((a, b) => bulkOf(b.speciesId) - bulkOf(a.speciesId)).forEach(p => { if (!seen.has(p.speciesId)) { seen.add(p.speciesId); rank.set(p.speciesId, seen.size); } }); return rank;
}
/* Its place among everything that may defend, or null when it can't go in. */
export const gymRank = id => table().get(id) || null;
export const gymTag = t => /^gyms?\b|defend/i.test(String(t).trim());
export const gymWord = r => r <= 12 ? 'one of the best there is' : r <= 45 ? 'a solid choice' : r <= 110 ? 'usable, but easier to beat' : 'quick to fall';
/* Two weaknesses on top of each other are what brings a bulky one down. */
export const gymNote = id => { const l = TYPES.filter(t => eff(t, sp(id).types) > 2); return l.length ? `${l.map(t => t[0].toUpperCase() + t.slice(1)).join(' and ')} attacks hit it doubly hard` : ''; };
/* The ones to keep for Gyms: the bulkiest first, from CP 1,500 up, and no more than a few of a kind, because a Gym takes only one of each. */
export function defenders(box, { max = 20, each = 4, free = () => true } = {}) {
  const n = new Map(), l = box.filter(e => e.cp >= 1500 && gymRank(e.id) && gymRank(e.id) <= 60 && free(e)).sort((a, b) => gymRank(a.id) - gymRank(b.id) || b.iv[1] + b.iv[2] - a.iv[1] - a.iv[2] || a.cp - b.cp), pick = []; for (const e of l) { const k = n.get(e.id) || 0; if (k >= each) continue; n.set(e.id, k + 1); pick.push(e); if (pick.length >= max) break; } return pick;
}

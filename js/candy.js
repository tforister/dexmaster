// What you have against what something costs: this family's Candy and XL Candy, then trading 100 spare Candy for an XL,
// then Rare Candy and Rare XL Candy, which work on anything.
import { jarOf } from './db.js';

const n0 = n => Math.round(n).toLocaleString('en-US');
export const rareOf = s => ({ c: Math.max(0, +s?.rareC || 0), x: Math.max(0, +s?.rareX || 0) });
/* null when this family hasn't been scanned. used: Candy already promised to something earlier in a plan. */
export function cover(id, cost, rare, used = { c: 0, x: 0 }) {
  const j = jarOf(id); if (!j) return null; const have = { c: Math.max(0, (j.c || 0) - used.c), x: Math.max(0, (j.x || 0) - used.x) }, seenX = j.x !== undefined || !cost.xl;
  const needC = Math.max(0, cost.candy - have.c), needX = Math.max(0, cost.xl - have.x), swap = Math.min(needX, Math.floor(Math.max(0, have.c - cost.candy) / 100)), useC = Math.min(needC, rare.c), useX = Math.min(needX - swap, rare.x);
  return { have, needC, needX, swap, useC, useX, shortC: needC - useC, shortX: needX - swap - useX, seenX, ok: needC <= useC && needX <= swap + useX, plain: !needC && !needX };
}
/* In words: “Use 40 Rare Candy.” or “23 XL Candy short.” Empty when you simply have enough. */
export function coverText(v) {
  if (!v || v.plain) return ''; const use = [v.useC && `${n0(v.useC)} Rare Candy`, v.useX && `${n0(v.useX)} Rare XL Candy`].filter(Boolean).join(' and '), miss = [v.shortC && `${n0(v.shortC)} Candy`, v.shortX && `${n0(v.shortX)} XL Candy`].filter(Boolean).join(' and ');
  return [v.swap && `Trade in ${n0(v.swap * 100)} spare Candy for ${v.swap} XL.`, use && `Use ${use}.`, miss && `Still ${miss} short.`].filter(Boolean).join(' ');
}

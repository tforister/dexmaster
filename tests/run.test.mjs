import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { loadEngine } from '../scripts/engine-node.mjs'; import * as D from '../js/db.js'; import * as B from '../js/boxlogic.js'; import * as C from '../js/calc.js'; import * as T from '../js/team.js';
const root = new URL('..', import.meta.url), J = f => JSON.parse(fs.readFileSync(new URL('data/' + f, root)));
D.index(J('core.json')); D.DB.ranks = J('ranks.json'); const season = J('season.json'); season.formats.forEach(f => D.DB.formats.set(f.id, f)); D.DB.season = season;

test('battle engine reproduces PvPoke’s published ratings', () => {
  const f = JSON.parse(fs.readFileSync(new URL('fixture.json', import.meta.url))), S = loadEngine(f); let same = 0, close = 0;
  for (const [cp, a, am, b, bm, want] of f.ratings) { const v = S.matrix(cp, [{ id: a, moves: am }], [{ id: b, moves: bm }], 1)[0][0]; if ((v > 500) === (want > 500)) same++; if (Math.abs(v - want) <= 5) close++; }
  assert.equal(same, f.ratings.length); assert.ok(close / f.ratings.length > .99);
});
test('CP, level and cost maths', () => {
  const b = { atk: 116, def: 93, hp: 118 }; // a known real screenshot: CP 575, HP 85, 1/15/15
  assert.equal(C.levelsFor(b, [1, 15, 15], 575, 85).length, 1);
  assert.deepEqual(C.powerCost(1, 40), { dust: 270000, candy: 304, xl: 0 }); assert.deepEqual(C.powerCost(40, 50), { dust: 250000, candy: 0, xl: 296 });
  const az = D.sp('azumarill').baseStats; assert.equal(C.topIvs(az, 1500, 1)[0].rank, 1); assert.ok(C.cpAt(az, [0, 15, 15], C.bestLevel(az, [0, 15, 15], 1500)) <= 1500);
  assert.ok([...C.nickname('Galvantula', 1500, 97)].length <= 12); assert.equal(C.nickname('Galvantula', 1500, 97), 'Galvantu Ⓖ97');
});
test('Poké Genie import, forms and shadows', () => {
  const csv = 'Index,Name,Form,Pokemon Number,Gender,CP,HP,Atk IV,Def IV,Sta IV,IV Avg,Level Min,Lucky,Shadow/Purified,Favorite,Catch Date\n1,"Charmander","",4,,575,85,1,15,15,68.9,23,0,0,4,3/18/2026\n2,Rattata,Alola,19,,142,42,0,15,12,60,9,1,1,4,2026-12-05\n3,Nope,,99999,,10,10,1,1,1,1,1,0,0,0,';
  const { out, bad } = B.fromPokeGenie(B.parseCSV(csv)); assert.equal(out.length, 2); assert.equal(bad.length, 1); assert.equal(out[0].lv, 23); assert.equal(out[0].cd, '2026-03-18'); assert.equal(out[1].id, 'rattata_alolan'); assert.equal(out[1].sh, 1); assert.equal(out[1].lk, 1);
});
const mon = (u, id, iv, lv, sh = 0) => { const b = D.sp(id).baseStats; return { u, id, iv, lv, sh, cp: C.cpAt(b, iv, lv), hp: C.hpAt(b, iv, lv) }; };
test('only one Pokémon can hold a league slot', () => {
  const box = [mon('a', 'azumarill', [0, 15, 15], 40), mon('b', 'azumarill', [8, 8, 8], 30), mon('c', 'azumarill', [9, 9, 9], 30), mon('d', 'azumarill', [15, 15, 15], 20)], { res, slots } = B.evaluate(box);
  assert.equal(slots.get('azumarill|1500')[0].e.u, 'a'); assert.equal(res.get('d').v, 'keep'); assert.ok(['b', 'c'].some(u => res.get(u).v === 'move'));
});
test('transfer searches never match a Pokémon you keep', () => {
  let s = 7; const r = n => (s = s * 48271 % 2147483647) % n, ids = ['bulbasaur', 'charmander', 'squirtle', 'pidgey', 'marill'], box = Array.from({ length: 300 }, (_, i) => mon('m' + i, ids[r(5)], [r(16), r(16), r(16)], 1 + r(60) / 2)), go = box.filter((_, i) => i % 3 === 0), keep = box.filter((_, i) => i % 3), { batches, twins } = B.safeBatches(go, box);
  assert.equal(batches.reduce((a, b) => a + b.n, 0) + twins.length, go.length);
  for (const b of batches) { const [d, c, h] = b.s.split('&').map(x => new Set(x.replace(/cp|hp/g, '').split(',').map(Number))); assert.ok(!keep.some(e => d.has(D.sp(e.id).dex) && c.has(e.cp) && h.has(e.hp))); }
});
test('screenshot solver identifies species, including nicknamed evolutions', () => {
  assert.equal(B.solve({ cp: 575, hp: 85, iv: [1, 15, 15], text: 'Charmander' })[0].id, 'charmander'); assert.equal(B.solve({ cp: 575, hp: 85, iv: [1, 15, 15], text: 'Charizar (U)99' })[0].id, 'charmander');
});
test('every format: teams are legal, eligible and scored', () => {
  assert.ok(season.formats.length >= 6);
  for (const i of season.formats) {
    const f = J(`formats/${i.id}.json`); f.byId = new Map(f.rank.map(r => [r.id, r])); assert.ok(f.rank.length >= 20 && f.meta.length >= 10 && f.teams.length >= 12, i.id);
    for (const t of f.teams) { const ids = t.m.map(m => m.id); assert.ok(T.legalTeam(ids, D.dexOf), `${i.id} ${ids}`); ids.forEach(x => assert.ok(T.eligible(D.sp(x), i.rules, i.cp) && f.byId.has(x), `${i.id} ${x}`)); assert.ok(t.s >= 1 && t.s <= 99); t.m.forEach(m => m.mv.forEach(v => assert.ok(D.DB.mv.has(v), v))); }
    const seen = new Set(f.teams.map(t => T.teamKey(t.m.map(m => m.id)))); assert.equal(seen.size, f.teams.length); const g = T.generate(f, f.rank.slice(0, 60).map(r => r.id), D.dexOf, { count: 8, seed: 3, avoid: seen }); g.forEach(t => assert.ok(!seen.has(T.teamKey(t))));
  }
});
test('every Pokémon has a picture address', () => {
  D.DB.art = J('art.json'); for (const p of D.DB.sp.values()) assert.match(D.artUrl(p.speciesId), /other\/(home|official-artwork)\/\d+(-[a-z-]+)?\.png$/, p.speciesId);
  assert.match(D.artUrl('ninetales_alolan_shadow'), /10104\.png/); assert.match(D.artUrl('azumarill'), /\/184\.png/); for (const k in D.DB.art) assert.ok(D.sp(k), k);
});
test('schedule is usable', () => { for (const r of season.rotations) { assert.ok(Date.parse(r.start) < Date.parse(r.end)); assert.ok(r.formats.length); } });
test('offline list matches the files on disk', () => { const l = [...fs.readFileSync(new URL('sw.js', root), 'utf8').match(/SHELL = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]).filter(x => x !== './'); l.forEach(f => assert.ok(fs.existsSync(new URL(f, root)), f)); for (const f of [...fs.readdirSync(new URL('js', root)).filter(f => f.endsWith('.js')).map(f => 'js/' + f), ...fs.readdirSync(new URL('js/views', root)).map(f => 'js/views/' + f)]) assert.ok(l.includes(f), f + ' missing from sw.js'); });

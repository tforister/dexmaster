// Maps each species form to its picture in PokeAPI's public sprite set. Only the map is stored here, never the art.
// Run by hand when new forms appear: npm run art. A species with no entry uses the picture for its Pokédex number.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync as run } from 'node:child_process';
const RAW = 'https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/', out = new URL('../data/art.json', import.meta.url);
const csv = async f => { const [h, ...r] = (await (await fetch(RAW + f)).text()).trim().split('\n').map(l => l.trim().split(',')); return r.map(x => Object.fromEntries(h.map((k, i) => [k, x[i]]))); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'art-'));
run('git', ['clone', '-q', '--depth', '1', '--filter=blob:none', '--no-checkout', 'https://github.com/PokeAPI/sprites.git', tmp]);
const files = d => new Set(run('git', ['-C', tmp, 'ls-tree', '--name-only', 'HEAD', `sprites/pokemon/other/${d}/`], { maxBuffer: 1e8 }).toString().split('\n').filter(f => f.endsWith('.png')).map(f => path.basename(f, '.png')));
const home = files('home'), art = files('official-artwork'), pk = await csv('pokemon.csv'), fm = await csv('pokemon_forms.csv'), core = JSON.parse(fs.readFileSync(new URL('../data/core.json', import.meta.url)));
const REG = { alolan: 'alola', galarian: 'galar', hisuian: 'hisui', paldean: 'paldea', aqua: 'paldea-aqua-breed', blaze: 'paldea-blaze-breed', combat: 'paldea-combat-breed', '10': '10-power-construct', rainy: 'rainy', ordinary: 'ordinary', crowned_sword: 'crowned', family_of_four: 'family-of-four' };
const byDex = {}; for (const p of pk) (byDex[p.species_id] ||= []).push({ key: p.id, t: p.identifier.split('-') });
const dexOf = Object.fromEntries(pk.map(p => [p.id, p.species_id])); for (const f of fm) if (f.form_identifier) byDex[dexOf[f.pokemon_id]]?.push({ key: `${dexOf[f.pokemon_id]}-${f.form_identifier}`, t: f.identifier.split('-'), form: 1 });
const map = {}, plain = [];
for (const p of core.pokemon) {
  if (/_shadow$/.test(p.speciesId) || !p.speciesId.includes('_')) continue;
  const def = pk.find(x => x.id === String(p.dex)), root = def.identifier.split('-')[0], want = p.speciesId.split('_').slice(1).flatMap(w => (REG[w] || w).split('-'));
  let best = null; for (const c of byDex[p.dex]) { const has = home.has(c.key) ? 'h' : art.has(c.key) ? 'a' : null; if (!has || c.key === String(p.dex)) continue; const t = c.t.slice(1); if (['alola', 'galar', 'hisui', 'paldea', 'gmax', 'totem'].some(r => t.includes(r) && !want.includes(r))) continue; const hit = want.filter(w => t.includes(w)).length; if (!hit || (hit < want.length && !t.every(x => want.includes(x)))) continue; const s = hit * 10 - t.filter(x => !want.includes(x)).length - (c.form ? .5 : 0) - (has === 'a' ? .2 : 0); if (!best || s > best.s) best = { s, v: has === 'a' ? 'a' + c.key : c.key }; }
  if (best) map[p.speciesId] = best.v; else if (!def.identifier.split('-').slice(1).some(x => want.includes(x))) plain.push(p.speciesId);
}
fs.writeFileSync(out, JSON.stringify(map)); fs.rmSync(tmp, { recursive: true, force: true });
console.log(Object.keys(map).length, 'forms mapped. Using the base picture for:', plain.join(' '));

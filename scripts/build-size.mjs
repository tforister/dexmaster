// Turns the game file into data/size.json: for each species its usual weight in kg and height in m, and the heights below which it's XXS and above which it's XXL.
export function buildSize(raw, { idFrom, P }) {
  const out = {}, lim = {}; for (const { data: d } of raw) {
    const s = d.pokemonSettings, x = d.pokemonExtendedSettings; if (s?.pokedexWeightKg && typeof s.pokemonId === 'string') { const id = idFrom(s.pokemonId, typeof s.form === 'string' ? s.form : ''); if (id && P.get(id) && !out[id]) out[id] = [+s.pokedexWeightKg.toFixed(3), +(s.pokedexHeightM || 0).toFixed(3)]; }
    const z = x?.sizeSettings; if (z?.xlUpperBound && typeof x.uniqueId === 'string') { const id = idFrom(x.uniqueId, typeof x.form === 'string' ? x.form : ''); if (id && !lim[id]) lim[id] = [+(z.xsLowerBound || 0).toFixed(4), +z.xlUpperBound.toFixed(4)]; }
  }
  for (const id in out) if (lim[id]) out[id].push(...lim[id]); if (Object.keys(out).length < 900) throw new Error('size data looks incomplete'); return out;
}

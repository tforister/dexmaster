// Turns the game master into data/guide.json: fusions, Crowned forms, form changes, Adventure Effects, trade limits.
// Wording and anything the game file lacks live in data/guide-notes.json, which is edited by hand with sources.
const MV = m => typeof m === 'string' ? m.replace(/_FAST$/, '') : null, NUM = { 482: 'DYNAMAX_CANNON' }; // the game file sometimes gives a move as a bare number
const title = s => s.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
export function buildGuide(raw, { idFrom, P, notes }) {
  const g = { fuse: [], crown: [], forms: [], fx: [], noTrade: [], remote: null, friends: [], lucky: .5, gaps: [] }, seen = new Set(), learn = new Map(), fxRaw = [], gives = new Map();
  const mv = m => NUM[m] || MV(m);
  for (const { data: d } of raw) {
    const s = d.pokemonSettings;
    if (s) {
      const form = typeof s.form === 'string' ? s.form : '', id = idFrom(s.pokemonId, form); if (!id) continue;
      if (!learn.has(id) || form) learn.set(id, { tm: (s.cinematicMoves || []).map(mv), elite: (s.eliteCinematicMove || []).map(mv) });
      if (!s.isTradable && P.get(id)?.released && !g.noTrade.includes(id)) g.noTrade.push(id);
      for (const f of s.formChange || []) for (const a of f.availableForm || []) {
        const to = idFrom(s.pokemonId, a), c = f.componentPokemonSettings, k = id + '>' + to; if (!to || to === id || seen.has(k) || c?.formChangeType === 'UNFUSE') continue; seen.add(k);
        const m = f.moveReassignment?.cinematicMoves?.[0], need = m?.existingMoves?.[0] ? mv(m.existingMoves[0]) : null, got = m?.replacementMoves?.[0] ? mv(m.replacementMoves[0]) : null;
        const e = { from: id, to, candy: f.candyCost || 0, ...(f.stardustCost ? { dust: f.stardustCost } : {}), ...(f.itemCostCount ? { energy: f.itemCostCount } : {}), ...(need ? { need } : {}), ...(got ? { got } : {}) };
        if (c) { const w = idFrom(c.pokedexId, ''); g.fuse.push({ ...e, with: w, withCandy: c.componentCandyCost || 0 }); gives.set(got, { ...e, with: w }); }
        else if (/_RESOURCE_CROWNED_/.test(f.item || '')) { g.crown.push(e); gives.set(got, { ...e, crown: 1 }); }
        else if (form && f.candyCost && !/FURFROU|ZYGARDE/.test(s.pokemonId)) g.forms.push(e);
      }
    }
    const n = d.nonCombatMoveSettings; if (n?.enableNonCombatMove) fxRaw.push(n);
    const r = d.remoteTradeSettings; if (r) g.remote = { days: r.pokemonUntradableDays, perDay: r.maxRemoteTradesPerDay, picks: r.requestedPokemonCount, hours: r.timeLimitMinutes / 60 };
    if (d.luckyPokemonSettings) g.lucky = d.luckyPokemonSettings.powerUpStardustDiscountPercent;
    const F = d.friendshipMilestoneSettings, lv = +(d.templateId || '').match(/^FRIENDSHIP_LEVEL_(\d)$/)?.[1]; if (F && lv) g.friends.push({ n: ['', 'Good', 'Great', 'Ultra', 'Best', 'Forever'][lv], off: F.tradingDiscount || 0, atk: F.attackBonusPercentage });
  }
  for (const n of fxRaw) {
    const m = mv(n.uniqueId)?.replace(/^(MULTI_ATTACK)_.*/, '$1'); if (m === 'MULTI_ATTACK' && g.gaps.includes(m)) continue; const xy = m?.match(/^TEMP_EVOLUTION_MEGA_([XYZ])_V\d+_POKEMON_(\w+)$/); if (xy && notes?.extra?.some(x => x.ids.includes(`${xy[2]}_mega_${xy[1]}`.toLowerCase()))) continue; // told by hand in the notes if (!m) { g.gaps.push(String(n.uniqueId)); continue; }
    const by = gives.get(m), ids = by ? [by.to] : [...P.values()].filter(p => p.released && !(p.tags || []).includes('shadow') && [...(p.chargedMoves || []), ...(p.extraChargedMoves || [])].includes(m)).map(p => p.speciesId), l = learn.get(ids[0]);
    if (!ids.length) { g.gaps.push(m); continue; }
    if (!notes?.effects?.[m]) g.gaps.push(m);
    const how = by ? `${by.need ? `Have ${title(by.need)} on it before you ${by.crown ? 'change its form' : 'fuse'}. It turns into this move.` : 'It learns this when you fuse it. No special move is needed first.'}`
      : l?.elite.includes(m) ? 'An Elite Charged TM can teach it.' : l?.tm.includes(m) ? 'A Charged TM can teach it.' : 'No TM teaches it. The Pokémon has to come with it.';
    g.fx.push({ move: m, ids, candy: n.cost?.candyCost || 0, dust: n.cost?.stardustCost || 0, min: n.durationMs / 6e4, how });
  }
  for (const x of notes?.extra || []) if (!g.fx.some(f => f.move === x.move)) g.fx.push(x);
  if (g.fuse.length < 2 || g.fx.length < 9) throw new Error('Fusion or Adventure Effect data looks incomplete');
  return g;
}

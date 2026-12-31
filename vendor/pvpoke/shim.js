/* DexMaster glue: a minimal stand-in for PvPoke's GameMaster singleton so the
   untouched PvPoke battle classes can run in a Web Worker or in Node, with no
   jQuery, DOM or network. getMoveById mirrors PvPoke's own implementation. */
var settings = { hardMovesetLinks: false, colorblindMode: false };
var InterfaceMaster = { getInterface: function () { return null; } };
var GameMaster = (function () {
  var o = { data: null, rankings: [], pokemonMap: new Map(), moveMap: new Map() };
  o.load = function (data) {
    o.data = data;
    o.pokemonMap = new Map(data.pokemon.map(function (p) { return [p.speciesId, p]; }));
    o.moveMap = new Map(data.moves.map(function (m) { return [m.moveId, m]; }));
  };
  o.getPokemonById = function (id) { return o.pokemonMap.get(id); };
  o.getCupById = function (id) { return (o.data.cups || []).find(function (c) { return c.name === id; }); };
  o.getMoveById = function (id) {
    if (id === 'none') return;
    var m = o.moveMap.get(id);
    if (!m) return;
    var abbr = m.abbreviation || m.moveId.split('_').map(function (s) { return s.charAt(0); }).join('');
    var mv = {
      moveId: m.moveId, name: m.name, category: m.category || (m.energyGain > 0 ? 'fast' : 'charged'),
      displayName: m.name, abbreviation: abbr, archetype: m.archetype || '', type: m.type, power: m.power,
      energy: m.energy, energyGain: m.energyGain, damageMethod: m.damageMethod || 'default',
      cooldown: m.cooldown, turns: m.turns, selfDebuffing: false, selfBuffing: false,
      selfAttackDebuffing: false, selfDefenseDebuffing: false, legacy: false, elite: false,
      instant: false, isMegaMove: !!m.isMegaMove, tags: m.tags ? m.tags.slice() : [],
      hasTag: function (t) { return this.tags.includes(t); }
    };
    if (mv.moveId === 'RETURN' || mv.moveId === 'FRUSTRATION') mv.legacy = true;
    if (m.buffs) {
      mv.buffs = m.buffs; mv.buffApplyChance = parseFloat(m.buffApplyChance); mv.buffTarget = m.buffTarget;
      if (mv.buffTarget === 'both') { mv.buffsSelf = m.buffsSelf; mv.buffsOpponent = m.buffsOpponent; }
      if (mv.buffTarget === 'self' && mv.buffApplyChance >= .5 && mv.moveId !== 'DRAGON_ASCENT' && (mv.buffs[0] < 0 || mv.buffs[1] < 0)) {
        mv.selfDebuffing = true;
        if (mv.buffs[0] < 0) mv.selfAttackDebuffing = true;
        if (mv.buffs[1] < 0) mv.selfDefenseDebuffing = true;
      }
      if (mv.buffApplyChance == 1 && (mv.buffTarget === 'opponent' || (mv.buffTarget === 'self' && (mv.buffs[0] > 0 || mv.buffs[1] > 0) ||
        (mv.buffTarget === 'both' && (mv.buffsSelf[0] > 0 || mv.buffsSelf[1] > 0))))) mv.selfBuffing = true;
    }
    if (m.formChange) mv.formChange = JSON.parse(JSON.stringify(m.formChange));
    return mv;
  };
  return { getInstance: function () { return o; } };
})();

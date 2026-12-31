/* Thin API over the PvPoke engine. Runs in the worker and in Node. */
var SimCore = (function () {
  function gm() { return GameMaster.getInstance(); }
  function newBattle(cp) { var b = new Battle(); b.setCP(cp); b.setBuffChanceModifier(-1); return b; }
  /* spec: {id, moves:[fast, c1, c2, extra], ivs:[a,d,s], level, shields, energy, hp} */
  function make(battle, index, spec, cp) {
    var p = new Pokemon(spec.id, index, battle);
    if (!p.data) return null;
    p.initialize(cp);
    if (spec.ivs) {
      p.isCustom = true;
      p.setIV('atk', spec.ivs[0]); p.setIV('def', spec.ivs[1]); p.setIV('hp', spec.ivs[2]);
      if (spec.level) p.setLevel(spec.level);
    }
    var m = spec.moves || [];
    if (m[0]) p.selectMove('fast', m[0]);
    if (m[1]) p.selectMove('charged', m[1], 0);
    p.selectMove('charged', m[2] || 'none', 1);
    if (m[3] && p.hasThirdChargedMove()) p.selectMove('extra-charged', m[3], 2);
    p.resetMoves();
    return p;
  }
  function run(battle, a, b, sa, sb, ea, eb) {
    a.setShields(sa); b.setShields(sb); a.startEnergy = ea || 0; b.startEnergy = eb || 0;
    battle.setNewPokemon(a, 0, false); battle.setNewPokemon(b, 1, false);
    battle.simulate();
    var hr = a.hp / a.stats.hp, dr = (b.stats.hp - b.hp) / b.stats.hp;
    return Math.floor((hr + dr) * 500);
  }
  function simulate(opts) {
    var battle = newBattle(opts.cp), a = make(battle, 0, opts.a, opts.cp), b = make(battle, 1, opts.b, opts.cp);
    if (!a || !b) return null;
    var out = { grid: [], detail: null };
    for (var i = 0; i < 3; i++) { out.grid.push([]); for (var j = 0; j < 3; j++) out.grid[i].push(run(battle, a, b, i, j, opts.ea, opts.eb)); }
    var sa = opts.sa == null ? 1 : opts.sa, sb = opts.sb == null ? 1 : opts.sb;
    var r = run(battle, a, b, sa, sb, opts.ea, opts.eb);
    out.detail = {
      rating: r, hpA: a.hp, hpB: b.hp, maxA: a.stats.hp, maxB: b.stats.hp, energyA: a.energy, energyB: b.energy,
      cpA: a.cp, cpB: b.cp, levelA: a.level, levelB: b.level, seconds: battle.getDuration() / 1000,
      timeline: battle.getTimeline().map(function (e) {
        return { t: e.time, who: e.actor, type: e.type, name: e.name, vals: e.values };
      })
    };
    return out;
  }
  /* ratings of rows vs cols at a shield count; returns array of arrays */
  function matrix(cp, rows, cols, shields, onRow) {
    var battle = newBattle(cp);
    var C = cols.map(function (s) { return make(battle, 1, s, cp); });
    return rows.map(function (s, i) {
      var a = make(battle, 0, s, cp);
      var line = C.map(function (c) { return a && c ? run(battle, a, c, shields, shields) : 0; });
      if (onRow) onRow(i, line);
      return line;
    });
  }
  function counts(id, moves, cp) {
    var battle = newBattle(cp), p = make(battle, 0, { id: id, moves: moves }, cp);
    if (!p) return null;
    return p.chargedMoves.filter(Boolean).map(function (c) {
      var res = [], e = 0, g = p.fastMove.energyGain;
      for (var n = 0; n < 4; n++) { var k = Math.max(0, Math.ceil((c.energy - e) / g)); res.push(k); e = Math.min(100, e + k * g) - c.energy; }
      return { id: c.moveId, name: c.name, counts: res, energy: c.energy, power: c.power, type: c.type };
    });
  }
  return { simulate: simulate, matrix: matrix, counts: counts, gm: gm };
})();

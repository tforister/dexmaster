/* Runs PvPoke's battle engine off the main thread. */
var con = console; console = { log: function () {}, warn: function () {}, error: function () {} };
importScripts('../vendor/pvpoke/shim.js', '../vendor/pvpoke/DamageCalculator.js', '../vendor/pvpoke/TimelineEvent.js', '../vendor/pvpoke/TimelineAction.js', '../vendor/pvpoke/ActionLogic.js', '../vendor/pvpoke/Pokemon.js', '../vendor/pvpoke/Battle.js', 'sim-core.js');
var ready = fetch('../data/core.json').then(function (r) { return r.json(); }).then(function (g) { GameMaster.getInstance().load(g); });
onmessage = function (e) {
  var d = e.data;
  ready.then(function () { postMessage({ n: d.n, r: SimCore[d.fn].apply(null, d.args) }); }).catch(function (x) { postMessage({ n: d.n, err: String(x && x.message || x) }); });
};

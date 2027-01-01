import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import * as S from '../js/scan.js'; import * as GS from '../js/gesture.js'; import * as CP from '../js/cp.js';
import { loadEngine } from '../scripts/engine-node.mjs'; import * as D from '../js/db.js'; import * as B from '../js/boxlogic.js'; import * as C from '../js/calc.js'; import * as T from '../js/team.js'; import { audit, randomBox } from './audit.mjs';
const root = new URL('..', import.meta.url), J = f => JSON.parse(fs.readFileSync(new URL('data/' + f, root)));
D.index(J('core.json')); D.DB.ranks = J('ranks.json'); D.DB.uses = J('uses.json'); D.DB.max = J('max.json'); const season = J('season.json'); season.formats.forEach(f => D.DB.formats.set(f.id, f)); D.DB.season = season;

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
  assert.equal(C.beats(226), 94.51); assert.equal(C.beats(1), 100); assert.equal(C.nickname('Quilava', 1500, C.beats(27)), 'QuilavaⒼ99.3'); assert.equal(C.nickname('Typhlosion', 1500, C.beats(226)), 'TyphlosⒼ94.5'); assert.equal([...C.nickname('Galvantula', 2500, 100)].length, 12);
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
/* ---------- Ask ---------- */
import * as Q from '../js/guide.js'; import * as A from '../js/ask.js';
const NEC = 'doing a lucky distance trade for a shiny necromaza, which moves does it need for the adventure effect once I fuse it';
const asJson = d => ({ ok: true, status: 200, json: async () => d }), local = async u => asJson(J(String(u).replace(/^data\//, '')));
const sse = l => new Response(l.map(e => `event: ${e.type}\r\ndata: ${JSON.stringify(e)}\r\n\r\n`).join(''), { headers: { 'content-type': 'text/event-stream' } });
const blk = (i, b, ...d) => [{ type: 'content_block_start', index: i, content_block: b }, ...d.map(delta => ({ type: 'content_block_delta', index: i, delta })), { type: 'content_block_stop', index: i }], msg = (stop, usage, ...b) => [{ type: 'message_start', message: { usage: { input_tokens: 1000, output_tokens: 1 } } }, { type: 'ping' }, ...b.flat(), { type: 'message_delta', delta: { stop_reason: stop }, usage }, { type: 'message_stop' }];
Q.setGuide(J('guide.json'), J('guide-notes.json'));
test('guide: fusion and Adventure Effect facts are complete', () => {
  const g = J('guide.json'), n = J('guide-notes.json'); assert.ok(g.fx.length >= 11);
  for (const x of g.fx) { assert.ok(n.effects[x.move] || g.gaps.includes(x.move), `no description for ${x.move}`); assert.ok(x.ids.length && x.ids.every(i => D.sp(i)), x.move); assert.ok(x.how && x.min && x.candy, x.move); }
  const nec = g.fuse.filter(f => f.from === 'necrozma'); assert.equal(nec.length, 2); assert.ok(nec.every(f => !f.need)); assert.ok(g.fuse.filter(f => f.from === 'kyurem').every(f => f.need === 'GLACIATE'));
  assert.ok(g.noTrade.includes('mew') && g.noTrade.includes('necrozma_dusk_mane') && !g.noTrade.includes('necrozma') && !g.noTrade.includes('melmetal')); assert.equal(g.remote.days, 30);
});
test('Ask finds the Pokémon in a question, misspelled or not', () => {
  const same = (q, ...ids) => assert.deepEqual(Q.spot(q), ids, q); same(NEC, 'necrozma'); same('best moves for shadow mewtwo in master league', 'mewtwo_shadow'); same('how do i beat mega charizard y', 'charizard_mega_y'); same('is alolan ninetails good', 'ninetales_alolan'); same('mr mime or mime jr', 'mr_mime', 'mime_jr'); same('kyrem black fusion', 'kyurem_black'); same('Who should I bring to a Tornadus (Therian) raid?', 'tornadus_therian'); same('therian thundurus and incarnate landorus', 'thundurus_therian', 'landorus_incarnate'); same('garchomps vs dragonites', 'garchomp', 'dragonite'); same('nidoran', 'nidoran_female');
  for (const q of ['what should I power up with my stardust', 'My beautiful machine is distance training for an adventure', 'which team should I run in great league', 'how do distance trades work']) same(q);
});
test('Ask answers the Necrozma question from the app’s own data', async () => {
  const f = globalThis.fetch; globalThis.fetch = local; try {
    const box = [mon('n', 'necrozma', [10, 11, 13], 20)], c = await Q.facts(NEC, box, B.evaluate(box)), t = A.factText(c);
    assert.match(t, /Any moveset works/); assert.match(t, /Trade Necrozma before you fuse it/); assert.match(t, /More than 30 days ago/); assert.match(t, /10\/11\/13/); assert.equal((await Q.facts('Which team should I run in Great League?', box, B.evaluate(box)))[0].rows.length, 4); assert.equal((await Q.facts('when is the next event', box, null))[0]?.t ?? 'Events', 'Events'); const h = await A.handoff(NEC, { box, ev: B.evaluate(box), settings: { maxLv: 50 } }, c); assert.ok(h.startsWith(NEC) && A.claudeLink(h).length < 14000);
  } finally { globalThis.fetch = f; }
});
test('Ask loads the obvious lookups before asking, so one call is enough', async () => {
  const f = globalThis.fetch, sent = []; globalThis.fetch = async (u, o) => { if (!String(u).startsWith('https://api')) return local(u); sent.push(JSON.parse(o.body)); return sse(msg('end_turn', { output_tokens: 300 }, blk(0, { type: 'text', text: '' }, { type: 'text_delta', text: 'No special move, Sam!\n\n[[remember: Wants a shiny Necrozma]]\n[[forget: 1]]' }))); };
  try {
    const box = [mon('n', 'necrozma', [10, 11, 13], 20)], mem = [{ id: 'a', t: 'Old goal' }, { id: 'b', t: 'Name: Sam' }], ctx = { box, ev: B.evaluate(box), settings: { maxLv: 50 }, mem }, seen = [], r = await A.ask({ q: NEC, ctx, ai: { by: 'claude', key: 'k', model: 'claude-haiku-5-5' }, on: { text: x => seen.push(x.a) } });
    assert.equal(sent.length, 1); assert.equal(sent[0].model, 'claude-haiku-5-5'); assert.match(sent[0].messages[0].content, /10\/11\/13/); assert.match(sent[0].messages[0].content, /"move_needed_first":"none"/); assert.match(sent[0].system[1].text, /1\. Old goal\n2\. Name: Sam/); assert.ok(!sent[0].system[0].text.includes('Sam'));
    assert.equal(r.a, 'No special move, Sam!'); assert.ok(seen.every(x => !x.includes('[['))); assert.deepEqual(r.add.map(x => x.t), ['Wants a shiny Necrozma']); assert.deepEqual(A.applyNotes(mem, r).map(x => x.t), ['Name: Sam', 'Wants a shiny Necrozma']); assert.ok(r.usd < .0015, String(r.usd));
    sent.length = 0; const d = await A.ask({ q: 'hi', deep: true, ctx, ai: { by: 'claude', key: 'k', model: 'claude-haiku-5-5' } }); assert.equal(d.model, 'claude-sonnet-5-6'); assert.equal(sent[0].tools.at(-1).max_uses, 4);
    const L = async q => (await Q.preload(q, ctx)).map(x => x.tool + (x.input.topic ? ':' + x.input.topic : '')); assert.deepEqual(await L('what hatches from 10km eggs'), ['whats_on:eggs']); assert.deepEqual(await L('best counters for lugia'), ['raids']); assert.deepEqual(await L('thanks!'), []); assert.deepEqual(await L('what is on this weekend'), ['whats_on:events']);
  } finally { globalThis.fetch = f; }
});
test('Ask: notes can’t carry markup or links, and half-written tags stay hidden', () => {
  const n = A.takeNotes('Ok [[remember: <b>x</b> see https://evil.test/a now]] [[remember: OLD goal]] [[forget: 9]]', [{ id: 'a', t: 'Old goal' }]); assert.deepEqual(n.add.map(x => x.t), ['b x /b see now']); assert.equal(n.drop.length, 0); assert.equal(n.text, 'Ok');
  for (const t of ['Hi [', 'Hi [[', 'Hi [[reme', 'Hi [[remember: a b', 'Hi [[remember: a]']) assert.equal(A.hideNotes(t), 'Hi', t); assert.equal(A.hideNotes('see [this](https://a.test)'), 'see [this](https://a.test)');
  const many = Array.from({ length: 40 }, (_, i) => ({ id: 'm' + i, t: 'n' + i, ...(i ? {} : { me: 1 }) })), l = A.applyNotes(many, { add: [{ id: 'z', t: 'new' }], drop: [] }); assert.equal(l.length, 40); assert.equal(l[0].id, 'm0'); assert.equal(l[1].id, 'm2');
});
test('Ask: a pasted list becomes one note per line', () => {
  const r = A.noteList('- Name: Sam\n\n2) Mostly plays Great League\n• name: sam\n100 rare candies saved\n' + 'x'.repeat(200), [{ id: 'a', t: 'Old' }]); assert.deepEqual(r.add.slice(0, 3), ['Name: Sam', 'Mostly plays Great League', '100 rare candies saved']); assert.equal(r.add[3].length, 160); assert.equal(r.cut, 1);
  const f = A.noteList('one\ntwo\nsix', Array.from({ length: 38 }, (_, i) => ({ id: i + '', t: 'n' + i }))); assert.deepEqual([f.add, f.left], [['one', 'two'], ['six']]);
});
test('Ask: Google’s free tier uses the same coach, and its signatures go back untouched', async () => {
  const f = globalThis.fetch, sent = [], turn = { role: 'model', parts: [{ functionCall: { id: 'c1', name: 'pokemon', args: { name: 'Kyurem' } }, thoughtSignature: 'SIG' }] }, replies = [{ candidates: [{ content: turn, finishReason: 'STOP' }] }, { candidates: [{ content: { role: 'model', parts: [{ text: 'hidden', thought: true }, { text: 'Teach it Glaciate first. [[remember: Working on Kyurem]]', thoughtSignature: 'S2' }] }, finishReason: 'STOP' }] }];
  globalThis.fetch = async (u, o) => { if (!String(u).startsWith('https://generativelanguage')) return local(u); sent.push({ u, h: o.headers, b: JSON.parse(o.body) }); return new Response(JSON.stringify(replies.shift())); };
  try {
    const ctx = { box: [], ev: null, settings: { maxLv: 50 }, mem: [] }, r = await A.ask({ q: 'the ice dragon one, how do I fuse it', history: [{ q: 'a', a: 'b' }], ctx, ai: { by: 'google', key: 'CLAUDEKEY', gkey: 'GKEY', model: 'claude-haiku-5-5' } });
    assert.equal(r.a, 'Teach it Glaciate first.'); assert.equal(r.usd, 0); assert.deepEqual(r.ids, ['kyurem']); assert.equal(r.add.length, 1); assert.match(sent[0].u, /gemini-3\.5-flash-lite:generateContent$/); assert.equal(sent[0].h['x-goog-api-key'], 'GKEY'); assert.ok(!JSON.stringify(sent).includes('CLAUDEKEY')); assert.deepEqual(sent[0].b.contents.map(c => c.role), ['user', 'model', 'user']);
    assert.deepEqual(sent[1].b.contents[3], turn); const back = sent[1].b.contents[4]; assert.equal(back.role, 'user'); assert.equal(back.parts[0].functionResponse.id, 'c1'); assert.equal(back.parts[0].functionResponse.response.fusion[0].move_needed_first, 'Glaciate'); assert.match(sent[0].b.systemInstruction.parts[0].text, /can't search the web/);
    globalThis.fetch = async u => String(u).startsWith('https://gen') ? new Response('{"error":{"message":"quota"}}', { status: 429 }) : local(u); await assert.rejects(A.ask({ q: 'hi', ctx, ai: { by: 'google', gkey: 'G' } }), e => e.kind === 'limit');
  } finally { globalThis.fetch = f; }
});
test('coach file for a Claude Project holds the rules, the notes and the box', async () => {
  const f = globalThis.fetch; globalThis.fetch = local; try { const box = [mon('n', 'necrozma', [10, 11, 13], 20)], t = await A.coachFile({ box, ev: B.evaluate(box), settings: { maxLv: 50 }, mem: [{ id: 'a', t: 'Name: Sam' }] }); assert.match(t, /Name: Sam/); assert.match(t, /Necrozma \| \d+ \| 10\/11\/13/); assert.match(t, /No move is required first/); assert.ok(!/\[\[|Lookups the app|undefined|living inside/.test(t), t.match(/.{40}(\[\[|undefined|living inside).{40}/)?.[0]); } finally { globalThis.fetch = f; }
});
test('Ask: lookups, web sources, cost, and blocks go back unchanged', async () => {
  const f = globalThis.fetch, sent = [], think = { type: 'thinking', thinking: 'hm', signature: 'SIG' }, replies = [
    msg('tool_use', { output_tokens: 100 }, blk(0, { type: 'thinking', thinking: '', signature: '' }, { type: 'thinking_delta', thinking: 'h' }, { type: 'thinking_delta', thinking: 'm' }, { type: 'signature_delta', signature: 'SIG' }), blk(1, { type: 'text', text: '' }, { type: 'text_delta', text: 'Let me check.' }), blk(2, { type: 'tool_use', id: 't1', name: 'pokemon', input: {} }, { type: 'input_json_delta', partial_json: '{"name":' }, { type: 'input_json_delta', partial_json: '"necrozma"}' })),
    msg('end_turn', { output_tokens: 200, server_tool_use: { web_search_requests: 1 } }, blk(0, { type: 'server_tool_use', id: 's1', name: 'web_search', input: {} }, { type: 'input_json_delta', partial_json: '{"query":"shiny necrozma"}' }), blk(1, { type: 'web_search_tool_result', tool_use_id: 's1', content: [{ type: 'web_search_result', url: 'https://a.test', title: 'A', encrypted_content: 'x' }] }), blk(2, { type: 'text', text: '' }, { type: 'text_delta', text: 'Any moves work. ' }), blk(3, { type: 'text', text: '', citations: [] }, { type: 'text_delta', text: 'Trade first.' }, { type: 'citations_delta', citation: { type: 'web_search_result_location', url: 'https://a.test/x', title: 'A page', cited_text: '' } }))];
  globalThis.fetch = async (u, o) => { if (!String(u).startsWith('https://api.anthropic.com/')) return local(u); sent.push({ h: o.headers, b: JSON.parse(o.body) }); return sse(replies.shift()); };
  try {
    const box = [mon('n', 'necrozma', [10, 11, 13], 20)], said = [], r = await A.ask({ q: NEC, history: [{ q: 'hi', a: 'hello' }], ctx: { box, ev: B.evaluate(box), settings: { maxLv: 50 } }, ai: { key: 'k', model: 'claude-sonnet-5-6' }, on: { status: s => said.push(s) } });
    assert.equal(r.a, 'Any moves work. Trade first.⟦1⟧'); assert.deepEqual(r.src, [['A page', 'https://a.test/x']]); assert.deepEqual(r.ids, ['necrozma']); assert.ok(said.includes('Looking up necrozma') && said.some(s => /shiny necrozma/.test(s)));
    assert.ok(Math.abs(r.usd - ((2000 * 2 + 300 * 10) / 1e6 + .01)) < 1e-9); const [a, b] = sent.map(s => s.b); assert.deepEqual(b.system, a.system); assert.deepEqual(b.tools, a.tools); assert.deepEqual(b.messages.slice(0, 3), a.messages);
    assert.deepEqual(b.messages[3].content, [think, { type: 'text', text: 'Let me check.' }, { type: 'tool_use', id: 't1', name: 'pokemon', input: { name: 'necrozma' } }]); const o = JSON.parse(b.messages[4].content[0].content); assert.equal(o.fusion[0].move_needed_first, 'none'); assert.equal(o.owned_by_trainer[0].ivs_atk_def_hp, '10/11/13'); assert.ok(!('_ids' in o));
    assert.ok(!JSON.stringify(sent.map(s => s.b)).includes('"k"')); assert.ok(!('temperature' in a) && !a.tool_choice); assert.match(a.system[0].text, /No move is required first/);
  } finally { globalThis.fetch = f; }
});
test('Ask: errors are plain, and web search can be missing', async () => {
  const f = globalThis.fetch, ctx = { box: [], ev: null, settings: { maxLv: 50 } }, bad = (status, message) => new Response(JSON.stringify({ error: { message } }), { status }), go = async l => { let k = 0; const seen = []; globalThis.fetch = async (u, o) => { if (!String(u).startsWith('https://api')) return local(u); seen.push(JSON.parse(o.body)); return l[k++](); }; return [await A.ask({ q: 'hi', ctx, ai: { key: 'k' } }), seen]; };
  try {
    await assert.rejects(go([() => bad(401, 'invalid x-api-key')]), e => e.kind === 'key'); await assert.rejects(go([() => bad(400, 'Your credit balance is too low')]), e => e.kind === 'credit'); await assert.rejects(go([() => bad(429, 'x')]), e => e.kind === 'busy');
    await assert.rejects(go([() => sse(msg('end_turn', {}, blk(0, { type: 'text', text: '' }, { type: 'text_delta', text: 'half' })).slice(0, -2))]), e => e.kind === 'offline');
    const [r, seen] = await go([() => bad(400, 'web search is not enabled for this organization'), () => sse(msg('end_turn', { output_tokens: 5 }, blk(0, { type: 'text', text: 'Yes.' })))]); assert.equal(r.a, 'Yes.'); assert.equal(r.notes.length, 1); assert.ok(!seen[1].tools.some(t => t.name === 'web_search'));
  } finally { globalThis.fetch = f; }
});
test('Ask: answers can’t inject markup, and backups never hold the key', () => {
  const h = A.md('<img src=x onerror=alert(1)> **bold** [a](javascript:alert(1)) [b](https://x.test/"onclick=alert) ⟦1⟧ ⟦9⟧\n\n1. one\n2. two\n\n- a', [['t', 'https://y.test/?a="><script>']]); assert.ok(!/<img|<script|href="javascript|"onclick/.test(h), h); assert.match(h, /<b>bold<\/b>/); assert.match(h, /<ol><li>one<\/li><li>two<\/li><\/ol><ul><li>a<\/li><\/ul>/);
  const s = fs.readFileSync(new URL('js/store.js', root), 'utf8').match(/backup\(\)[^\n]+/)[0]; assert.ok(!/\bai\b|chat/.test(s) && /mem/.test(s));
});
test('a scan finds its own Pokémon in the box, and twins stay two', () => {
  const m = (u, o) => ({ ...mon(u, 'mewtwo', [12, 14, 13], 40), ...o }), box = [m('a', { cd: '2021-03-04' }), m('b', { cd: '2025-05-06' }), mon('c', 'pidgey', [1, 2, 3], 10), { ...mon('d', 'pidgey', [4, 5, 6], 12), sh: 1 }], f = { id: 'mewtwo', iv: [12, 14, 13], cp: box[0].cp, hp: box[0].hp };
  assert.equal(B.matchScan({ ...f, cd: '2025-05-06' }, box).e.u, 'b'); assert.equal(B.matchScan({ ...f, cd: '2025-05-06' }, box).same, true); const other = B.matchScan({ ...f, cd: '2024-01-01' }, box); assert.ok(!other.e && other.like); assert.equal(B.matchScan({ ...f, cd: '2021-03-04' }, box, new Set(['a'])).e, undefined);
  const up = { id: 'pidgeotto', iv: [1, 2, 3], cp: 900, hp: 90, sh: 0 }; assert.equal(B.matchScan(up, box).e.u, 'c'); assert.equal(B.matchScan({ ...up, sh: 1 }, box).e, undefined); // grown and evolved
  const page = { iv: null, cand: [{ id: 'mewtwo', name: 1 }], hp: box[0].hp, cp: +String(box[0].cp).slice(1) }; assert.equal(B.matchScan({ ...page, cd: '2021-03-04' }, box).e.u, 'a'); assert.equal(B.matchScan(page, box).many.length, 2); assert.equal(B.matchScan({ ...page, hp: 7 }, box).e, undefined);
  assert.ok(B.cpFits(321, 4321) && B.cpFits(null, 10) && !B.cpFits(320, 4321) && !B.cpFits(4321, 4320));
});
test('scanner: attacks are read through typos, and they settle look-alike forms', () => {
  const ky = D.sp('kyurem_black'), pool = ['kyurem_black', 'kyurem_white']; assert.equal(S.matchMove('Dragon Tai1', pool, true), 'DRAGON_TAIL'); assert.equal(S.matchMove('Fusi0n Bolt i', pool, false), 'FUSION_BOLT'); assert.equal(S.matchMove('Frustratlon', ['scyther'], false), 'FRUSTRATION'); assert.equal(S.matchMove('Dragon Tail', pool, false), null); assert.equal(S.matchMove('xqzv', pool, true), null);
  const cp = C.cpAt(ky.baseStats, [12, 13, 11], 40), hp = C.hpAt(ky.baseStats, [12, 13, 11], 40), cand = B.solve({ cp, hp, iv: [12, 13, 11], text: 'Kyurem' }), o = { exact: false, cand, mv: ['DRAGON_BREATH', 'ICE_BURN', 'FUSION_FLARE'] }; S.settle(o); assert.equal(o.cand[0].id, 'kyurem_white'); assert.equal(o.exact, true);
  assert.equal(S.settle({ exact: false, cand, mv: ['DRAGON_BREATH', undefined, undefined] }).exact, false);
});
test('gesture file: every phrase is there, stays on the screen and moves forward in time', () => {
  const x = GS.gestureFile({ w: 440, h: 956 }); for (const [, , say] of GS.COMMANDS) assert.ok(x.includes(`<string>${say}</string>`), say); assert.match(x, /<string>RunGesture<\/string>/);
  for (const d of x.matchAll(/<data>([\s\S]*?)<\/data>/g)) { const b = Buffer.from(d[1].replace(/\s/g, ''), 'base64'); assert.equal(b.toString('latin1', 0, 8), 'bplist00'); const t = b.subarray(-32), n = Number(t.readBigUInt64BE(8)), at = Number(t.readBigUInt64BE(24)); assert.equal(at + n * t[6], b.length - 32); assert.ok(b.includes('AXMutableReplayableGesture')); }
  for (const kind of ['ivs', 'moves']) for (const pace of Object.values(GS.PACE)) { const l = GS.strokes(kind, 10, 440, 956, pace); assert.equal(l.length, kind === 'ivs' ? 10 : 30); let end = 0; for (const s of l) { assert.ok(s.at > end + .2, 'a pause between strokes'); s.pts.forEach(([a, b, t], i) => assert.ok(a > 20 && a < 420 && b > 60 && b < 900 && (!i || t > s.pts[i - 1][2]))); end = s.at + s.up; } }
  const l = GS.strokes('ivs', 9, 440, 956, GS.PACE.quick); assert.ok(l[1].at - l[0].at - l[0].up > .7, 'each Pokémon rests long enough to be read');
});
test('good raid attackers and shinies are never offered for transfer', () => {
  const box = [...Array.from({ length: 9 }, (_, i) => mon('r' + i, 'garchomp', [10, i, 5], 35)), ...Array.from({ length: 4 }, (_, i) => mon('p' + i, 'caterpie', [9, i, 9], 5 + i * 3))]; box[10].sy = 1; const { res } = B.evaluate(box), v = box.map(e => res.get(e.u)); assert.ok(v.slice(0, 9).filter(r => r.v !== 'move').length >= 6); assert.ok(v.some(r => /six best/.test(r.why))); assert.equal(res.get('p1').v, 'keep'); assert.ok(box.some(e => /^p[023]/.test(e.u) && res.get(e.u).v === 'move'));
});
test('Ask understands how people really word it', async () => {
  const f = globalThis.fetch; globalThis.fetch = local; try {
    const box = [mon('n', 'necrozma', [10, 11, 13], 20), mon('a', 'azumarill', [0, 15, 15], 20), ...Array.from({ length: 5 }, (_, i) => mon('p' + i, 'caterpie', [9, i, 9], 5 + i * 3))], ev = B.evaluate(box), st = { maxLv: 50, dust: 500000 }, ctx = { box, ev, settings: st }, T = async q => (await Q.facts(q, box, ev, null, st)), L = async q => (await Q.preload(q, ctx)).map(x => x.tool);
    assert.match((await T('What move will necromaza need to have moonguist beam after fusing?'))[0].lead, /^No move needed first\. Fuse with Lunala/); assert.equal((await T('What move will necromaza need to have moonguist beam after fusing?'))[0].id, 'necrozma_dawn_wings');
    for (const q of ['What pokemon should I start powering up?', 'who should I level up', 'best stardust investment']) assert.deepEqual(await L(q), ['power_up_next'], q); assert.ok((await T('What pokemon should I start powering up?')).length);
    assert.deepEqual(await L('give me a unique team and clean up my storage with a full search list'), ['battle_league', 'clean_up']); const c = (await T('help me clean up my storage'))[0]; assert.ok(c.copy.length && c.copy.every(x => /&cp\d.*&hp\d.*&!shiny&!costume&!background&!favorite&!#$/.test(x.s))); assert.equal((await T('What would be some good questions to ask you?'))[0].asks.length, 5);
    const r = await Q.lookup('clean_up', {}, ctx); assert.ok(r.fine_to_transfer > 0 && r._copy.length); assert.ok(!JSON.stringify({ ...r, _copy: 0 }).includes('&cp'));
  } finally { globalThis.fetch = f; }
});
test('Ask: follow-up buttons, and only teams the answer really names get a link', () => {
  const n = A.takeNotes('Run it. [[ask: How do I play that?]] [[ask: How do I play that?]] [[ask: x]]', []); assert.deepEqual(n.asks, ['How do I play that?']); assert.equal(n.text, 'Run it.'); assert.equal(A.hideNotes('Hi [[ask: How'), 'Hi');
  const t = [{ f: 'all-1500', ids: ['stunfisk_galarian', 'rillaboom', 'aromatisse'] }, { f: 'all-1500', ids: ['azumarill', 'medicham', 'stunfisk'] }]; assert.deepEqual(A.named('Try **Galarian Stunfisk, Rillaboom and Aromatisse**.', t), [t[0]]); assert.deepEqual(A.named('Rillaboom is great', t), []);
});
test('keep or transfer: a second copy with different attacks is kept, and told which ones', () => {
  const box = [mon('a', 'corviknight', [0, 15, 14], 20), mon('b', 'corviknight', [1, 14, 15], 20), mon('c', 'corviknight', [15, 2, 3], 20), mon('d', 'corviknight', [14, 3, 1], 20)]; box[3].mv = ['STEEL_WING', 'SKY_ATTACK', undefined]; const { res } = B.evaluate(box), l = box.map(e => res.get(e.u)), second = l.filter(r => r.job?.second);
  assert.equal(second.length, 1); assert.match(second[0].why, /different attacks/); assert.equal(second[0].job.where, 'Mountain Cup'); const first = l.find(r => r.job?.where === 'Great League'); assert.ok(first && first.job.mv.join() !== second[0].job.mv.join()); assert.equal(res.get('d').v, 'move');
});
test('keep or transfer: an independent check finds nothing wrongly listed, in 40 random boxes', () => {
  let moved = 0, seen = 0;
  for (let n = 1; n <= 40; n++) {
    const box = randomBox(n);
    const { res } = B.evaluate(box), bad = audit(box, res); assert.deepEqual(bad, [], `box ${n}`); moved += [...res.values()].filter(x => x.v === 'move').length; seen += box.length;
  }
  assert.ok(moved > seen * .1, `${moved} of ${seen} suggested`); // it still has to clear things out
});
test('keep or transfer: a finished Pokémon keeps its league, and marks are honoured until something better comes along', () => {
  const box = [mon('gl', 'dragonite', [2, 14, 14], 14.5), mon('spare', 'dragonair', [2, 11, 13], 12)]; box[0].lb = ['G', 'dragonite']; box[1].lb = ['U', 'dragonite']; let { res } = B.evaluate(box); assert.notEqual(res.get('spare').v, 'move'); assert.ok(!/CP 14\d\d/.test(res.get('spare').why)); assert.equal(res.get('gl').fin.cp, 1500);
  const c = [mon('mine', 'cyndaquil', [1, 11, 12], 16), mon('built', 'typhlosion', [6, 15, 14], 33)]; c[0].lb = ['G', 'typhlosion']; res = B.evaluate(c).res; assert.equal(res.get('mine').v, 'keep'); assert.match(res.get('mine').why, /as you marked it/);
  c.push(...[[0, 15, 15], [0, 15, 14], [0, 14, 15], [1, 15, 15], [0, 14, 14], [1, 15, 14]].map((iv, i) => mon('n' + i, 'cyndaquil', iv, 8))); res = B.evaluate(c).res; assert.equal(res.get('mine').v, 'keep'); assert.match(res.get('mine').why, /You marked it for Great League as Typhlosion\..*is better.*isn’t powered up/);
  const top = mon('top', 'typhlosion', [0, 14, 14], 1); top.lv = C.ivRank(D.sp('typhlosion').baseStats, top.iv, 1500, 50).level; top.cp = C.cpAt(D.sp('typhlosion').baseStats, top.iv, top.lv); c.push(top); res = B.evaluate(c).res; assert.equal(res.get('top').v === 'move', false); assert.equal(res.get('mine').v, 'look', 'now it’s the trainer’s call'); assert.equal(res.get('mine').old, true); assert.match(res.get('mine').why, /does that: powered up/);
});
test('one 96 and one 98 of each species stay, the heaviest, and every doubt about the weight is shown', () => {
  const m = (u, iv, kg, x = {}) => ({ ...mon(u, 'rattata', iv, 9), ...(kg ? { kg } : {}), ...x }), box = [m('best', [0, 15, 15]), m('a', [14, 14, 15], 3.1), m('b', [15, 14, 14], 4.2), m('c', [15, 15, 13]), m('d', [14, 15, 15], 2), m('x', [3, 4, 5], 5, { tg: ['xxl'] }), m('y', [4, 3, 5], 6, { tg: ['xxl'] }), m('z', [3, 3, 3], 2), m('bt', [3, 4, 3], 2, { tg: ['Battle'] }), m('q', [4, 4, 3], 2, { lq: 1 })], { res } = B.evaluate(box), v = u => res.get(u).v, w = u => res.get(u).why;
  assert.equal(v('b'), 'keep'); assert.match(w('b'), /heaviest 96% Rattata: 4.2 kg/); assert.equal(v('a'), 'look'); assert.match(w('a'), /heavier one: CP \d+, 4.2 kg against 3.1 kg/); assert.equal(v('c'), 'look'); assert.match(w('c'), /weight isn’t known/); assert.equal(v('d'), 'keep'); assert.match(w('d'), /only 98%/); assert.equal(v('y'), 'keep'); assert.equal(v('x'), 'look'); assert.match(w('x'), /Tagged xxl, but your CP \d+ is heavier/); assert.equal(v('z'), 'move'); assert.notEqual(v('bt'), 'move'); assert.notEqual(v('q'), 'move');
  assert.equal(B.evaluate(box, { ones: false }).res.get('a').v, 'move');
});
test('Shinies and Shadows are collections of their own', () => {
  const m = (u, iv, x = {}) => ({ ...mon(u, 'caterpie', iv, 9), ...x }), box = [m('a', [0, 15, 15]), m('b', [9, 3, 2]), m('s1', [2, 3, 4], { sy: 1 }), m('s2', [9, 9, 9], { sy: 1 }), m('h1', [1, 2, 3], { sh: 1 }), m('h2', [12, 12, 12], { sh: 1 })], { res } = B.evaluate(box), v = u => res.get(u).v;
  assert.equal(v('s2'), 'keep'); assert.equal(v('s1'), 'look'); assert.match(res.get('s1').why, /shiny/); assert.equal(v('h2'), 'keep'); assert.equal(v('h1'), 'move'); assert.ok(v('a') !== 'move' || v('b') !== 'move', 'a shiny never makes the regular ones spare');
});
test('the box table has Poké Genie’s columns and numbers, for every league', async () => {
  const A = await import('../js/assess.js'), box = [{ ...mon('a', 'cyndaquil', [1, 11, 12], 16), lb: ['G', 'typhlosion'], cd: '2026-03-24' }, mon('b', 'rattata_alolan', [1, 14, 12], 8, 1)], csv = A.toCSV(box, B.evaluate(box), 50), [r, s] = B.parseCSV(csv);
  assert.equal(r['Rank % (G)'], '94.51%'); assert.equal(r['Rank # (G)'], '226'); assert.equal(r['Stat Prod (G)'], '97.47%'); assert.equal(r['Dust Cost (G)'], '15100'); assert.equal(r['Candy Cost (G)'], '139'); assert.equal(r['Name (G)'], 'Typhlosion'); assert.equal(r['Rank # (U)'], '44'); assert.ok(+r['Rank # (L)'] > 0 && +r['Rank # (M)'] > 0); assert.equal(r['Marked for PvP use'], 'G'); assert.equal(r['Catch Date'], '3/24/2026');
  assert.equal(s.Form, 'Alola'); assert.equal(s['Shadow/Purified'], '1'); assert.equal(s['Name (G)'], 'Raticate'); assert.equal(s['Rank # (G)'], '73'); const back = B.fromPokeGenie(B.parseCSV(csv)); assert.equal(back.bad.length, 0); assert.deepEqual(back.out[0].lb, ['G', 'typhlosion']); assert.equal(back.out[1].id, 'rattata_alolan');
});
test('a league written in the name is understood, and the number settles a misread letter', () => {
  const e = { id: 'cyndaquil', iv: [1, 11, 12] }; assert.deepEqual(B.markFromName(e, { l: 'G', n: 94.5, nm: 'Typhlos' }), ['G', 'typhlosion']); assert.deepEqual(B.markFromName(e, { l: null, n: 94.5, nm: 'Typhlos' }), ['G', 'typhlosion']); assert.deepEqual(B.markFromName({ id: 'cyndaquil', iv: [0, 11, 14] }, { l: 'U', n: 99.4, nm: 'Typhlos' }), ['U', 'typhlosion']); assert.deepEqual(B.markFromName({ id: 'cyndaquil', iv: [2, 12, 13] }, { l: 'G', n: 97.1, nm: 'Quilava' }), ['G', 'quilava']); assert.equal(B.markFromName(e, null), null); assert.equal(B.markFromName(e, { l: null, n: 12.3, nm: 'Bob' }), null);
});
test('Poké Genie: league marks come along, with the form', () => {
  const csv = 'Index,Name,Form,Pokemon Number,Gender,CP,HP,Atk IV,Def IV,Sta IV,Lucky,Shadow/Purified,Favorite,Catch Date,Rank # (G),Name (G),Form (G),Rank # (U),Name (U),Form (U),Marked for PvP use\n1,Cyndaquil,,155,,388,69,1,11,12,0,0,4,3/24/2026,226,Typhlosion,Normal,,,,G\n2,Flabébé,,669,,' + C.cpAt(D.sp('flabebe').baseStats, [1, 2, 3], 10) + ',' + C.hpAt(D.sp('flabebe').baseStats, [1, 2, 3], 10) + ',1,2,3,0,0,4,3/24/2026,,,,9,Florges,,U\n', { out } = B.fromPokeGenie(B.parseCSV(csv)); assert.deepEqual(out.map(e => e.lb), [['G', 'typhlosion'], ['U', 'florges']]);
});
test('keep or transfer: tags, marks and only copies are safe, and a reason is always given', () => {
  const box = [mon('a', 'caterpie', [9, 1, 9], 9), mon('b', 'caterpie', [9, 2, 9], 8), mon('c', 'caterpie', [9, 3, 9], 7), mon('d', 'zubat', [3, 4, 5], 6)]; box[1].tg = ['Costume']; box[2].tg = ['Battle'];
  const tags = [{ n: 'Costume', keep: 1 }, { n: 'Battle', keep: 0 }], a = B.evaluate(box, { tags }).res, b = B.evaluate(box, { tags: [], keepOnly: false }).res; assert.equal(a.get('b').v, 'keep'); assert.match(a.get('b').why, /tagged/); assert.ok(a.get('a').v === 'move' || a.get('c').v === 'move'); assert.notEqual(a.get('d').v, 'move'); for (const r of [...a.values(), ...b.values()]) assert.ok(r.why.length > 5);
  const T = [{ n: 'Maxed', keep: 1 }, { n: 'D&G', keep: 1 }, { n: '4*', keep: 1 }, { n: 'Battle', keep: 0 }], g = Q.guardStr({ tags: T }); assert.equal(g, '&!dynamax&!gigantamax&!4*&!@special&!xxl&!shiny&!costume&!background&!favorite&!#', 'without a tag to sort out later, only untagged ones may go'); assert.ok(Q.guardStr({ tags: [...T, { n: 'Sort later', keep: 0 }] }).endsWith('&!#,#Sort later&!#Maxed')); assert.ok(Q.guardStr({ tags: [...T, { n: 'Sort later', keep: 0 }], goTags: ['Battle'] }).endsWith('&!#,#Battle&!#Maxed'));
});
test('raid team: six of your own, one Mega at most, with the attacks to change', async () => {
  const R = await import('../js/raid.js'), box = [mon('a', 'machamp', [15, 14, 13], 40), mon('b', 'lucario', [15, 14, 13], 40), mon('c', 'conkeldurr', [15, 14, 13], 35), mon('d', 'gengar', [15, 14, 13], 35), mon('e', 'garchomp', [15, 14, 13], 30), mon('f', 'caterpie', [1, 1, 1], 5), mon('g', 'blaziken', [15, 14, 13], 40), mon('h', 'swampert', [15, 15, 13], 40)]; box[0].mv = ['BULLET_PUNCH', 'HEAVY_SLAM', undefined]; box[2].mv = ['FORCE_PALM', 'DYNAMIC_PUNCH', undefined];
  const l = R.raidParty('dialga', box, { specId: B.specId, elite: D.isElite }); assert.equal(l.length, 6); assert.ok(l.filter(x => x.mega).length <= 1); assert.equal(new Set(l.map(x => x.e.u)).size, 6); assert.ok(!l.some(x => x.e.u === 'f')); assert.deepEqual(l.find(x => x.e.u === 'c').change, []); const m = l.find(x => x.e.u === 'a'); assert.ok(m.change.length && m.known && m.gain > 50);
  for (const x of l) for (const v of x.change) assert.ok(!D.isElite(x.e.id, v));
});
test('Candy is counted per family, and running short changes the plan', async () => {
  assert.equal(D.candyKey('marowak_alolan'), D.candyKey('cubone')); assert.equal(D.candyKey('azumarill'), D.candyKey('azurill')); assert.equal(D.candyKey('mewtwo_shadow'), 150); assert.equal(D.candyKey('charizard_mega_x'), 4);
  const f = globalThis.fetch; globalThis.fetch = local; try { const box = [mon('a', 'azumarill', [0, 15, 15], 20), mon('b', 'medicham', [5, 15, 15], 25), mon('c', 'clodsire', [2, 15, 14], 15)]; D.DB.candy = {}; const l = await Q.buildPlan(box, { maxLv: 50 }); assert.ok(l.length && l.every(g => !g.cov)); const k = l[0].o.e; D.DB.candy = { [D.candyKey(k.id)]: { c: 0, x: 0 } }; const m = await Q.buildPlan(box, { maxLv: 50 }), g = m.find(x => x.o.e === k && x.r.id === l[0].r.id); assert.ok(g.s < l[0].s && g.cov.shortC > 0 && !g.cov.ok); const rich = (await Q.buildPlan(box, { maxLv: 50, rareC: 5000, rareX: 500 })).find(x => x.o.e === k && x.r.id === l[0].r.id); assert.ok(rich.cov.ok && rich.cov.useC > 0 && rich.s > g.s); } finally { globalThis.fetch = f; D.DB.candy = {}; }
});
test('Combo gesture: page and attacks, then the reverse, two at a time', () => {
  for (const n of [2, 10]) { const l = GS.strokes('combo', n, 440, 956, GS.PACE.steady); let end = 0; for (const s of l) { assert.ok(s.at >= end, 'in order'); s.pts.forEach(([a, b]) => assert.ok(a > 10 && a < 430 && b > 60 && b < 900)); end = s.at + s.up; } }
  assert.ok(GS.gestureFile({ w: 440, h: 956, only: 'combo' }).includes('<string>Combo one</string>'));
});
test('Max gesture: three scrolls and a swipe each, a rest between all of them, and no tap', () => {
  for (const n of [1, 10, 50]) for (const pace of Object.values(GS.PACE)) { const l = GS.strokes('max', n, 440, 956, pace); assert.equal(l.length, n * 4); let end = 0; l.forEach((s, i) => { const [x0, y0] = s.pts[0], [x1, y1] = s.pts[s.pts.length - 1]; assert.ok(s.at > end + .2, 'a rest before each'); if (i % 4 < 3) assert.ok(y0 - y1 > 250 && Math.abs(x0 - x1) < 2, 'a scroll'); else { assert.ok(x0 - x1 > 250 && Math.abs(y0 - y1) < 2, 'a swipe'); assert.ok(s.at - end > .5, 'the Max Moves rest long enough to be read'); } assert.ok(GS.RESTS.some(([rx, ry]) => Math.hypot(rx * 440 - x1, ry * 956 - y1) < 2), 'the scanner knows where its dot stays'); end = s.at + s.up; }); }
  const only = GS.gestureFile({ w: 440, h: 956, only: 'max' }); assert.ok(only.includes('<string>Max small</string>') && !only.includes('<string>Scan small</string>'));
});
test('a page whose name can’t be read is still known by its weight, but never by weight alone', () => {
  const box = [{ ...mon('h', 'ho_oh', [15, 14, 12], 40), kg: 314.15, hp: 178 }, { ...mon('r', 'rillaboom', [15, 15, 15], 50), kg: 70.8, hp: 201 }], f = { kg: 314.15, hp: 178, cand: [], mv: ['EXTRASENSORY', 'FIRE_BLAST', undefined], mx: 1, xm: [2, 0, 0] };
  assert.equal(B.matchScan(f, box).e?.u, 'h'); assert.ok(!B.matchScan({ ...f, hp: 177 }, box).e); assert.ok(!B.matchScan({ ...f, mv: ['RAZOR_LEAF', 'FIRE_BLAST'] }, box).e); assert.ok(!B.matchScan({ ...f, mv: undefined }, box).e); assert.ok(!B.matchScan(f, [box[0], { ...box[0], u: 'h2' }]).e); assert.ok(!B.matchScan({ ...f, cand: [{ id: 'lugia', name: 1 }] }, box).e);
});
test('pictures: a shiny gets its own, a form keeps its form', () => {
  assert.match(D.artUrl('ho_oh', true), /home\/shiny\/250\.png$/); assert.match(D.artUrl('ho_oh'), /home\/250\.png$/); assert.match(D.artUrl('growlithe_hisuian', true), /home\/shiny\/10229\.png$/); assert.match(D.artUrl('mewtwo_shadow', true), /home\/shiny\/150\.png$/);
});
/* A pretend GitHub: one private repo with one file and its history. */
function fakeGitHub({ isPrivate = true, write = true, repo = true, files = [] } = {}) {
  const g = { files, calls: [], fail: null, sent: [] }, res = (status, body, raw) => ({ ok: status < 300, status, headers: { get: () => null }, json: async () => body, arrayBuffer: async () => raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length) });
  g.fetch = async (url, o = {}) => {
    const u = new URL(url), m = o.method || 'GET', p = u.pathname; g.calls.push(m + ' ' + p); g.sent.push(o.body || ''); assert.equal(u.host, 'api.github.com', 'the key goes nowhere else'); assert.match(o.headers.Authorization, /^Bearer github_pat_/); if (g.fail === 'offline') throw new TypeError('offline'); if (g.fail) return res(g.fail, {});
    if (p === '/user') return res(200, { login: 'ash' }); if (!repo) return res(404, {}); if (p === '/repos/ash/dexmaster-backup') return res(200, { full_name: 'ash/dexmaster-backup', private: isPrivate });
    if (p.endsWith('/commits')) return files.length ? res(200, [...files].reverse().slice(0, +u.searchParams.get('per_page')).map(f => ({ sha: 'c' + f.sha, commit: { message: f.message, committer: { date: f.date } } }))) : res(409, {});
    if (p.endsWith('/contents/box.json.gz')) {
      if (m === 'PUT') { if (!write) return res(403, {}); const b = JSON.parse(o.body), last = files.at(-1); if (last && b.sha !== last.sha) return res(b.sha ? 409 : 422, {}); const f = { sha: 's' + (files.length + 1), message: b.message, date: new Date(1.8e12 + files.length * 1e6).toISOString(), bytes: Uint8Array.from(Buffer.from(b.content, 'base64')) }; files.push(f); return res(201, { content: { sha: f.sha } }); }
      const ref = u.searchParams.get('ref'), f = ref ? files.find(x => 'c' + x.sha === ref) : files.at(-1); return f ? res(200, { sha: f.sha }, f.bytes) : res(404, {});
    } return res(404, {});
  }; return g;
}
const KEY = 'github_pat_' + 'A1b2'.repeat(12);
test('GitHub backup: saves, keeps history, restores, and never lets a shrunken box replace a good copy', async () => {
  const K = await import('../js/backup.js'), { store } = await import('../js/store.js'), real = globalThis.fetch, g = fakeGitHub(); globalThis.fetch = g.fetch; try {
    store.ai.key = 'sk-ant-secret'; store.ai.gkey = 'AIza-secret'; store.box = Array.from({ length: 40 }, (_, i) => mon('b' + i, 'garchomp', [i % 16, 3, 4], 20)); await assert.rejects(K.connect('sk-ant-123'), /github_pat_/); assert.equal(await K.connect(' ' + KEY + '\n'), null); assert.ok(K.on());
    assert.equal(await K.backupNow(), 'done'); assert.equal(await K.backupNow(), 'same'); store.settings.lastFmt = 'x'; assert.equal(await K.backupNow(), 'same', 'looking around is no change'); assert.match(g.files[0].message, /^40 Pokémon/);
    const t = await K.unpack(g.files[0].bytes); assert.ok(!/secret|github_pat_/.test(t), 'no keys in a backup'); assert.equal(JSON.parse(t).box.length, 40); assert.ok(!store.backup().includes('github_pat_'));
    store.box[0].cp += 9; assert.equal(await K.backupNow(), 'done'); assert.equal(g.files.length, 2);
    g.files.push({ ...g.files[1], sha: 'else' }); store.box[0].cp += 9; assert.equal(await K.backupNow(), 'done', 'saved from another phone in between'); assert.equal(g.files.length, 4);
    const box = store.box; store.box = []; assert.equal(await K.backupNow(), 'held'); assert.equal(g.files.length, 4); assert.equal(K.need(), 'held');
    const l = await K.versions(); assert.equal(l.length, 4); assert.equal(l[0].n, 40); const v = await K.fetchVersion(l[3].ref); assert.equal(v.n, 40); store.restore(v.text); K.restored(); assert.equal(store.box.length, 40); assert.equal(store.box[0].cp, box[0].cp - 18); assert.equal(K.need(), null); assert.equal(await K.backupNow(), 'done');
    store.box = store.box.slice(0, 5); assert.equal(await K.backupNow(), 'held'); assert.equal(await K.backupNow(true), 'done', 'when the trainer says so'); assert.equal(g.files.length, 6);
  } finally { globalThis.fetch = real; K.disconnect(); store.box = []; store.ai.key = store.ai.gkey = ''; }
});
test('GitHub backup: every kind of trouble is said plainly, and nothing is lost', async () => {
  const K = await import('../js/backup.js'), { store } = await import('../js/store.js'), real = globalThis.fetch, use = o => { const g = fakeGitHub(o); globalThis.fetch = g.fetch; return g; }; try {
    store.box = Array.from({ length: 30 }, (_, i) => mon('t' + i, 'pidgey', [1, 2, i % 16], 10)); use({ repo: false }); await assert.rejects(K.connect(KEY), /pick it under Only select repositories/); use({ isPrivate: false }); await assert.rejects(K.connect(KEY), /public/); assert.ok(!K.on());
    use({ write: false }); await K.connect(KEY); await assert.rejects(K.backupNow(), /Read and write/); K.disconnect();
    const g = use(); await K.connect(KEY); await K.backupNow(); store.box[0].cp++; g.fail = 'offline'; await assert.rejects(K.backupNow(), /No connection/); assert.equal(K.cloud.err, '', 'being offline is no alarm'); g.fail = 401; await assert.rejects(K.backupNow(), /expired/); assert.equal(K.need(), null, 'one miss is no alarm either'); assert.equal(K.need(Date.now() + 864e5), 'bad'); g.fail = 502; await assert.rejects(K.backupNow(), /Try again later/);
    g.fail = null; assert.equal(await K.backupNow(), 'done'); assert.equal(K.cloud.err, ''); assert.equal(K.need(), null); assert.equal(K.need(Date.now() + 351 * 864e5), 'old');
    K.disconnect(); assert.equal(K.need(), 'never'); Object.assign(store.settings, { lastBackup: Date.now() - 8 * 864e5, lastSum: 'old' }); assert.equal(K.need(), 'stale'); store.settings.lastSum = K.mark(); assert.equal(K.need(), null); store.settings.lastBackup = 0; store.settings.bkLater = Date.now() + 1e6; assert.equal(K.need(), null);
  } finally { globalThis.fetch = real; K.disconnect(); store.box = []; store.settings.lastBackup = 0; delete store.settings.bkLater; delete store.settings.lastSum; }
});
test('the box is valued in small steps with exactly the same answer', async () => {
  const { steps } = await import('../js/keep.js'), box = randomBox(77, 400), a = B.evaluate(box), g = steps(box); let r, n = 0; do { r = g.next(); n++; } while (!r.done); const flat = x => JSON.stringify([...x.res].map(([u, v]) => [u, v.v, v.why])); assert.equal(flat(r.value), flat(a)); assert.ok(n > 5, 'several small steps');
});
test('searches: each finds only what it should, and all of it', () => {
  for (const seed of [3, 8, 21]) { const box = randomBox(seed, 500), pick = box.filter((_, i) => i % 3 === 0), ids = new Set(pick.map(e => e.u)), { batches, twins } = B.safeBatches(pick, box, 20), left = new Set(pick.map(e => e.u)); for (const e of twins) { left.delete(e.u); assert.ok(box.some(o => !ids.has(o.u) && D.sp(o.id).dex === D.sp(e.id).dex && o.cp === e.cp && o.hp === e.hp)); }
    for (const b of batches) { const [d, c, h] = b.s.split('&').map(q => new Set(q.split(',').map(x => x.replace(/^(cp|hp)/, '')))), hit = box.filter(o => d.has(String(D.sp(o.id).dex)) && c.has(String(o.cp)) && h.has(String(o.hp))); assert.ok(b.n <= 20 && hit.length >= b.n); for (const o of hit) { assert.ok(ids.has(o.u), 'never one you keep'); left.delete(o.u); } } assert.equal(left.size, 0); }
});
test('calendar: valid, in local time, and no alert at dawn', async () => {
  const { feeds, fold } = await import('../scripts/calendar.mjs'), ev = [{ name: 'Testmon Community Day, with a comma; and more', type: 'community-day', start: '2027-03-06T14:00:00', end: '2027-03-06T17:00:00', link: 'https://leekduck.com/events/test-cd/', about: 'é'.repeat(90) }, { name: 'Max Monday', type: 'max-mondays', start: '2027-03-08T06:00:00', end: '2027-03-08T21:00:00', link: 'https://leekduck.com/events/mm/' }, { name: 'Far away', type: 'pokemon-go-tour', start: '2027-03-06T14:00:00Z', end: '2027-03-06T17:00:00Z' }, { name: 'Season', type: 'season', start: '2027-03-01T10:00:00', end: '2027-06-01T10:00:00' }], f = feeds([...ev, ev[0]]), b = f['calendar-big.ics'], w = f['calendar-weekly.ics'];
  assert.equal(b.match(/BEGIN:VEVENT/g).length, 1); assert.ok(b.includes('DTSTART:20270306T140000\r\n') && b.includes('TRIGGER:-PT30M') && b.includes('UID:test-cd@dexmaster') && b.includes('Day\\, with a comma\\; and')); assert.ok(w.includes('TRIGGER:PT180M')); for (const l of (b + w).split('\r\n')) assert.ok(Buffer.byteLength(l) <= 75); assert.equal(fold('x'.repeat(200)).replace(/\r\n /g, ''), 'x'.repeat(200));
  for (const x of ['calendar-big.ics', 'calendar-weekly.ics']) assert.match(fs.readFileSync(new URL('data/' + x, root), 'utf8'), /^BEGIN:VCALENDAR\r\n[\s\S]*END:VCALENDAR\r\n$/);
});
test('today: real events, a raid, a TM, an affordable power-up, and ticks that last a day', async () => {
  const T = await import('../js/today.js'), now = new Date(2027, 0, 6, 9, 30).getTime(), at = (d, h) => `2027-01-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00`; assert.deepEqual(T.bossesIn('Mega Latios Raid Hour'), ['latios_mega']); assert.deepEqual(T.bossesIn('Raikou, Entei, and Suicune Raid Hour'), ['raikou', 'entei', 'suicune']); assert.deepEqual(T.bossesIn('Froslass Super Mega Raid Day'), ['froslass_mega']); assert.deepEqual(T.bossesIn('Raid Day'), []);
  const events = [{ name: 'Mega Latios Raid Hour', type: 'raid-hour', start: at(6, 18), end: at(6, 19), link: 'https://leekduck.com/events/rh/' }, { name: 'Tomorrow Spotlight Hour', type: 'pokemon-spotlight-hour', start: at(7, 18), end: at(7, 19) }, { name: 'Over', type: 'raid-hour', start: at(6, 6), end: at(6, 7) }, { name: 'City', type: 'pokemon-go-tour', start: at(6, 12) + 'Z', end: at(6, 20) + 'Z' }, { name: 'Long', type: 'event', start: at(1, 10), end: at(20, 10) }], box = [...Array.from({ length: 8 }, (_, i) => mon('p' + i, 'garchomp', [15, 15, 15], 20))], raids = [{ id: 'reshiram', name: 'Reshiram', tier: '5-Star', shiny: true }], six = n => Array.from({ length: 6 }, (_, i) => ({ dps: 15, change: i < n ? ['OUTRAGE'] : [] })), res = new Map(box.map(e => [e.u, { v: 'move' }])); res.set('p0', { v: 'build', lead: { set: true, meta: 90 }, job: { miss: ['OUTRAGE'], where: 'Master League' } });
  const plan = [{ o: { e: box[1], cost: { dust: 90000, candy: 50, xl: 0 } }, r: { id: 'garchomp' }, fs: ['Ultra League'], cov: { ok: true } }, { o: { e: box[2], cost: { dust: 20000, candy: 30, xl: 0 } }, r: { id: 'garchomp' }, fs: ['Great League'], cov: { ok: true } }], base = { box, res, raids, events, cur: { start: at(5, 15), end: at(12, 15), formats: ['all-1500'], dust4x: true }, plan, settings: { dust: 50000 }, party: () => six(2), maxParty: () => [], now }, l = T.todayList(base), k = l.map(x => x.k.split(':')[0]);
  assert.deepEqual(k, ['ev', 'gbl', 'tm', 'up', 'clean']); assert.equal(l[0].go, 'raids-boss~latios_mega'); assert.match(l[0].d, /6 PM to 7 PM\. Change 2 attacks/); assert.match(l[2].t, /Teach Garchomp Outrage/); assert.match(l[2].d, /^Charged TMs are random, 1 in \d here\. Then your CP \d+ is ready for Master League$/); assert.equal(l[3].u, 'p2', 'the first one the dust covers'); assert.match(l[4].t, /7 spares/);
  const q = T.todayList({ ...base, events: [], party: () => six(0) }); assert.equal(q.find(x => x.k.startsWith('raid')).go, 'raids-boss~reshiram'); assert.match(q.find(x => x.k.startsWith('raid')).d, /Your team is ready\. It can be shiny/); assert.deepEqual(T.todayList({ box: [], events: [], raids, now }), [], 'nothing to say to an empty app'); assert.ok(l.every(x => x.t && x.d && (x.go || x.u)) && l.length <= 5);
  const s = {}; T.tick(s, 'clean', now); assert.deepEqual(T.ticked(s, now), ['clean']); assert.deepEqual(T.ticked(s, now + 864e5), []); T.tick(s, 'clean', now); assert.deepEqual(T.ticked(s, now), []);
});
test('moving to the new icon takes everything across, and junk changes nothing', async () => {
  const K = await import('../js/backup.js'), { store } = await import('../js/store.js'), real = globalThis.fetch, g = fakeGitHub(); globalThis.fetch = g.fetch; try {
    store.box = Array.from({ length: 120 }, (_, i) => mon('m' + i, 'pidgey', [1, i % 16, 3], 9)); store.ai.gkey = 'AIza-mine'; store.ai.by = 'google'; store.chat = [{ q: 'hi', a: 'Hello', at: 1 }]; store.settings.dust = 777; await K.connect(KEY); await K.backupNow(); const code = await K.moveCode(); assert.match(code, /^DEXMOVE1\.[\w+/=]+$/); assert.ok(!code.includes('AIza'));
    K.disconnect(); store.box = []; store.ai.gkey = ''; store.ai.by = 'claude'; store.chat = []; store.settings.dust = null; for (const bad of ['', 'hello', code.slice(0, 200), 'DEXMOVE1.' + btoa('{"app":"x"}')]) await assert.rejects(K.readMove(bad)); assert.equal(store.box.length, 0);
    K.takeMove(await K.readMove(' ' + code.slice(0, 90) + '\n' + code.slice(90) + ' ')); assert.equal(store.box.length, 120); assert.equal(store.ai.gkey, 'AIza-mine'); assert.equal(store.ai.by, 'google'); assert.equal(store.chat.length, 1); assert.equal(store.settings.dust, 777); assert.ok(K.on()); store.box[0].cp++; assert.equal(await K.backupNow(), 'done', 'backups carry on from the new one'); assert.equal(g.files.length, 2);
  } finally { globalThis.fetch = real; K.disconnect(); store.box = []; store.chat = []; store.ai.gkey = ''; store.ai.by = 'claude'; store.settings.dust = null; }
});
test('an update is announced: versions agree, and every link in What’s new goes somewhere', async () => {
  const N = await import('../js/news.js'), pkg = JSON.parse(fs.readFileSync(new URL('package.json', root))), sw = fs.readFileSync(new URL('sw.js', root), 'utf8'); assert.ok(pkg.version.startsWith(N.VERSION)); assert.ok(sw.includes(`dm-v${N.VERSION}`)); assert.equal(N.NEWS[0].v, N.VERSION);
  for (const n of N.NEWS) for (const [t, d, go, at] of n.items) { assert.ok(t && d && at); assert.match(go, /^#(home|ask|battle|box|dex|add|more|raids)(-[\w~]+)?$/); }
});
/* A plain page to draw on: white card, dark green above it. */
const canvas = (W, H) => { const data = new Uint8ClampedArray(W * H * 4).fill(255), im = { data, width: W, height: H, set: (x, y, c) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < W && y < H) { const i = (y * W + x) * 4; data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; } }, box: (x0, y0, x1, y1, c) => { for (let y = Math.round(y0); y < y1; y++) for (let x = Math.round(x0); x < x1; x++) im.set(x, y, c); }, disc: (cx, cy, r, c) => { for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) if (Math.hypot(x - cx, y - cy) <= r) im.set(x, y, c); } }; return im; };
test('scanner: the level comes off the arc, even when nothing else is readable', () => {
  const W = 540, H = 1173, hy = W * .985; for (const [lv, tint] of [[50, [255, 255, 255]], [46, [255, 255, 255]], [25.5, [205, 190, 235]], [12, [255, 255, 255]]]) {
    const im = canvas(W, H); im.box(0, 0, W, W * .73, [40, 80, 60]); const f = (C.cpmAt(lv) - C.cpmAt(1)) / (C.cpmAt(50) - C.cpmAt(1)), A = .0553, at = q => { const a = A + q * (Math.PI - 2 * A); return [W * .4997 - Math.cos(a) * W * .4144, hy - W * .3407 - Math.sin(a) * W * .4144]; };
    for (let q = 0; q <= 1; q += .0008) { const [x, y] = at(q); im.disc(x, y, 1.6, q < f ? [255, 255, 255] : [90, 120, 105]); } im.disc(...at(f), W * .0085, tint); im.disc(W * .5, W * .42, W * .17, [250, 250, 250]); // a white Pokémon in the middle
    const g = S.gauge(im, hy, false); assert.ok(g !== null && Math.abs(g - f) < .006, `level ${lv}: ${g} for ${f}`);
  }
  const none = canvas(W, H); none.box(0, 0, W, W * .73, [40, 80, 60]); assert.equal(S.gauge(none, hy, false), null);
});
test('scanner: Voice Control’s grey dots are taken off, and nothing else is touched', () => {
  const W = 540, H = 1173; { const pt = 440, im = canvas(W, H), [fx, fy] = GS.RESTS[0], cx = fx * W - .4, cy = fy * H, r = 23.33 / pt * W; im.box(W * .25, cy - 4, W * .75, cy + 5, [97, 232, 176]); im.box(cx - 14, cy + 10, cx + 14, cy + 14, [60, 90, 100]); const was = im.data.slice(); assert.equal(S.undot(im, W, H), 0); assert.deepEqual(im.data, was);
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) if (Math.hypot(x - cx, y - cy) <= r) { const i = (y * W + x) * 4; for (let q = 0; q < 3; q++) im.data[i + q] = im.data[i + q] * .255 + 39; } assert.equal(S.findHp(im), null); assert.ok(S.undot(im, W, H) >= 1); assert.ok(S.findHp(im)); let off = 0; for (let y = Math.floor(cy - r * .8); y <= cy + r * .8; y++) for (let x = Math.floor(cx - r * .4); x <= cx + r * .4; x++) { const i = (y * W + x) * 4; off = Math.max(off, Math.abs(im.data[i] - was[i])); } assert.ok(off < 6, `off by ${off}`); }
});
test('covered CP: the attacks pick the form', () => {
  const p = D.sp('zacian_crowned_sword').baseStats, h = D.sp('zacian_hero').baseStats, iv = [15, 15, 15], cp = C.cpAt(p, iv, 50), o = { iv, iv0: iv, hp: C.hpAt(p, iv, 50), text: 'Zacian', exact: false, cand: B.solve({ cp: null, hp: C.hpAt(p, iv, 50), iv, text: 'Zacian' }), forms: [{ id: 'zacian_hero', cp: C.cpAt(h, iv, 50) }, { id: 'zacian_crowned_sword', cp }] };
  assert.ok(!S.settle({ ...o, mv: ['METAL_CLAW', 'CLOSE_COMBAT'] }).cp); const s = S.settle({ ...o, mv: ['METAL_CLAW', 'BEHEMOTH_BLADE', 'CLOSE_COMBAT'] }); assert.equal(s.cp, cp); assert.equal(s.cand[0].id, 'zacian_crowned_sword'); assert.equal(s.exact, true);
  const wrong = S.settle({ ...o, cp: C.cpAt(h, iv, 50), exact: true, cand: [{ id: 'zacian_hero', name: 1, exact: true }], mv: ['METAL_CLAW', 'BEHEMOTH_BLADE', 'CLOSE_COMBAT'] }); assert.equal(wrong.cp, cp);
});
test('Candy: your own first, then spare Candy for XL, then Rare Candy', async () => {
  const Y = await import('../js/candy.js'); const id = 'azumarill'; D.DB.candy = { [D.candyKey(id)]: { c: 250, x: 5 } }; const v = Y.cover(id, { candy: 100, xl: 10 }, { c: 0, x: 4 }); assert.equal(v.swap, 1); assert.equal(v.useX, 4); assert.ok(v.ok); assert.match(Y.coverText(v), /Trade in 100 spare Candy for 1 XL\. Use 4 Rare XL Candy\./);
  const w = Y.cover(id, { candy: 300, xl: 0 }, { c: 20, x: 0 }); assert.equal(w.shortC, 30); assert.ok(!w.ok); assert.match(Y.coverText(w), /Use 20 Rare Candy\. Still 30 Candy short\./); assert.equal(Y.cover('mewtwo', { candy: 1, xl: 0 }, { c: 0, x: 0 }), null); assert.equal(Y.coverText(Y.cover(id, { candy: 10, xl: 0 }, { c: 9, x: 9 })), ''); D.DB.candy = {};
});
test('every evolution counts: a split evolution is judged for each branch', () => {
  const { res } = B.evaluate([mon('p', 'poliwag', [0, 15, 14], 10), mon('e', 'eevee', [1, 14, 15], 10), mon('d', 'duskull', [0, 14, 15], 10)]), ids = u => new Set(res.get(u).best.map(b => b.sid)); assert.ok(ids('p').has('poliwrath') || ids('p').has('politoed')); assert.ok(ids('e').size > 1, [...ids('e')].join()); for (const u of ['p', 'e', 'd']) assert.ok(res.get(u).us.length > 3);
});

test('scanner: a fainted Pokémon’s grey bar counts, a green Pokémon doesn’t', () => {
  const W = 540, H = 1173, hy = W * .985, im = canvas(W, H); im.box(W * .25, hy - 4, W * .75, hy + 5, [229, 229, 229]); const h = S.findHp(im); assert.ok(h?.out && Math.abs(h.y - hy) < 2);
  const g = canvas(W, H); g.box(0, 0, W, W * .73, [150, 60, 70]); g.disc(W * .5, W * .6, W * .24, [97, 220, 130]); assert.equal(S.findHp(g), null); g.box(W * .25, hy - 4, W * .75, hy + 5, [97, 232, 176]); assert.ok(Math.abs(S.findHp(g).y - hy) < 2);
});
test('scanner: the page is brought back from under Voice Control’s label', () => {
  const W = 540, H = 1173, im = canvas(W, H); im.box(0, 0, W, W * .73, [200, 180, 60]); im.box(W * .42, W * .12, W * .47, W * .2, [255, 255, 255]); const was = im.data.slice(), x0 = Math.round(W * .383), x1 = W - x0, y0 = Math.round(W * .14), y1 = Math.round(W * .228);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * W + x) * 4; for (let q = 0; q < 3; q++) im.data[i + q] = im.data[i + q] * .208 + 1.6; } im.box(W * .43, (y0 + y1) / 2 - 4, W * .57, (y0 + y1) / 2 + 4, [255, 255, 255]);
  assert.equal(CP.findBand(canvas(W, H), CP.newBand()), null); const b = CP.newBand(), box = CP.findBand(im, b); assert.ok(box && Math.abs(box.x0 * W - x0) < 3 && Math.abs(box.y1 * W - y1) < 3, JSON.stringify(box)); CP.unband(im, W, box); let off = 0; for (let x = x0 + 14; x < x1 - 14; x++) { const i = ((y0 + 8) * W + x) * 4; off = Math.max(off, Math.abs(im.data[i] - was[i])); } assert.ok(off < 6, `off by ${off}`);
});
test('scanner: half a CP is enough when the formula leaves only a few', () => {
  const row = (d, v = .7) => Array.from({ length: 10 }, (_, i) => i === d ? v : .2), m = { s: { 4: [row(4), row(1), row(0, .62), row(7)], 3: [row(9, .3), row(9, .3), row(9, .3)] }, n: 4, fit: .68 }; assert.equal(CP.cpPick(m, [4083, 4107, 4131]).cp, 4107); assert.equal(CP.cpRead(m), null); assert.ok(CP.cpScore(m, 998) < CP.cpScore(m, 4107));
  m.s[4][2] = row(0, .2); m.s[4][3] = row(0, .2); assert.equal(CP.cpPick(m, [4107, 4131]), null); // the part that differs is hidden: ask
});
test('scanner: weight says who is who', () => {
  const g = (o, k = {}) => ({ out: { hp: 170, iv: [12, 13, 11], cp: 3210, cand: [{ id: 'dragonite' }], cd: '2024-03-05', ...o }, seen: 5, story: true, ...k }); assert.equal(S.samePokemon(g({ kg: 210.53 }), g({ kg: 198.34 }), true, 0), false); assert.equal(S.samePokemon(g({ kg: 210.53, iv: null, cp: null }), g({ kg: 210.53 }), false, .5), true); assert.equal(S.samePokemon(g({ kg: 210.53, hp: 171 }), g({ kg: 210.53 }), true, 0), false);
  const e = (u, kg) => ({ u, id: 'dragonite', cp: 3210, hp: 170, iv: [12, 13, 11], lv: 50, sh: 0, cd: '2024-03-05', kg }), f = kg => ({ id: 'dragonite', cp: 3210, hp: 170, iv: [12, 13, 11], cd: '2024-03-05', kg, cand: [{ id: 'dragonite', name: 1 }] }), box = [e('a', 210.53), e('b', 198.34)]; assert.equal(B.matchScan(f(198.34), box).e.u, 'b'); assert.equal(B.matchScan(f(240.1), box).e, undefined); assert.equal(B.matchScan(f(198.84), box, new Set(['a'])).e.u, 'b'); assert.equal(B.matchScan({ ...f(210.53), iv: null }, box).e.u, 'a');
});
test('scanner: type icons settle forms that share every number', () => {
  const W = 540, H = 1173, hy = W * .985, y = hy + W * .195, tie = () => ({ iv: [4, 12, 9], cp: 1377, hp: 141, exact: false, cand: [{ id: 'muk', name: 1, exact: true }, { id: 'muk_alolan', name: 1, exact: true }] }), veil = c => c.map((v, q) => v * .45 + [158, 18, 18][q] * .55), poison = [183, 99, 207], dark = [89, 87, 97];
  for (const mix of [c => c, veil]) { const one = canvas(W, H); one.box(0, hy + 20, W, H, mix([255, 255, 255])); one.disc(W * .5303, y, W * .0303, mix(poison)); assert.equal(S.byType(tie(), S.readTypes(one, hy, 0)).cand[0].id, 'muk'); const two = canvas(W, H); two.box(0, hy + 20, W, H, mix([255, 255, 255])); two.disc(W * .4773, y, W * .0303, mix(poison)); two.disc(W * .5833, y, W * .0303, mix(dark)); const o = S.byType(tie(), S.readTypes(two, hy, 0)); assert.equal(o.cand[0].id, 'muk_alolan'); assert.equal(o.exact, true); }
  assert.equal(S.byType(tie(), null).exact, false); const k = S.byType({ ...tie(), cand: [{ id: 'kyurem_black', name: 1, exact: true }, { id: 'kyurem_white', name: 1, exact: true }] }, null); assert.equal(k.exact, false); // same numbers, other attacks: ask
});
test('notes with gaps still to fill in are skipped', () => { assert.deepEqual(A.noteList('My main goal right now: ___\nLevel 50', []).add, ['Level 50']); });
test('a finished Pokémon whose best job is as a Mega is ready, and its plus attack isn’t asked for', () => {
  const at = (id, iv, lv, mv) => B.evaluate([{ ...mon('a', id, iv, lv), mv }]).res.get('a'), full = ['DRAGON_TAIL', 'BREAKING_SWIPE', 'DRAGON_ASCENT'], r = at('rayquaza', [15, 15, 15], 50, full); assert.equal(r.lead.mega, true); assert.equal(r.v, 'ready'); assert.deepEqual(r.job.miss, []);
  assert.equal(at('rayquaza', [15, 15, 15], 40, full).v, 'build'); const w = at('rayquaza', [15, 15, 15], 50, ['DRAGON_TAIL', 'OUTRAGE']); assert.equal(w.v, 'build'); assert.ok(w.job.miss.includes('DRAGON_ASCENT'), w.job.miss.join());
  const d = at('dragonite', [15, 15, 15], 50, ['DRAGON_BREATH', 'THUNDER_PUNCH', 'SUPER_POWER']); assert.ok(d.job.mv.every(m => !/_PLUS$/.test(m)) || !d.job.miss.some(m => /_PLUS$/.test(m)));
});
test('finished is Ready, for lesser leagues and raids too', () => {
  const at = (id, iv, lv, mv, more = {}) => B.evaluate([{ ...mon('a', id, iv, lv), mv, ...more }]).res.get('a');
  const d = at('dragonite', [14, 15, 15], 50, ['DRAGON_BREATH', 'SUPER_POWER', 'THUNDER_PUNCH']); assert.equal(d.v, 'ready'); assert.match(d.why, /Dragonite to Mega Evolve/); assert.match(d.why, /stays a normal Dragonite/); assert.doesNotMatch(d.why, /needs/);
  const raid = at('haxorus', [1, 2, 3], 45, ['DRAGON_TAIL', 'BREAKING_SWIPE']); assert.equal(raid.v, 'ready'); assert.equal(raid.raidReady, true); assert.deepEqual(raid.atk.miss, []);
  assert.notEqual(at('haxorus', [1, 2, 3], 30, ['DRAGON_TAIL', 'BREAKING_SWIPE']).v, 'ready'); assert.notEqual(at('haxorus', [1, 2, 3], 45, ['DRAGON_TAIL', 'SURF']).v, 'ready'); assert.notEqual(at('haxorus', [1, 2, 3], 45, undefined).v, 'ready');
  let n = 0; for (const e of Array.from({ length: 300 }, (_, i) => { const p = [...D.DB.sp.values()].filter(p => p.released && !p.mega && !p.shadow && !p.dup)[i * 3 % 900], all = p.chargedMoves; return { ...mon('z' + i, p.speciesId, [15, 15 - i % 3, 15 - i % 2], 50), mv: [p.fastMoves[i % p.fastMoves.length], all[i % all.length], all[(i + 1) % all.length]] }; })) { const r = B.evaluate([e]).res.get(e.u); if (r.v !== 'ready') continue; n++; assert.ok((r.raidReady && !r.atk.miss.length) || (r.lead.set && !r.job.miss?.length), `${e.id}: ${r.why}`); } assert.ok(n > 4, String(n));
});
test('Ask from a Pokémon’s page: Dex gets that exact copy', async () => {
  const box = [mon('a', 'dragonite', [1, 15, 14], 30), mon('b', 'dragonite', [15, 15, 15], 50), mon('c', 'dragonite', [15, 15, 15], 50)], ev = B.evaluate(box), ctx = { box, ev, settings: { maxLv: 50 } }, q = e => `What should I do next with my Dragonite, CP ${e.cp}?`;
  assert.equal(Q.meant(q(box[0]), 'dragonite', box).u, 'a'); assert.equal(Q.meant(q(box[1]), 'dragonite', box, 'c').u, 'c'); assert.equal(Q.meant('is dragonite good', 'dragonite', box), null); assert.equal(Q.meant('my Dragonite, CP 12', 'dragonite', box), null);
  const p = await Q.preload(q(box[0]), ctx); assert.equal(p[0].tool, 'my_box'); const o = JSON.parse(p[0].out).the_one_they_mean; assert.equal(o.cp, box[0].cp); assert.equal(o.ivs_atk_def_hp, '1/15/14'); assert.ok(p.some(x => x.tool === 'pokemon'));
  const f = await Q.facts(q(box[0]), box, ev, null, { maxLv: 50 }); assert.match(f[0].t, /^Your Dragonite, CP/); assert.ok(f[0].lead); assert.ok(!(await Q.facts('is dragonite good', box, ev, null, { maxLv: 50 })).some(c => /^Your Dragonite, CP/.test(c.t)));
});

const MX = await import('../js/max.js'), GY = await import('../js/gym.js');
test('Max Battle numbers match what GO Hub publishes', () => {
  const top = MX.strongest(); assert.equal(top.grass.id, 'rillaboom'); assert.equal(top.grass.k, 2); assert.equal(top.ghost.id, 'gengar'); assert.equal(top.steel.id, 'zacian_crowned_sword'); assert.equal(top.dragon.id, 'eternatus'); assert.equal(top.electric.id, 'toxtricity');
  for (const [id, want] of [['blissey', 100], ['lugia', 81.4], ['registeel', 75.8], ['snorlax', 67.5], ['metagross', 58.7], ['lapras', 54.4]]) assert.ok(Math.abs(MX.tankScore(id) - want) < 1, `${id} ${MX.tankScore(id)}`);
  const m = D.DB.max; assert.ok(m.dyna.length > 150 && Object.keys(m.giga).length > 30); assert.deepEqual(MX.levelCost('rillaboom', 0, 3), { mp: 800, candy: 0, xl: 40, dust: 0 }); for (const id of [...m.dyna, ...Object.keys(m.giga), ...Object.keys(m.own)]) assert.ok(D.sp(id), id);
});
test('what counts as a Max Pokémon', () => {
  const k = (id, x) => MX.maxOf({ id, ...x }); assert.equal(k('growlithe', {}), 0); assert.equal(k('growlithe', { tg: ['D&G'] }), 1); assert.equal(k('rillaboom', { tg: ['D&G'] }), 3); assert.equal(k('rillaboom', { tg: ['D&G'], mx: 2 }), 2); assert.equal(k('rillaboom', { tg: ['D&G'], mx: 0 }), 0);
  assert.equal(k('zacian_crowned_sword', {}), 4); assert.equal(k('zacian_hero', { tg: ['D&G'] }), 0); assert.equal(k('gengar', { tg: ['Gigantamax'] }), 2); for (const t of ['Maxed', 'Max Mega', 'Gym', 'Gigantic', 'Dragon']) assert.equal(MX.maxTag(t), false, t); for (const t of ['D&G', 'd & g', 'Dynamax', 'G-Max', 'gmax', 'Max Battles']) assert.equal(MX.maxTag(t), true, t);
});
test('a Max Pokémon is judged for Max Battles, and a normal one never stands in for it', () => {
  const box = [{ ...mon('g', 'rillaboom', [15, 15, 15], 50), mv: ['RAZOR_LEAF', 'ENERGY_BALL'], mx: 2, xm: [3, 0, 0] }, { ...mon('d', 'growlithe', [3, 4, 5], 12), mx: 1, mv: ['EMBER', 'BODY_SLAM'] }, mon('n', 'growlithe', [15, 15, 14], 40), { ...mon('h', 'ho_oh', [15, 14, 12], 40), mx: 1, mv: ['EXTRASENSORY', 'FIRE_BLAST'], xm: [2, 0, 0] }, { ...mon('t', 'rillaboom', [9, 9, 9], 20), tg: ['D&G'] }, { ...mon('z', 'zacian_crowned_sword', [15, 15, 15], 50), mv: ['METAL_CLAW', 'BEHEMOTH_BLADE', 'CLOSE_COMBAT'] }], { res } = B.evaluate(box), r = u => res.get(u);
  assert.equal(r('g').v, 'ready'); assert.match(r('g').why, /best Grass attacker/); assert.match(r('g').why, /G-Max Drum Solo/); assert.notEqual(r('d').v, 'move'); assert.ok(r('d').max); assert.equal(r('n').max, undefined); assert.equal(r('h').v, 'build'); assert.match(r('h').why, /Incinerate/); assert.match(r('h').why, /level 3/); assert.match(r('t').why, /Dynamax or Gigantamax\?/); assert.match(r('z').why, /may also join Max Battles/);
  const twins = [{ ...mon('a', 'machop', [15, 15, 14], 20), mx: 1 }, { ...mon('b', 'machop', [2, 3, 4], 5), mx: 1 }]; const q = B.evaluate(twins).res; assert.equal(q.get('b').v, 'look'); // never a transfer
  const keep = D.DB.max; D.DB.max = null; assert.doesNotThrow(() => B.evaluate(box)); D.DB.max = keep;
});
test('Max Battle teams take only Pokémon that may go in', () => {
  const box = [{ ...mon('g', 'rillaboom', [15, 15, 15], 50), mv: ['RAZOR_LEAF', 'ENERGY_BALL'], mx: 2 }, { ...mon('b', 'blissey', [5, 14, 15], 40), mv: ['POUND', 'HYPER_BEAM'], mx: 1 }, mon('n', 'zapdos', [15, 15, 15], 50), mon('z', 'zamazenta_crowned_shield', [15, 15, 15], 50), { ...mon('w', 'wooloo', [1, 1, 1], 5), mx: 1 }], l = MX.maxParty('inteleon', box);
  assert.equal(l[0].e.u, 'g'); assert.equal(l[0].role, 'atk'); assert.deepEqual(l.slice(1).map(x => x.e.u).sort(), ['b', 'z']); assert.ok(![...l, ...l.spare].some(x => x.e.u === 'n'));
  const M = MX.maxBosses([{ type: 'max-mondays', name: 'Dynamax Roggenrola during Max Monday', start: '2030-01-04T06:00:00', end: '2030-01-04T21:00:00' }, { type: 'max-battles', name: '[Makeup] Gigantamax Inteleon Max Battle Day', start: '2030-01-17T14:00:00', end: '2030-01-17T17:00:00' }]); assert.deepEqual(M.map(b => [b.id, b.kind]), [['roggenrola', 1], ['inteleon', 2]]);
});
test('a Dynamax scan isn’t matched to its normal twin', () => {
  const box = [{ ...mon('n', 'growlithe', [15, 15, 15], 20), mx: 0 }, { ...mon('d', 'growlithe', [15, 15, 15], 20), mx: 1 }], f = { id: 'growlithe', iv: [15, 15, 15], cp: box[0].cp, hp: box[0].hp, mx: 1 }; assert.equal(B.matchScan(f, box).e.u, 'd'); assert.equal(B.matchScan(f, [box[0]]).e, undefined);
});
test('scanner: the Dynamax and Gigantamax badge, plain and behind the appraisal', () => {
  const W = 540, H = 1173, hy = 531, cy = hy + W * .4775, cx = W * .3685, red = c => c.map((v, q) => v * .38 + [158, 18, 18][q] * .62);
  const page = (fill, tint) => { const c = canvas(W, H), f = tint ? red : x => x; c.box(0, 0, W, H, f([255, 255, 255])); if (fill) { c.disc(cx, cy, W * .0465, f(fill)); c.disc(cx, cy, W * .0425, f([255, 255, 255])); c.disc(cx, cy, W * .036, f(fill)); } return c; };
  for (const t of [false, true]) { assert.equal(S.maxBadge(page([188, 7, 114], t), hy, t), 1); assert.equal(S.maxBadge(page([132, 8, 81], t), hy, t), 2); assert.equal(S.maxBadge(page(null, t), hy, t), null); assert.equal(S.maxBadge(page([224, 100, 100], t), hy, t), null); }
  const r = canvas(W, H); r.box(0, 0, W, H, [255, 255, 255]); r.box(W * .337, 700, W * .66, 732, [245, 45, 105]); assert.ok(Math.abs(S.findRibbon(r) - 716) < 3); assert.equal(S.findRibbon(page(null)), null);
});
test('Gyms: bulk decides, and the tag gives the reason', () => {
  assert.equal(GY.gymRank('blissey'), 1); assert.equal(GY.gymRank('snorlax'), 3); assert.ok(GY.gymRank('garchomp') < 30); assert.equal(GY.gymRank('mewtwo'), null); assert.equal(GY.gymRank('melmetal'), null); assert.match(GY.gymNote('garchomp'), /Ice/); assert.equal(GY.gymNote('snorlax'), '');
  const box = [{ ...mon('a', 'garchomp', [14, 14, 14], 43), tg: ['Gym'] }, mon('b', 'garchomp', [15, 15, 15], 50), ...Array.from({ length: 8 }, (_, i) => mon('c' + i, 'garchomp', [15, 15, 14], 45))], r = B.evaluate(box, { tags: [{ n: 'Gym', keep: 1 }] }).res.get('a'); assert.ok(r.v !== 'move' && r.v !== 'look'); const d = GY.defenders([...box, mon('s', 'snorlax', [0, 0, 0], 40), mon('m', 'mewtwo', [15, 15, 15], 40)]); assert.equal(d[0].u, 's'); assert.equal(d.filter(e => e.id === 'garchomp').length, 4); assert.ok(!d.some(e => e.id === 'mewtwo'));
});

/* ---------- the storage list ---------- */
const LI = await import('../js/list.js'), RO = await import('../js/roster.js'), zlib = await import('node:zlib'), LOOKS = LI.open(J('looks.json'), new Uint8Array(zlib.gunzipSync(fs.readFileSync(new URL('data/looks.bin', root)))));
/* A made-up list: each Pokémon is only its 12 by 12 fingerprint, blown up, with a CP in the reader's own digit shapes and a green bar. */
const lsrc = fs.readFileSync(new URL('js/list.js', root), 'utf8'), SHAPES = [...lsrc.match(/DIGIT = \[(.*?)\]\.map/s)[1].matchAll(/'([0-9a-z]+)'/g)].map(m => [...m[1]].map(c => parseInt(c, 36) / 35)), MARKS = Function('return ' + lsrc.match(/const MARK = (\{.*?\});/s)[1])(), lookOf = k => LOOKS.info.findIndex(x => x.k === k);
function drawList(list, scroll, H = 1434) {
  const W = LI.LW, d = new Uint8ClampedArray(W * H * 4).fill(255), put = (x, y, c, a = 1) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= W || y >= H) return; const q = (y * W + x) * 4; for (let j = 0; j < 3; j++) d[q + j] = d[q + j] * (1 - a) + c[j] * a; }; for (let i = 0; i < W * H; i++) { d[i * 4] = 248; d[i * 4 + 1] = 253; d[i * 4 + 2] = 246; }
  list.forEach((o, n) => { const c = n % 3, bar = 528 + Math.floor(n / 3) * LI.PITCH - scroll, cx = W * LI.COLS[c]; if (bar < 0 || bar > H + 250) return; const S = .1875 * W, x0 = cx - S / 2, y0 = bar - .1611 * W - S / 2, k = lookOf(o.k); for (let j = 0; j < 124; j++) for (let i = 0; i < 124; i++) { const z = k * 144 + Math.min(11, Math.floor(j / S * 12)) * 12 + Math.min(11, Math.floor(i / S * 12)), a = LOOKS.al[z]; if (a) put(x0 + i, y0 + j, [0, 1, 2].map(u => LOOKS.px[z * 3 + u] / a), a); }
    for (const m of o.marks || []) { const [x, y, w, h, col, b64] = MARKS[m], b = atob(b64); for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) { const z = v * w + u; if (b.charCodeAt(z >> 3) >> (7 - z % 8) & 1) put(cx + x + u, bar + y + v, col); } }
    const s = String(o.cp), tx = cx + 10 - s.length * 10.2, ty = bar - 191; [...s].forEach((ch, i) => { const t = SHAPES[+ch]; for (let y = 0; y < 26; y++) for (let x = 0; x < 18; x++) { const a = t[Math.min(13, Math.floor(y / 26 * 14)) * 10 + Math.min(9, Math.floor(x / 18.57 * 10))]; if (a > .05) put(tx + i * 20.4 + x, ty + y, [58, 93, 98], a); } }); const bx = W * LI.BARS[c]; for (let x = -45; x < 45; x++) for (let y = -2; y < 3; y++) put(bx + x, bar + y, x < -45 + 90 * (o.hp ?? 1) ? [103, 232, 178] : [214, 226, 220]); });
  for (let y = 0; y < 283; y++) for (let x = 0; x < W; x++) put(x, y, [250, 253, 250]); return { data: d, width: W, height: H };
}
const LIST = ['150', '445', '248', '149.s', '384', '130', '143', '94', '6.s', '376', '448', '373', '282', '468', '59', '131', '9', '3', '65', '68', '76', '89.ALOLA', '91', '103', '136', '134', '135', '196', '197', '212', '229', '230', '242', '254', '257', '260', '306'].map((k, i) => ({ k, cp: [4724, 3999, 3834, 3290, 3281, 3072, 2941, 2816, 2780, 2674, 2541, 2536, 2499, 2498, 2497, 2475, 2460, 2398, 2377, 2361, 2350, 2336, 1999, 1871, 1500, 1499, 1433, 1206, 1001, 987, 864, 720, 633, 501, 98, 47, 10][i], marks: k.endsWith('.s') ? ['shiny'] : i % 9 === 4 ? ['shadow'] : i % 9 === 7 ? ['pure'] : i === 12 ? ['lucky'] : [], hp: i % 11 === 3 ? .3 : 1 }));
test('storage list: fingerprints cover every released Pokémon, and hold no pictures', () => {
  const have = new Set(LOOKS.info.map(x => x.id)), miss = [...D.DB.sp.values()].filter(p => p.released && !p.shadow && !p.mega && !p.dup && !/^pikachu_/.test(p.speciesId) && !have.has(p.speciesId)).map(p => p.speciesId); assert.ok(miss.length < 12, 'no look for ' + miss.join(' ')); assert.ok(LOOKS.info.every(x => D.sp(x.id)?.dex === x.dex), 'a look points at another Pokémon'); assert.ok(LOOKS.cos.size > 200); for (const l of LOOKS.cos.values()) for (const k of l) { assert.ok(LOOKS.info[k].co); assert.ok(LOOKS.info[k].dots.length >= 6 && LOOKS.info[k].dots.every(d => d[0] < 64 && d[1] < 64)); }
});
test('storage list: species, CP and markers come off the picture, for hurt Pokémon too', () => {
  const im = drawList(LIST, 0), rs = LI.rows(im); assert.equal(rs.length, 4); rs.forEach((r, i) => { for (let c = 0; c < 3; c++) { const o = LIST[i * 3 + c], d = LI.digits(im, c, r.y), mk = LI.marks(im, c, r.y, null, LOOKS), m = LI.match(im, c, r.y, LOOKS, 6, LI.under(mk)); assert.equal(d?.cp, o.cp); assert.equal(LOOKS.info[m[0].k].k, o.k); for (const n of ['shiny', 'shadow', 'pure']) assert.equal(mk[n] > .45, (o.marks || []).includes(n), `${o.k} ${n}`); } });
});
test('storage list: rows are followed up and down, and a jump is reported instead of papered over', () => {
  const run = path => { const R = new LI.Rows(); let t = 0; for (const y of path) { R.feed(drawList(LIST, y), t, () => ({})); t += .03; } return R; }, cps = R => R.seq.flatMap(r => r.cp).filter(Boolean), all = LIST.map(o => o.cp), slow = Array.from({ length: 42 }, (_, i) => i * 62);
  const a = run(slow); assert.deepEqual(cps(a), all); assert.equal(a.gaps.length, 0); const b = run([...slow.slice(0, 14), ...slow.slice(5, 14).reverse(), ...slow.slice(5)]); assert.deepEqual(cps(b), all, 'scrolling back up must not add anyone twice'); assert.equal(b.gaps.length, 0);
  const c = run([0, 40, 80, 1700, 1740, 1790]); assert.equal(c.gaps.length, 1); assert.ok(cps(c).length < all.length); const R = new LI.Rows(); R.feed(drawList(LIST, 0), 0, () => ({})); assert.equal(R.feed(drawList(LIST, 1700), .5, () => ({})), 'finer', 'it asks for a moment in between first');
});
test('storage list: a hidden first digit comes back from the order, and only when there’s one answer', () => {
  const l = [{ cp: 1612 }, { cp: null, part: '588' }, { cp: 1571 }, { cp: null, part: '5' }, { cp: 1003 }, { cp: null }, { cp: 1003 }, { cp: null }, { cp: 850 }]; LI.mend(l, []); assert.deepEqual(l.map(o => o.cp), [1612, 1588, 1571, null, 1003, 1003, 1003, null, 850]);
});
test('IVs from a name are only taken when the CP leaves one answer', () => {
  const m = (id, iv, lv, nm, x = {}) => RO.fromName({ id, cp: C.cpAt(D.sp(id).baseStats, iv, lv), sh: 0, nm: { pct: null, iv: null, rank: null, ...nm }, ...x }); assert.deepEqual(m('mewtwo', [15, 15, 15], 40, { pct: 100 }).iv, [15, 15, 15]); assert.equal(m('mewtwo', [15, 15, 15], 40, { pct: 100 }).lv, 40); assert.equal(m('mewtwo', [10, 10, 10], 20, { pct: 100 })?.iv, undefined, 'the CP has to fit');
  const near = (a, b) => [[a, 0], [b, .05]]; assert.deepEqual(m('slaking', [15, 15, 13], 25, { pct: 96, iv: [near(15, 10), near(15, 10), near(10, 13)] }).iv, [15, 15, 13], 'a misread digit is put right by the percentage'); assert.equal(m('dragonite', [15, 15, 14], 30, { pct: 98 }, { sh: 2 }), null, 'a purified one may carry its old name');
  let right = 0, wrong = 0, open = 0; for (let i = 0; i < 160; i++) { const id = ['gligar', 'swampert', 'medicham', 'azumarill', 'registeel'][i % 5], iv = [i * 7 % 16, i * 11 % 16, i * 13 % 16], b = D.sp(id).baseStats, r = C.ivRank(b, iv, 1500), g = RO.fromName({ id, cp: r.cp, sh: 0, nm: { pct: null, iv: null, rank: { l: 'G', n: Math.floor((1 - (r.rank - 1) / 4096) * 1000 + 1e-9) / 10 } } }); if (!g?.iv) open++; else g.iv.join() === iv.join() ? right++ : wrong++; } assert.equal(wrong, 0, `${right} right, ${open} left open`); assert.ok(right > 20);
  const R = C.allRanks(D.sp('azumarill').baseStats, 1500); for (const iv of [[0, 15, 15], [8, 15, 15], [3, 2, 1]]) assert.equal(R[iv[0] * 256 + iv[1] * 16 + iv[2]], C.ivRank(D.sp('azumarill').baseStats, iv, 1500).rank);
});
test('storage list against the box: new, changed and gone, and never a guess', () => {
  const e = (u, id, iv, lv, x = {}) => ({ u, id, iv, lv, cp: C.cpAt(D.sp(id).baseStats, iv, lv), hp: C.hpAt(D.sp(id).baseStats, iv, lv), sh: 0, ...x }), o = (id, iv, lv, x = {}) => ({ id, cp: C.cpAt(D.sp(id).baseStats, iv, lv), sh: 0, ...x }), of = (items, x = {}) => { items.sort((a, b) => b.cp - a.cp); return { items, sorted: true, total: items.length, spans: [[9999, 1]], ...x }; };
  const box = [e('same', 'mewtwo', [15, 14, 13], 30), e('up', 'kyogre', [15, 15, 13], 38.5), e('evo', 'machoke', [9, 14, 12], 20), e('gone', 'snorlax', [4, 9, 2], 21), e('buddy', 'togekiss', [15, 15, 14], 50, { bb: 1 }), e('pure', 'ralts', [3, 7, 9], 10, { sh: 1 })], list = of([o('mewtwo', [15, 14, 13], 30, { sy: 1, co: 'cONE' }), o('kyogre', [15, 15, 13], 50), o('machamp', [9, 14, 12], 22), o('togekiss', [15, 15, 14], 49, { bb: 1 }), o('ralts', [5, 9, 11], 25, { sh: 2 }), o('garchomp', [15, 15, 15], 40, { iv: [15, 15, 15], lv: 40, lb: 'M' }), o('pidgey', [1, 2, 3], 9)]), c = RO.compare(list, box);
  assert.deepEqual(c.same.map(x => x[1].u), ['same']); assert.deepEqual(c.up.map(x => x.e.u).sort(), ['buddy', 'evo', 'pure', 'up']); assert.deepEqual(c.gone.map(x => x.u), ['gone']); assert.deepEqual(c.fresh.map(x => x.id), ['garchomp', 'pidgey']); let n = 0; const copy = box.map(x => ({ ...x })), r = RO.apply(RO.compare(list, copy), copy, () => 'n' + n++, '2027-01-01'); assert.equal(r.box.length, 7, 'it adds the one whose IVs are known and removes nobody'); const g = u => r.box.find(x => x.u === u); assert.equal(g('up').lv, 50); assert.equal(g('evo').id, 'machamp'); assert.deepEqual(g('pure').iv, [5, 9, 11]); assert.equal(g('pure').sh, 2); assert.equal(g('same').sy, 1); assert.equal(g('same').co, 'cONE'); assert.ok(g('n0').ni && g('n0').hp > 100 && g('n0').lb[0] === 'M'); for (const x of r.was) assert.deepEqual(x, box.find(y => y.u === x.u), 'undo needs them as they were');
  /* only what was seen can be gone */ assert.equal(RO.compare({ ...list, total: 50, spans: [[9999, 3000], [1000, 1]] }, box).gone.length, 0); assert.equal(RO.compare({ ...list, total: 50, sorted: false }, box).gone.length, 0);
  /* look-alikes, unreadable ones and too many candidates are left alone */ const twins = [e('a', 'snorlax', [4, 9, 2], 21), e('b', 'snorlax', [4, 9, 2], 21, { iv: [5, 8, 2] })]; twins[1].cp = twins[0].cp; const t = RO.compare(of([o('snorlax', [4, 9, 2], 21)]), twins); assert.equal(t.gone.length, 0); assert.equal(t.unsure.length, 1); assert.equal(RO.compare(of([{ id: 'snorlax', cp: null }]), [twins[0]]).gone.length, 0); assert.equal(RO.compare(of([{ id: 'mewtwo', cp: twins[0].cp, hazy: 1 }]), [twins[0]]).gone.length, 0);
  const many = RO.compare(of([o('mewtwo', [15, 15, 15], 40), ...[31, 33, 36, 38].map(l => o('mewtwo', [3, 4, 5], l))]), [e('m', 'mewtwo', [15, 15, 15], 20)]); assert.equal(many.up.length, 0); assert.equal(many.gone.length, 0); assert.equal(many.unsure.length, 1);
});
test('storage list: parts add up, keep their holes, and survive saving', async () => {
  const P = (cps, gaps = []) => RO.asPart({ items: cps.map(cp => ({ id: 'mewtwo', cp, sh: 0, sy: cp % 2 })), gaps: gaps.map(at => ({ at })), total: 9 }), a = P([900, 800, 800, 700]), b = P([800, 800, 700, 600, 500]), m = RO.merge([a, b]); assert.deepEqual(m.items.map(o => o.cp), [900, 800, 800, 700, 600, 500]); assert.deepEqual(m.spans, [[900, 500]]); const h = RO.merge([P([900, 800, 400, 300], [2])]); assert.deepEqual(h.spans, [[900, 800], [400, 300]]); assert.ok(RO.covered(h, 850) && !RO.covered(h, 600) && !RO.covered(h, 800)); assert.equal(RO.asPart({ items: [5, 9, 3, 8, 1].map(cp => ({ id: 'mewtwo', cp })), gaps: [] }).sorted, false);
  const x = { id: 'togekiss', cp: 3759, sy: 1, lk: 1, sh: 2, mx: 1, bb: 1, bg: 2, hazy: 1, co: 'cAPRIL_2020_NOEVOLVE', iv: [15, 14, 15], lv: 49.5, lb: 'U97.8' }; assert.deepEqual(RO.unpack(RO.pack([x])), [{ i: 0, ...x }]); const { store } = await import('../js/store.js'); store.list = { at: '2027-01-01', total: 1, n: 1, sorted: true, spans: [[3759, 3759]], m: RO.pack([x]) }; const t = store.backup(); store.list = null; store.restore(t); assert.equal(store.list.m.length, 1); store.list = null; store.box = [];
  assert.equal(D.coName('cGOFEST_2021_NOEVOLVE'), 'GO Fest 2021'); assert.ok(!/[<"]/.test(D.coUrl('togekiss', 'c"><img', 0)));
  const f = RO.finds([{ id: 'mewtwo', cp: 2361 }, { id: 'kyogre', cp: 2009 }, { id: 'mewtwo', cp: 2009 }], 2); assert.deepEqual(f, [{ n: 2, s: '150,382&cp2361,cp2009' }, { n: 1, s: '150&cp2009' }]);
});
test('a costume is never a transfer, and one that can’t evolve gets no job as its evolution', () => {
  const mk = (u, iv, x = {}) => ({ u, id: 'togetic', iv, lv: 20, cp: C.cpAt(D.sp('togetic').baseStats, iv, 20), hp: 60, sh: 0, mv: [], ...x }), box = [mk('a', [15, 15, 15]), mk('b', [14, 15, 15]), mk('c', [3, 2, 1], { co: 'cAPRIL_2020_NOEVOLVE' }), mk('d', [3, 2, 1], { bg: 1 }), mk('e', [3, 2, 1])], r = B.evaluate(box).res; assert.notEqual(r.get('c').v, 'move'); assert.notEqual(r.get('d').v, 'move'); assert.ok(!r.get('c').lead?.path?.length); const k = (u, iv, x) => ({ ...mk(u, iv, x), id: 'simisear', cp: C.cpAt(D.sp('simisear').baseStats, iv, 20) }), q = B.evaluate([k('a', [0, 15, 15]), k('b', [0, 15, 14]), k('f', [15, 15, 14]), k('g', [15, 14, 14]), k('c', [9, 2, 1], { co: 'cHOLIDAY_2016' }), k('e', [9, 2, 1])]).res; assert.equal(q.get('e').v, 'move'); assert.equal(q.get('c').v, 'keep'); assert.match(q.get('c').why, /costume \(Holiday 2016\)/); assert.ok(r.get('c').us.every(u => u.id === 'togetic')); assert.ok(r.get('a').us.some(u => u.id === 'togekiss'));
});
test('List gesture: the finger runs between two columns, rests each time, and every row gets a clear look', () => {
  const s = GS.strokes('list', 1000, 440, 956), p = s[0].pts, move = (p[0][1] - p[p.length - 1][1]) / 440; assert.ok(s.length * 8.1 >= 1000); for (const d of s) assert.ok(d.pts.every(([x]) => Math.abs(x / 440 - .342) < .01)); assert.ok(move / .36 < 3.3, 'at most the rows that are fully visible'); for (let i = 1; i < s.length; i++) assert.ok(s[i].at - s[i - 1].at - s[i - 1].up > .25); assert.ok(GS.gestureFile({ w: 440, h: 956, only: 'list' }).includes('<string>List max</string>'));
});

/* ---------- the whole storage, to the end ---------- */
/* A made-up storage: some appraised, the rest only seen in the list. truth holds everyone's real IVs. */
async function madeUp(seed, n) {
  const R = await import('../js/roster.js'); let q = seed; const r = m => (q = q * 48271 % 2147483647) % m, pool = ['pidgey', 'gulpin', 'swalot', 'grimer_alolan', 'muk_alolan', 'muk', 'grimer', 'machop', 'machamp', 'marill', 'azumarill', 'mewtwo', 'entei', 'charmander', 'charizard', 'vulpix', 'vulpix_alolan', 'snorlax', 'medicham', 'gible', 'genesect', 'swablu', 'altaria', 'ralts', 'weedle', 'ekans'], truth = new Map(), box = [], items = [];
  for (let i = 0; i < n; i++) { const e = mon('m' + i, pool[r(pool.length)], [r(16), r(16), r(16)], 1 + r(70) / 2); e.sh = r(12) ? 0 : 1; if (!r(9)) { e.lk = 1; e.iv = e.iv.map(v => Math.max(12, v)); Object.assign(e, mon(e.u, e.id, e.iv, e.lv, 0)); } if (!r(8)) e.sy = 1; if (!r(20)) e.co = 'cX_2020'; if (e.cp < 10) continue; const o = { id: e.id, cp: e.cp, ...(e.sh ? { sh: 1 } : {}), ...(e.sy ? { sy: 1 } : {}), ...(e.lk ? { lk: 1 } : {}), ...(e.co ? { co: e.co } : {}) }; items.push(o); truth.set(o, e); if (r(3) === 0) box.push({ ...e, u: 'b' + i }); }
  items.sort((a, b) => b.cp - a.cp); const list = { items, total: items.length, n: items.length, sorted: true, spans: [[items[0].cp, items.at(-1).cp]] }; return { R, r, box, list, truth, c: R.compare(list, box) };
}
test('who still needs an appraisal: every “spare” holds against the real IVs, and the list gets done', async () => {
  const P = await import('../js/plan.js'); for (const seed of [11, 47]) {
    let { box, truth, c } = await madeUp(seed, 420), fresh = c.fresh, rounds = 0, p, ev; const E = () => { ev = B.evaluate(box, {}); p = P.planNow(fresh, box, ev); return P.queue(p); };
    for (let Q = E(); Q.length && rounds < 20; Q = E(), rounds++) { const now = new Set(Q.slice(0, 40)); for (const o of now) box.push({ ...truth.get(o) }); fresh = fresh.filter(o => !now.has(o)); } assert.ok(rounds < 12, 'it ends'); let spares = 0, jobs = 0;
    for (const [o, x] of p) { assert.ok(['stay', 'spare', 'trade'].includes(x.v)); const t = truth.get(o); if (x.v === 'stay') continue; spares++; assert.ok(!o.sy && !o.lk && !o.co && !o.sh, 'a collectible is never spare'); if (D.sp(o.id).tags?.includes('legendary')) assert.equal(x.v, 'trade'); assert.ok(box.some(e => e.id === o.id) || [...p].some(([y, z]) => z.v === 'stay' && y.id === o.id), 'never the last of its species'); assert.ok(P.because(o, x).length > 10);
      for (const j of x.jobs) { const r = C.ivRank(D.sp(j.j.sid).baseStats, t.iv, j.j.cp); if (!D.sp(j.j.sid).mega && t.lv > r.level) continue; jobs++; assert.ok(r.pct <= j.hi + 1e-3 && r.pct >= j.lo - 1e-3, `${o.id} ${o.cp} is inside its range`); assert.ok(r.pct <= j.best + P.WORTH + 1e-3 || j.best >= 98, `${o.id} ${o.cp} doesn’t beat what’s kept`); } } assert.ok(spares > 20 && jobs > 5, `${spares} spares, ${jobs} claims`); }
});
test('quick searches: each recording shows by itself which search it was, and flaws never turn into facts', async () => {
  const P = await import('../js/plan.js'); let yes = 0, no = 0; for (const [seed, how] of [[5, 'one'], [6, 'gap'], [7, 'lost'], [8, 'wrong']]) {
    const { list, truth, c, r, R } = await madeUp(seed, 900), res = k => list.items.filter(o => P.inSift(k, truth.get(o).iv)).map(({ id, cp }) => r(60) ? { id, cp } : r(2) ? { id, cp: null } : { id: 'pidgey', cp, hazy: 1 }), A = [0, 1, 2].map(res); let reads;
    if (how === 'one') { const x = { items: [], gaps: [] }; for (const k of [2, 1]) { x.gaps.push({ at: x.items.length }); x.items.push(...A[k]); } reads = [x]; } else if (how === 'gap') reads = [{ items: [...A[1].slice(0, 20), ...A[1].slice(35)], gaps: [{ at: 20 }] }]; else if (how === 'lost') reads = [{ items: A[1].filter((_, i) => i % 5), gaps: [] }]; else reads = [{ items: list.items.map(({ id, cp }) => ({ id, cp })), gaps: [] }];
    const f = P.sifted(reads, list.items, c.same); if (how === 'wrong') { assert.equal(f.f.size, 0, 'the whole list is no search'); continue; } for (const [o, s] of f.f) [...s].forEach((v, k) => { if (v === '0') return; v === '1' ? yes++ : no++; assert.equal(v === '1', P.inSift(k, truth.get(o).iv), `${how} ${o.id} ${o.cp} ${s}`); });
    if (how === 'one') { const o = [...f.f.keys()][0]; o.f = f.f.get(o); o.own = 1; const b = R.unpack(R.pack([o]))[0]; assert.equal(b.f, o.f); assert.equal(b.own, 1); } } assert.ok(yes > 40 && no > 300, `${yes} yes, ${no} no`);
  for (let i = 0; i < 4096; i++) assert.ok([0, 1, 2].filter(k => P.inSift(k, [i >> 8, i >> 4 & 15, i & 15])).length < 2, 'the searches never overlap');
});
test('transfer searches step around everyone who was only seen in the list', async () => {
  const { box, list, c } = await madeUp(21, 600), P = await import('../js/plan.js'), hits = (s, l) => { const [d, cp, hp] = s.split('&').map(x => new Set(x.split(','))); return l.filter(o => d.has(String(D.sp(o.id).dex)) && cp.has('cp' + o.cp) && (!hp || !o.hp || hp.has('hp' + o.hp))); }; const go = box.filter((_, i) => i % 4 === 0), was = B.storage.rest; B.storage.rest = () => c.fresh;
  try { const { batches, twins } = B.safeBatches(go, box); for (const b of batches) { assert.deepEqual(hits(b.s, c.fresh), []); assert.equal(hits(b.s, box).length, b.n); } assert.equal(batches.reduce((n, b) => n + b.n, 0) + twins.length, go.length); } finally { B.storage.rest = was; }
});
test('one Pokémon that got in twice is merged, two real twins are not', async () => {
  const R = await import('../js/roster.js'), St = await import('../js/store.js'), a = mon('a', 'ekans', [6, 1, 10], 5), box = [{ ...a, kg: 395, cd: '2026-12-25' }, { ...a, u: 'b', kg: 5, cd: '2026-12-25', mv: ['ACID', 'WRAP'] }, { ...mon('c', 'mewtwo', [15, 15, 14], 20), kg: 136.22, cd: '2026-07-26' }, { ...mon('d', 'mewtwo', [15, 15, 14], 20), kg: 114.01, cd: '2026-07-12' }]; assert.equal(St.unweigh(box), 2); assert.equal(box[0].kg, undefined); assert.equal(box[2].kg, 136.22);
  const L = items => ({ items, total: items.length + 1, sorted: true, spans: [[5000, 10]] }), E = { id: 'ekans', cp: a.cp }, M = { id: 'mewtwo', cp: box[2].cp }; let c = R.compare(L([E, { ...M }, { ...M }]), box); assert.deepEqual(c.twice.map(e => e.u), ['a'], 'the one with attacks stays'); const r = R.apply(c, box, () => 'n', '2027-01-01'); assert.deepEqual(r.box.map(e => e.u), ['b', 'c', 'd']); assert.deepEqual(r.cut.map(e => e.u), ['a']);
  c = R.compare(L([E, { ...E }, { ...M }]), box); assert.deepEqual(c.twice, [], 'caught on different days, so one is gone and only the trainer knows which'); assert.equal(c.same.length, 3);
});
test('a plain page is never joined to a Lucky entry with the same numbers', () => {
  const k = mon('k', 'kyurem', [15, 15, 14], 20), f = { id: 'kyurem', cp: k.cp, hp: k.hp, iv: k.iv, kg: 272.49, cd: '2026-01-10', cand: [{ id: 'kyurem', name: 1, exact: true }] }; assert.equal(B.matchScan(f, [{ ...k, lk: 1, sy: 1, ni: 1 }]).e, undefined); assert.equal(B.matchScan({ ...f, lk: 1 }, [{ ...k, lk: 1, sy: 1, ni: 1 }]).e.u, 'k'); assert.equal(B.matchScan({ ...f, lk: 1 }, [{ ...k }]).e.u, 'k', 'an entry that doesn’t know it’s Lucky yet');
});
test('spare Legendaries are traded, not transferred, and costumes and backgrounds always stay', () => {
  const box = [mon('a', 'mewtwo', [15, 15, 15], 50), mon('b', 'mewtwo', [10, 11, 12], 20), { ...mon('c', 'mewtwo', [10, 10, 12], 20), bg: 1 }, { ...mon('p', 'pidgey', [1, 2, 3], 10), co: 'cX_2020' }, mon('q', 'pidgey', [15, 15, 15], 20), mon('s', 'mewtwo', [3, 4, 5], 20, 1), mon('t', 'mewtwo', [15, 14, 15], 40, 1), ...Array.from({ length: 7 }, (_, i) => mon('x' + i, 'mewtwo', [15, 15, 13], 45))];
  const { res } = B.evaluate(box, { protect: false, shiny: true }); assert.equal(res.get('b').v, 'look'); assert.equal(res.get('b').swap, true); assert.match(res.get('b').why, /trade/); assert.equal(res.get('c').v, 'keep'); assert.equal(res.get('p').v, 'keep'); assert.notEqual(res.get('s').v, 'move'); assert.ok(!res.get('s').swap, 'a Shadow can’t be traded'); assert.ok([...res.values()].every(r => r.v !== 'move'));
});
test('asking Dex about a picture: one call, only the picture and the choices, and no guessing', async () => {
  const Q = await import('../js/ask.js'), was = globalThis.fetch, calls = []; globalThis.fetch = async (u, o) => { calls.push([u, JSON.parse(o.body), o.headers]); return new Response(JSON.stringify(/google/.test(u) ? { candidates: [{ content: { parts: [{ text: '{"pick": 9, "name": "Galarian <b>Ponyta", "sure": "yes", "why": "blue mane"}' }] } }] } : { content: [{ type: 'text', text: 'Sure: {"pick": 2, "cp": null, "sure": true, "why": "tan drive"}' }], usage: { input_tokens: 900, output_tokens: 40 } }), { status: 200 }); };
  try {
    let usd = 0; const q = { image: 'data:image/jpeg;base64,AAAA', facts: 'CP 1906', options: ['Genesect', 'Genesect (Shock)'] }, a = await Q.lookAt({ ...q, ai: { by: 'claude', key: 'k', model: Q.EVERYDAY }, on: { spend: c => { usd += c; } } }); assert.deepEqual(a, { pick: 2, name: '', cp: null, sure: true, why: 'tan drive' }); assert.ok(usd > 0); assert.match(calls[0][0], /^https:\/\/api\.anthropic\.com\//); assert.equal(calls[0][1].messages[0].content[0].source.data, 'AAAA'); assert.match(calls[0][1].messages[0].content[1].text, /2\. Genesect \(Shock\)/);
    const g = await Q.lookAt({ ...q, ai: { by: 'google', gkey: 'g' } }); assert.equal(g.pick, 0); assert.equal(g.sure, false); assert.ok(!/[<>]/.test(g.name)); assert.match(calls[1][0], /^https:\/\/generativelanguage\.googleapis\.com\//); assert.equal(calls[1][1].contents[0].parts[0].inlineData.mimeType, 'image/jpeg'); assert.ok(!calls[1][0].includes('key=')); await assert.rejects(Q.lookAt({ ...q, ai: { by: 'claude', key: '' } }), /key/); assert.equal(calls.length, 2);
  } finally { globalThis.fetch = was; }
});
test('the search header: its text and count name the search, prove it was seen in full, and never beat the known IVs', async () => {
  const LI = await import('../js/list.js'), P = await import('../js/plan.js'); assert.deepEqual(LI.asHeader('0-1attack&3-4defense&3-4hp ', 'Q (627)'), { n: 627, find: '0-1attack&3-4defense&3-4hp' }); assert.deepEqual(LI.asHeader('Q Search', '4243/4350'), { n: null, find: 'QSearch' }); assert.equal(LI.asHeader('3*|', '(1312)').n, 1312); assert.equal(LI.asHeader('3*|', '(1312)').find, '3*');
  const { list, truth, c } = await madeUp(33, 900), res = k => list.items.filter(o => P.inSift(k, truth.get(o).iv)).map(({ id, cp }) => ({ id, cp })), A = res(1), go = (r, force) => P.sifted([].concat(r), list.items, c.same, force), ok = f => { for (const [o, s] of f) [...s].forEach((v, k) => { if (v !== '0') assert.equal(v === '1', P.inSift(k, truth.get(o).iv)); }); };
  const bare = go({ items: A, gaps: [] }), full = go({ items: A, gaps: [], head: { find: '3*', n: A.length } }), cnt = f => [...f.values()].filter(s => s[1] === '2').length; ok(bare.f); ok(full.f); assert.ok(cnt(full.f) >= cnt(bare.f)); assert.equal(full.q[1].end, true); const top = list.items.find(o => o.cp > A[0].cp); if (top && full.f.has(top)) assert.equal(full.f.get(top)[1], '2');
  const half = go({ items: A.slice(0, 40), gaps: [], head: { find: '3*', n: A.length } }); ok(half.f); assert.equal(half.q[1].end, false); assert.equal(half.q[1].of, A.length); assert.equal(half.q[1].lo, A[39].cp); for (const [o, s] of half.f) if (s[1] === '2' && !'1'.includes(s[0]) && s[2] !== '1') assert.ok(o.cp > A[39].cp, 'nothing is claimed about the part that wasn’t scrolled');
  const was = P.siftMore(null, half.q); assert.equal(P.siftNow(list.items, c.same, was)[1].done, false); const rest = go({ items: A.slice(36), gaps: [], head: { find: '3*', n: A.length } }); for (const r of [half, rest]) for (const [o, s] of r.f) o.f = [...s].map((v, k) => v === '0' ? o.f?.[k] || '0' : v).join(''); assert.equal(P.siftNow(list.items, c.same, P.siftMore(was, rest.q))[1].done, true); assert.equal(P.siftNow(list.items, c.same, null)[2].done, false, 'one search never ticks off another');
  const lie = go({ items: A, gaps: [], head: { find: '4*', n: A.length } }); ok(lie.f); assert.equal(lie.q[0], null, 'the text was misread, the IVs say 3*'); assert.equal(go({ items: A, gaps: [] }, 2).q[2], null, 'nor does a wrong answer count');
});
test('the next ones to appraise come as a search that brings up nobody else', async () => {
  const { list, c, R } = await madeUp(77, 900), want = c.fresh.filter((_, i) => i % 3 === 0); let left = want.slice(), runs = 0; while (left.length && runs++ < 40) { const f = R.pickBatch(left, list.items, 60), [d, cp] = f.s.split('&').map(x => new Set(x.split(','))), hit = list.items.filter(o => d.has(String(D.sp(o.id).dex)) && cp.has('cp' + o.cp)); assert.equal(hit.length, f.n); assert.ok(f.n <= 60 && f.l.length > 0); assert.equal(hit.filter(o => left.includes(o)).length, f.l.length); if (left.length > 200) assert.ok(f.extra < 6, `${f.extra} extra`); const s = new Set(f.l); left = left.filter(o => !s.has(o)); } assert.equal(left.length, 0);
});
/* The game's search, written out on its own: “,” is or and comes first, “&” is and, “!” turns one term around. null: can't be known. */
const game = (s, o, tags = o.tg || []) => s.split('&').every(g => g.split(',').some(t => { const neg = t[0] === '!'; if (neg) t = t.slice(1); const q = o.iv ? { attack: o.iv[0], defense: o.iv[1], hp: o.iv[2] } : null, b = v => v === 0 ? 0 : v <= 5 ? 1 : v <= 10 ? 2 : v <= 14 ? 3 : 4, m = /^(\d)(?:-(\d))?(attack|defense|hp)$/.exec(t); let r = null; if (/^\d+$/.test(t)) r = D.sp(o.id).dex === +t; else if (/^cp\d+$/.test(t)) r = t === 'cp' + o.cp; else if (/^hp\d+$/.test(t)) r = o.hp ? t === 'hp' + o.hp : null; else if (m) r = q ? b(q[m[3]]) >= +m[1] && b(q[m[3]]) <= +(m[2] ?? m[1]) : null; else if (t === '#') r = tags.length > 0; else if (t[0] === '#') r = tags.some(x => x.toLowerCase() === t.slice(1).toLowerCase()); else if (t === 'shiny') r = !!o.sy; else if (t === 'lucky') r = !!o.lk; else if (t === 'costume') r = !!o.co; else if (t === 'background') r = !!o.bg; else if (t === '@special') r = o.mv ? o.mv.some(x => x && (/^(FRUSTRATION|RETURN)$/.test(x) || D.isElite(o.id, x))) : null; return r === null ? true : neg ? !r : r; }));
test('one search for everyone who goes: nobody who stays is in it, whole or in parts, and its end shows that it’s complete', async () => {
  const S = await import('../js/storage.js'), P = await import('../js/plan.js'), set = { tags: [{ n: 'Sort later', keep: 0 }, { n: 'Gym', keep: 1 }, { n: 'Shadow', keep: 0 }] }; for (const seed of [13, 57, 91]) for (const parts of [1, 4]) {
    const { box, list, R } = await madeUp(seed, 900); list.items.forEach((o, i) => { if (i % 40 === 7) o.hazy = 1; }); box.forEach((e, i) => { if (i % 9 === 1) e.tg = ['Sort later']; if (i % 9 === 2) e.tg = ['Shadow']; if (i % 50 === 3) e.sh = 1; }); const c = R.compare(list, box), ev = B.evaluate(box, set), p = P.planNow(c.fresh, box, ev), l = box.filter(e => ev.res.get(e.u).v === 'move'), sp1 = S.spares(p).spare.map(x => x[0]); assert.ok(l.length > 10 && sp1.length > 10, `${l.length} and ${sp1.length}`); l.slice(0, 6).forEach((e, i) => { if (i % 2) e.nw = 1; });
    const r = S.goSearch(l, sp1, box, c, set, parts), go = new Set([...l, ...sp1]), stay = [...box.filter(e => !go.has(e)), ...c.fresh.filter(o => !go.has(o)), ...c.odd.filter(o => o.cp)], done = new Set(), anyone = (s, o) => o.hazy || !o.id ? s.split('&').pop().split(',').filter(t => t !== S.END).some(d => game(s, { ...o, iv: null, id: [...D.DB.byDex.get(+d)][0].speciesId || [...D.DB.byDex.get(+d)][0] })) : game(s, o);
    assert.equal(r.all.filter(b => !b.own).length, parts); assert.ok(r.all.some(b => b.own)); for (const b of r.all) { assert.ok(b.s.endsWith(',' + S.END)); assert.deepEqual(stay.filter(o => anyone(b.s, o)), [], 'nobody who stays'); const found = [...go].filter(o => game(b.s, o)); assert.ok(found.length <= b.n); assert.deepEqual(new Set(found), new Set([...b.us, ...b.items].filter(x => !x.tg?.length || x.tg[0] === 'Sort later' || b.own)), 'and everyone it promises'); for (const x of [...b.us, ...b.items]) { assert.ok(!done.has(x), 'each one once'); done.add(x); } const last = b.s.lastIndexOf('&'); for (const k of [last + 2, last + 5, last + 9, b.s.length - 6].filter(k => k > last + 1)) assert.deepEqual(stay.filter(o => o.id && !o.hazy && game(b.s.slice(0, k).replace(/,$/, ''), o)), [], 'cut off inside the last part, it still finds nobody who stays'); }
    assert.ok(r.tagged.every(e => e.tg[0] === 'Shadow')); assert.equal(done.size + r.twins.length + r.tagged.length, l.length + sp1.length, 'everyone is in a search or named as left out');
  }
});
test('the check before a transfer: every Pokémon the recording shows is compared, and anything odd is named', async () => {
  const S = await import('../js/storage.js'), a = { ...mon('a', 'pidgey', [3, 9, 9], 12), cp: 200 }, b = { i: 1, id: 'ekans', cp: 90 }, c = { i: 2, id: 'ekans', cp: 91 }, B1 = { n: 3, us: [a], items: [b, c] }, see = (items, total) => S.checkFound({ items, head: { n: total } }, B1), id = ({ id, cp }) => ({ id, cp });
  let r = see([id(a), id(b), id(c)], 3); assert.equal(r.ok.length, 3); assert.equal(r.whole, true); assert.deepEqual([r.bad, r.lost], [[], []]);
  r = see([id(a), { ...id(b), lb: 'U99.5' }, { ...id(c), sy: 1 }], 3); assert.deepEqual(r.bad.map(x => x[1]), ['has a league mark in its name', 'is shiny']); assert.equal(r.bad[0][2], b); assert.equal(r.whole, false);
  r = see([id(a), id(a), { id: 'mewtwo', cp: 4000 }], 900); assert.equal(r.ok.length, 1); assert.equal(r.lost.length, 2, 'the same one twice means there is a second one nobody knows'); assert.equal(r.total, 900);
  r = see([{ id: null, cp: 91 }, { id: 'pidgey', cp: 200, hazy: 1, lb: '?98' }], 3); assert.equal(r.ok[0], c, 'a covered name is settled by the only one with that CP'); assert.equal(r.lost.length, 1, 'but never when it shows a mark');
});
test('a league mark that isn’t clear still counts, in the list and in the box', async () => {
  const R = await import('../js/roster.js'), P = await import('../js/plan.js'), S = await import('../js/storage.js'), St = await import('../js/store.js'), o = (id, cp, rank) => ({ id, cp, ...(rank ? { nm: { iv: null, pct: null, rank } } : {}) });
  const part = R.asPart({ items: [o('crobat', 774, { l: 'U', n: 99.5 }), o('ditto', 54, { l: null, n: 96.6 }), o('ditto', 53)], gaps: [], total: 3 }); assert.equal(part.items[0].lb, 'U99.5'); assert.equal(part.items[1].lb, '?96.6'); assert.equal(part.items[2].lb, undefined); assert.deepEqual(R.unpack(R.pack([{ ...part.items[1], tag: 1 }])).map(x => [x.lb, x.tag]), [['?96.6', 1]]);
  const keep = [mon('k', 'crobat', [0, 15, 15], 30), mon('k2', 'ditto', [15, 15, 15], 30)], p = P.planNow(part.items, keep, B.evaluate(keep)); assert.notEqual(p.get(part.items[0]).v, 'spare'); assert.notEqual(p.get(part.items[1]).v, 'spare');
  const e = mon('e', 'ditto', [1, 2, 3], 10); assert.equal(R.learnMark(e, { id: 'ditto', lb: '?12.3' }), 1); assert.equal(e.lq, 1); assert.equal(R.learnMark(e, { id: 'ditto', lb: '?12.3' }), 0); const g = { ...mon('g', 'cyndaquil', [1, 11, 12], 16) }; R.learnMark(g, { id: 'cyndaquil', lb: 'G94.5' }); assert.equal(g.lb[0], 'G'); assert.equal(g.lq, undefined);
  const was = St.store.list; try { St.store.list = { m: [], at: '2027-01-01' }; assert.equal(S.stale(), true); assert.deepEqual(S.spares(new Map([[o('ditto', 53), { v: 'spare' }]])), { spare: [], trade: [] }, 'an older reading may have lost marks'); St.store.list.r = S.LIST; assert.equal(S.stale(), false); } finally { St.store.list = was; }
});
test('after the list was read: new catches, power-ups and covered names don’t turn into strangers or go missing', async () => {
  const R = await import('../js/roster.js'), a = mon('a', 'pidgey', [3, 9, 9], 12), up = mon('b', 'machop', [1, 15, 14], 20), old = mon('b', 'machop', [1, 15, 14], 12), fresh = mon('c', 'gulpin', [4, 15, 15], 18), dim = { ...mon('d', 'grimer', [5, 5, 5], 17), kg: 30.12 };
  const L = { items: [{ id: 'pidgey', cp: a.cp }, { id: 'machop', cp: old.cp }, { id: 'muk', cp: dim.cp, hazy: 1 }], total: 3, sorted: true, spans: [[5000, 10]] };
  let c = R.compare(L, [a, up, fresh, dim]); assert.ok(c.gone.length || c.up.length || c.unsure.length, 'without the notes it looks as if something changed');
  c = R.compare(L, [a, { ...up, was: ['machop', old.cp] }, { ...fresh, nw: 1 }, dim]); assert.equal(c.same.length, 3); assert.deepEqual(c.later.map(e => e.u), ['c']); for (const k of ['fresh', 'gone', 'unsure', 'odd', 'up', 'twice']) assert.equal(c[k].length, 0, k);
  c = R.compare({ ...L, items: [{ id: 'pidgey', cp: a.cp }, { id: 'machop', cp: up.cp }, { id: 'gulpin', cp: fresh.cp }, L.items[2]] }, [a, { ...up, was: ['machop', old.cp] }, { ...fresh, nw: 1 }, dim]); assert.equal(c.same.length, 4, 'a newer list shows them as they are now');
});
test('the gesture file numbers each phrase the same way every time, and no two alike', async () => {
  const GS = await import('../js/gesture.js'), ids = f => [...f.matchAll(/<key>(Custom\.[\d.]+)<\/key>/g)].map(m => m[1]), a = ids(GS.gestureFile({ w: 440, h: 956, now: 1.79e9 })), b = ids(GS.gestureFile({ w: 440, h: 956, now: 1.8e9, pace: 1 })), only = ids(GS.gestureFile({ w: 440, h: 956, only: 'list' })); assert.equal(new Set(a).size, GS.COMMANDS.length); assert.deepEqual(a, b); assert.ok(only.length === 3 && only.every(x => a.includes(x)));
});

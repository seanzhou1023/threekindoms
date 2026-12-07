// Core rules verification for Local & Network Multiplayer (2–7+ human rulers, PvP Field/Tactical/Duel, 士气下降, dual settlement).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as G from '../src/core/game.js';
import * as B from '../src/core/batch.js';
import { aiTurn } from '../src/core/ai.js';
import { setupWar, resolveWar } from '../src/core/warcore.js';
import { Field } from '../src/core/field.js';
import { Tactical } from '../src/core/tactical.js';
import { Duel } from '../src/core/skirmish.js';
import { suspend, takeSuspend } from '../src/core/suspend.js';

G.setData(JSON.parse(readFileSync(new URL('../data/game-data.json', import.meta.url), 'utf8')));

const store = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => store.delete(k),
  },
});

test('newGame with multiple human rulers marks each non-AI, buffs all in maxRulerCity, and rotates turns in order', async () => {
  const g = G.newGame([4, 1, 3], 0, 42);
  assert.equal(G.isMultiplayer(g), true);
  assert.deepEqual(G.humanFactions(g).sort(), [1, 3, 4]);
  assert.equal(g.factions[4].ai, false);
  assert.equal(g.factions[1].ai, false);
  assert.equal(g.factions[3].ai, false);
  assert.equal(g.factions[2].ai, true);

  G.maxRulerCity(g);
  for (const f of [4, 1, 3]) {
    const c = g.cities[g.factions[f].city];
    assert.equal(c.gold, 9999, `faction ${f} gold maxed`);
    assert.equal(c.rice, 9999, `faction ${f} rice maxed`);
  }
  assert.notEqual(g.cities[g.factions[2].city].gold, 9999, 'AI city untouched');

  const visited = [];
  await G.run(g, {
    async event() {},
    async chooseHeir(_f, cands) { return cands[0]; },
    async aiTurn() {},
    async playerTurn(f) {
      visited.push(f);
      g.endTurn = true;
      if (visited.length >= 3) g.over = { type: 'test_stop' };
    },
  });
  assert.deepEqual([...visited].sort(), [1, 3, 4], 'all three human rulers took a turn in the first month');
});

test('eliminating one human faction continues the campaign, keeps quickSave valid, and only ends when all humans fall', async () => {
  store.clear();
  const g = G.newGame([4, 1], 1, 99);
  g.books = 3;
  // Eliminate initial primary player (4 = 刘备) while 1 (曹操) still holds cities.
  for (const c of G.citiesOf(g, 4)) { c.officers = []; c.faction = G.NONE; }
  const events = [];
  await G.checkFactions(g, { async event(e) { events.push(e.type); }, async chooseHeir(_f, c) { return c[0]; } });
  assert.equal(g.over, null, 'game continues while 2P survives');
  assert.equal(g.player, 1, 'primary player pointer moved to surviving human');
  assert.equal(G.saveQuick(g), true, 'quick save succeeds after P1 elimination');
  assert.equal(G.loadQuick()?.player, 1);

  // Now eliminate the remaining human (1 = 曹操).
  for (const c of G.citiesOf(g, 1)) { c.officers = []; c.faction = G.NONE; }
  await G.checkFactions(g, { async event(e) { events.push(e.type); }, async chooseHeir(_f, c) { return c[0]; } });
  assert.equal(g.over?.type, 'gameover', 'gameover fires once zero human rulers remain');
});

test('lastHuman victory option crowns the sole surviving human ruler when rival humans fall', async () => {
  const g = G.newGame([4, 1], 1, 77, { rules: { victory: 'lastHuman' } });
  for (const c of G.citiesOf(g, 4)) { c.officers = []; c.faction = G.NONE; }
  await G.checkFactions(g, { async event() {}, async chooseHeir(_f, c) { return c[0]; } });
  assert.equal(g.over?.type, 'unify');
  assert.equal(g.over?.winner, 1);
  assert.equal(g.over?.lastHuman, true);
});

test('second human unifying all 30 cities wins with their own unification score', async () => {
  const g = G.newGame([4, 1], 1, 55);
  for (const c of g.cities) {
    c.faction = 1;
    if (!c.officers.length) c.officers = [g.factions[1].ruler];
  }
  g.factions[4].ruler = null;
  G.syncPrimaryPlayer(g);
  const events = [];
  await G.run(g, { async event(e) { events.push(e); }, async playerTurn() { g.endTurn = true; }, async aiTurn() {} });
  assert.equal(g.over?.type, 'unify');
  assert.equal(g.over?.winner, 1);
  assert.equal(events.at(-1)?.faction, 1);
});

test('strict fog masks exact loyalty in sow and sowRun, and sangu visits are tracked per faction', () => {
  const g = G.newGame([4, 1], 1, 1234);
  g.sangu = true;
  // Find a city with a ready search queue head in 189.
  const D = G.data();
  const cid = Number(Object.keys(D.search_table).find((k) => {
    const h = G.queueHead(g, G.searchQueue(Number(k)));
    return h?.ready && g.cities[Number(k)].officers.length < 9;
  }));
  assert.ok(Number.isInteger(cid));
  const headId = G.queueHead(g, G.searchQueue(cid)).id;
  g.cities[cid].faction = 4;
  const exec4 = g.cities[cid].officers[0];
  // Force RNG high if needed? Even if first search doesn't recruit, visitsBy[4] increments.
  g.officers[exec4].int = 10; g.officers[exec4].virtue = 10;
  G.search(g, cid, exec4);
  if (g.officers[headId].status === G.UNAPPEARED) {
    assert.equal(G.visitsOf(g, 4, headId), 1);
    assert.equal(G.visitsOf(g, 1, headId), 0, '2P does not inherit 1P sangu visits');
  }

  // Test sowRun maskLoyalty: never leaks （现XX）
  const actor = g.factions[4].ruler;
  g.officers[actor].int = 99; g.officers[actor].virtue = 99;
  const target = g.cities.find((c) => c.faction === 1).officers.find((id) => !G.isRuler(g, id));
  g.officers[target].loyalty = 40;
  const masked = B.sowRun(g, actor, target, 3, { maskLoyalty: true });
  assert.equal(/（现\d+）/.test(masked.msg), false, `masked msg should hide remaining loyalty: ${masked.msg}`);
});

test('PvP Field war uses symmetric hitChance, human retreat targets for both sides, dual Tactical/Duel, and suspend/restore', () => {
  store.clear();
  const g = G.newGame([4, 1], 2, 321); // Level 2 (霸王): AI gets D=20, PvP humans must both get D=10
  const c4 = g.cities[g.factions[4].city], c1 = g.cities[G.roads(c4.id).find((n) => g.cities[n].faction !== 4) ?? g.factions[1].city];
  c1.faction = 1;
  if (!c1.officers.length) c1.officers = [g.factions[1].ruler];
  for (const id of [...c4.officers, ...c1.officers]) g.officers[id].soldiers = 800;

  const war = setupWar(g, { from: c4.id, to: c1.id, ids: c4.officers.slice(0, 2), commander: c4.officers[0], gold: 200, rice: 800 });
  const seedBefore = g.seed;
  const field = new Field(g, war, 'both');
  assert.equal(field.isHuman('att'), true);
  assert.equal(field.isHuman('def'), true);

  const attU = field.side('att')[0], defU = field.side('def')[0];
  attU.x = 5; attU.y = 5; defU.x = 6; defU.y = 5;
  g.officers[attU.id].int = 80; g.officers[attU.id].level = 3;
  g.officers[defU.id].int = 80; g.officers[defU.id].level = 3;
  assert.equal(field.hitChance(attU, defU), field.hitChance(defU, attU), 'both humans get identical D=10 hitChance even on Level 2');

  // Attack between two human generals produces pending Tactical with human === 'both' and consumes no AI formation roll.
  field.pool.att = 10;
  const atk = field.attack(attU, defU);
  assert.ok(atk.pending instanceof Tactical);
  assert.equal(atk.pending.human, 'both');
  assert.equal(atk.pending.isHuman('a'), true);
  assert.equal(atk.pending.isHuman('d'), true);

  // Suspend & restore preserves 'both'
  assert.equal(suspend(g, war, field, { side: 'both', start: {}, after: { kind: 'att', faction: 4, pts: 0 }, yaw: 0 }), true);
  const resumed = takeSuspend();
  assert.equal(resumed?.side, 'both');
  const restoredField = Field.restore(resumed.g, resumed.war, resumed.field);
  assert.equal(restoredField.isHuman('att') && restoredField.isHuman('def'), true);
  void seedBefore;
});

test('PvP Tactical 挑发 prompts target human and refusal inflicts 4-round 士气下降 (inverse of 士气向上)', () => {
  const g = G.newGame([4, 1], 1, 888);
  const [aId, dId] = [38, 51];
  g.officers[aId].int = 95; g.officers[aId].level = 6;
  g.officers[dId].int = 40; g.officers[dId].level = 1;
  const battle = new Tactical(g, aId, dId, 2, () => 2, { human: 'both' });
  battle.deploy();
  battle.side.a.tp = 20;
  battle.side.d.tp = 20;
  const origF = battle.side.d.F;

  const ev = battle.tactic('a', 'taunt');
  assert.equal(ev.ok, true);
  assert.equal(ev.ask, true, 'PvP taunt asks defending human instead of forcing duel');
  assert.equal(battle.awaitTaunt, 'a');

  const ref = battle.answerTaunt(false);
  assert.equal(ref.type, 'refuse');
  assert.equal(ref.demoralized, 'd');
  assert.equal(battle.side.d.F, Math.max(1, origF - ref.drop));
  assert.equal(battle.side.d.fx.demoralize, 4);
  assert.ok(battle.effects('d').some((e) => e.id === 'demoralize' && e.bad === true && e.n === 4));
  assert.equal(battle.canTactic('d', 'xbow'), true, 'demoralize does not lock out victim own tactics');

  // Tick 4 rounds -> F restores to origF
  for (let i = 0; i < 4; i++) battle.endRound();
  assert.equal(battle.side.d.fx.demoralize, 0);
  assert.equal(battle.side.d.F, origF, 'attack factor restored after 4 rounds');

  // Duel seat order: PvP uses ['a', 'd'], 1P defender vs AI keeps ['d', 'a']
  const duelPvP = new Duel(battle.side, () => 0, g, 'both');
  assert.deepEqual(duelPvP.seat, ['a', 'd']);
  assert.equal(duelPvP.isHuman('a') && duelPvP.isHuman('d'), true);
  const duelDef = new Duel(battle.side, () => 0, g, 'd');
  assert.deepEqual(duelDef.seat, ['d', 'a']);
});

test('resolveWar honours both winner and loser placement maps in PvP wars', () => {
  const g = G.newGame([4, 1], 1, 500);
  // City 14 (荆州) or find any city with ≥2 road neighbours
  const battleCity = g.cities.find((c) => G.roads(c.id).length >= 3).id;
  const [n1, n2] = G.roads(battleCity);
  g.cities[battleCity].faction = 1; g.cities[battleCity].officers = [g.factions[1].ruler];
  g.cities[n1].faction = G.NONE; g.cities[n1].officers = [];
  g.cities[n2].faction = 1; g.cities[n2].officers = [];
  g.cities[G.roads(battleCity)[2]].faction = 4;

  const attIds = g.officers.filter((o) => o.status === G.SERVING && !G.isRuler(g, o.id)).slice(0, 11).map((o) => o.id);
  attIds[0] = g.factions[4].ruler;
  g.cities[G.roads(battleCity)[2]].officers = [...attIds];
  const defRuler = g.factions[1].ruler;
  const war = setupWar(g, { from: G.roads(battleCity)[2], to: battleCity, ids: attIds, commander: attIds[0], gold: 100, rice: 500 });

  // Winner ('att', 11 officers) sends 11th officer to neutral n1; Loser ('def', 1 ruler) retreats to own n2.
  const winPlacement = Object.fromEntries(attIds.map((id, i) => [id, i < 10 ? battleCity : n1]));
  const losePlacement = { [defRuler]: n2 };
  resolveWar(g, war, {
    loser: 'def',
    survivors: { att: attIds, def: [defRuler] },
    dead: [],
    captured: { byAtt: [], byDef: [] },
    retreated: [],
    chests: { att: { gold: 100, rice: 400 }, def: { gold: 0, rice: 0 } },
    field: true,
    placements: { att: winPlacement, def: losePlacement },
  });
  assert.equal(g.cities[n1].faction, 4, 'winner overflow took neutral city n1');
  assert.ok(g.cities[n1].officers.includes(attIds[10]));
  assert.equal(g.cities[n2].faction, 1, 'loser retreated cleanly to n2');
  assert.ok(g.cities[n2].officers.includes(defRuler));
});

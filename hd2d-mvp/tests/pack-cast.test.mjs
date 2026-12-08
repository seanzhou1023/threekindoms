// The painted cast beyond the original 237 (assets/ai/cast.json, core/pack.js `art`) and the pack that ships it, 群英荟萃
// (mods/qunying): 100 figures of the era, each with a portrait and four expression busts of their own under art ids from 1000.
// Node only, no browser: the merge, the art coverage and whole AI campaigns on the pack.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as P from '../src/core/pack.js';
import * as G from '../src/core/game.js';
import * as A from '../src/core/ai.js';
import * as W from '../src/core/warcore.js';
import * as F from '../src/core/field.js';

const MVP = fileURLToPath(new URL('..', import.meta.url));
const json = (f) => JSON.parse(fs.readFileSync(MVP + f));
const BASE = P.withBaseMap(json('data/game-data.json'), json('data/base-map.json'));
const CAST = json('assets/ai/cast.json');
const read = (dir) => { const rd = (f) => (fs.existsSync(MVP + dir + f) ? json(dir + f) : undefined); return { meta: rd('pack.json'), officers: rd('officers.json') }; };
const QY = read('mods/qunying/');
const merge = (pack, cast = CAST) => P.mergePack(BASE, pack, { cast });
const castIds = Object.values(CAST).filter(Number.isInteger);
const N = BASE.officers.length;

test('the cast: one art id from 1000 per name, no name of the original 237', () => {
  assert.equal(castIds.length, 100);
  assert.equal(new Set(castIds).size, castIds.length, 'an art id twice');
  assert.ok(castIds.every((v) => v >= P.FIRST_CAST_ART && v < 10000), 'art ids from 1000, four digits at most (src/artset.js ID)');
  const names = new Set(BASE.officers.map((o) => o.name));
  for (const n of Object.keys(CAST)) if (Number.isInteger(CAST[n])) assert.ok(!names.has(n), `${n} is an original officer`);
});

test('every cast member has a painted portrait and four moods, and the indexes list them', () => {
  const A_ = `${MVP}assets/ai`, missing = [];
  const portraits = new Set(json('assets/ai/portraits/index.json')), faces = new Set(json('assets/ai/faces/index.json'));
  for (const id of castIds) {
    for (const f of [`portraits/${id}.webp`, ...['calm', 'angry', 'joy', 'grief'].map((m) => `faces/${id}-${m}.webp`)]) if (!fs.existsSync(`${A_}/${f}`)) missing.push(f);
    assert.ok(portraits.has(id), `portraits/index.json lacks ${id}`);
    for (const m of ['calm', 'angry', 'joy', 'grief']) assert.ok(faces.has(`${id}-${m}`), `faces/index.json lacks ${id}-${m}`);
  }
  assert.deepEqual(missing, []);
});

test('群英荟萃 merges cleanly: 100 new officers, each in his own pictures', () => {
  const { data: D, errors } = merge(QY);
  assert.deepEqual(errors, []);
  assert.equal(D.officers.length, N + 100);
  const add = D.officers.slice(N);
  for (const o of add) {
    assert.equal(o.art, CAST[o.name], `${o.name} wears his own portrait`);
    assert.equal('portrait' in o, false, `${o.name} borrows nobody's pixel portrait`);
    assert.ok(o.death >= o.year && o.year <= 210, `${o.name}: year ${o.year}, death ${o.death}`);
    assert.equal(o.exp, { 1: 0, 2: 1000, 3: 2000, 4: 3500 }[o.level], `${o.name}: experience matches the level`);
  }
  const women = add.filter((o) => o.look);
  assert.equal(women.length, 25, 'the 25 women ride in a woman-general look');
  for (const o of women) assert.equal(P.weaponClassOf(o.weapon), P.HEROINE_LOOKS[o.look], `${o.name}: her weapon is her look's class`);
  assert.equal(QY.meta.featured, true, 'the title shows its 数据包 button (app.js packMenu)');
  G.setData(structuredClone(D));
  const diao = add.find((o) => o.name === '貂蝉').id;
  assert.equal(G.artOf(diao), CAST['貂蝉']);
  assert.equal(G.lookOf(diao), 'f-sword');
  G.setData(structuredClone(BASE));
});

test('art: a cast name or id; without like, the five numbers are needed and the rest is a recruit\'s', () => {
  const pack = (o) => ({ meta: QY.meta, officers: { add: [o] } });
  const one = (o, cast) => merge(pack(o), cast);
  const ok = one({ name: '甲', art: '貂蝉', city: '洛阳', hp: 50, war: 40, int: 70, loyalty: 80, virtue: 60 });
  assert.deepEqual(ok.errors, []);
  assert.deepEqual(['exp', 'soldiers', 'weapon', 'armor', 'level', 'army', 'death'].map((k) => ok.data.officers[N][k]), [0, 0, 0, 0, 1, '平', 229]);
  assert.equal(ok.data.officers[N].art, CAST['貂蝉']);
  assert.deepEqual(one({ name: '甲', art: CAST['貂蝉'], city: '洛阳', hp: 50, war: 40, int: 70, loyalty: 80, virtue: 60 }).errors, [], 'an art id works too');
  // With like as well: his numbers, the cast's pictures.
  const both = one({ name: '甲', art: '孙坚', like: '孙策', city: '洛阳' });
  assert.deepEqual(both.errors, []);
  assert.equal(both.data.officers[N].art, CAST['孙坚']);
  assert.equal(both.data.officers[N].war, BASE.officers.find((o) => o.name === '孙策').war);
  const has = (r, s) => assert.ok(r.errors.some((e) => e.includes(s)), `${s} | ${r.errors.join(' | ')}`);
  has(one({ name: '甲', art: '无名氏', city: '洛阳', like: '孙策' }), '不在扩展立绘名录');
  has(one({ name: '甲', art: 5, city: '洛阳', like: '孙策' }), '不在扩展立绘名录'); // an original id is what like is for
  has(one({ name: '甲', art: '貂蝉', city: '洛阳', hp: 50, int: 70, loyalty: 80, virtue: 60 }), '没有 like 时 war 必填');
  has(one({ name: '甲', city: '洛阳' }), 'like 必填');
  has(one({ name: '甲', art: '貂蝉', like: '孙策', city: '洛阳' }, {}), '不在扩展立绘名录'); // no cast loaded (a page without cast.json)
  has(merge({ meta: { ...QY.meta, featured: 'yes' } }), 'featured 应为 true 或 false');
});

// A whole campaign with the pack on, every house by the AI: no throw, the record sound, the new cast in play.
async function campaign(D, seed, months) {
  G.setData(structuredClone(D));
  const g = G.newGame(-1, seed % 3, seed);
  const io = {
    event: async () => {}, chooseHeir: async (f) => G.autoHeir(g, f), allianceOffer: async () => true,
    war: async (war) => { const field = new F.Field(g, war, null); while (!field.over) { for (const _ of field.aiActions(field.turn)); field.endTurn(); } W.resolveWar(g, war, field.result()); await G.checkFactions(g, io); },
    afterWar: async () => G.checkFactions(g, io),
    aiTurn: async (f) => { await A.aiTurn(g, f, io); if ((g.year - 189) * 12 + g.month >= months) throw g; },
    playerTurn: async () => { g.endTurn = true; if ((g.year - 189) * 12 + g.month >= months) throw g; },
  };
  try { await G.run(g, io); } catch (x) { if (x !== g) throw x; }
  return g;
}
test('the AI plays twenty years with 群英荟萃 on', async () => {
  const { data: D } = merge(QY);
  let served = 0;
  for (let s = 1; s <= 4; s++) {
    const g = await campaign(D, 2000 + s, 240);
    const seat = g.cities.flatMap((c) => c.officers);
    assert.equal(seat.length, new Set(seat).size, 'an officer in two cities');
    assert.ok(g.cities.every((c) => c.officers.length <= 10 && (c.faction === G.NONE) === !c.officers.length));
    assert.ok(g.cities.every((c) => Number.isFinite(c.gold) && c.gold >= 0 && c.gold <= 9999));
    assert.equal(g.officers.length, N + 100);
    served += g.officers.slice(N).filter((o) => o.status !== G.UNAPPEARED).length;
    assert.equal(G.upgrade(JSON.parse(JSON.stringify(g))) != null, true, 'the record reloads');
  }
  assert.ok(served >= 100, `the new cast came into play (${served} appearances over four campaigns)`);
  G.setData(structuredClone(BASE));
});

test('the author\'s checker passes 群英荟萃 with no warning, and the index features it', async () => {
  const { checkPack } = await import('../tools/check_pack.mjs');
  const r = checkPack(MVP + 'mods/qunying');
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, []);
  const entry = json('mods/index.json').find((p) => p.id === 'qunying');
  assert.equal(entry?.featured, true);
  assert.equal(json('mods/index.json').find((p) => p.id === 'sample-cities').featured, undefined, 'the sample stays hidden');
});

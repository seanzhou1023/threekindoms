// End-to-end multi-browser Playwright verification for Phase 2 Online Multiplayer (联机对战):
// Two isolated browser contexts connect over ws_relay.js -> Lobby Ruler Claim & Ready -> Fog/Seed Redaction ->
// Turn Handoff -> Simultaneous Parallel Online 布阵 -> Step-Synchronized Online 白兵 -> seatToken Reconnection.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startGame, skipIntro, closeMessages } from './game.mjs';

const require = createRequire(import.meta.url);
const { startRelayServer } = require('../desktop/ws_relay.js');

let game, relay, wsUrl;
before(async () => {
  relay = await startRelayServer({ port: 0, host: '127.0.0.1' });
  wsUrl = `ws://127.0.0.1:${relay.port}`;
  game = await startGame();
});
after(async () => {
  await game?.close();
  await relay?.close();
});

test('2-browser online room lobby, strict fog/seed redaction, parallel 布阵, online 白兵, and seatToken reconnect', async () => {
  const hostPage = await game.open('&flat');
  const guestPage = await game.open('&flat');

  await Promise.all([skipIntro(hostPage), skipIntro(guestPage)]);

  // Host opens 联机对战 -> 局域网直连 on the local WS relay (the browser build names its relay; no room code is shown)
  await hostPage.locator('button', { hasText: '联机对战' }).click();
  await hostPage.locator('.mp-pills .btn', { hasText: '局域网直连' }).click();
  assert.equal(await hostPage.locator('.mp-pills .btn.on').innerText(), '局域网直连', 'the chosen mode is highlighted');
  assert.equal(await hostPage.locator('.mp-code-input').count(), 0, 'the host is never asked for a room code');
  await hostPage.locator('.mp-ws-input').fill(wsUrl);
  await hostPage.locator('.mp-go-btn', { hasText: '创建房间' }).click();

  await hostPage.locator('.mp-lan-url').waitFor({ timeout: 20000 });
  assert.equal(await hostPage.locator('.mp-room-code').count(), 0, 'a LAN room shows its address, not a room code');
  const roomCode = await hostPage.locator('.mp-lobby').getAttribute('data-room');
  assert.ok(roomCode?.length >= 6, `expected 6-char room code, got: ${roomCode}`);

  // Guest opens 联机对战 -> joins by the host's address alone (no room code field in LAN mode)
  await guestPage.locator('button', { hasText: '联机对战' }).click();
  await guestPage.locator('.setup-modes .btn', { hasText: '加入房间' }).click();
  await guestPage.locator('.mp-pills .btn', { hasText: '局域网直连' }).click();
  assert.equal(await guestPage.locator('.mp-code-input').count(), 0, 'LAN join asks for the address only');
  await guestPage.locator('.mp-ws-input').fill(wsUrl);
  await guestPage.locator('.mp-go-btn', { hasText: '加入房间' }).click();

  await guestPage.locator('.mp-room-head').waitFor({ timeout: 20000 });

  // Claim 刘备 (4) on Host, 曹操 (1) on Guest, and start campaign! The lobby redraws on every LOBBY_STATE, so each claim is
  // made by faction id and waited for before the next.
  const claim = async (page, f) => {
    for (let i = 0; i < 5; i++) {
      await page.locator(`.mp-rulers .ruler[data-f="${f}"]`).click();
      try { await page.waitForFunction((x) => window.__mpClient?.myFaction === x || document.querySelector(`.mp-rulers .ruler[data-f="${x}"].on:not(.taken)`), f, { timeout: 3000 }); return; } catch {}
    }
    throw new Error(`could not claim faction ${f}`);
  };
  await claim(hostPage, 4);
  await claim(guestPage, 1);
  await guestPage.locator('.setup-foot .btn', { hasText: '准备就绪' }).click();

  const startBtn = hostPage.locator('.mp-start-btn:not([disabled])');
  await startBtn.waitFor({ timeout: 15000 });
  await startBtn.click();

  const stopHost = closeMessages(hostPage, { aiTurns: true });
  const stopGuest = closeMessages(guestPage, { aiTurns: true });
  try {
    await Promise.all([
      hostPage.waitForFunction(() => document.body.dataset.screen === 'strategy' && window.__game?.g?.current != null && [4, 1].includes(window.__game.g.current), null, { timeout: 60000 }),
      guestPage.waitForFunction(() => document.body.dataset.screen === 'strategy' && window.__game?.g?.current != null && [4, 1].includes(window.__game.g.current), null, { timeout: 60000 }),
    ]);
  } finally {
    stopHost(); stopGuest();
  }

  // Verify [P0-5] security invariants on BOTH browsers: g.seed === 0 and rival capital gold is null!
  const [hostSec, guestSec] = await Promise.all([
    hostPage.evaluate(() => {
      const g = window.__game.g;
      return { seed: g.seed, myF: window.__game.online.client.myFaction, foeGold: g.cities[g.factions[1].city].gold, foeOfficers: g.cities[g.factions[1].city].officers.length };
    }),
    guestPage.evaluate(() => {
      const g = window.__game.g;
      return { seed: g.seed, myF: window.__game.online.client.myFaction, foeGold: g.cities[g.factions[4].city].gold, foeOfficers: g.cities[g.factions[4].city].officers.length };
    }),
  ]);
  assert.equal(hostSec.seed, 0, 'host UI projection never exposes seed');
  assert.equal(hostSec.myF, 4);
  assert.equal(hostSec.foeGold, null, 'rival capital gold is redacted');
  assert.ok(hostSec.foeOfficers > 0, 'rival officer ID array stays intact');
  assert.equal(guestSec.seed, 0, 'guest UI projection never exposes seed');
  assert.equal(guestSec.myF, 1);
  assert.equal(guestSec.foeGold, null, 'rival capital gold is redacted');

  // Test mid-campaign reconnection via ?room=...&ws=...&auto=1 using persisted seatToken!
  await guestPage.goto(`${game.url}&flat&room=${roomCode}&ws=${encodeURIComponent(wsUrl)}&auto=1`);
  await guestPage.waitForFunction(() => document.body.dataset.screen === 'strategy' && window.__game?.online?.client?.myFaction === 1, null, { timeout: 30000 });

  // Launch an Online PvP War between active player and waiting player to verify 3D/2D parallel 布阵 & online 白兵!
  const curF = await hostPage.evaluate(() => window.__game.g.current);
  const attPage = curF === 4 ? hostPage : guestPage;
  const defPage = curF === 4 ? guestPage : hostPage;

  // Prepare adjacent cities on canonical RoomHost for deterministic war launch
  const warTarget = await hostPage.evaluate(() => {
    const h = window.__game.online.host, g = h.g;
    const attF = g.current, defF = attF === 4 ? 1 : 4;
    const fromCid = g.factions[attF].city;
    const toCid = window.__game.G.roads(fromCid)[0];
    g.books = 5;
    g.cities[toCid].faction = defF;
    if (!g.cities[toCid].officers.length) g.cities[toCid].officers = [g.cities[g.factions[defF].city].officers[0]];
    for (const id of [...g.cities[fromCid].officers, ...g.cities[toCid].officers]) g.officers[id].soldiers = 500;
    h._broadcastState('test_prep');
    return { fromCid, toCid, ids: g.cities[fromCid].officers.slice(0, 2), commander: g.cities[fromCid].officers[0] };
  });

  // Trigger expedition RPC from attPage -> both browsers automatically enter 'war' screen & parallel 布阵!
  const expDone = attPage.evaluate((wt) => window.__game.online.client.stratCmd('expedition', {
    cid: wt.fromCid, to: wt.toCid, ids: wt.ids, commander: wt.commander, gold: 100, rice: 500,
  }), warTarget);

  await Promise.all([
    attPage.waitForFunction(() => document.body.dataset.screen === 'war' && window.__game.war?.st?.deploying, null, { timeout: 30000 }),
    defPage.waitForFunction(() => document.body.dataset.screen === 'war' && window.__game.war?.st?.deploying, null, { timeout: 30000 }),
  ]);

  // Both click 布阵完成 concurrently -> parallel deployment finishes on both screens!
  await Promise.all([
    attPage.locator('.deploybtn .btn.primary', { hasText: '布阵完成' }).click(),
    defPage.locator('.deploybtn .btn.primary', { hasText: '布阵完成' }).click(),
  ]);

  await Promise.all([
    attPage.waitForFunction(() => window.__game.war && !window.__game.war.st.deploying, null, { timeout: 20000 }),
    defPage.waitForFunction(() => window.__game.war && !window.__game.war.st.deploying, null, { timeout: 20000 }),
  ]);

  // Place commanders adjacent on canonical host field & trigger online PvP 白兵!
  const pair = await hostPage.evaluate(() => {
    const hf = window.__game.online.host.warCtx.field;
    const au = hf.side('att')[0], du = hf.side('def')[0];
    au.x = Math.max(0, du.x - 1); au.y = du.y;
    window.__game.online.host._broadcastWarEvent('turn_start', { side: 'att', day: hf.day });
    return { attId: au.id, defId: du.id };
  });

  await attPage.evaluate((p) => window.__game.online.client.warCmd('attack', p), pair);

  // Both browsers open 白兵 formation picker concurrently!
  await attPage.locator('.tq-deploy:not(.arming)').click({ timeout: 25000 });
  if (await defPage.locator('.tq-deploy').count()) {
    await defPage.locator('.tq-deploy:not(.arming)').click({ timeout: 25000 });
  }

  // Opening command prompt: Attacker orders 全军撤退 and both click 开始交战!
  await Promise.all([
    attPage.locator('.tq-start button:not(.arming)').waitFor({ timeout: 20000 }),
    defPage.locator('.tq-start button:not(.arming)').waitFor({ timeout: 20000 }),
  ]);
  await attPage.locator('.tq-btn.warn', { hasText: '全军撤退' }).click();
  await Promise.all([
    attPage.locator('.tq-start button:not(.arming)').click(),
    defPage.locator('.tq-start button:not(.arming)').click(),
  ]);

  // Wait for 白兵 to conclude and return to war map on both browsers
  await Promise.all([
    attPage.waitForFunction(() => !document.querySelector('.tq'), null, { timeout: 30000 }),
    defPage.waitForFunction(() => !document.querySelector('.tq'), null, { timeout: 30000 }),
  ]);

  // End war via commander retreat -> both return to strategy!
  await attPage.evaluate(({ attId, fromCid }) => window.__game.online.client.warCmd('retreat', { id: attId, city: fromCid }), { attId: pair.attId, fromCid: warTarget.fromCid });
  await expDone;

  // Click 返回大地图 if still open on either page
  for (const p of [attPage, defPage]) {
    const b = p.locator('.btn.primary', { hasText: '返回大地图' });
    if (await b.count()) await b.click().catch(() => {});
  }
  await Promise.all([
    attPage.waitForFunction(() => document.body.dataset.screen === 'strategy', null, { timeout: 30000 }),
    defPage.waitForFunction(() => document.body.dataset.screen === 'strategy', null, { timeout: 30000 }),
  ]);

  assert.deepEqual(hostPage.errors, []);
  assert.deepEqual(guestPage.errors, []);
});

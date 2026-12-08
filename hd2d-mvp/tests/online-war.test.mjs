// Two-browser online PvP field war on the 3D map (联机对战): both sides deploy, the side whose day it is moves a general
// and sees him ride there, the other side sees the same ride and cannot act until the day is handed over, undo rides
// back, the day passes to the defender, whose ride the attacker sees, and the attacker's commander withdraws to end it.
// Each page's war events must play without an error (the acting player's own move once threw: `mark` was undefined),
// and both pages must start the battle theme.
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
after(async () => { await game?.close(); await relay?.close(); });

const watch = (page) => {
  page.consoleErrors = [];
  page.on('console', (m) => { if (m.type() === 'error' && /online|war event|tactical/i.test(m.text())) page.consoleErrors.push(m.text()); });
};
const trackBgm = (page) => page.evaluate(() => {
  const { audio } = window.__game; window.__bgm = [];
  const play = audio.playBgm.bind(audio), cue = audio.cue.bind(audio);
  audio.playBgm = (k, ...a) => { window.__bgm.push(k); return play(k, ...a); };
  audio.cue = (k, ...a) => { window.__bgm.push(`cue:${k}`); return cue(k, ...a); };
});
// The war as one page's client holds it: its side, whose day, busy, and where each general stands on the board and on screen.
const warState = (page) => page.evaluate(() => {
  const w = window.__game.war; if (!w) return null;
  return {
    side: w.activeSide, turn: w.field.turn, myTurn: w.myTurn, busy: w.st.busy, deploying: w.st.deploying, day: w.field.day,
    units: Object.fromEntries(w.field.units.map((u) => { const g = w.spriteOf(u); return [u.id, { side: u.side, x: u.x, y: u.y, gone: !!u.gone, at: g ? [+g.position.x.toFixed(2), +g.position.z.toFixed(2)] : null }]; })),
  };
});
// A free cell a general of `side` can ride to, as far as the pool allows with some left over (a ride that spends it all ends
// the day at once), read off this page's own field.
const farCell = (page, side) => page.evaluate((s) => {
  const f = window.__game.war.field, u = f.side(s).find((x) => !x.commander) ?? f.side(s)[0];
  const r = f.reach(u); let best = null, bd = -1;
  for (const [k, d] of r.dist) { const [x, y] = k.split(',').map(Number); if ((x !== u.x || y !== u.y) && d > bd && d < f.pool[s] && !f.unitAt(x, y)) { bd = d; best = [x, y]; } }
  return { id: u.id, from: [u.x, u.y], to: best };
}, side);
const click = (page, x, y) => page.evaluate(([cx, cy]) => window.__game.war.clickCell(cx, cy), [x, y]);

async function openRoom(host, guest) {
  await Promise.all([skipIntro(host), skipIntro(guest)]);
  await host.locator('button', { hasText: '联机对战' }).click();
  await host.locator('.mp-pills .btn', { hasText: '局域网直连' }).click();
  await host.locator('.mp-ws-input').fill(wsUrl);
  await host.locator('.mp-go-btn', { hasText: '创建房间' }).click();
  await host.locator('.mp-lan-url').waitFor({ timeout: 20000 });
  await guest.locator('button', { hasText: '联机对战' }).click();
  await guest.locator('.setup-modes .btn', { hasText: '加入房间' }).click();
  await guest.locator('.mp-pills .btn', { hasText: '局域网直连' }).click();
  await guest.locator('.mp-ws-input').fill(wsUrl);
  await guest.locator('.mp-go-btn', { hasText: '加入房间' }).click();
  await guest.locator('.mp-room-head').waitFor({ timeout: 20000 });
  for (const [p, f] of [[host, 4], [guest, 1]]) {
    for (let i = 0; ; i++) {
      await p.locator(`.mp-rulers .ruler[data-f="${f}"]`).click();
      try { await p.waitForFunction((x) => document.querySelector(`.mp-rulers .ruler[data-f="${x}"].on:not(.taken)`), f, { timeout: 3000 }); break; } catch { if (i > 4) throw new Error(`could not claim ${f}`); }
    }
  }
  await guest.locator('.setup-foot .btn', { hasText: '准备就绪' }).click();
  await host.locator('.mp-start-btn:not([disabled])').click({ timeout: 15000 });
  const stopH = closeMessages(host, { aiTurns: true }), stopG = closeMessages(guest, { aiTurns: true });
  try {
    await Promise.all([host, guest].map((p) => p.waitForFunction(() => document.body.dataset.screen === 'strategy' && [4, 1].includes(window.__game?.g?.current) && !document.querySelector('.banner'), null, { timeout: 90000 })));
  } finally { stopH(); stopG(); }
}

test('online PvP war (3D): own rides play, the other side watches and waits, the day hands over, undo, withdrawal', async () => {
  const host = await game.open(''), guest = await game.open('');
  watch(host); watch(guest);
  await openRoom(host, guest);

  // In the strategy screen the room's address stands in the top bar (not over the command dock), with no stray "null".
  const bar = await host.evaluate(() => { const b = document.querySelector('.topbar .mp-online-bar'); return b && { text: b.innerText, inTop: !!b.closest('.topbar') }; });
  assert.ok(bar?.inTop, 'the online status sits in the top bar');
  assert.match(bar.text, /局域网 ws:\/\//, `LAN room shows its address: ${bar?.text}`);
  assert.doesNotMatch(bar.text, /null/, `no stray null: ${bar.text}`);

  // A war between the two rulers, set up on the host's game: the attacker's capital against a city of the defender's next to it.
  const plan = await host.evaluate(() => {
    const h = window.__game.online.host, g = h.g, G = window.__game.G;
    const att = g.current, def = att === 4 ? 1 : 4, from = g.factions[att].city;
    const to = G.roads(from).find((c) => g.cities[c].faction !== att);
    const t = g.cities[to], dCap = g.cities[g.factions[def].city];
    if (t.faction !== def) { for (const id of t.officers) g.officers[id].status = G.RONIN; t.officers = dCap.officers.splice(-2); t.faction = def; }
    for (const f of g.factions) f.alliance = f.alliance.map(() => 0);
    for (const id of [...g.cities[from].officers, ...t.officers]) g.officers[id].soldiers = 800;
    g.books = 5; h._broadcastState('test_prep');
    return { att, def, from, to, ids: g.cities[from].officers.slice(0, 2), commander: g.cities[from].officers[0] };
  });
  const attPage = plan.att === 4 ? host : guest, defPage = attPage === host ? guest : host;
  await trackBgm(attPage); await trackBgm(defPage);
  await attPage.evaluate((p) => { window.__exp = window.__game.online.client.stratCmd('expedition', { cid: p.from, to: p.to, ids: p.ids, commander: p.commander, gold: 100, rice: 300 }); }, plan);

  // Both sides deploy (each in its own corner, at once), then the attacker's first day.
  await Promise.all([attPage, defPage].map((p) => p.waitForFunction(() => document.body.dataset.screen === 'war' && window.__game.war, null, { timeout: 60000 })));
  for (const p of [attPage, defPage]) {
    await p.waitForFunction(() => window.__game.war.st.deploying || !window.__game.online.inWarRun || document.querySelector('.deploybtn'), null, { timeout: 30000 });
    await p.evaluate(() => window.__game.war.finishDeploy());
  }
  await attPage.waitForFunction(() => window.__game.war.myTurn && !window.__game.war.st.busy && !window.__game.war.st.deploying, null, { timeout: 40000 });
  let a = await warState(attPage), d = await warState(defPage);
  assert.equal(a.side, 'att'); assert.equal(d.side, 'def');
  assert.equal(d.myTurn, false, 'not the defender\'s day');

  // The attacker rides a general out: he sees him go, and so does the defender.
  const ride = await farCell(attPage, 'att');
  assert.ok(ride.to, 'the attacker has somewhere to ride');
  const before = a.units[ride.id].at;
  await click(attPage, ...ride.from); await click(attPage, ...ride.to);
  await attPage.waitForFunction(([id, x, y]) => { const w = window.__game.war, u = w.field.units.find((q) => q.id === id); return u.x === x && u.y === y && !w.st.busy; }, [ride.id, ...ride.to], { timeout: 20000 });
  await defPage.waitForFunction(([id, x, y]) => { const u = window.__game.war.field.units.find((q) => q.id === id); return u.x === x && u.y === y; }, [ride.id, ...ride.to], { timeout: 20000 });
  a = await warState(attPage);
  assert.notDeepEqual(a.units[ride.id].at, before, 'the rider moved on the attacker\'s own screen');
  assert.deepEqual(attPage.consoleErrors, [], 'the attacker\'s own ride plays without an error');

  // The defender cannot act on the attacker's day: a click on his own general and a cell does nothing at the host.
  const hold = await farCell(defPage, 'def');
  await click(defPage, ...hold.from); if (hold.to) await click(defPage, ...hold.to);
  await defPage.waitForTimeout(800);
  const hostPos = await host.evaluate((id) => { const u = window.__game.online.host.warCtx.field.units.find((q) => q.id === id); return [u.x, u.y]; }, hold.id);
  assert.deepEqual(hostPos, hold.from, 'the defender\'s general stays put on the attacker\'s day');

  // Undo rides him back, on both screens.
  await attPage.evaluate(() => window.__game.war.undo());
  await Promise.all([attPage, defPage].map((p) => p.waitForFunction(([id, x, y]) => { const w = window.__game.war, u = w.field.units.find((q) => q.id === id); return u.x === x && u.y === y && !w.st.busy; }, [ride.id, ...ride.from], { timeout: 20000 })));

  // The attacker ends his day: now the defender acts, and the attacker sees his ride.
  await attPage.evaluate(() => window.__game.war.endTurn());
  await defPage.waitForFunction(() => window.__game.war.myTurn && !window.__game.war.st.busy, null, { timeout: 20000 });
  assert.equal((await warState(attPage)).myTurn, false, 'the attacker waits on the defender\'s day');
  const dRide = await farCell(defPage, 'def');
  if (dRide.to) {
    const dBefore = (await warState(attPage)).units[dRide.id].at;
    await click(defPage, ...dRide.from); await click(defPage, ...dRide.to);
    await attPage.waitForFunction(([id, x, y]) => { const u = window.__game.war.field.units.find((q) => q.id === id); return u.x === x && u.y === y; }, [dRide.id, ...dRide.to], { timeout: 20000 });
    await attPage.waitForTimeout(1500); // the ride plays out on the watching screen
    assert.notDeepEqual((await warState(attPage)).units[dRide.id].at, dBefore, 'the attacker sees the defender\'s general ride');
    await defPage.waitForFunction(() => !window.__game.war.st.busy, null, { timeout: 20000 });
  }
  assert.deepEqual(defPage.consoleErrors, [], 'the defender\'s own ride plays without an error');

  // The defender ends his day; on the next, the attacker's commander withdraws and the war is over for both.
  await defPage.evaluate(() => window.__game.war.endTurn());
  await attPage.waitForFunction(() => window.__game.war.myTurn && !window.__game.war.st.busy, null, { timeout: 20000 });
  const cmdId = await attPage.evaluate(() => window.__game.war.field.side('att').find((u) => u.commander).id);
  await attPage.evaluate(([id, city]) => window.__game.online.client.warCmd('retreat', { id, city }), [cmdId, plan.from]);
  const stop = [closeMessages(attPage), closeMessages(defPage)];
  try {
    // The attacker lost with a general still on the field: he places him (战后安置) before the result comes to either screen.
    await attPage.locator('.modal[aria-label="战后安置"] .btn.primary:not([disabled])').click({ timeout: 20000 });
    for (const p of [attPage, defPage]) {
      await p.locator('.btn.primary', { hasText: '返回大地图' }).click({ timeout: 30000 }).catch(() => {});
      await p.waitForFunction(() => document.body.dataset.screen === 'strategy', null, { timeout: 30000 });
    }
  } finally { for (const s of stop) s(); }

  // Both screens started the battle theme.
  for (const [p, who] of [[attPage, 'attacker'], [defPage, 'defender']]) {
    const calls = await p.evaluate(() => window.__bgm);
    assert.ok(calls.includes('bgm-battle'), `${who} played the battle theme: ${calls.join(' ')}`);
    assert.ok(calls.includes('cue:cue-sortie'), `${who} heard 出阵's phrase as the war opened: ${calls.join(' ')}`);
  }
  assert.deepEqual([...attPage.consoleErrors, ...defPage.consoleErrors], []);
  assert.deepEqual([...host.errors, ...guest.errors], []);
});

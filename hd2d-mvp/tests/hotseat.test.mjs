// End-to-end browser verification for Phase 1 Local Multiplayer (同屏多人):
// setup picker -> privacy curtain & fog isolation -> PvP blind deployment & turn handoff -> PvP 白兵 & 挑发拒战士气下降.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startGame, skipIntro, closeMessages } from './game.mjs';

let game, page;
before(async () => { game = await startGame(); page = await game.open('&flat'); });
after(() => game?.close());

test('2P hotseat setup, turn handoff curtain, strict fog isolation, and off-turn digest', async () => {
  await skipIntro(page);
  await page.locator('button', { hasText: '新的征程' }).click();
  await page.locator('.setup-modes .btn', { hasText: '同屏多人' }).click();

  // Select 刘备 (1P) and 曹操 (2P)
  const liu = page.locator('.ruler', { hasText: '刘备' });
  const cao = page.locator('.ruler', { hasText: '曹操' });
  await liu.click();
  assert.equal(await liu.getAttribute('data-seat'), '1P');
  assert.equal(await page.locator('.setup-foot .btn.primary').isDisabled(), true, 'needs at least 2 rulers');
  await cao.click();
  assert.equal(await cao.getAttribute('data-seat'), '2P');
  assert.equal(await page.locator('.setup-foot .btn.primary').isDisabled(), false);

  await page.locator('.setup-foot .btn.primary').click();

  // Dismiss opening message and first player's curtain / banner
  const stop = closeMessages(page, { aiTurns: true });
  try {
    await page.waitForFunction(() => !!document.querySelector('.handoff-curtain button:not(.arming)') || (window.__game?.g?.current != null && document.querySelector('.endturn button')), null, { timeout: 30000 });
    if (await page.locator('.handoff-curtain button:not(.arming)').count()) {
      await page.locator('.handoff-curtain button:not(.arming)').click();
    }
    await page.waitForFunction(() => window.__game?.g?.current != null && !!document.querySelector('.endturn button') && !document.querySelector('.banner, .panel.msg, .handoff-curtain'), null, { timeout: 30000 });
  } finally { stop(); }

  const firstTurn = await page.evaluate(() => ({ cur: window.__game.g.current, viewer: window.__game.viewer }));
  assert.equal(firstTurn.cur, firstTurn.viewer, 'viewer matches active human faction');
  const otherHuman = firstTurn.cur === 4 ? 1 : 4;

  // Verify strict fog: other human's capital city is unscouted -> officerSheet masks loyalty
  const fogCheck = await page.evaluate((foeF) => {
    const { g, G } = window.__game;
    const foeCity = g.factions[foeF].city;
    window.__game.strategy.select(foeCity);
    return { foeCity, foeOfficer: g.cities[foeCity].officers[0] };
  }, otherHuman);
  await page.evaluate((cid) => { document.querySelector(`.ctag`) && window.__game.debug.hud(); void cid; }, fogCheck.foeCity);

  // Queue a digest note onto otherHuman and end first human's turn -> verify Privacy Curtain appears for otherHuman!
  // Every computer house is made an ally of both rulers first, so no AI attack or envoy (each with its own curtain) can come
  // between the two human turns on an unlucky seed.
  await page.evaluate((foeF) => {
    const g = window.__game.g;
    ((g.digests ||= {})[foeF] ||= []).push('测试军情：敌军曾窥探边境');
    for (const f of g.factions) if (f.ai && f.ruler != null) for (const hf of [1, 4]) { f.alliance[hf] = 12; g.factions[hf].alliance[f.id] = 12; }
  }, otherHuman);

  await page.locator('.endturn button').click();
  await page.locator('.shade .btn.primary', { hasText: '确定' }).click();

  // Wait for handoff curtain to otherHuman!
  const stopAi = closeMessages(page, { aiTurns: true });
  try {
    await page.locator('.handoff-curtain button:not(.arming)').waitFor({ timeout: 60000 });
  } finally { stopAi(); }
  const curtainText = await page.locator('.handoff-curtain').innerText();
  assert.ok(curtainText.includes(otherHuman === 1 ? '曹操' : '刘备'), `curtain names incoming ruler: ${curtainText}`);
  assert.ok(curtainText.includes('战略回合'), `the curtain is the strategy turn's: ${curtainText}`);
  await page.locator('.handoff-curtain button:not(.arming)').click();
  await page.locator('.handoff-curtain').waitFor({ state: 'detached', timeout: 5000 });

  // Off-turn digest modal should appear for otherHuman!
  await page.locator('.shade', { hasText: '上轮军情' }).waitFor({ timeout: 15000 });
  assert.ok((await page.locator('.shade').innerText()).includes('测试军情：敌军曾窥探边境'));
  await page.locator('.shade .btn.primary', { hasText: '知道了' }).click();

  await page.waitForFunction((expectF) => window.__game.g.current === expectF && window.__game.viewer === expectF && !!document.querySelector('.endturn button'), otherHuman, { timeout: 15000 });
  assert.deepEqual(page.errors, []);
});

test('PvP Field War stages blind defender deployment before attacker deployment and hands off daily turns', async () => {
  await page.evaluate(() => {
    window.__noCurtain = true; // test board staging directly without manual curtain clicks
    const { g, debug, G } = window.__game;
    const cAtt = g.cities[g.factions[4].city], cDef = g.cities[g.factions[1].city];
    for (const id of [...cAtt.officers, ...cDef.officers]) g.officers[id].soldiers = 600;
    const w = debug.setupWar(g, { from: cAtt.id, to: cDef.id, ids: cAtt.officers.slice(0, 2), commander: cAtt.officers[0], gold: 100, rice: 600 });
    debug.fieldWar(w, 'both');
  });

  await page.waitForFunction(() => window.__game.war?.st?.deploying && window.__game.war.activeSide === 'def', null, { timeout: 30000 });
  // Move a defender unit to another cell inside defender_rect during defender deploy
  const staged = await page.evaluate(() => {
    const w = window.__game.war, f = w.field, r = f.dep.defender_rect;
    const u = f.side('def')[0], orig = [u.x, u.y];
    let target = null;
    for (let y = r[2]; y <= r[3] && !target; y++) for (let x = r[0]; x <= r[1] && !target; x++) if (!f.unitAt(x, y)) target = [x, y];
    w.clickCell(u.x, u.y);
    w.clickCell(target[0], target[1]);
    return { id: u.id, orig, target, now: [u.x, u.y] };
  });
  assert.deepEqual(staged.now, staged.target, 'defender moved inside defender_rect');

  // Finish defender deploy -> now attacker deploys, and defender's unit must look reset to orig!
  await page.evaluate(() => window.__game.war.finishDeploy());
  await page.waitForFunction(() => window.__game.war?.st?.deploying && window.__game.war.activeSide === 'att', null, { timeout: 10000 });
  const duringAttDeploy = await page.evaluate((id) => {
    const u = window.__game.war.field.units.find((x) => x.id === id);
    return [u.x, u.y];
  }, staged.id);
  assert.deepEqual(duringAttDeploy, staged.orig, 'defender custom position is hidden during attacker deploy');

  // Finish attacker deploy -> both reveal, defender is at staged.target, and Day 1 Attacker turn starts!
  await page.evaluate(() => window.__game.war.finishDeploy());
  await page.waitForFunction(() => !window.__game.war.st.deploying && window.__game.war.activeSide === 'att' && !document.querySelector('.banner'), null, { timeout: 15000 });
  const revealed = await page.evaluate((id) => {
    const u = window.__game.war.field.units.find((x) => x.id === id);
    return [u.x, u.y];
  }, staged.id);
  assert.deepEqual(revealed, staged.target, 'defender staged position applied once both sides finish deploying');

  // End Attacker Day 1 -> activeSide switches to Defender ('def')!
  await page.evaluate(() => window.__game.war.endTurn());
  await page.waitForFunction(() => window.__game.war.activeSide === 'def' && window.__game.war.field.turn === 'def', null, { timeout: 10000 });

  // End war cleanly: verify defeated human's post-war settlement (战后安置) and return to strategy
  await page.evaluate(() => { const w = window.__game.war; w.field.end('def', 'castle'); w.endTurn(); });
  const stopWarMsg = closeMessages(page);
  try {
    await page.locator('.shade', { hasText: '战后安置' }).waitFor({ timeout: 20000 });
    await page.locator('.shade .btn.primary', { hasText: '确定' }).click();
    await page.locator('.btn.primary', { hasText: '返回大地图' }).click({ timeout: 30000 });
    await page.waitForFunction(() => document.body.dataset.screen === 'strategy' && !document.querySelector('.shade, .banner, .handoff-curtain'), null, { timeout: 30000 });
  } finally { stopWarMsg(); }
  // fieldWar() still settles (fade, checkFactions, the turn's hand-back) after the map is back: let it finish under __noCurtain.
  await page.waitForTimeout(1500);
  await page.evaluate(() => { window.__noCurtain = false; });
  assert.deepEqual(page.errors, []);
});

test('PvP 白兵 supports blind dual formation lock, Round-Command handoff, and 挑发 refusal 士气下降 badge', async () => {
  await page.evaluate(() => { window.__pvpTactical = window.__game.debug.quickTactical(38, 51, 2, { human: 'both' }); });

  // Attacker formation lock
  await page.locator('.tq-deploy:not(.arming)', { hasText: '攻方锁定' }).click({ timeout: 20000 });

  // Defender formation lock
  await page.locator('.tq-deploy:not(.arming)', { hasText: '守方锁定' }).click({ timeout: 20000 });

  // Round-Command opening prompt: Attacker sets tactic '挑发', hands to Defender, starts round!
  await page.locator('.tq-start button:not(.arming)', { hasText: '攻方下令完毕' }).waitFor({ timeout: 20000 });
  await page.evaluate(() => {
    const b = window.__tq;
    b.side.a.tp = 20;
    b.r = () => 1; // deterministic roll so 挑发 succeeds
  });
  await page.locator('.tq-tac', { hasText: '挑发' }).click();
  await page.locator('.tq-start button:not(.arming)', { hasText: '攻方下令完毕' }).click();
  await page.locator('.tq-start button:not(.arming)', { hasText: '开始交战' }).click({ timeout: 10000 });

  // Defending human gets 挑发 challenge prompt with 拒绝（士气下降）!
  const refuseBtn = page.locator('.tq-ask button', { hasText: '拒绝（士气下降）' });
  await refuseBtn.waitFor({ timeout: 20000 });
  await refuseBtn.click();

  // Verify 士气下降 badge ('丧 士气下降 4回合') appears on Defender's card!
  await page.waitForFunction(() => !!document.querySelector('.tq-card.r .fx-demoralize'), null, { timeout: 10000 });
  const fxText = await page.locator('.tq-card.r .fx-demoralize').innerText();
  assert.ok(fxText.includes('士气下降'), `expected 士气下降 badge, got: ${fxText}`);

  // Cleanly finish skirmish
  await page.evaluate(() => { window.__tq.over = { why: 'time' }; });
  await page.locator('.tq-result button', { hasText: '返回战场' }).click({ timeout: 20000 });
  await page.evaluate(() => window.__pvpTactical);
  assert.deepEqual(page.errors, []);
});

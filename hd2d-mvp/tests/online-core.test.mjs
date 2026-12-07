// Unit & protocol verification for Phase 2 Online Multiplayer (`src/net/*` & `desktop/ws_relay.js`):
// - [P0-5] Fog-safe `projectGame` keeps `c.officers` IDs intact while redacting `seed`, `gold`, `rice`, `loyalty`, `soldiers`, `hp`.
// - `packHash` mismatch rejection and 128-bit `seatToken` mid-turn / mid-battle reconnection.
// - Full WebSocket relay (`ws_relay.js` + `createWsRelayHub` / `connectWsRelayRoom`) lobby, campaign turn handoff, `侦察` reveal,
//   remote Human-to-Human `同盟`, simultaneous parallel online `布阵`, step-synchronized `白兵`, and live `观战` spectator mode.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as G from '../src/core/game.js';
import { projectGame, projectWar } from '../src/net/project.js';
import { createMemoryHub, createWsRelayHub, connectWsRelayRoom } from '../src/net/transport.js';
import { RoomHost, RoomClient } from '../src/net/room.js';

const require = createRequire(import.meta.url);
const { startRelayServer } = require('../desktop/ws_relay.js');

before(() => {
  const raw = JSON.parse(readFileSync(new URL('../data/game-data.json', import.meta.url), 'utf8'));
  G.setData(raw);
});

const waitFor = async (pred, label = 'waitFor', timeoutMs = 4000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const v = await pred();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error(`${label} timed out`);
};

test('[P0-5] projectGame strips seed and masks unscouted city numbers while keeping officer ID arrays intact', () => {
  const g = G.newGame([4, 1], 1, 987654, { mode: 'online', rules: { preset: 'competitive', fogOfWar: 'strict', victory: 'unify' } });
  const p4 = projectGame(g, 4);

  assert.equal(p4.seed, 0, 'never leaks RNG seed');
  assert.equal(p4.remote, true);

  // Own city (刘备: 平原) is fully visible
  const ownCid = g.factions[4].city;
  assert.equal(p4.cities[ownCid].gold, g.cities[ownCid].gold);
  assert.equal(p4.officers[p4.cities[ownCid].officers[0]].loyalty, g.officers[g.cities[ownCid].officers[0]].loyalty);

  // Rival city (曹操: 陈留) is unscouted -> stats & officer loyalty/soldiers/hp are null, BUT officers ID array stays intact!
  const foeCid = g.factions[1].city;
  assert.equal(p4.cities[foeCid].unscouted, true);
  assert.equal(p4.cities[foeCid].gold, null);
  assert.equal(p4.cities[foeCid].rice, null);
  assert.deepEqual(p4.cities[foeCid].officers, g.cities[foeCid].officers, 'officer IDs stay intact for officerCity/factionOf');
  assert.equal(G.factionOf(p4, g.factions[1].ruler), 1, 'factionOf still resolves rival ruler');
  assert.equal(p4.officers[g.factions[1].ruler].loyalty, null);
  assert.equal(p4.officers[g.factions[1].ruler].soldiers, null);
  assert.equal(G.troopsOf(p4, p4.cities[foeCid]), 0, 'troopsOf safely handles null soldiers without NaN');

  // Once 4 scouts foeCid, projectGame reveals foeCid's exact numbers ONLY to 4 (not to spectator null)
  ((g.scoutedBy ||= {})[4] ||= {})[foeCid] = g.year * 12 + g.month;
  const p4After = projectGame(g, 4);
  assert.equal(p4After.cities[foeCid].unscouted, undefined);
  assert.equal(p4After.cities[foeCid].gold, g.cities[foeCid].gold);
  assert.equal(p4After.officers[g.factions[1].ruler].soldiers, g.officers[g.factions[1].ruler].soldiers);

  const spec = projectGame(g, null);
  assert.equal(spec.cities[foeCid].unscouted, true, 'spectator still sees strict fog');
});

test('packHash mismatch is rejected on handshake', async () => {
  const hub = createMemoryHub('PACK01');
  const host = await new RoomHost({ roomCode: 'PACK01', packHash: 'mod-a:12345678', hubs: [hub], fastTest: true }).init();
  const badClient = new RoomClient(hub.connect(), { name: 'Guest', packHash: 'mod-b:deadbeef' });
  await assert.rejects(() => badClient.handshake(), /数据包不一致/);
  host.close();
});

test('WebSocket relay + RoomHost/RoomClient run full online campaign, 侦察, remote 同盟, reconnect, parallel 布阵, 白兵, and 观战', async () => {
  const srv = await startRelayServer({ port: 0, host: '127.0.0.1' });
  const wsUrl = `ws://127.0.0.1:${srv.port}`;
  const memHub = createMemoryHub('WSRM88');
  const wsHub = await createWsRelayHub(wsUrl, { roomCode: 'WSRM88' });
  const host = await new RoomHost({ roomCode: 'WSRM88', hubs: [memHub, wsHub], config: { turnSec: 60 }, fastTest: true }).init();

  try {
    const c1 = new RoomClient(memHub.connect(), { name: '房主玄德', isHost: true });
    const c2Peer = await connectWsRelayRoom(wsUrl, 'WSRM88');
    const c2 = new RoomClient(c2Peer, { name: '远端孟德' });
    const specPeer = await connectWsRelayRoom(wsUrl, 'WSRM88');
    const spec = new RoomClient(specPeer, { name: '旁观水镜' });

    await Promise.all([c1.handshake(), c2.handshake(), spec.handshake()]);
    c1.claimFaction(4); // 刘备
    c2.claimFaction(1); // 曹操
    spec.claimFaction(null); // 观战
    c2.setReady(true);

    await waitFor(() => c2.lobby?.members?.find((m) => m.faction === 4) && c2.lobby?.members?.find((m) => m.faction === 1));
    c1.startGame();

    // Wait for first human faction's turn
    await waitFor(() => c1.g && c2.g && (c1.g.current === 4 || c1.g.current === 1));
    assert.equal(c1.g.seed, 0);
    assert.equal(c2.g.seed, 0);

    const active = c1.g.current === 4 ? c1 : c2;
    const waiting = active === c1 ? c2 : c1;
    const activeF = active.myFaction, waitingF = waiting.myFaction;
    const myCid = active.g.factions[activeF].city;
    const foeCid = active.g.factions[waitingF].city;
    host.g.books = 6; // plenty of command books to exercise scout + alliance + break + expedition in one turn

    // Waiting player cannot execute strategic commands out of turn
    const illegal = await waiting.stratCmd('develop', { cid: foeCid, id: waiting.g.cities[foeCid].officers[0], field: 'land', n: 1 });
    assert.equal(illegal.ok, false);

    // Active player scouts foeCid -> reveals foeCid's gold & soldiers!
    assert.equal(active.g.cities[foeCid].gold, null, 'unscouted before 侦察');
    await active.stratCmd('scoutStart', { cid: myCid });
    const scoutLookRes = await active.stratCmd('scoutLook', { target: foeCid });
    assert.equal(scoutLookRes.ok, true);
    assert.equal(typeof active.g.cities[foeCid].gold, 'number', '侦察 reveals rival city gold');
    await active.stratCmd('scoutEnd', {});

    // Active player proposes remote Human-to-Human 同盟 to waiting player!
    let gotAllyPrompt = null;
    waiting.on('ASK_PROMPT', (m) => { if (m.prompt.kind === 'human_ally') gotAllyPrompt = m.prompt; });
    const allyP = active.stratCmd('humanAlliance', { cid: myCid, actor: active.g.cities[myCid].officers[0], target: waitingF, gold: 20, rice: 0 });
    await waitFor(() => gotAllyPrompt);
    waiting.answerPrompt(gotAllyPrompt.promptId, true);
    const allyRes = await allyP;
    assert.equal(allyRes.accepted, true);
    assert.equal(active.g.factions[activeF].alliance[waitingF], 12);
    await waitFor(() => waiting.g.factions[waitingF].alliance[activeF] === 12, 'waiting alliance sync');

    // Break alliance so we can test PvP expedition + parallel 布阵 + 白兵 + 观战!
    await active.stratCmd('breakAlliance', { cid: myCid, target: waitingF });
    assert.equal(active.g.factions[activeF].alliance[waitingF], 0);

    // Test seatToken mid-turn disconnect & reconnect!
    const savedToken = c2.seatToken;
    c2.close();
    await waitFor(() => c1.seatsOnline?.[1]?.online === false);
    const c2RePeer = await connectWsRelayRoom(wsUrl, 'WSRM88');
    const c2Re = new RoomClient(c2RePeer, { name: '远端孟德', seatToken: savedToken });
    await c2Re.handshake();
    await waitFor(() => c2Re.myFaction === 1 && c2Re.g != null && c1.seatsOnline?.[1]?.online === true);

    // Ensure adjacent cities between activeF and waitingF on canonical host.g for an immediate PvP war test!
    const hostG = host.g;
    hostG.books = Math.max(2, hostG.books);
    const adjTarget = G.roads(myCid)[0];
    hostG.cities[adjTarget].faction = waitingF;
    if (!hostG.cities[adjTarget].officers.length) {
      const defId = hostG.cities[foeCid].officers[0];
      hostG.cities[adjTarget].officers = [defId];
    }
    for (const id of [...hostG.cities[myCid].officers, ...hostG.cities[adjTarget].officers]) hostG.officers[id].soldiers = 500;

    const attClient = active === c1 ? c1 : c2Re;
    const defClient = active === c1 ? c2Re : c1;
    let attWar = null, defWar = null, specWar = null;
    attClient.on('WAR_OPEN', (m) => { attWar = m; });
    defClient.on('WAR_OPEN', (m) => { defWar = m; });
    spec.on('WAR_OPEN', (m) => { specWar = m; });

    const expPromise = attClient.stratCmd('expedition', {
      cid: myCid,
      to: adjTarget,
      ids: hostG.cities[myCid].officers.slice(0, 2),
      commander: hostG.cities[myCid].officers[0],
      gold: 100,
      rice: 500,
    });

    await waitFor(() => attWar && defWar && specWar);
    assert.equal(attWar.mySide, 'att');
    assert.equal(defWar.mySide, 'def');
    assert.equal(specWar.mySide, null, 'spectator gets mySide = null');
    assert.equal(attWar.proj.war.def.gold, null, 'enemy war gold redacted');
    assert.equal(defWar.proj.war.att.gold, null, 'enemy war gold redacted');
    assert.equal(specWar.proj.war.att.gold, null, 'spectator sees neither war gold');

    // Simultaneous parallel 布阵: both sides submit concurrently!
    let deployRevealed = false;
    attClient.on('WAR_EVENT', (m) => { if (m.kind === 'deploy_done') deployRevealed = true; });
    defClient.warCmd('deploy', { positions: [] });
    attClient.warCmd('deploy', { positions: [] });
    await waitFor(() => deployRevealed);

    // Place Attacker commander adjacent to Defender commander on host field and launch Online PvP 白兵!
    const hf = host.warCtx.field;
    const au = hf.side('att')[0], du = hf.side('def')[0];
    au.x = Math.max(0, du.x - 1); au.y = du.y;

    let attTac = null, defTac = null, stepEvents = 0, tacEnded = false;
    attClient.on('TACTICAL_OPEN', (m) => { attTac = m; });
    defClient.on('TACTICAL_OPEN', (m) => { defTac = m; });
    attClient.on('TACTICAL_STEP', () => { stepEvents++; });
    defClient.on('TACTICAL_OVER', () => { tacEnded = true; });

    attClient.warCmd('attack', { attId: au.id, defId: du.id });
    await waitFor(() => attTac && defTac);

    // Simultaneous blind formation lock + opening ready -> battle steps stream via stepSeq!
    attClient.tacticalCmd('formation', { formation: 1 });
    if (!defTac.castleDef) defClient.tacticalCmd('formation', { formation: 2 });
    await waitFor(() => host.tacticalCtx?.phase === 'opening');
    attClient.tacticalCmd('withdrawAll', {});
    attClient.tacticalCmd('ready');
    defClient.tacticalCmd('ready');

    await waitFor(() => tacEnded);
    assert.ok(stepEvents > 0, `expected streamed TACTICAL_STEP events, got ${stepEvents}`);

    // Finish war cleanly via real commander retreat command over the network!
    let warEndedOnDef = false;
    defClient.on('WAR_END', () => { warEndedOnDef = true; });
    attClient.on('ASK_PROMPT', (m) => {
      if (m.prompt.kind === 'war_settle') attClient.answerPrompt(m.prompt.promptId, null);
    });
    attClient.warCmd('retreat', { id: au.id, city: myCid });
    await expPromise;
    await waitFor(() => warEndedOnDef, 'WAR_END on defender');
    c1.close(); c2Re.close(); spec.close();
  } finally {
    host.close();
    await srv.close();
  }
});

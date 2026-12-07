// Cross-machine LAN smoke test for 联机对战 (not part of the suite: needs two machines).
//   relay+host: node hd2d-mvp/tools/lan_smoke.mjs host <port> <ROOM>
//   guest:      node hd2d-mvp/tools/lan_smoke.mjs guest ws://<host-ip>:<port> <ROOM>
// Over the public MQTT signalling instead (no relay, any two networks; Node has no WebRTC, so it rides the signalling relay):
//   node hd2d-mvp/tools/lan_smoke.mjs host-p2p - <ROOM>      node hd2d-mvp/tools/lan_smoke.mjs guest-p2p - <ROOM>
// The host runs ws_relay.js and an authoritative RoomHost (刘备), the guest joins over the LAN (曹操). Both wait for the first
// human turn, the active side scouts the rival capital and ends its month, and both confirm the turn changed hands.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as G from '../src/core/game.js';
import { createMemoryHub, createWsRelayHub, connectWsRelayRoom, createP2PHub, connectP2PRoom } from '../src/net/transport.js';
import { RoomHost, RoomClient } from '../src/net/room.js';

G.setData(JSON.parse(readFileSync(new URL('../data/game-data.json', import.meta.url), 'utf8')));
const [role, arg, room = 'LANT01'] = process.argv.slice(2);
const waitFor = async (pred, label, ms = 60000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await pred()) return; await new Promise((r) => setTimeout(r, 50)); } throw new Error(`${label} timed out`); };
const log = (...a) => console.log(`[${role}]`, ...a);

let client, host = null, srv = null;
if (role === 'host' || role === 'host-p2p') {
  const mem = createMemoryHub(room);
  let ws;
  if (role === 'host') {
    const { startRelayServer } = createRequire(import.meta.url)('../desktop/ws_relay.js');
    srv = await startRelayServer({ port: Number(arg) || 8678 });
    log('relay on', srv.urls.join(' '));
    ws = await createWsRelayHub(`ws://127.0.0.1:${srv.port}`, { roomCode: room });
  } else {
    ws = await createP2PHub({ roomCode: room });
    log('p2p room', ws.roomCode, 'public signalling', ws.hasPublicSignal());
  }
  host = await new RoomHost({ roomCode: room, hubs: [mem, ws], config: { turnSec: 0 }, fastTest: true }).init();
  client = new RoomClient(mem.connect(), { name: '房主', isHost: true });
  await client.handshake(); client.claimFaction(4);
  await waitFor(() => client.lobby?.members?.some((m) => m.faction === 1), 'guest claim', 120000);
  log('guest joined from LAN, starting');
  client.startGame();
} else {
  const peer = role === 'guest-p2p' ? await connectP2PRoom(room, { timeoutMs: 30000 }) : await connectWsRelayRoom(arg, room);
  client = new RoomClient(peer, { name: '远端' });
  const w = await client.handshake(); log('joined', w.roomCode, 'via', client.peer.transportKind);
  client.claimFaction(1); client.setReady(true);
}
await waitFor(() => client.g && [4, 1].includes(client.g.current), 'first human turn');
const me = client.myFaction, foe = me === 4 ? 1 : 4;
log('seed', client.g.seed, 'turn of', client.g.current, 'me', me, 'rival capital gold', client.g.cities[client.g.factions[foe].city].gold);
if (client.g.seed !== 0) throw new Error('seed leaked');
const first = client.g.current;
if (first === me) {
  const cid = client.g.factions[me].city, target = client.g.factions[foe].city;
  await client.stratCmd('scoutStart', { cid });
  await client.stratCmd('scoutLook', { target });
  log('after 侦察 rival capital gold', client.g.cities[target].gold);
  await client.stratCmd('scoutEnd', {});
  await client.stratCmd('endTurn');
  log('ended my month');
}
await waitFor(() => client.g.current !== first, 'turn handoff', 120000);
log('turn passed', first, '->', client.g.current, 'OK');
await new Promise((r) => setTimeout(r, 1500));
client.close(); host?.close(); await srv?.close();
process.exit(0);

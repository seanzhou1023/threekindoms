// Online Multiplayer Lobby UI & In-Game Status Strip (`联机对战`, Phase 2 Design §5.1–§5.3).
// Supports:
//  - Zero-Server Public Internet P2P Room Code (`createP2PHub` / `connectP2PRoom`, WebRTC + Public MQTT-over-WSS)
//  - LAN / Cloudflare Quick Tunnel WebSocket Relay (`createWsRelayHub` / `connectWsRelayRoom` + Electron `startLanRelay`)
//  - Seat persistence (`seatToken` in localStorage) for instant mid-turn / mid-battle reconnection
//  - Ruler claiming (2–7+ rulers) + Pure Spectator (`观战`) seats + Host campaign save/resume + Room chat
import { h, pressable, toast, confirmBox } from '../ui.js';
import * as G from '../core/game.js';
import { computePackHash } from './project.js';
import {
  generateRoomCode,
  normalizeRoomCode,
  createMemoryHub,
  createP2PHub,
  connectP2PRoom,
  createWsRelayHub,
  connectWsRelayRoom,
} from './transport.js';
import { RoomHost, RoomClient } from './room.js';

const NAME_KEY = 'haou-hd2d-mp-name';
const SEAT_PREFIX = 'haou-hd2d-mp-seat:';

function loadPlayerName() {
  try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; }
}
function savePlayerName(n) {
  try { if (n) localStorage.setItem(NAME_KEY, n); } catch {}
}
export function loadSeatToken(code) {
  try { return localStorage.getItem(SEAT_PREFIX + normalizeRoomCode(code)) || null; } catch { return null; }
}
export function saveSeatToken(code, token) {
  try { if (code && token) localStorage.setItem(SEAT_PREFIX + normalizeRoomCode(code), token); } catch {}
}

export async function openOnlineLobby({ root, clear, sysButtons, figure, avatar, colorOf, files, audio, desk, pickHostSave, autoJoin = null }) {
  clear();
  document.body.dataset.screen = 'lobby';
  audio.playBgm('bgm-select');

  let activeHost = null;
  let activeClient = null;
  let activeHubs = [];
  let lanUrls = [];

  const cleanupAll = async () => {
    try { activeClient?.close(); } catch {}
    try { activeHost?.close(); } catch {}
    for (const hb of activeHubs) { try { hb.close(); } catch {} }
    activeClient = null; activeHost = null; activeHubs = [];
    if (desk?.stopLanRelay) await desk.stopLanRelay().catch(() => {});
  };

  return new Promise((resolve) => {
    let tab = autoJoin?.mode === 'host' ? 'host' : autoJoin ? 'join' : 'host'; // 'host' | 'join'
    // 'both': 公网房间码 (the host also opens its LAN relay on the desktop, as a bonus); 'ws': 局域网直连, by address alone.
    let netKind = autoJoin?.wsUrl ? 'ws' : 'both';
    let joinedVia = null; // the mode this window entered its room by (the room's header follows it)
    let joinedUrl = '';
    let playerName = autoJoin?.name || loadPlayerName() || `诸侯${Math.floor(100 + Math.random() * 900)}`;
    let joinCode = normalizeRoomCode(autoJoin?.roomCode || '');
    let wsUrl = autoJoin?.wsUrl || '';
    let connecting = false;
    let errorMsg = '';

    const wrap = h('div', { class: 'setup mp-lobby' });
    const bg = files?.titleArt ? h('div', { class: 'title-art', style: { backgroundImage: `url(${files.titleArt})`, position: 'fixed', filter: 'blur(3px) brightness(.5)' } }) : null;
    root().append(sysButtons(), bg, wrap);

    async function doCreateRoom() {
      if (connecting) return;
      // 局域网 in a browser has no relay of its own: it needs the address of one (serve_mp.mjs, a tunnel).
      if (netKind === 'ws' && !desk?.startLanRelay && !/^wss?:\/\/\S+/i.test(wsUrl.trim())) { errorMsg = '请填写中继地址（如 ws://192.168.1.10:8678）'; renderEntry(); return; }
      connecting = true; errorMsg = ''; renderEntry();
      savePlayerName(playerName.trim() || '房主');
      try {
        const roomCode = normalizeRoomCode(autoJoin?.roomCode) || generateRoomCode(6);
        const packHash = await computePackHash();
        const memHub = createMemoryHub(roomCode);
        const hubs = [memHub];
        lanUrls = [];
        const relayUrl = netKind === 'ws' ? wsUrl.trim() : '';

        // The desktop build opens its own LAN relay (in either mode) unless an outside relay was named.
        if (desk?.startLanRelay && !relayUrl) {
          const r = await desk.startLanRelay(8678).catch(() => null);
          if (r?.port) {
            lanUrls = r.urls?.length ? r.urls : [`ws://127.0.0.1:${r.port}`];
            const lh = await createWsRelayHub(`ws://127.0.0.1:${r.port}`, { roomCode }).catch(() => null);
            if (lh) hubs.push(lh);
          }
          if (netKind === 'ws' && hubs.length < 2) throw new Error('未能开启局域网中继（端口可能被占用）');
        }
        if (relayUrl) {
          hubs.push(await createWsRelayHub(relayUrl, { roomCode }));
          lanUrls = [relayUrl];
        }
        if (netKind === 'both') {
          const p2p = await createP2PHub({ roomCode }).catch(() => null);
          if (p2p) hubs.push(p2p);
        }
        joinedVia = netKind;

        activeHubs = hubs;
        activeHost = await new RoomHost({ roomCode, packHash, hubs }).init();
        activeClient = new RoomClient(memHub.connect(), {
          name: playerName.trim() || '房主',
          seatToken: loadSeatToken(roomCode),
          packHash,
          isHost: true,
        });
        const welcome = await activeClient.handshake();
        saveSeatToken(roomCode, welcome.seatToken);
        connecting = false;
        enterWaitingRoom();
      } catch (err) {
        connecting = false;
        errorMsg = String(err?.message || err);
        await cleanupAll();
        renderEntry();
      }
    }

    async function doJoinRoom() {
      const code = normalizeRoomCode(joinCode), url = wsUrl.trim();
      if (netKind === 'ws' && !/^wss?:\/\/\S+/i.test(url)) { errorMsg = '请填写房主房间里显示的地址（如 ws://192.168.1.81:8678）'; renderEntry(); return; }
      if (netKind === 'both' && code.length < 4) { errorMsg = '请输入房主的 6 位房间码'; renderEntry(); return; }
      if (connecting) return;
      connecting = true; errorMsg = ''; renderEntry();
      savePlayerName(playerName.trim() || '玩家');
      try {
        const packHash = await computePackHash();
        let peer;
        if (netKind === 'ws') {
          // By address alone: the relay puts us in its one room (a reconnect link may still name the room).
          peer = await connectWsRelayRoom(url, autoJoin?.roomCode ? code : '');
        } else {
          peer = await connectP2PRoom(code, { timeoutMs: 20000 }).catch((e) => {
            throw new Error(`${e.message}。若房主选的是「局域网直连」，请改选「局域网直连」并填房主房间里显示的地址。`);
          });
        }
        const roomCode = peer.roomCode || code;
        joinedVia = netKind; joinedUrl = url;
        activeClient = new RoomClient(peer, {
          name: playerName.trim() || '玩家',
          seatToken: loadSeatToken(roomCode),
          packHash,
        });
        const welcome = await activeClient.handshake();
        saveSeatToken(roomCode, welcome.seatToken);
        connecting = false;
        // If room is already in campaign (reconnect or late spectator!), resolve immediately!
        if (activeClient.g) {
          finishStart();
          return;
        }
        enterWaitingRoom();
      } catch (err) {
        connecting = false;
        errorMsg = String(err?.message || err);
        await cleanupAll();
        renderEntry();
      }
    }

    function finishStart() {
      resolve({
        host: activeHost,
        client: activeClient,
        hubs: activeHubs,
        lanUrls,
        via: joinedVia, // 'both' (公网房间码) | 'ws' (局域网直连): the in-game status bar shows the code or the address
        joinedUrl,
        cleanup: cleanupAll,
      });
    }

    function renderEntry() {
      const nameInput = h('input', {
        class: 'mp-input',
        type: 'text',
        maxLength: 14,
        value: playerName,
        placeholder: '输入您的名号',
        oninput: (e) => { playerName = e.target.value; },
      });
      const wsInput = h('input', {
        class: 'mp-input mp-ws-input',
        type: 'text',
        value: wsUrl,
        placeholder: tab === 'host' ? '如 ws://192.168.1.10:8678（运行 serve_mp.mjs 的电脑）' : '房主房间里显示的地址，如 ws://192.168.1.81:8678',
        oninput: (e) => { wsUrl = e.target.value; },
        onkeydown: (e) => { if (e.key === 'Enter' && tab === 'join') doJoinRoom(); },
      });
      const codeInput = h('input', {
        class: 'mp-input mp-code-input',
        type: 'text',
        maxLength: 8,
        value: joinCode,
        placeholder: '房主的 6 位房间码（如 H8K2P9）',
        oninput: (e) => { joinCode = normalizeRoomCode(e.target.value); e.target.value = joinCode; },
        onkeydown: (e) => { if (e.key === 'Enter') doJoinRoom(); },
      });
      const pill = (kind, label) => h('button', { class: `btn ${netKind === kind ? 'on' : ''}`, 'aria-pressed': String(netKind === kind), disabled: connecting,
        onclick: () => { netKind = kind; errorMsg = ''; renderEntry(); } }, label);
      const lan = netKind === 'ws';
      // What each choice needs, and nothing more: 公网 joins by room code; 局域网 by the host's address (the desktop host opens
      // its own relay, so it asks for nothing; a browser host names the relay it uses).
      const fields = tab === 'join'
        ? (lan ? [h('div', { class: 'mp-field' }, h('label', {}, '房主地址'), wsInput)] : [h('div', { class: 'mp-field' }, h('label', {}, '房间码'), codeInput)])
        : (lan && !desk?.startLanRelay ? [h('div', { class: 'mp-field' }, h('label', {}, '中继地址'), wsInput)] : []);
      const hint = tab === 'join'
        ? (lan ? '房主选的是「局域网直连」：填入房主房间顶部显示的地址即可加入，不需要房间码。' : '房主选的是「公网房间码」：输入房主告诉你的 6 位房间码即可，双方在不同网络也能连。断线后用原电脑重进同一房间可续接席位。')
        : (lan ? (desk?.startLanRelay ? '局域网直连：双方在同一网络（同一 Wi-Fi／路由器）。建房后房间顶部会显示本机地址，把它告诉对方即可。第一次建房时请在 Windows 防火墙询问中允许「专用网络」。' : '局域网直连：网页版需要一台电脑运行 node hd2d-mvp/server/serve_mp.mjs 作中继，并把它的地址填在上面。')
          : '公网房间码：建房后把 6 位房间码告诉对方，对方在任意网络都能加入，不需要服务器。');

      wrap.replaceChildren(
        h('h2', {}, '联机对战 · 群雄逐鹿'),
        h('div', { class: 'setup-modes' },
          h('button', { class: `btn ${tab === 'host' ? 'on' : ''}`, disabled: connecting, onclick: () => { tab = 'host'; errorMsg = ''; renderEntry(); } }, '创建房间（房主）'),
          h('button', { class: `btn ${tab === 'join' ? 'on' : ''}`, disabled: connecting, onclick: () => { tab = 'join'; errorMsg = ''; renderEntry(); } }, '加入房间'),
        ),
        h('div', { class: 'panel mp-card' },
          h('div', { class: 'mp-field' }, h('label', {}, '玩家名号'), nameInput),
          h('div', { class: 'mp-field' },
            h('label', {}, '连接方式'),
            h('div', { class: 'mp-pills' }, pill('both', '公网房间码'), pill('ws', '局域网直连'))),
          ...fields,
          h('p', { class: 'hint' }, hint),
          errorMsg ? h('p', { class: 'mp-err' }, errorMsg) : null,
        ),
        h('div', { class: 'setup-foot' },
          h('button', { class: 'btn', disabled: connecting, onclick: async () => { await cleanupAll(); resolve(null); } }, '返回'),
          h('button', {
            class: 'btn primary mp-go-btn',
            disabled: connecting,
            onclick: () => (tab === 'host' ? doCreateRoom() : doJoinRoom()),
          }, connecting ? '正在连接…' : tab === 'host' ? '创建房间' : '加入房间'),
        ),
      );
    }

    function enterWaitingRoom() {
      const chatLines = [];
      let chatText = '';
      const D = G.data();

      const unsubs = [
        (() => { const t = setInterval(() => { const el = document.querySelector('.mp-sig'); const st = activeHubs.find((x) => x.mode === 'p2p')?.signalStatus?.(); if (el && st) el.textContent = st.up ? `公网信令：已连接 ${st.up}/${st.total}` : '公网信令：连接中…（房间码暂不可用，可先用局域网地址）'; }, 2000); return () => clearInterval(t); })(),
        activeClient.on('LOBBY_STATE', () => drawRoom()),
        activeClient.on('CHAT', (m) => {
          chatLines.push(m);
          if (chatLines.length > 30) chatLines.shift();
          drawChat();
        }),
        activeClient.on('TOAST', (m) => { if (m.html) toast(m.html, 3000); }),
        activeClient.on('STATE_SYNC', (m) => {
          if (m.reason === 'game_start' || m.reason === 'reconnect') {
            for (const u of unsubs) u();
            finishStart();
          }
        }),
        activeClient.on('DISCONNECTED', () => {
          if (document.body.dataset.screen === 'lobby') {
            toast('<em>与房间的连接已断开</em>', 4000);
            for (const u of unsubs) u();
            cleanupAll().then(() => { errorMsg = '房间已关闭或连接中断'; renderEntry(); });
          }
        }),
      ];

      const chatBox = h('div', { class: 'mp-chat-log' });
      function drawChat() {
        chatBox.replaceChildren(...(chatLines.length
          ? chatLines.map((c) => h('p', {}, h('b', {}, `${c.from}：`), c.text))
          : [h('p', { class: 'hint' }, '可在房间内发送短消息沟通选将与规则')]));
        chatBox.scrollTop = chatBox.scrollHeight;
      }

      function drawRoom() {
        const lob = activeClient?.lobby;
        if (!lob) return;
        if (activeClient.g) {
          for (const u of unsubs) u();
          finishStart();
          return;
        }
        const isHost = activeClient.isHost;
        const cfg = lob.config;
        const claimedCount = lob.members.filter((m) => m.faction != null).length;
        const me = lob.members.find((m) => m.id === activeClient.memberId);

        const copyCode = () => {
          navigator.clipboard?.writeText(lob.roomCode).then(() => toast(`<strong>已复制房间码：${lob.roomCode}</strong>`, 2000), () => {});
        };

        const p2pHub = activeHubs.find((x) => x.mode === 'p2p');
        const sigText = () => { const st = p2pHub?.signalStatus?.(); return !st ? '' : st.up ? `公网信令：已连接 ${st.up}/${st.total}` : '公网信令：连接中…（房间码暂不可用）'; };
        const copy = (text, what) => navigator.clipboard?.writeText(text).then(() => toast(`<strong>已复制${what}：${text}</strong>`, 2000), () => {});
        const lanRoom = joinedVia === 'ws';
        wrap.dataset.room = lob.roomCode; // the reconnect link and the tests read it; a 局域网 room does not show it
        // 公网: the room code (and, on a desktop host, its LAN address as a second way in). 局域网: the address alone.
        const where = lanRoom
          ? (isHost
            ? h('div', { class: 'mp-code-badge mp-lan-badge', ...pressable(() => copy(lanUrls[0] ?? '', '地址')), title: '点击复制地址' },
              h('small', {}, '本房间地址（告诉对方）'), h('strong', { class: 'mp-lan-url' }, lanUrls[0] ?? '—'), h('span', { class: 'btn mini' }, '复制'))
            : h('div', { class: 'mp-code-badge mp-lan-badge' }, h('small', {}, '已连接房主'), h('strong', { class: 'mp-lan-url' }, joinedUrl)))
          : h('div', { class: 'mp-code-badge', ...pressable(() => copy(lob.roomCode, '房间码')), title: '点击复制房间码' },
            h('small', {}, '房间码'), h('strong', { class: 'mp-room-code' }, lob.roomCode), h('span', { class: 'btn mini' }, '复制'));
        const headerBar = h('div', { class: 'panel mp-room-head' },
          where,
          p2pHub ? h('span', { class: 'seat-pill mp-sig' }, sigText()) : null,
          lanRoom && isHost && lanUrls.length > 1 ? h('div', { class: 'mp-lan-urls' }, h('small', {}, '其他网卡：'),
            ...lanUrls.slice(1, 3).map((u) => h('button', { class: 'btn mini', onclick: () => copy(u, '地址') }, u))) : null,
          !lanRoom && isHost && lanUrls.length ? h('div', { class: 'mp-lan-urls' },
            h('small', {}, '同一局域网也可直连：'),
            ...lanUrls.slice(0, 2).map((u) => h('button', { class: 'btn mini', onclick: () => copy(u, '地址') }, u)),
          ) : null,
          h('span', { style: { flex: 1 } }),
          isHost && pickHostSave ? h('button', {
            class: 'btn',
            onclick: async () => {
              const saved = await pickHostSave();
              if (saved) activeClient.loadHostSave(saved);
            },
          }, lob.hasSave ? `已载入存档（${lob.saveSummary}）· 更换` : '载入存档续战') : (lob.hasSave ? h('span', { class: 'seat-pill' }, `续战存档：${lob.saveSummary}`) : null),
        );

        const cfgBar = h('div', { class: 'setup-mp mp-cfg-bar' },
          ...['初阵 Lv1', '群雄 Lv2', '霸王 Lv3'].map((label, idx) => h('button', {
            class: `btn ${cfg.level === idx ? 'on' : ''}`,
            disabled: !isHost || lob.hasSave,
            onclick: () => activeClient.updateHostConfig({ level: idx }),
          }, label)),
          h('button', {
            class: `btn ${cfg.preset === 'competitive' ? 'on' : ''}`,
            disabled: !isHost,
            onclick: () => activeClient.updateHostConfig({ preset: cfg.preset === 'competitive' ? 'coop' : 'competitive' }),
          }, cfg.preset === 'competitive' ? '竞技迷雾' : '合作共享视野'),
          h('button', {
            class: `btn ${cfg.victory === 'lastHuman' ? 'on' : ''}`,
            disabled: !isHost,
            onclick: () => activeClient.updateHostConfig({ victory: cfg.victory === 'unify' ? 'lastHuman' : 'unify' }),
          }, cfg.victory === 'lastHuman' ? '胜利：击败其余玩家' : '胜利：一统天下'),
          h('button', {
            class: 'btn',
            disabled: !isHost,
            onclick: () => {
              const seq = [90, 60, 120, 0];
              const next = seq[(seq.indexOf(cfg.turnSec) + 1) % seq.length];
              activeClient.updateHostConfig({ turnSec: next });
            },
          }, cfg.turnSec ? `回合限时：${cfg.turnSec}秒` : '回合限时：不限'),
          h('button', {
            class: `btn ${cfg.noWarDeath ? 'on' : ''}`,
            disabled: !isHost || lob.hasSave,
            onclick: () => activeClient.updateHostConfig({ noWarDeath: !cfg.noWarDeath }),
          }, '武将不战死'),
          h('button', {
            class: `btn ${cfg.warlike ? 'on' : ''}`,
            disabled: !isHost || lob.hasSave,
            onclick: () => activeClient.updateHostConfig({ warlike: !cfg.warlike }),
          }, '电脑好战'),
        );

        const rulersGrid = h('div', { class: 'rulers mp-rulers' }, ...lob.availableFactions.map((f) => {
          const fac = D.factions[f], o = D.officers[fac.ruler];
          const cs = D.cities.filter((c) => c.faction === f), offs = cs.reduce((a, c) => a + c.officers.length, 0);
          const owner = lob.members.find((m) => m.faction === f);
          const mine = owner?.id === activeClient.memberId;
          return h('div', {
            class: `panel ruler ${owner ? 'on' : ''} ${owner && !mine ? 'taken' : ''}`,
            'data-f': f,
            'data-seat': owner ? owner.name : null,
            style: { '--c': colorOf(f) },
            ...pressable(() => activeClient.claimFaction(mine ? null : f)),
          },
            figure(fac.ruler), h('i', { class: 'chip' }),
            h('div', { class: 'meta' },
              h('b', {}, G.name(fac.ruler)),
              h('div', { class: 'rstat' }, h('span', {}, '武', h('em', {}, o.war)), h('span', {}, '智', h('em', {}, o.int)), h('span', {}, '德', h('em', {}, o.virtue))),
              h('small', {}, `${cs.length}城 · ${offs}将`),
            ));
        }));

        const memberRows = h('div', { class: 'panel mp-members' },
          h('h4', {}, `房间成员（${lob.members.length}人 · 已选君主 ${claimedCount}人）`),
          ...lob.members.map((m) => h('div', { class: `mp-mrow ${m.id === activeClient.memberId ? 'me' : ''}` },
            h('span', { class: `mp-dot ${m.online ? 'on' : 'off'}` }),
            m.faction != null ? avatar(D.factions[m.faction].ruler) : null,
            h('b', {}, `${m.isHost ? '👑 ' : ''}${m.name}`),
            h('span', { class: 'mp-mrole' }, m.faction != null ? `${G.name(D.factions[m.faction].ruler)}军` : '观战席'),
            h('small', { class: 'mp-mready' }, m.isHost ? '房主' : m.ready ? '已准备 ✓' : '准备中'),
          )),
          h('button', {
            class: `btn mini ${activeClient.myFaction == null ? 'on' : ''}`,
            onclick: () => activeClient.claimFaction(null),
          }, activeClient.myFaction == null ? '当前：纯观战席' : '切为观战席'),
        );

        const chatInput = h('input', {
          class: 'mp-input',
          type: 'text',
          maxLength: 100,
          value: chatText,
          placeholder: '输入消息按回车发送…',
          oninput: (e) => { chatText = e.target.value; },
          onkeydown: (e) => {
            if (e.key === 'Enter' && chatText.trim()) {
              activeClient.sendChat(chatText.trim());
              chatText = ''; e.target.value = '';
            }
          },
        });
        const sideCol = h('div', { class: 'mp-side' },
          memberRows,
          h('div', { class: 'panel mp-chat' }, chatBox, chatInput),
        );
        drawChat();

        const canStart = isHost && (lob.hasSave ? claimedCount >= 1 : claimedCount >= 2);
        wrap.replaceChildren(
          headerBar,
          cfgBar,
          h('div', { class: 'mp-room-body' }, rulersGrid, sideCol),
          h('div', { class: 'setup-foot' },
            h('button', {
              class: 'btn',
              onclick: async () => {
                for (const u of unsubs) u();
                await cleanupAll();
                renderEntry();
              },
            }, '离开房间'),
            isHost
              ? h('button', {
                  class: 'btn primary mp-start-btn',
                  disabled: !canStart,
                  onclick: () => activeClient.startGame(),
                }, canStart ? `开始联机征战（${claimedCount}诸侯）` : '请至少 2 名玩家选择君主')
              : h('button', {
                  class: `btn ${me?.ready ? '' : 'primary'}`,
                  onclick: () => activeClient.setReady(!me?.ready),
                }, me?.ready ? '已准备 ✓（点击取消）' : '准备就绪'),
          ),
        );
      }

      drawRoom();
    }

    renderEntry();
    if (autoJoin?.autoStart) {
      if (tab === 'host') doCreateRoom();
      else if (joinCode) doJoinRoom();
    }
  });
}

// The online status in the strategy screen's top bar (it used to float at the bottom, over the command dock): the room code
// or, for a 局域网直连 room, the address; whose turn and the countdown; an offline seat's takeover (host); 观战; 退出联机.
// It lives in the top bar, so the HUD's layout (placeStrategyHud) makes room for it at any window size.
export function createOnlineStatusBar(session, { factionName, cityName, onLeave }) {
  const { client } = session;
  const el = h('div', { class: 'mp-online-bar' });
  let tickT = 0;
  const lan = session.via === 'ws';
  const where = () => (lan ? (session.host ? session.lanUrls?.[0] : session.joinedUrl) || '' : client.roomCode);

  const update = () => {
    const g = client.g, bar = document.querySelector('.topbar');
    if (!g || document.body.dataset.screen !== 'strategy' || !bar) {
      el.hidden = true;
      return;
    }
    if (el.parentNode !== bar) bar.append(el);
    el.hidden = false;
    const myF = client.myFaction;
    const myTurn = myF != null && g.current === myF && !client.liveWar;
    const leftSec = client.turnDeadline ? Math.max(0, Math.ceil((client.turnDeadline - Date.now()) / 1000)) : null;
    const curOffline = g.current != null && client.seatsOnline?.[g.current]?.online === false;
    const lw = client.liveWar;
    const canSpectate = lw && myF !== lw.attacker && myF !== lw.defender;

    // (DOM replaceChildren writes a null out as the text "null": the absent pills are left out, not passed)
    el.replaceChildren(...[
      h('span', { class: 'mp-pill code', title: lan ? '点击复制直连地址' : '点击复制房间码', onclick: () => navigator.clipboard?.writeText(where()).then(() => toast(`<strong>${lan ? '地址' : '房间码'}：${where()}</strong>`, 1800), () => {}) }, lan ? `局域网 ${where()}` : `联机 ${client.roomCode}`),
      h('span', { class: `mp-pill ${myTurn ? 'mine' : ''}` },
        myF == null ? '观战视角' : myTurn ? '轮到您执政' : g.current != null ? `等待 ${factionName(g.current)} 行动…` : '回合结算中'),
      leftSec != null ? h('span', { class: `mp-pill timer ${leftSec <= 15 ? 'warn' : ''}` }, `剩余 ${leftSec}s`) : null,
      curOffline ? h('span', { class: 'mp-pill warn' }, `${factionName(g.current)}离线`) : null,
      curOffline && client.isHost ? h('button', {
        class: 'btn mini',
        onclick: () => client.hostTakeover(g.current, 'ai_turn'),
      }, '电脑代管本轮') : null,
      canSpectate ? h('button', {
        class: 'btn mini primary mp-spec-btn',
        onclick: () => client.spectateWar(true),
      }, `⚔ 观战：${cityName(lw.city)}之战`) : null,
      h('button', {
        class: 'btn mini ghost',
        onclick: async () => {
          if (await confirmBox('退出联机', client.isHost ? '您是房主，退出将关闭当前联机房间（可先在己方城市保存记录）。确定退出吗？' : '确定离开联机房间返回标题吗？（稍后可用同一房间码重连续玩）')) {
            onLeave?.();
          }
        },
      }, '退出联机'),
    ].filter(Boolean));
  };

  tickT = setInterval(update, 1000);
  const unsubs = [
    client.on('STATE_SYNC', update),
    client.on('AI_TURN', update),
    client.on('GAME_EVENT', update),
  ];
  update();

  return {
    update,
    dispose() {
      clearInterval(tickT);
      for (const u of unsubs) u();
      el.remove();
    },
  };
}

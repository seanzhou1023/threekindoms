// Pluggable Zero-Server & Hybrid Transports for Online Multiplayer (Phase 2, Design §5.1 & Decision #3).
// Provides a unified HostHub / ClientPeer abstraction over:
//   1. Public-Internet Zero-Server P2P: WebRTC RTCDataChannel + Multi-Broker MQTT-over-WSS Signaling (6-char Room Code),
//      with automatic seamless MQTT packet-relay fallback when Symmetric NAT blocks UDP hole-punching, plus BroadcastChannel
//      fast-path for same-browser multi-tab play/testing.
//   2. Direct WebSocket Relay: LAN `ws://192.168.x.x:port`, `serve_mp.mjs`, or Cloudflare Quick Tunnel `wss://*.trycloudflare.com`,
//      automatically routing through `window.desktop.openRoomSocket` in Electron to avoid `app://game` mixed-content blocks [P0-6].
//   3. In-Memory Loopback (`createMemoryHub`) for deterministic unit tests.

const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // unambiguous 32-char alphabet (no 0/O/1/I)
export function generateRoomCode(len = 6) {
  const bytes = new Uint8Array(len);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let i = 0; i < len; i++) bytes[i] = Math.floor(Math.random() * 256);
  return [...bytes].map((b) => ROOM_CHARS[b % ROOM_CHARS.length]).join('');
}

export function randomHex(bytes = 16) {
  const arr = new Uint8Array(bytes);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(arr);
  else for (let i = 0; i < bytes; i++) arr[i] = Math.floor(Math.random() * 256);
  return [...arr].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const normalizeRoomCode = (s) => String(s ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

const DEFAULT_STUN = [
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.l.google.com:19302' },
];

const PUBLIC_MQTT_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
];

// Open a WebSocket that works both in standard browsers/Node and inside Electron's `app://game` (`secure: true`)
// when connecting to an unencrypted LAN `ws://192.168.x.x` address ([P0-6]).
export function openRawSocket(url, protocols) {
  const desk = globalThis.window?.desktop;
  if (desk?.openRoomSocket && /^ws:\/\/(?!127\.0\.0\.1\b|localhost\b)/i.test(url) && !protocols) {
    // Through the desktop shell (desktop/preload.js): one event callback in, plain send / close out.
    const on = {};
    let state = 0;
    const s = desk.openRoomSocket(url, (kind, payload) => {
      if (kind === 'open') { state = 1; on.open?.(); }
      else if (kind === 'message') on.message?.(payload);
      else if (kind === 'error') on.error?.(new Error('socket error'));
      else if (kind === 'close') { state = 3; on.close?.(); }
    });
    return {
      send: (data) => { if (state === 1) s.send(data); },
      close: () => { state = 3; s.close(); },
      get readyState() { return state; },
      set onopen(fn) { on.open = fn; },
      set onmessage(fn) { on.message = fn; },
      set onclose(fn) { on.close = fn; },
      set onerror(fn) { on.error = fn; },
    };
  }
  const ws = protocols ? new WebSocket(url, protocols) : new WebSocket(url);
  ws.binaryType = 'arraybuffer';
  return {
    send: (data) => { if (ws.readyState === 1) ws.send(data); },
    close: () => { try { ws.close(); } catch {} },
    get readyState() { return ws.readyState; },
    set onopen(fn) { ws.onopen = fn; },
    set onmessage(fn) { ws.onmessage = (e) => fn(e.data); },
    set onclose(fn) { ws.onclose = fn; },
    set onerror(fn) { ws.onerror = fn; },
  };
}

// ---------- Minimal Zero-Dependency MQTT 3.1.1 over WebSockets Client ----------
// Encodes/decodes CONNECT, CONNACK, SUBSCRIBE, PUBLISH (QoS 0), and PINGREQ in ~70 lines.
function encodeVarLen(n) {
  const out = [];
  do { let b = n & 0x7f; n >>>= 7; if (n > 0) b |= 0x80; out.push(b); } while (n > 0);
  return out;
}
function encodeUtf8Str(s) {
  const b = new TextEncoder().encode(s);
  return [(b.length >> 8) & 0xff, b.length & 0xff, ...b];
}
function mqttConnectPacket(clientId) {
  const body = [...encodeUtf8Str('MQTT'), 4, 0x02, 0, 45, ...encodeUtf8Str(clientId)];
  return new Uint8Array([0x10, ...encodeVarLen(body.length), ...body]);
}
function mqttSubPacket(pktId, topic) {
  const body = [(pktId >> 8) & 0xff, pktId & 0xff, ...encodeUtf8Str(topic), 0];
  return new Uint8Array([0x82, ...encodeVarLen(body.length), ...body]);
}
function mqttPubPacket(topic, text) {
  const t = encodeUtf8Str(topic), p = new TextEncoder().encode(text);
  const rem = t.length + p.length;
  const head = [0x30, ...encodeVarLen(rem), ...t];
  const out = new Uint8Array(head.length + p.length);
  out.set(head, 0); out.set(p, head.length);
  return out;
}

function connectMqttBroker(url, topic, onJson, onDown = null) {
  let ws = null, closed = false, pingT = 0, buf = new Uint8Array(0), ready = false, wasReady = false, lastRx = Date.now();
  let resolveReady;
  const readyP = new Promise((r) => { resolveReady = r; });
  try {
    ws = openRawSocket(url, 'mqtt');
  } catch {
    resolveReady(false);
    return { ready: readyP, publish: () => false, close: () => {} };
  }
  const timer = setTimeout(() => { if (!ready) resolveReady(false); }, 4500);
  ws.onopen = () => {
    ws.send(mqttConnectPacket(`tk-${randomHex(6)}`));
    pingT = setInterval(() => {
      if (closed || !ready) return;
      // A socket that went quiet without closing (sleep, a NAT that forgot it): no PINGRESP for over a minute, so drop it
      // and let keepMqttBroker connect afresh.
      if (Date.now() - lastRx > 70000) { try { ws.close(); } catch {} return; }
      ws.send(new Uint8Array([0xc0, 0x00]));
    }, 25000);
  };
  ws.onmessage = (raw) => {
    const chunk = raw instanceof Uint8Array ? raw : raw instanceof ArrayBuffer ? new Uint8Array(raw) : null;
    if (!chunk) return;
    lastRx = Date.now();
    const next = new Uint8Array(buf.length + chunk.length);
    next.set(buf, 0); next.set(chunk, buf.length); buf = next;
    while (buf.length >= 2) {
      const type = buf[0] >> 4;
      let mult = 1, len = 0, idx = 1;
      while (idx < buf.length) {
        const b = buf[idx++];
        len += (b & 0x7f) * mult;
        mult *= 128;
        if (!(b & 0x80)) break;
        if (idx >= buf.length) return; // wait for more bytes
      }
      if (buf.length < idx + len) return;
      const body = buf.slice(idx, idx + len);
      buf = buf.slice(idx + len);
      if (type === 2) { // CONNACK
        ws.send(mqttSubPacket(1, topic));
      } else if (type === 9) { // SUBACK
        ready = true; wasReady = true; clearTimeout(timer); resolveReady(true);
      } else if (type === 3) { // PUBLISH QoS 0
        const tLen = (body[0] << 8) | body[1];
        const text = new TextDecoder().decode(body.slice(2 + tLen));
        try { onJson(JSON.parse(text)); } catch {}
      }
    }
  };
  ws.onerror = () => { clearTimeout(timer); resolveReady(false); };
  ws.onclose = () => { ready = false; clearInterval(pingT); clearTimeout(timer); resolveReady(false); if (wasReady && !closed) { closed = true; onDown?.(); } };
  return {
    ready: readyP,
    get connected() { return ready; },
    publish(obj) {
      if (!ready || closed) return false;
      try { ws.send(mqttPubPacket(topic, JSON.stringify(obj))); return true; } catch { return false; }
    },
    close() { closed = true; ready = false; clearInterval(pingT); clearTimeout(timer); ws?.close(); },
  };
}

// A broker link that keeps itself up for the life of the room: a public broker drops idle or long-lived sockets now and
// then (a room created on one PC was no longer reachable a few minutes later, 2026-12-06), so it reconnects with a growing
// pause (1 s … 15 s) and resends what was published while it was down (a short outbox: signalling repeats itself, but
// relayed game data must not be lost).
function keepMqttBroker(url, topic, onJson) {
  let link = null, closed = false, wait = 1000, retryT = 0, firstReady = null;
  const outbox = [];
  const open = () => {
    if (closed) return;
    const l = connectMqttBroker(url, topic, onJson, () => { if (link === l && !closed) { retryT = setTimeout(open, wait); wait = Math.min(15000, wait * 2); } });
    link = l;
    l.ready.then((ok) => {
      if (link !== l) return;
      firstReady?.(ok); firstReady = null;
      if (ok) { wait = 1000; while (outbox.length && l.publish(outbox[0])) outbox.shift(); }
      else if (!closed) { l.close(); clearTimeout(retryT); retryT = setTimeout(open, wait); wait = Math.min(15000, wait * 2); }
    });
  };
  const ready = new Promise((r) => { firstReady = r; });
  open();
  return {
    ready,
    get connected() { return !!link?.connected; },
    publish(obj) {
      if (closed) return false;
      if (link?.publish(obj)) return true;
      outbox.push(obj); if (outbox.length > 200) outbox.shift();
      return false;
    },
    close() { closed = true; clearTimeout(retryT); link?.close(); },
  };
}

// Multi-channel signaling bus: fans out across BroadcastChannel (instant local tabs) + public MQTT-over-WSS brokers,
// deduplicating messages by `mid`.
function createSignalBus(roomCode, { brokers = PUBLIC_MQTT_BROKERS } = {}) {
  const code = normalizeRoomCode(roomCode);
  const topic = `tk-hd2d/v1/${code}`;
  const seen = new Set();
  const handlers = new Set();
  const deliver = (msg) => {
    if (!msg || typeof msg !== 'object' || !msg.mid || seen.has(msg.mid)) return;
    seen.add(msg.mid);
    if (seen.size > 2000) { const first = seen.values().next().value; seen.delete(first); }
    for (const fn of handlers) fn(msg);
  };
  const bc = typeof BroadcastChannel === 'function' ? new BroadcastChannel(topic) : null;
  if (bc) bc.onmessage = (e) => deliver(e.data);
  const clients = (brokers || []).map((u) => keepMqttBroker(u, topic, deliver));
  return {
    ready: Promise.all(clients.map((c) => c.ready)).then((rs) => rs.some(Boolean) || !!bc),
    hasRemoteBroker: () => clients.some((c) => c.connected),
    brokerStatus: () => ({ up: clients.filter((c) => c.connected).length, total: clients.length }),
    send(payload) {
      const msg = { ...payload, mid: `${randomHex(6)}-${Date.now().toString(36)}` };
      seen.add(msg.mid);
      try { bc?.postMessage(msg); } catch {}
      for (const c of clients) c.publish(msg);
    },
    onMessage(fn) { handlers.add(fn); return () => handlers.delete(fn); },
    close() { handlers.clear(); try { bc?.close(); } catch {} for (const c of clients) c.close(); },
  };
}

// ---------- 1. Public-Internet Zero-Server P2P Hub & Client (WebRTC + Seamless Signal-Relay Fallback) ----------
export async function createP2PHub({ roomCode = generateRoomCode(), brokers = PUBLIC_MQTT_BROKERS, iceServers = DEFAULT_STUN } = {}) {
  const code = normalizeRoomCode(roomCode);
  const bus = createSignalBus(code, { brokers });
  await bus.ready;
  const peers = new Map(); // peerId -> peer wrapper
  const peerListeners = new Set();
  let closed = false;

  function ensurePeer(peerId) {
    if (peers.has(peerId)) return peers.get(peerId);
    const msgHandlers = new Set(), closeHandlers = new Set();
    let dc = null, pc = null, alive = true, announced = false;
    const announce = () => {
      if (announced) return;
      announced = true;
      for (const fn of peerListeners) fn(peer);
    };
    const peer = {
      id: peerId,
      get transportKind() { return dc?.readyState === 'open' ? 'webrtc' : 'relay'; },
      send(obj) {
        if (!alive || closed) return;
        const raw = JSON.stringify(obj);
        if (dc?.readyState === 'open') { try { dc.send(raw); return; } catch {} }
        bus.send({ to: peerId, from: 'host', kind: 'DATA', data: obj });
      },
      onMessage(fn) { msgHandlers.add(fn); return () => msgHandlers.delete(fn); },
      onClose(fn) { closeHandlers.add(fn); return () => closeHandlers.delete(fn); },
      close() {
        if (!alive) return;
        alive = false;
        peers.delete(peerId);
        bus.send({ to: peerId, from: 'host', kind: 'BYE' });
        try { dc?.close(); } catch {}
        try { pc?.close(); } catch {}
        for (const fn of closeHandlers) fn();
      },
      _deliver(obj) { if (alive) { announce(); for (const fn of msgHandlers) fn(obj); } },
      _attachRtc(offerSdp) {
        if (typeof RTCPeerConnection !== 'function') {
          bus.send({ to: peerId, from: 'host', kind: 'RELAY_READY' });
          announce();
          return;
        }
        try { pc?.close(); } catch {}
        pc = new RTCPeerConnection({ iceServers });
        pc.onicecandidate = (e) => { if (e.candidate) bus.send({ to: peerId, from: 'host', kind: 'ICE', candidate: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate }); };
        pc.ondatachannel = (e) => {
          dc = e.channel;
          dc.onopen = () => announce();
          dc.onmessage = (ev) => { try { peer._deliver(JSON.parse(ev.data)); } catch {} };
          dc.onclose = () => { dc = null; };
        };
        pc.setRemoteDescription(offerSdp)
          .then(() => pc.createAnswer())
          .then((ans) => pc.setLocalDescription(ans).then(() => bus.send({ to: peerId, from: 'host', kind: 'ANSWER', sdp: pc.localDescription })))
          .catch(() => { bus.send({ to: peerId, from: 'host', kind: 'RELAY_READY' }); announce(); });
      },
      _addIce(cand) { if (pc && cand) pc.addIceCandidate(cand).catch(() => {}); },
    };
    peers.set(peerId, peer);
    return peer;
  }

  bus.onMessage((msg) => {
    if (closed || msg.to !== 'host' || !msg.from) return;
    if (msg.kind === 'DISCOVER') {
      bus.send({ to: msg.from, from: 'host', kind: 'HERE' });
      return;
    }
    const peer = ensurePeer(msg.from);
    if (msg.kind === 'OFFER') peer._attachRtc(msg.sdp);
    else if (msg.kind === 'RELAY_OPEN') { bus.send({ to: msg.from, from: 'host', kind: 'RELAY_READY' }); peer._deliver(msg.hello ?? null); }
    else if (msg.kind === 'ICE') peer._addIce(msg.candidate);
    else if (msg.kind === 'DATA' && msg.data) peer._deliver(msg.data);
    else if (msg.kind === 'BYE') peer.close();
  });

  return {
    roomCode: code,
    mode: 'p2p',
    hasPublicSignal: bus.hasRemoteBroker,
    signalStatus: bus.brokerStatus,
    onPeer(fn) { peerListeners.add(fn); return () => peerListeners.delete(fn); },
    close() {
      closed = true;
      for (const p of [...peers.values()]) p.close();
      bus.close();
    },
  };
}

export async function connectP2PRoom(roomCode, { brokers = PUBLIC_MQTT_BROKERS, iceServers = DEFAULT_STUN, timeoutMs = 10000 } = {}) {
  const code = normalizeRoomCode(roomCode);
  const peerId = `p-${randomHex(6)}`;
  const bus = createSignalBus(code, { brokers });
  await bus.ready;
  const msgHandlers = new Set(), closeHandlers = new Set();
  let dc = null, pc = null, closed = false, connected = false;

  const client = {
    id: peerId,
    roomCode: code,
    get transportKind() { return dc?.readyState === 'open' ? 'webrtc' : 'relay'; },
    send(obj) {
      if (closed) return;
      const raw = JSON.stringify(obj);
      if (dc?.readyState === 'open') { try { dc.send(raw); return; } catch {} }
      bus.send({ to: 'host', from: peerId, kind: 'DATA', data: obj });
    },
    onMessage(fn) { msgHandlers.add(fn); return () => msgHandlers.delete(fn); },
    onClose(fn) { closeHandlers.add(fn); return () => closeHandlers.delete(fn); },
    close() {
      if (closed) return;
      closed = true;
      bus.send({ to: 'host', from: peerId, kind: 'BYE' });
      try { dc?.close(); } catch {}
      try { pc?.close(); } catch {}
      bus.close();
      for (const fn of closeHandlers) fn();
    },
  };

  await new Promise((resolve, reject) => {
    let foundHost = false;
    const failTimer = setTimeout(() => {
      if (!connected) { client.close(); reject(new Error(`未能找到房间 ${code}（请确认房主已建房且房间码无误）`)); }
    }, timeoutMs);
    let relayFallbackT = 0;
    const markOpen = () => {
      if (connected) return;
      connected = true;
      clearTimeout(failTimer);
      clearTimeout(relayFallbackT);
      resolve(client);
    };

    bus.onMessage((msg) => {
      if (closed || msg.to !== peerId || msg.from !== 'host') return;
      if (msg.kind === 'HERE' && !foundHost) {
        foundHost = true;
        if (typeof RTCPeerConnection === 'function') {
          pc = new RTCPeerConnection({ iceServers });
          dc = pc.createDataChannel('tk-mp', { ordered: true });
          dc.onopen = () => markOpen();
          dc.onmessage = (ev) => { try { const d = JSON.parse(ev.data); for (const fn of msgHandlers) fn(d); } catch {} };
          dc.onclose = () => { dc = null; };
          pc.onicecandidate = (e) => { if (e.candidate) bus.send({ to: 'host', from: peerId, kind: 'ICE', candidate: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate }); };
          pc.createOffer()
            .then((off) => pc.setLocalDescription(off))
            .then(() => bus.send({ to: 'host', from: peerId, kind: 'OFFER', sdp: pc.localDescription }))
            .catch(() => bus.send({ to: 'host', from: peerId, kind: 'RELAY_OPEN' }));
          // Seamless Symmetric-NAT fallback: if UDP DataChannel doesn't open in 4.5s, use signaling relay immediately!
          relayFallbackT = setTimeout(() => { if (!connected) bus.send({ to: 'host', from: peerId, kind: 'RELAY_OPEN' }); }, 4500);
        } else {
          bus.send({ to: 'host', from: peerId, kind: 'RELAY_OPEN' });
        }
      } else if (msg.kind === 'ANSWER' && pc) {
        pc.setRemoteDescription(msg.sdp).catch(() => {});
      } else if (msg.kind === 'ICE' && pc) {
        pc.addIceCandidate(msg.candidate).catch(() => {});
      } else if (msg.kind === 'RELAY_READY') {
        markOpen();
      } else if (msg.kind === 'DATA' && msg.data) {
        markOpen();
        for (const fn of msgHandlers) fn(msg.data);
      } else if (msg.kind === 'BYE') {
        client.close();
      }
    });

    bus.send({ to: 'host', from: peerId, kind: 'DISCOVER' });
    const retryT = setInterval(() => {
      if (closed || foundHost) return clearInterval(retryT);
      bus.send({ to: 'host', from: peerId, kind: 'DISCOVER' });
    }, 1200);
  });

  return client;
}

// ---------- 2. Direct WebSocket Relay Hub & Client (LAN ws://, serve_mp.mjs, or Quick Tunnel wss://) ----------
export async function createWsRelayHub(wsUrl, { roomCode = generateRoomCode(), timeoutMs = 8000 } = {}) {
  const code = normalizeRoomCode(roomCode);
  const sock = openRawSocket(wsUrl);
  const peers = new Map();
  const peerListeners = new Set();
  let closed = false;

  await new Promise((resolve, reject) => {
    const t = setTimeout(() => { sock.close(); reject(new Error(`连接联机中继 ${wsUrl} 超时`)); }, timeoutMs);
    sock.onopen = () => {
      sock.send(JSON.stringify({ _relay: 'HOST', room: code }));
    };
    sock.onmessage = (raw) => {
      let msg; try { msg = JSON.parse(typeof raw === 'string' ? raw : new TextDecoder().decode(raw)); } catch { return; }
      if (msg._relay === 'HOST_OK') { clearTimeout(t); resolve(); return; }
      if (msg._relay === 'HOST_ERR') { clearTimeout(t); sock.close(); reject(new Error(msg.error || '房间码已被占用')); return; }
      if (msg._relay === 'PEER_OPEN') {
        const peerId = msg.peerId;
        const msgHandlers = new Set(), closeHandlers = new Set();
        const peer = {
          id: peerId,
          transportKind: 'ws',
          send: (obj) => { if (!closed) sock.send(JSON.stringify({ _relay: 'TO_PEER', peerId, data: obj })); },
          onMessage: (fn) => { msgHandlers.add(fn); return () => msgHandlers.delete(fn); },
          onClose: (fn) => { closeHandlers.add(fn); return () => closeHandlers.delete(fn); },
          close: () => {
            if (!peers.delete(peerId)) return;
            sock.send(JSON.stringify({ _relay: 'KICK_PEER', peerId }));
            for (const fn of closeHandlers) fn();
          },
          _deliver: (d) => { for (const fn of msgHandlers) fn(d); },
          _closed: () => { if (peers.delete(peerId)) for (const fn of closeHandlers) fn(); },
        };
        peers.set(peerId, peer);
        for (const fn of peerListeners) fn(peer);
      } else if (msg._relay === 'FROM_PEER') {
        peers.get(msg.peerId)?._deliver(msg.data);
      } else if (msg._relay === 'PEER_CLOSED') {
        peers.get(msg.peerId)?._closed();
      }
    };
    sock.onerror = () => { clearTimeout(t); reject(new Error(`无法连接 ${wsUrl}`)); };
    sock.onclose = () => {
      clearTimeout(t);
      closed = true;
      for (const p of [...peers.values()]) p._closed();
    };
  });

  return {
    roomCode: code,
    wsUrl,
    mode: 'ws',
    onPeer(fn) { peerListeners.add(fn); return () => peerListeners.delete(fn); },
    close() {
      if (closed) return;
      closed = true;
      sock.close();
      for (const p of [...peers.values()]) p._closed();
    },
  };
}

export async function connectWsRelayRoom(wsUrl, roomCode = '', { timeoutMs = 8000 } = {}) {
  let code = normalizeRoomCode(roomCode); // empty: the relay's only room (a LAN host's)
  const sock = openRawSocket(wsUrl);
  const msgHandlers = new Set(), closeHandlers = new Set();
  let closed = false, peerId = null, joined = false;

  await new Promise((resolve, reject) => {
    const t = setTimeout(() => { sock.close(); reject(new Error(`连接 ${wsUrl} 超时（请确认地址无误、房主仍在房间里，且房主电脑的防火墙已允许本游戏）`)); }, timeoutMs);
    sock.onopen = () => {
      sock.send(JSON.stringify({ _relay: 'JOIN', room: code }));
    };
    sock.onmessage = (raw) => {
      let msg; try { msg = JSON.parse(typeof raw === 'string' ? raw : new TextDecoder().decode(raw)); } catch { return; }
      if (msg._relay === 'JOIN_OK') { peerId = msg.peerId; code = normalizeRoomCode(msg.room) || code; joined = true; clearTimeout(t); resolve(); return; }
      if (msg._relay === 'JOIN_ERR') { clearTimeout(t); sock.close(); reject(new Error(msg.error || `房间 ${code} 不存在`)); return; }
      if (msg._relay === 'DATA') { for (const fn of msgHandlers) fn(msg.data); }
    };
    sock.onerror = () => { clearTimeout(t); reject(new Error(`无法连接 ${wsUrl}`)); };
    sock.onclose = () => {
      clearTimeout(t);
      if (!joined) reject(new Error(`无法连接 ${wsUrl}`));
      if (!closed) { closed = true; for (const fn of closeHandlers) fn(); }
    };
  });

  return {
    id: peerId,
    roomCode: code,
    wsUrl,
    transportKind: 'ws',
    send(obj) { if (!closed) sock.send(JSON.stringify({ _relay: 'TO_HOST', data: obj })); },
    onMessage(fn) { msgHandlers.add(fn); return () => msgHandlers.delete(fn); },
    onClose(fn) { closeHandlers.add(fn); return () => closeHandlers.delete(fn); },
    close() { if (closed) return; closed = true; sock.close(); for (const fn of closeHandlers) fn(); },
  };
}

// ---------- 3. In-Memory Loopback Hub (Unit Tests & Host Self-Client) ----------
export function createMemoryHub(roomCode = 'LOCAL0') {
  const peerListeners = new Set();
  const peers = new Set();
  let nextId = 1, closed = false;
  return {
    roomCode,
    mode: 'memory',
    onPeer(fn) { peerListeners.add(fn); return () => peerListeners.delete(fn); },
    connect() {
      if (closed) throw new Error('hub closed');
      const id = `mem-${nextId++}`;
      const hostMsg = new Set(), hostClose = new Set();
      const cliMsg = new Set(), cliClose = new Set();
      let open = true;
      const hostPeer = {
        id,
        transportKind: 'memory',
        send: (obj) => { if (!open) return; const copy = structuredClone(obj); queueMicrotask(() => { for (const fn of cliMsg) fn(copy); }); },
        onMessage: (fn) => { hostMsg.add(fn); return () => hostMsg.delete(fn); },
        onClose: (fn) => { hostClose.add(fn); return () => hostClose.delete(fn); },
        close: () => { if (!open) return; open = false; peers.delete(hostPeer); queueMicrotask(() => { for (const fn of hostClose) fn(); for (const fn of cliClose) fn(); }); },
      };
      const cliPeer = {
        id,
        roomCode,
        transportKind: 'memory',
        send: (obj) => { if (!open) return; const copy = structuredClone(obj); queueMicrotask(() => { for (const fn of hostMsg) fn(copy); }); },
        onMessage: (fn) => { cliMsg.add(fn); return () => cliMsg.delete(fn); },
        onClose: (fn) => { cliClose.add(fn); return () => cliClose.delete(fn); },
        close: () => hostPeer.close(),
      };
      peers.add(hostPeer);
      for (const fn of peerListeners) fn(hostPeer);
      return cliPeer;
    },
    close() { closed = true; for (const p of [...peers]) p.close(); },
  };
}

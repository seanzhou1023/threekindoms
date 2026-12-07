// Zero-dependency RFC 6455 WebSocket multi-room relay server for LAN & Cloudflare Quick Tunnel play.
// Shared by Electron (`desktop/main.js`) and standalone Node CLI (`server/serve_mp.mjs`).
// Multiplexes rooms by 6-char `room` code: one Host (`_relay: 'HOST'`) and N Peers (`_relay: 'JOIN'`) per room.
const http = require('node:http');
const crypto = require('node:crypto');
const os = require('node:os');

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

function encodeWsFrame(opcode, payloadBuf) {
  const len = payloadBuf.length;
  let head;
  if (len < 126) {
    head = Buffer.from([0x80 | opcode, len]);
  } else if (len < 65536) {
    head = Buffer.alloc(4);
    head[0] = 0x80 | opcode;
    head[1] = 126;
    head.writeUInt16BE(len, 2);
  } else {
    head = Buffer.alloc(10);
    head[0] = 0x80 | opcode;
    head[1] = 127;
    head.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([head, payloadBuf]);
}

function attachWsConnection(socket, { onText, onClose }) {
  let buf = Buffer.alloc(0);
  let fragOp = 0;
  let frags = [];
  let closed = false;

  const sendText = (str) => {
    if (closed || socket.destroyed) return;
    socket.write(encodeWsFrame(0x1, Buffer.from(str, 'utf8')));
  };
  const close = () => {
    if (closed) return;
    closed = true;
    try { socket.write(encodeWsFrame(0x8, Buffer.alloc(0))); } catch {}
    try { socket.destroy(); } catch {}
    onClose?.();
  };

  socket.setNoDelay(true);
  socket.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const b0 = buf[0], b1 = buf[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let off = 2;
      if (len === 126) {
        if (buf.length < 4) return;
        len = buf.readUInt16BE(2); off = 4;
      } else if (len === 127) {
        if (buf.length < 10) return;
        const big = buf.readBigUInt64BE(2);
        if (big > 16n * 1024n * 1024n) { close(); return; }
        len = Number(big); off = 10;
      }
      const maskLen = masked ? 4 : 0;
      if (buf.length < off + maskLen + len) return;
      const mask = masked ? buf.subarray(off, off + 4) : null;
      const data = Buffer.from(buf.subarray(off + maskLen, off + maskLen + len));
      buf = buf.subarray(off + maskLen + len);
      if (mask) for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];

      if (opcode === 0x8) { close(); return; }
      if (opcode === 0x9) { if (!closed && !socket.destroyed) socket.write(encodeWsFrame(0xA, data)); continue; }
      if (opcode === 0xA) continue;
      if (opcode === 0x1 || opcode === 0x2) {
        if (fin) {
          if (opcode === 0x1) onText?.(data.toString('utf8'));
        } else {
          fragOp = opcode; frags = [data];
        }
      } else if (opcode === 0x0 && fragOp) {
        frags.push(data);
        if (fin) {
          const full = Buffer.concat(frags);
          if (fragOp === 0x1) onText?.(full.toString('utf8'));
          fragOp = 0; frags = [];
        }
      }
    }
  });
  socket.on('error', () => close());
  socket.on('close', () => close());
  socket.on('end', () => close());
  return { sendText, close };
}

function listLanIps() {
  const ifs = os.networkInterfaces();
  const out = [];
  for (const list of Object.values(ifs)) {
    for (const info of list || []) {
      if (info.family === 'IPv4' && !info.internal) out.push(info.address);
    }
  }
  return out;
}

function startRelayServer({ port = 0, host = '0.0.0.0' } = {}) {
  const rooms = new Map(); // code -> { hostConn, peers: Map<peerId, conn> }
  const allConns = new Set();
  let nextSeq = 1;

  const server = http.createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
      res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
      return;
    }
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Three Kingdoms HD-2D Multiplayer Relay Ready\n');
  });

  server.on('upgrade', (req, socket) => {
    const key = req.headers['sec-websocket-key'];
    if (!key) { socket.destroy(); return; }
    const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );

    let role = null, roomCode = null, myPeerId = null;
    // A room may be named in the address too (ws://host:port/ROOMCODE).
    const pathRoom = decodeURIComponent((req.url || '').split('?')[0].replace(/^\/+/, '')).trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    const conn = attachWsConnection(socket, {
      onText(raw) {
        let msg; try { msg = JSON.parse(raw); } catch { return; }
        if (!role) {
          let code = String(msg.room ?? '').trim().toUpperCase() || pathRoom;
          // A guest who has only the address (LAN direct): the relay's one room. The desktop's own relay only ever has one.
          if (!code && msg._relay === 'JOIN') {
            if (rooms.size === 1) code = rooms.keys().next().value;
            else {
              conn.sendText(JSON.stringify({ _relay: 'JOIN_ERR', error: rooms.size ? '这个地址上有多个房间，请向房主要房间码' : '这个地址上还没有房间（房主可能已关闭房间）' }));
              conn.close();
              return;
            }
          }
          if (!code) { conn.sendText(JSON.stringify({ _relay: 'JOIN_ERR', error: '缺少房间码' })); conn.close(); return; }
          if (msg._relay === 'HOST') {
            if (rooms.has(code)) {
              conn.sendText(JSON.stringify({ _relay: 'HOST_ERR', error: `房间码 ${code} 已存在` }));
              conn.close();
              return;
            }
            role = 'host'; roomCode = code;
            rooms.set(code, { hostConn: conn, peers: new Map() });
            conn.sendText(JSON.stringify({ _relay: 'HOST_OK', room: code }));
          } else if (msg._relay === 'JOIN') {
            const room = rooms.get(code);
            if (!room) {
              conn.sendText(JSON.stringify({ _relay: 'JOIN_ERR', error: `未找到房间 ${code}` }));
              conn.close();
              return;
            }
            role = 'peer'; roomCode = code; myPeerId = `ws-${nextSeq++}`;
            room.peers.set(myPeerId, conn);
            conn.sendText(JSON.stringify({ _relay: 'JOIN_OK', room: code, peerId: myPeerId }));
            room.hostConn.sendText(JSON.stringify({ _relay: 'PEER_OPEN', peerId: myPeerId }));
          }
          return;
        }
        const room = rooms.get(roomCode);
        if (!room) return;
        if (role === 'host') {
          if (msg._relay === 'TO_PEER') {
            const p = room.peers.get(msg.peerId);
            if (p) p.sendText(JSON.stringify({ _relay: 'DATA', data: msg.data }));
          } else if (msg._relay === 'KICK_PEER') {
            const p = room.peers.get(msg.peerId);
            room.peers.delete(msg.peerId);
            p?.close();
          }
        } else if (role === 'peer') {
          if (msg._relay === 'TO_HOST') {
            room.hostConn.sendText(JSON.stringify({ _relay: 'FROM_PEER', peerId: myPeerId, data: msg.data }));
          }
        }
      },
      onClose() {
        allConns.delete(conn);
        if (!roomCode) return;
        const room = rooms.get(roomCode);
        if (!room) return;
        if (role === 'host') {
          rooms.delete(roomCode);
          for (const p of room.peers.values()) p.close();
        } else if (role === 'peer' && myPeerId && room.peers.delete(myPeerId)) {
          room.hostConn.sendText(JSON.stringify({ _relay: 'PEER_CLOSED', peerId: myPeerId }));
        }
      },
    });
    allConns.add(conn);
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      const actualPort = server.address().port;
      resolve({
        port: actualPort,
        ips: listLanIps(),
        urls: listLanIps().map((ip) => `ws://${ip}:${actualPort}`),
        close: () => new Promise((r) => {
          for (const c of [...allConns]) c.close();
          allConns.clear();
          rooms.clear();
          server.closeAllConnections?.();
          server.close(() => r());
        }),
      });
    });
  });
}

module.exports = { startRelayServer, listLanIps };

#!/usr/bin/env node
// Standalone LAN / Quick-Tunnel WebSocket Relay Server for Three Kingdoms HD-2D Online Multiplayer.
// Usage:
//   node hd2d-mvp/server/serve_mp.mjs [port]        (default port: 8678)
// Public tunnel (optional, zero account required):
//   cloudflared tunnel --url http://127.0.0.1:8678
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { startRelayServer } = require('../desktop/ws_relay.js');

const port = Number(process.argv[2] || process.env.PORT || 8678);
const srv = await startRelayServer({ port, host: '0.0.0.0' });
console.log(`[三国 HD-2D 联机中继] 已启动，监听端口 ${srv.port}`);
console.log(`  本机地址: ws://127.0.0.1:${srv.port}`);
for (const u of srv.urls) console.log(`  局域网地址: ${u}`);
console.log(`  公网穿透(可选): 运行 cloudflared tunnel --url http://127.0.0.1:${srv.port} 并使用生成的 wss://*.trycloudflare.com 地址`);

const stop = () => srv.close().then(() => process.exit(0));
process.once('SIGINT', stop);
process.once('SIGTERM', stop);

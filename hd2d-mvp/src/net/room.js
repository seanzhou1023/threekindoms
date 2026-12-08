// Authoritative Online Multiplayer Room Engine (`RoomHost` & `RoomClient`, Phase 2 Design §5.1–§5.3).
// Runs identically inside the Host player's Browser / Electron page OR inside headless Node tests / CLI.
// Canonical `g` (and `g.seed`), `Field`, `Tactical`, and `Duel` live ONLY inside `RoomHost`; every player
// (including Host's UI) interacts through `RoomClient`, receiving fog- and seed-redacted projections.
import * as G from '../core/game.js';
import * as B from '../core/batch.js';
import { aiTurn, aiDomestic } from '../core/ai.js';
import { setupWar, occupyEmpty, resolveWar, loserQueue, winnerQueue, retreatOptions } from '../core/warcore.js';
import { Field, ATTACK_COST, STRATS } from '../core/field.js';
import { KINDS, COMMANDS, TACTICS, FORMATIONS } from '../core/tactical.js';
import { computePackHash, projectGame, projectWar, projectTactical } from './project.js';
import { randomHex } from './transport.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function defaultPlacement(g, w, res, side, excludeCities = null) {
  const lost = res.loser === side, f = side === 'att' ? w.attacker : w.defender;
  const queue = lost ? loserQueue(res) : winnerQueue(res);
  const rawOpts = retreatOptions(g, w, f).filter((c) => !excludeCities?.has(c));
  const opts = lost ? rawOpts : [w.city, ...rawOpts];
  if (!queue.length || !opts.length || (!lost && queue.length <= 10)) return null;
  const base = Object.fromEntries(opts.map((n) => [n, (n === w.city ? 0 : g.cities[n].officers.length) + res.retreated.filter((x) => x.city === n).length]));
  if (!opts.some((n) => base[n] < 10)) return null;
  const pick = {}, used = { ...base };
  const order = [...opts].sort((a, b) => (b === w.city) - (a === w.city) || (b === w.from) - (a === w.from) || (g.cities[b].faction === f) - (g.cities[a].faction === f) || base[a] - base[b]);
  for (const id of queue) {
    const n = order.find((c) => used[c] < 10);
    pick[id] = n ?? (G.isRuler(g, id) ? order[0] : 'ronin');
    if (n != null) used[n]++;
  }
  return pick;
}

function redactStratRun(run, stratId, viewerSide, casterSide) {
  if (!run) return run;
  // [P1-3] Hide 十面埋伏 details from opponent and spectators when cast.
  if (stratId === 11 && viewerSide !== casterSide) {
    return {
      ...run,
      secretAmbush: true,
      steps: (run.steps || []).map((s) => ({ ...s, lines: [], hits: [] })),
    };
  }
  return structuredClone({
    ...run,
    steps: (run.steps || []).map((s) => ({
      hit: s.hit,
      lines: [...(s.lines || [])],
      hits: (s.hits || []).map((h) => ({ id: h.u?.id ?? h.id, hp: h.hp ?? 0, rice: h.rice ?? 0, soldiers: h.soldiers ?? 0 })),
    })),
  });
}

export class RoomHost {
  constructor({ roomCode, packHash = null, hubs = [], config = {}, fastTest = false } = {}) {
    this.roomCode = roomCode;
    this.packHash = packHash;
    this.fastTest = fastTest;
    this.hubs = [];
    this.members = new Map(); // memberId -> { id, token, name, faction, ready, online, isHost, peer, spectatingWar }
    this.byToken = new Map(); // seatToken -> member
    this.phase = 'lobby'; // 'lobby' | 'campaign' | 'ended'
    this.config = {
      level: 1,
      cheat: false,
      preset: 'competitive', // 'competitive' | 'coop'
      victory: 'unify',      // 'unify' | 'lastHuman'
      turnSec: 90,          // 0 (off) | 60 | 90 | 120
      ageless: false,
      noWarDeath: false,
      sangu: false,
      freeSave: true,
      warlike: false,
      noStudy: false,
      ...config,
    };
    this.loadedSave = null;
    this.g = null;
    this.turnDeadline = null;
    this.turnResolver = null;
    this.turnTimer = 0;
    this.pendingPrompts = new Map(); // promptId -> { memberId, faction, side, payload, resolve, timer }
    this.pendingCost = null;
    this.pendingHire = null;
    this.pendingAiAlly = null;
    this.allyAskedTurn = new Map();
    this.aiTakeoverOnce = new Set();
    this.warCtx = null; // active online war controller
    this.tacticalCtx = null; // active online tactical controller
    this.closed = false;

    for (const h of hubs) this.attachHub(h);
  }

  async init() {
    if (!this.packHash) this.packHash = await computePackHash();
    return this;
  }

  attachHub(hub) {
    if (!hub) return;
    this.hubs.push(hub);
    hub.onPeer((peer) => this._handlePeer(peer));
  }

  exportSave() {
    return this.g ? structuredClone(this.g) : null;
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    if (this.g && !this.g.over) this.g.over = { type: 'closed' };
    clearTimeout(this.turnTimer);
    if (this.warCtx) {
      clearTimeout(this.warCtx._deployTimer);
      clearTimeout(this.warCtx._turnTimer);
      this.warCtx.deployDoneResolve?.();
      this.warCtx.turnResolve?.();
    }
    if (this.tacticalCtx) {
      clearTimeout(this.tacticalCtx._formTimer);
      clearTimeout(this.tacticalCtx._openTimer);
      this.tacticalCtx.formResolve?.();
      this.tacticalCtx.wakeResolve?.();
    }
    this.turnResolver?.('closed');
    for (const p of this.pendingPrompts.values()) { clearTimeout(p.timer); p.resolve(p.fallback); }
    this.pendingPrompts.clear();
    for (const h of this.hubs) { try { h.close(); } catch {} }
  }

  _lobbySnapshot() {
    const D = G.data();
    const houses = [4, 2, 3, 1, 6, 5, 0, ...(D?.factions?.slice(8).map((f) => f.id) ?? [])];
    const saveFactions = this.loadedSave ? G.aliveHumans(this.loadedSave) : null;
    return {
      roomCode: this.roomCode,
      phase: this.phase,
      packHash: this.packHash,
      config: { ...this.config },
      hasSave: !!this.loadedSave,
      saveSummary: this.loadedSave ? `${this.loadedSave.year}年${this.loadedSave.month + 1}月` : null,
      availableFactions: saveFactions ?? houses,
      members: [...this.members.values()].map((m) => ({
        id: m.id,
        name: m.name,
        faction: m.faction,
        ready: m.ready,
        online: m.online,
        isHost: m.isHost,
        transport: m.peer?.transportKind ?? 'offline',
      })),
    };
  }

  _broadcastLobby() {
    const snap = this._lobbySnapshot();
    for (const m of this.members.values()) {
      if (m.online && m.peer) m.peer.send({ type: 'LOBBY_STATE', lobby: snap, myId: m.id, myFaction: m.faction });
    }
  }

  _memberOfFaction(f) {
    if (f == null) return null;
    for (const m of this.members.values()) if (m.faction === f) return m;
    return null;
  }

  _warSummary() {
    if (!this.warCtx) return null;
    const { w, field } = this.warCtx;
    return { city: w.city, from: w.from, attacker: w.attacker, defender: w.defender, day: field.day };
  }

  _sendStateTo(m, reason = 'sync', extra = {}) {
    if (!m?.online || !m.peer || !this.g) return;
    m.peer.send({
      type: 'STATE_SYNC',
      reason,
      g: projectGame(this.g, m.faction),
      myFaction: m.faction,
      turnDeadline: this.turnDeadline,
      liveWar: this._warSummary(),
      seatsOnline: Object.fromEntries([...this.members.values()].filter((x) => x.faction != null).map((x) => [x.faction, { online: x.online, name: x.name }])),
      ...extra,
    });
  }

  _broadcastState(reason = 'sync', extra = {}) {
    if (!this.g) return;
    for (const m of this.members.values()) this._sendStateTo(m, reason, extra);
  }

  _pushDigest(f, html) {
    if (!this.g || !G.isHuman(this.g, f) || this.g.factions[f]?.ruler == null) return;
    const list = ((this.g.digests ||= {})[f] ||= []);
    list.push(html);
    if (list.length > 24) list.shift();
  }

  _askMember(member, payload, timeoutMs, fallback) {
    if (!member || !member.online || !member.peer) return Promise.resolve(fallback);
    const promptId = `ask-${randomHex(6)}`;
    const deadline = timeoutMs > 0 ? Date.now() + timeoutMs : null;
    return new Promise((resolve) => {
      const done = (val) => {
        const entry = this.pendingPrompts.get(promptId);
        if (!entry) return;
        this.pendingPrompts.delete(promptId);
        clearTimeout(entry.timer);
        resolve(val);
      };
      const timer = timeoutMs > 0 ? setTimeout(() => done(fallback), timeoutMs) : 0;
      // ttl: how long the room waits, for the asked screen to close its dialog in time (its clock need not agree with deadline's)
      const entry = { promptId, memberId: member.id, faction: member.faction, payload: { ...payload, promptId, deadline, ttl: timeoutMs > 0 ? timeoutMs : null }, fallback, resolve: done, timer };
      this.pendingPrompts.set(promptId, entry);
      member.peer.send({ type: 'ASK_PROMPT', prompt: entry.payload });
    });
  }

  _askFaction(f, payload, timeoutMs, fallback) {
    return this._askMember(this._memberOfFaction(f), payload, timeoutMs, fallback);
  }

  _handlePeer(peer) {
    let member = null;
    peer.onMessage(async (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'HELLO') {
        if (this.packHash && msg.packHash && msg.packHash !== this.packHash) {
          peer.send({ type: 'WELCOME_ERR', error: `数据包不一致（房主 ${this.packHash} ≠ 本机 ${msg.packHash}）` });
          setTimeout(() => peer.close(), 50);
          return;
        }
        const existing = msg.seatToken && this.byToken.get(msg.seatToken);
        if (existing) {
          member = existing;
          if (member.peer && member.peer !== peer) { try { member.peer.close(); } catch {} }
          member.peer = peer;
          member.online = true;
          if (msg.name) member.name = String(msg.name).slice(0, 16);
        } else {
          const isFirst = this.members.size === 0;
          const id = `m-${randomHex(4)}`;
          const token = msg.seatToken && msg.seatToken.length >= 16 ? String(msg.seatToken) : randomHex(16);
          member = {
            id,
            token,
            name: String(msg.name || (isFirst ? '房主' : `玩家${this.members.size + 1}`)).slice(0, 16),
            faction: null,
            ready: isFirst,
            online: true,
            isHost: isFirst || !!msg.isHost,
            peer,
            spectatingWar: false,
          };
          this.members.set(id, member);
          this.byToken.set(token, member);
        }
        peer.send({ type: 'WELCOME', memberId: member.id, seatToken: member.token, roomCode: this.roomCode, isHost: member.isHost });
        this._broadcastLobby();
        if (this.phase !== 'lobby' && this.g) {
          this._broadcastState('reconnect');
          if (this.warCtx) this._syncWarToMember(member, true);
          for (const entry of this.pendingPrompts.values()) {
            if (entry.memberId === member.id || (member.faction != null && entry.faction === member.faction)) {
              member.innerSendPrompt?.(entry.payload);
              peer.send({ type: 'ASK_PROMPT', prompt: entry.payload });
            }
          }
        }
        return;
      }

      if (!member) return;

      switch (msg.type) {
        case 'PING':
          peer.send({ type: 'PONG', ts: msg.ts });
          break;
        case 'CHAT': {
          const text = String(msg.text ?? '').trim().slice(0, 120);
          if (!text) break;
          for (const m of this.members.values()) {
            if (m.online && m.peer) m.peer.send({ type: 'CHAT', from: member.name, faction: member.faction, text });
          }
          break;
        }
        case 'CLAIM_FACTION': {
          if (this.phase !== 'lobby') break;
          const want = msg.faction == null ? null : Number(msg.faction);
          if (want != null) {
            const avail = this._lobbySnapshot().availableFactions;
            if (!avail.includes(want)) break;
            const holder = this._memberOfFaction(want);
            if (holder && holder !== member) {
              peer.send({ type: 'TOAST', html: '<em>该君主已被其他玩家选择</em>' });
              break;
            }
          }
          member.faction = want;
          this._broadcastLobby();
          break;
        }
        case 'SET_READY':
          if (this.phase === 'lobby') { member.ready = !!msg.ready; this._broadcastLobby(); }
          break;
        case 'HOST_CONFIG':
          if (member.isHost && this.phase === 'lobby' && msg.config && typeof msg.config === 'object') {
            for (const k of ['level', 'cheat', 'preset', 'victory', 'turnSec', 'ageless', 'noWarDeath', 'sangu', 'freeSave', 'warlike', 'noStudy']) {
              if (k in msg.config) this.config[k] = msg.config[k];
            }
            this._broadcastLobby();
          }
          break;
        case 'HOST_LOAD_SAVE':
          if (member.isHost && this.phase === 'lobby') {
            this.loadedSave = msg.state ? structuredClone(msg.state) : null;
            for (const m of this.members.values()) m.faction = null;
            if (this.loadedSave) {
              const live = G.aliveHumans(this.loadedSave);
              const list = [...this.members.values()];
              live.forEach((f, idx) => { if (list[idx]) list[idx].faction = f; });
            }
            this._broadcastLobby();
          }
          break;
        case 'HOST_START':
          if (member.isHost && this.phase === 'lobby') this._startGame();
          break;
        case 'HOST_TAKEOVER':
          if (member.isHost && this.phase === 'campaign' && Number.isInteger(msg.faction)) {
            const f = msg.faction;
            if (msg.mode === 'ai_perm' && this.g?.factions[f]) {
              this.g.factions[f].ai = true;
              const holder = this._memberOfFaction(f);
              if (holder) holder.faction = null;
              G.syncPrimaryPlayer(this.g);
              if (this.g.current === f && this.turnResolver) { const r = this.turnResolver; this.turnResolver = null; r('takeover'); }
              this._broadcastLobby();
              this._broadcastState('ai_perm');
            } else if (msg.mode === 'ai_turn') {
              this.aiTakeoverOnce.add(f);
              if (this.g?.current === f && this.turnResolver) { const r = this.turnResolver; this.turnResolver = null; r('ai_turn'); }
            }
          }
          break;
        case 'PROMPT_ANS': {
          const entry = this.pendingPrompts.get(msg.promptId);
          if (entry && (entry.memberId === member.id || (member.faction != null && entry.faction === member.faction))) {
            entry.resolve(msg.answer);
          }
          break;
        }
        case 'STRAT_CMD': {
          const res = await this._handleStratCmd(member, msg);
          peer.send({ type: 'STRAT_RES', reqId: msg.reqId, ...res, g: this.g ? projectGame(this.g, member.faction) : null });
          break;
        }
        case 'SPECTATE_WAR': {
          member.spectatingWar = !!msg.on;
          if (member.spectatingWar && this.warCtx) this._syncWarToMember(member, true);
          break;
        }
        case 'WAR_CMD':
          if (this.warCtx) await this._handleWarCmd(member, msg);
          break;
        case 'TACTICAL_CMD':
          if (this.tacticalCtx) await this._handleTacticalCmd(member, msg);
          break;
      }
    });

    peer.onClose(() => {
      if (!member || member.peer !== peer) return;
      member.online = false;
      member.peer = null;
      this._broadcastLobby();
      if (this.g) this._broadcastState('peer_offline', { offlineFaction: member.faction, offlineName: member.name });
    });
  }

  async _startGame() {
    const claimed = [...this.members.values()].filter((m) => m.faction != null);
    if (!this.loadedSave && claimed.length < 2) {
      const host = [...this.members.values()].find((m) => m.isHost);
      host?.peer?.send({ type: 'TOAST', html: '<em>请至少由 2 名玩家选择参战君主后再开始</em>' });
      return;
    }
    if (this.loadedSave) {
      this.g = G.reseed(structuredClone(this.loadedSave));
      this.g.mode = 'online';
      for (const m of claimed) {
        if (this.g.seats?.[m.faction]) this.g.seats[m.faction].name = m.name;
      }
    } else {
      const players = claimed.map((m) => m.faction);
      const seats = Object.fromEntries(claimed.map((m, i) => [m.faction, { seat: i + 1, name: m.name, pad: null }]));
      const c = this.config;
      this.g = G.newGame(players, c.level, undefined, {
        mode: 'online',
        seats,
        rules: { preset: c.preset, fogOfWar: c.preset === 'coop' ? 'standard' : 'strict', victory: c.victory, turnSec: c.turnSec },
      });
      if (c.cheat && c.level === 0) G.maxRulerCity(this.g);
      if (c.ageless) this.g.ageless = true;
      if (c.noWarDeath) this.g.noWarDeath = true;
      if (c.sangu) this.g.sangu = true;
      if (c.freeSave) this.g.freeSave = true;
      if (c.warlike) this.g.warlike = true;
      if (c.noStudy) this.g.noStudy = true;
    }
    this.phase = 'campaign';
    this._broadcastLobby();
    this._broadcastState('game_start', { loaded: !!this.loadedSave });
    if (!this.fastTest) await sleep(200);
    this._runCampaignLoop().catch((err) => console.error('RoomHost loop error:', err));
  }

  async _runCampaignLoop() {
    const g = this.g;
    const hostIo = {
      event: async (e) => {
        // Record off-turn digests for human factions
        for (const hf of G.aliveHumans(g)) {
          if (e.type === 'autobattle') {
            const { war: w, res } = e;
            if (G.roads(w.city).some((cid) => g.cities[cid]?.faction === hf)) {
              this._pushDigest(hf, `${G.factionName(g, w.attacker)}进攻邻近的${G.cityName(w.city)}：${res.attWins ? '<strong>攻陷</strong>' : '败退'}`);
            }
          } else if (e.type === 'join' && e.faction === hf) this._pushDigest(hf, `<strong>${G.name(e.id)}</strong>前来投奔，加入我军。`);
          else if (e.type === 'death' && e.faction === hf) this._pushDigest(hf, `<em>${e.list.map(G.name).join('、')}因病去世。</em>`);
          else if (e.type === 'aiIncite' && e.target === hf) this._pushDigest(hf, `<em>${G.factionName(g, e.faction)}的${G.name(e.actor)}散布流言，${G.name(e.id)}忠诚 −${e.loss}！</em>`);
          else if (e.type === 'aiLure' && e.from === hf) this._pushDigest(hf, `<em>我军的${G.name(e.id)}被${G.factionName(g, e.faction)}诱纳投敌！</em>`);
        }
        for (const m of this.members.values()) {
          if (!m.online || !m.peer) continue;
          // Redact exact loyalty loss on aiIncite for uninvolved strict-fog rivals
          let ev = e;
          if (e.type === 'aiIncite' && m.faction !== e.target && g.rules?.fogOfWar === 'strict') {
            ev = { ...e, loss: null };
          }
          m.peer.send({ type: 'GAME_EVENT', event: ev, g: projectGame(g, m.faction) });
        }
        if (!this.fastTest && ['income', 'disaster', 'autobattle', 'heir', 'fall'].includes(e.type)) {
          await sleep(e.type === 'autobattle' ? 900 : 400);
        }
      },
      aiTurn: async (f) => {
        for (const m of this.members.values()) {
          if (m.online && m.peer) m.peer.send({ type: 'AI_TURN', faction: f, g: projectGame(g, m.faction) });
        }
        await aiTurn(g, f, hostIo);
        this._broadcastState('ai_done');
        if (!this.fastTest) await sleep(250);
      },
      war: async (w) => {
        await this._runOnlineWar(w, G.isHuman(g, w.defender) ? 'def' : null);
      },
      allianceOffer: async (f, kind, amount, target) => {
        const yes = await this._askFaction(target, { kind: 'ai_ally', from: f, resKind: kind, amount }, 15000, false);
        return !!yes;
      },
      afterWar: async () => {
        await G.checkFactions(g, hostIo);
        this._broadcastState('after_war');
      },
      chooseHeir: async (f, cands, why) => {
        const picked = await this._askFaction(f, { kind: 'heir', faction: f, cands, why }, 30000, cands[0]);
        return cands.includes(picked) ? picked : cands[0];
      },
      playerTurn: async (f) => {
        if (this.closed || g.over) return;
        this.allyAskedTurn.delete(f);
        this.pendingCost = null; this.pendingHire = null; this.pendingAiAlly = null;
        if (this.aiTakeoverOnce.delete(f)) {
          await aiDomestic(g, f);
          g.books = 0;
          this._broadcastState('ai_takeover_done');
          return;
        }
        const resetTimer = () => {
          clearTimeout(this.turnTimer);
          const sec = Number(g.rules?.turnSec ?? this.config.turnSec ?? 0);
          if (sec > 0) {
            this.turnDeadline = Date.now() + sec * 1000;
            this.turnTimer = setTimeout(() => {
              if (!this.warCtx && g.current === f && this.turnResolver) {
                g.endTurn = true;
                const r = this.turnResolver; this.turnResolver = null;
                r('timeout');
              }
            }, sec * 1000);
          } else {
            this.turnDeadline = null;
          }
        };
        this._resetTurnTimer = resetTimer;
        resetTimer();
        this._broadcastState('turn_start', { activeFaction: f });
        const why = await new Promise((res) => { this.turnResolver = res; });
        clearTimeout(this.turnTimer);
        this.turnDeadline = null;
        this._resetTurnTimer = null;
        if (why === 'ai_turn' && !g.over && g.current === f) {
          await aiDomestic(g, f);
          g.books = 0;
        }
      },
    };
    this.hostIo = hostIo;
    await G.run(g, hostIo);
    this.phase = 'ended';
    this._broadcastState('game_over');
  }

  _checkTurnDone(f) {
    if (!this.g) return;
    const vf = f;
    if (this.g.over || G.citiesOf(this.g, vf).length === this.g.cities.length || this.g.books <= 0 || this.g.endTurn) {
      if (this.turnResolver) {
        const r = this.turnResolver;
        this.turnResolver = null;
        r('done');
      }
    }
  }

  async _handleStratCmd(member, msg) {
    const g = this.g, f = member.faction;
    if (!g || g.over || this.phase !== 'campaign') return { ok: false, error: '战役尚未开始或已结束' };
    if (f == null || g.current !== f) return { ok: false, error: '当前不是您的战略回合' };
    if (this.warCtx) return { ok: false, error: '战斗进行中' };
    this._resetTurnTimer?.();

    const { op, cid } = msg;
    const c = cid != null ? g.cities[cid] : null;
    if (cid != null && (!c || c.faction !== f)) return { ok: false, error: '非本方城池' };

    const spendBooks = (res) => {
      if (res?.ok && !res.noBook) g.books = Math.max(0, g.books - (res.books ?? 1));
    };

    switch (op) {
      case 'endTurn': {
        g.endTurn = true;
        this._checkTurnDone(f);
        this._broadcastState('turn_end');
        return { ok: true };
      }
      case 'preCost': {
        const cost = msg.kind === 'prevent' ? G.disasterCost(g, msg.id) : G.devCost(g, msg.id);
        this.pendingCost = { cid, id: msg.id, kind: msg.kind, cost };
        return { ok: true, cost };
      }
      case 'develop': {
        if (g.books <= 0) return { ok: false, error: '命令书已用完' };
        const n = Math.max(1, Math.min(g.books, Number(msg.n) || 1));
        const firstCost = (this.pendingCost?.cid === cid && this.pendingCost?.id === msg.id && this.pendingCost?.kind === 'dev')
          ? this.pendingCost.cost : G.devCost(g, msg.id);
        this.pendingCost = null;
        let done = 0, gain = 0, stop = null;
        for (let i = 0; i < n; i++) {
          const r = G.develop(g, cid, msg.id, msg.field, i === 0 ? firstCost : G.devCost(g, msg.id));
          if (n === 1) { spendBooks(r); this._broadcastState('cmd'); this._checkTurnDone(f); return { ok: true, res: r }; }
          if (!r.ok) { stop = r; break; }
          done++; gain += r.gain;
        }
        const label = { land: '土地', industry: '产业', pop: '人口' }[msg.field];
        const res = !done ? stop : { ok: true, books: done, gain, msg: `${label} +${msg.field === 'pop' ? gain * 100 : gain}（${done} 次${stop ? `，${stop.msg}，其余未执行` : ''}）` };
        spendBooks(res); this._broadcastState('cmd'); this._checkTurnDone(f);
        return { ok: true, res };
      }
      case 'prevent': {
        if (g.books <= 0) return { ok: false, error: '命令书已用完' };
        const n = Math.max(1, Math.min(g.books, Number(msg.n) || 1));
        const firstCost = (this.pendingCost?.cid === cid && this.pendingCost?.id === msg.id && this.pendingCost?.kind === 'prevent')
          ? this.pendingCost.cost : G.disasterCost(g, msg.id);
        this.pendingCost = null;
        let done = 0, gain = 0, stop = null;
        for (let i = 0; i < n; i++) {
          const r = G.prevent(g, cid, msg.id, i === 0 ? firstCost : G.disasterCost(g, msg.id));
          if (n === 1) { spendBooks(r); this._broadcastState('cmd'); this._checkTurnDone(f); return { ok: true, res: r }; }
          if (!r.ok) { stop = r; break; }
          done++; gain += r.gain;
        }
        const res = !done ? stop : { ok: true, books: done, gain, msg: `防灾 +${gain}（${done} 次${stop ? `，${stop.msg}，其余未执行` : ''}）` };
        spendBooks(res); this._broadcastState('cmd'); this._checkTurnDone(f);
        return { ok: true, res };
      }
      case 'moveOfficers': {
        if (g.books <= 0) return { ok: false, error: '命令书已用完' };
        const res = G.moveOfficers(g, cid, msg.to, msg.ids);
        spendBooks(res); this._broadcastState('cmd'); this._checkTurnDone(f);
        return { ok: true, res };
      }
      case 'search': {
        if (g.books <= 0) return { ok: false, error: '命令书已用完' };
        const n = Math.max(1, Math.min(g.books, Number(msg.n) || 1));
        const run = B.searchRun(g, cid, msg.id, n);
        g.books = Math.max(0, g.books - run.books);
        const res = run.last;
        if (res.offer != null) {
          this.pendingHire = { cid, offer: res.offer, price: res.price };
        } else {
          const store = ((g.searchedBy ||= {})[f] ||= {});
          const got = B.foundText(run.found);
          const what = res.joined != null ? `${G.name(res.joined)}出仕` : run.books > 1 ? (got ? `发现了${got}` : '一无所获') : (res.msg === '什么也没有找到' ? '一无所获' : res.msg);
          store[cid] = { at: g.year * 12 + g.month, what };
        }
        this._broadcastState('cmd');
        if (!this.pendingHire) this._checkTurnDone(f);
        return { ok: true, run };
      }
      case 'hire': {
        const ph = this.pendingHire;
        this.pendingHire = null;
        let res = { ok: true, msg: '未予录用', noBook: true };
        if (ph && msg.pay) res = { ...G.hire(g, ph.cid, ph.offer, ph.price), noBook: true };
        if (ph) {
          ((g.searchedBy ||= {})[f] ||= {})[ph.cid] = {
            at: g.year * 12 + g.month,
            what: msg.pay && res.ok ? `${G.name(ph.offer)}出仕` : `${G.name(ph.offer)}求见后离去`,
          };
        }
        this._broadcastState('cmd'); this._checkTurnDone(f);
        return { ok: true, res };
      }
      case 'conscript': {
        if (g.books <= 0) return { ok: false, error: '命令书已用完' };
        const res = G.conscript(g, cid, msg.n);
        spendBooks(res); this._broadcastState('cmd');
        // Note: conscript chains into free 分兵 dialog before ending turn on 0 books!
        if (!msg.keepTurnForAssign) this._checkTurnDone(f);
        return { ok: true, res };
      }
      case 'finishConscriptAssign': {
        this._checkTurnDone(f);
        this._broadcastState('cmd');
        return { ok: true };
      }
      case 'assignTroops': {
        const times = Math.max(1, Math.min(12, Number(msg.times) || 1));
        for (let k = 0; k < times; k++) G.assignTroops(g, cid, msg.id, msg.delta);
        this._broadcastState('cmd');
        return { ok: true };
      }
      case 'scoutStart': {
        if (g.books <= 0) return { ok: false, error: '命令书已用完' };
        g.books = Math.max(0, g.books - 1);
        this._broadcastState('cmd');
        return { ok: true };
      }
      case 'scoutLook': {
        const target = Number(msg.target);
        if (g.cities[target] && g.cities[target].faction !== f && g.cities[target].faction !== G.NONE) {
          ((g.scoutedBy ||= {})[f] ||= {})[target] = g.year * 12 + g.month;
        }
        return { ok: true };
      }
      case 'scoutEnd': {
        this._checkTurnDone(f);
        this._broadcastState('cmd');
        return { ok: true };
      }
      case 'appoint': {
        const res = G.appoint(g, cid, msg.id);
        this._broadcastState('cmd');
        return { ok: true, res };
      }
      case 'transport': {
        if (g.books <= 0) return { ok: false, error: '命令书已用完' };
        const res = G.transport(g, cid, msg.to, msg.gold, msg.rice, msg.t);
        spendBooks(res); this._broadcastState('cmd'); this._checkTurnDone(f);
        return { ok: true, res };
      }
      case 'reward': {
        if (g.books <= 0) return { ok: false, error: '命令书已用完' };
        const res = B.rewardRun(g, cid, msg.ids, { gold: msg.gold, treasure: msg.treasure, until: msg.until });
        spendBooks(res); this._broadcastState('cmd'); this._checkTurnDone(f);
        return { ok: true, res };
      }
      case 'charity': {
        if (g.books <= 0) return { ok: false, error: '命令书已用完' };
        const res = B.charityRun(g, cid, msg.gold, msg.rice, Math.min(g.books, msg.n || 1));
        spendBooks(res); this._broadcastState('cmd'); this._checkTurnDone(f);
        return { ok: true, res };
      }
      case 'buyRice':
      case 'sellRice': {
        if (g.books <= 0) return { ok: false, error: '命令书已用完' };
        const res = op === 'buyRice' ? G.buyRice(g, cid, msg.q) : G.sellRice(g, cid, msg.q);
        spendBooks(res); this._broadcastState('cmd'); this._checkTurnDone(f);
        return { ok: true, res };
      }
      case 'sellTreasure': {
        if (g.books <= 0) return { ok: false, error: '命令书已用完' };
        const res = G.sellTreasure(g, cid, msg.n);
        spendBooks(res); this._broadcastState('cmd'); this._checkTurnDone(f);
        return { ok: true, res };
      }
      case 'heal': {
        if (g.books <= 0) return { ok: false, error: '命令书已用完' };
        const res = B.healRun(g, cid, msg.ids, { until: msg.until });
        spendBooks(res); this._broadcastState('cmd'); this._checkTurnDone(f);
        return { ok: true, res };
      }
      case 'study': {
        if (g.books <= 0) return { ok: false, error: '命令书已用完' };
        const res = B.studyRun(g, cid, msg.ids, { until: msg.until });
        spendBooks(res); this._broadcastState('cmd'); this._checkTurnDone(f);
        return { ok: true, res };
      }
      case 'breakAlliance': {
        if (g.books <= 0) return { ok: false, error: '命令书已用完' };
        const res = G.breakAlliance(g, f, msg.target);
        if (G.isHuman(g, msg.target)) this._pushDigest(msg.target, `<em>${G.factionName(g, f)}单方面废除了与我军的同盟！</em>`);
        spendBooks(res); this._broadcastState('cmd'); this._checkTurnDone(f);
        return { ok: true, res };
      }
      case 'aiAllianceOffer': {
        if (g.books <= 0) return { ok: false, error: '命令书已用完' };
        const res = G.allianceOffer(g, cid, msg.actor, msg.target);
        spendBooks(res);
        if (res.quote != null) this.pendingAiAlly = { cid, target: msg.target, kind: res.kind, quote: res.quote };
        this._broadcastState('cmd');
        if (!this.pendingAiAlly) this._checkTurnDone(f);
        return { ok: true, res };
      }
      case 'aiAlliancePay': {
        const pa = this.pendingAiAlly;
        this.pendingAiAlly = null;
        let res = null;
        if (pa && msg.pay) res = G.payAlliance(g, pa.cid, pa.target, pa.kind, pa.quote);
        this._broadcastState('cmd'); this._checkTurnDone(f);
        return { ok: true, res };
      }
      case 'humanAlliance': {
        if (g.books <= 0) return { ok: false, error: '命令书已用完' };
        const target = Number(msg.target);
        const asked = this.allyAskedTurn.get(f) ?? new Set();
        if (asked.has(target)) return { ok: false, error: `本月已向${G.factionName(g, target)}遣使议盟` };
        asked.add(target); this.allyAskedTurn.set(f, asked);
        const gold = Math.max(0, Math.min(c.gold, Number(msg.gold) || 0));
        const rice = Math.max(0, Math.min(c.rice, Number(msg.rice) || 0));
        g.books = Math.max(0, g.books - 1);
        this._broadcastState('cmd');
        const yes = await this._askFaction(target, {
          kind: 'human_ally',
          from: f,
          actor: msg.actor,
          gold,
          rice,
        }, 15000, false);
        if (yes && c.gold >= gold && c.rice >= rice) {
          c.gold -= gold; c.rice -= rice;
          const dst = G.officerCity(g, g.factions[target].ruler);
          if (dst) { dst.gold = Math.min(9999, dst.gold + gold); dst.rice = Math.min(9999, dst.rice + rice); }
          g.factions[f].alliance[target] = 12; g.factions[target].alliance[f] = 12;
        }
        this._broadcastState('cmd'); this._checkTurnDone(f);
        return { ok: true, accepted: !!yes };
      }
      case 'lure':
      case 'sow': {
        if (g.books <= 0) return { ok: false, error: '命令书已用完' };
        const tid = Number(msg.targetId), n = Math.max(1, Math.min(g.books, Number(msg.n) || 1));
        const targetCity = G.officerCity(g, tid), targetF = targetCity?.faction ?? G.NONE;
        const maskLoyalty = g.rules?.fogOfWar === 'strict' && g.rules?.preset !== 'coop' && targetCity != null && !G.cityKnown(g, f, targetCity.id);
        const res = op === 'lure' ? B.lureRun(g, cid, msg.actor, tid, n) : B.sowRun(g, msg.actor, tid, n, { maskLoyalty });
        if (res.ok && !res.failed && G.isHuman(g, targetF) && targetF !== f) {
          if (op === 'lure' && res.joined != null) this._pushDigest(targetF, `<em>${G.name(tid)}被${G.factionName(g, f)}诱纳，自${G.cityName(targetCity.id)}投奔敌军！</em>`);
          else if (op === 'sow') this._pushDigest(targetF, `<em>${G.factionName(g, f)}遣人散布流言，${G.name(tid)}忠诚下降了 ${res.gain}（现 ${g.officers[tid].loyalty}）！</em>`);
        }
        spendBooks(res); this._broadcastState('cmd'); this._checkTurnDone(f);
        return { ok: true, res };
      }
      case 'buyEquip': {
        if (g.books <= 0) return { ok: false, error: '命令书已用完' };
        const res = G.buyEquip(g, cid, msg.id, msg.item);
        spendBooks(res); this._broadcastState('cmd'); this._checkTurnDone(f);
        return { ok: true, res };
      }
      case 'expedition': {
        if (g.books <= 0) return { ok: false, error: '命令书已用完' };
        const to = Number(msg.to), t = g.cities[to];
        if (!t || !G.roads(cid).includes(to) || t.faction === f) return { ok: false, error: '目标城池不可进攻' };
        if (t.faction !== G.NONE && g.factions[f].alliance[t.faction] > 0) return { ok: false, error: '与该势力有同盟' };
        // The host trusts nothing it is sent: the officers must be this city's (at most 10), the commander one of them, and the
        // gold and rice no more than the city holds (a rice of 500 from a city of 280 left it at −220, 2026-12-06).
        const ids = [...new Set((Array.isArray(msg.ids) ? msg.ids : []).map(Number))].filter((id) => c.officers.includes(id)).slice(0, 10);
        if (!ids.length) return { ok: false, error: '没有可出阵的武将' };
        const commander = ids.includes(Number(msg.commander)) ? Number(msg.commander) : ids[0];
        const gold = Math.max(0, Math.min(c.gold, Math.floor(Number(msg.gold) || 0)));
        const rice = Math.max(0, Math.min(c.rice, Math.floor(Number(msg.rice) || 0)));
        g.books = Math.max(0, g.books - 1);
        if (t.faction === G.NONE && !t.officers.length) {
          occupyEmpty(g, { from: cid, to, ids, gold, rice });
          this._broadcastState('occupy', { occupied: to, by: f });
          this._checkTurnDone(f);
          return { ok: true, emptyOccupied: true };
        }
        clearTimeout(this.turnTimer); // pause strategic timer while war is fought
        this.turnDeadline = null;
        const w = setupWar(g, { from: cid, to, ids, commander, gold, rice });
        const humanSide = G.isHuman(g, w.defender) ? 'both' : 'att';
        await this._runOnlineWar(w, humanSide);
        this._resetTurnTimer?.();
        this._checkTurnDone(f);
        return { ok: true, warDone: true };
      }
    }
    return { ok: false, error: `未知指令: ${op}` };
  }

  // ---------- Online Field War Engine (Simultaneous 布阵 + Fog Projection + Live 观战) ----------
  _warSideOfMember(m, w) {
    if (!m || m.faction == null) return null;
    if (m.faction === w.attacker) return 'att';
    if (m.faction === w.defender) return 'def';
    return null;
  }

  _warAudience(w) {
    return [...this.members.values()].filter((m) => m.online && m.peer && (m.faction === w.attacker || m.faction === w.defender || m.spectatingWar || m.faction == null));
  }

  _syncWarToMember(m, open = false) {
    if (!this.warCtx || !m?.online || !m.peer) return;
    const { w, field, deploying, defaultPos, deployDeadline, turnDeadline } = this.warCtx;
    const side = this._warSideOfMember(m, w);
    m.peer.send({
      type: open ? 'WAR_OPEN' : 'WAR_SYNC',
      mySide: side, // 'att' | 'def' | null (spectator)
      deploying,
      deployReady: { att: this.warCtx.deployReady.att, def: this.warCtx.deployReady.def },
      deployDeadline,
      turnDeadline,
      proj: projectWar(field, side, { deploying, defaultPos }),
    });
    if (this.tacticalCtx) this._syncTacticalToMember(m, true);
  }

  _broadcastWarEvent(kind, payload = {}) {
    if (!this.warCtx) return;
    const { w, field, deploying, defaultPos, turnDeadline } = this.warCtx;
    for (const m of this._warAudience(w)) {
      const side = this._warSideOfMember(m, w);
      const custom = typeof payload === 'function' ? payload(side, m) : payload;
      m.peer.send({
        type: 'WAR_EVENT',
        kind,
        ...custom,
        turnDeadline,
        proj: projectWar(field, side, { deploying, defaultPos }),
      });
    }
  }

  // A command the room did not take (the day ended under it, a click on a board the screen held stale): the sender's screen,
  // locked while it waited for the ride it asked for, takes the board as it stands and is free again (it stayed locked until
  // the next day).
  _warReject(member, op) {
    const ctx = this.warCtx;
    if (!ctx || !member?.peer) return;
    const side = this._warSideOfMember(member, ctx.w);
    member.peer.send({ type: 'WAR_EVENT', kind: 'reject', op, turnDeadline: ctx.turnDeadline, proj: projectWar(ctx.field, side, { deploying: ctx.deploying, defaultPos: ctx.defaultPos }) });
  }

  async _runOnlineWar(w, humanSide) {
    const g = this.g;
    const startSoldiers = Object.fromEntries([...w.att.ids, ...w.def.ids].map((id) => [id, g.officers[id].soldiers]));
    const beforeIds = { att: [...w.att.ids], def: [...w.def.ids] };
    const field = new Field(g, w, humanSide);
    const defaultPos = Object.fromEntries(field.units.map((u) => [u.id, [u.x, u.y]]));

    const attHuman = humanSide === 'both' || humanSide === 'att';
    const defHuman = humanSide === 'both' || humanSide === 'def';
    const needAttDeploy = attHuman && !!field.dep.attacker_rect;
    const needDefDeploy = defHuman && !!field.dep.defender_rect;
    const deploying = needAttDeploy || needDefDeploy;

    this.warCtx = {
      w,
      field,
      humanSide,
      defaultPos,
      deploying,
      deployReady: { att: !needAttDeploy, def: !needDefDeploy },
      stagedDeploy: { att: null, def: null },
      deployDeadline: deploying ? Date.now() + 30000 : null,
      deployDoneResolve: null,
      turnDeadline: null,
      turnResolve: null,
      lastMove: null,
      busy: false,
    };

    // Notify all non-combatant players on the strategy map that a live war is open for 观战!
    this._broadcastState('war_started');
    for (const m of this._warAudience(w)) this._syncWarToMember(m, true);

    if (deploying) {
      await new Promise((resolve) => {
        this.warCtx.deployDoneResolve = resolve;
        const t = setTimeout(() => resolve(), 30000);
        this.warCtx._deployTimer = t;
        if (this.warCtx.deployReady.att && this.warCtx.deployReady.def) { clearTimeout(t); resolve(); }
      });
      clearTimeout(this.warCtx._deployTimer);
      // Apply staged blind deployments simultaneously!
      for (const side of ['def', 'att']) {
        const posList = this.warCtx.stagedDeploy[side];
        const rect = side === 'att' ? field.dep.attacker_rect : field.dep.defender_rect;
        if (!Array.isArray(posList) || !rect) continue;
        const occupied = new Set();
        for (const u of field.alive) if (u.side !== side) occupied.add(`${u.x},${u.y}`);
        for (const { id, x, y } of posList) {
          const u = field.units.find((q) => q.id === id && q.side === side && !q.gone);
          if (!u) continue;
          if (Number.isInteger(x) && Number.isInteger(y) && x >= rect[0] && x <= rect[1] && y >= rect[2] && y <= rect[3] && !occupied.has(`${x},${y}`)) {
            u.x = x; u.y = y; occupied.add(`${x},${y}`);
          } else {
            occupied.add(`${u.x},${u.y}`);
          }
        }
      }
      this.warCtx.deploying = false;
      this.warCtx.deployDeadline = null;
      this._broadcastWarEvent('deploy_done');
    }

    // Main Field War day/side loop
    while (!field.over && !this.closed) {
      const curSide = field.turn;
      const sideFaction = field.faction(curSide);
      const sideMember = this._memberOfFaction(sideFaction);
      const isHumanTurn = field.isHuman(curSide) && (!sideMember || sideMember.online);

      if (isHumanTurn) {
        this.warCtx.lastMove = null;
        const armWarTimer = () => {
          clearTimeout(this.warCtx._turnTimer);
          this.warCtx.turnDeadline = Date.now() + 60000;
          this.warCtx._turnTimer = setTimeout(() => {
            if (this.warCtx && !this.warCtx.busy && !this.tacticalCtx && field.turn === curSide && this.warCtx.turnResolve) {
              const r = this.warCtx.turnResolve; this.warCtx.turnResolve = null; r();
            }
          }, 60000);
        };
        this.warCtx.armWarTimer = armWarTimer;
        armWarTimer();
        this._broadcastWarEvent('turn_start', { side: curSide, day: field.day });
        await new Promise((res) => { this.warCtx.turnResolve = res; });
        clearTimeout(this.warCtx._turnTimer);
        this.warCtx.turnDeadline = null;
      } else {
        this.warCtx.busy = true;
        await this._runWarAiSide(curSide);
        this.warCtx.busy = false;
      }

      if (field.over || this.closed) break;
      const tick = field.endTurn();
      const levelUps = G.takeLevelUps(g);
      const qimen = (tick?.qimen || []).map((q) => ({ id: q.u.id, loss: q.loss }));
      this._broadcastWarEvent('day_tick', { qimen, levelUps });
      if (!this.fastTest && qimen.some((q) => q.loss > 0)) await sleep(600);
    }

    const over = field.over ?? { loser: 'att', why: 'retreat' };
    const res = field.result();
    const winSide = over.loser === 'att' ? 'def' : 'att', loseSide = over.loser;

    // Post-war settlement ([P0-2]: Winner overflow first, then Loser excluding Winner-claimed neutral cities)
    res.placements = {};
    const claimedNeutrals = new Set();
    if (field.isHuman(winSide) && winnerQueue(res).length > 10) {
      const defPick = defaultPlacement(g, w, res, winSide);
      if (defPick) {
        this._broadcastWarEvent('settling', { side: winSide }); // the other screen is told why the war has not closed yet
        const wm = await this._askFaction(field.faction(winSide), { kind: 'war_settle', side: winSide, w: structuredClone(w), res: structuredClone(res), excludeCities: [] }, 30000, defPick);
        res.placements[winSide] = wm || defPick;
        for (const cid of Object.values(res.placements[winSide])) {
          if (cid !== 'ronin' && g.cities[cid]?.faction === G.NONE) claimedNeutrals.add(cid);
        }
      }
    }
    if (field.isHuman(loseSide) && loserQueue(res).length) {
      const loseOpts = retreatOptions(g, w, field.faction(loseSide)).filter((cid) => !claimedNeutrals.has(cid));
      if (loseOpts.length) {
        const defPick = defaultPlacement(g, w, res, loseSide, claimedNeutrals);
        if (defPick) {
          this._broadcastWarEvent('settling', { side: loseSide });
          const lm = await this._askFaction(field.faction(loseSide), { kind: 'war_settle', side: loseSide, w: structuredClone(w), res: structuredClone(res), excludeCities: [...claimedNeutrals] }, 30000, defPick);
          res.placements[loseSide] = lm || defPick;
        }
      }
    }

    resolveWar(g, w, res);
    for (const m of this._warAudience(w)) {
      m.peer?.send({
        type: 'WAR_END',
        over,
        res: structuredClone({ ...res, placements: undefined }),
        before: beforeIds,
        start: startSoldiers,
        w: structuredClone(w),
        g: projectGame(g, m.faction),
      });
      m.spectatingWar = false;
    }
    this.warCtx = null;
    await G.checkFactions(g, this.hostIo, res.adrift);
    this._broadcastState('war_resolved');
  }

  async _runWarAiSide(side) {
    const { field } = this.warCtx;
    for (const act of field.aiActions(side)) {
      if (this.closed || field.over) break;
      if (act.type === 'move') {
        const amb = field.lastAmbush ? { byId: field.lastAmbush.by.id, damage: field.lastAmbush.damage, targetId: act.u.id } : null;
        field.lastAmbush = null;
        const levelUps = amb ? G.takeLevelUps(this.g) : [];
        this._broadcastWarEvent('move', { id: act.u.id, path: act.path, ambush: amb, levelUps, ai: true });
        if (!this.fastTest) await sleep(Math.min(600, act.path.length * 140));
      } else if (act.type === 'retreat') {
        this._broadcastWarEvent('retreat', { id: act.u.id, city: act.city, ai: true });
      } else if (act.type === 'mission') {
        this._broadcastWarEvent('service', { id: act.u.id, msg: `进村${act.kind === 'rice' ? '买米' : '求医'}：${act.log.join('，') || '金不足'}`, ai: true });
      } else if (act.type === 'strategy') {
        const levelUps = G.takeLevelUps(this.g);
        this._broadcastWarEvent('cast', (viewerSide) => ({
          id: act.u.id,
          stratId: act.id,
          targetId: act.t?.id ?? null,
          n: 1,
          run: redactStratRun({ steps: [act.res], n: 1 }, act.id, viewerSide, act.u.side),
          levelUps,
          ai: true,
        }));
        if (!this.fastTest) await sleep(650);
      } else if (act.type === 'attack') {
        await this._executeFieldAttack(act.a, act.d, act.res);
      }
    }
  }

  async _executeFieldAttack(a, d, preRes = null) {
    const { field } = this.warCtx;
    const res = preRes ?? field.attack(a, d);
    this._broadcastWarEvent('lunge', { attId: a.id, defId: d.id, terrain: field.terr(d.x, d.y) });
    if (res.pending) {
      await this._runOnlineTactical(a, d, res.pending, field.terr(d.x, d.y));
      res.settle();
    }
    const levelUps = G.takeLevelUps(this.g);
    this._broadcastWarEvent('skirmish_end', {
      attId: a.id,
      defId: d.id,
      res: { a: res.a, d: res.d, lossA: res.lossA, lossD: res.lossD, duel: res.duel ?? null },
      levelUps,
    });
  }

  async _handleWarCmd(member, msg) {
    const ctx = this.warCtx;
    if (!ctx) return;
    const { w, field } = ctx;
    const side = this._warSideOfMember(member, w);
    if (!side) return;

    if (msg.op === 'deploy' && ctx.deploying) {
      ctx.stagedDeploy[side] = msg.positions;
      ctx.deployReady[side] = true;
      this._broadcastWarEvent('deploy_ready', { side, deployReady: { ...ctx.deployReady } });
      if (ctx.deployReady.att && ctx.deployReady.def) ctx.deployDoneResolve?.();
      return;
    }

    if (field.over) { this._checkWarTurnAutoEnd(side); return; }
    // The commands whose screen locks until the room answers (src/war/interact.js): one not taken is answered all the same.
    const reject = () => { if (['move', 'attack', 'cast', 'undo'].includes(msg.op)) this._warReject(member, msg.op); };
    if (ctx.deploying || ctx.busy || this.tacticalCtx || field.turn !== side) return reject();
    ctx.armWarTimer?.();

    switch (msg.op) {
      case 'move': {
        const u = field.units.find((q) => q.id === msg.id && q.side === side && !q.gone);
        if (!u) return reject();
        const reach = field.reach(u);
        const key = `${msg.x},${msg.y}`;
        if (!reach.dist.has(key) || (msg.x === u.x && msg.y === u.y)) return reject();
        const spent = reach.dist.get(key), path = field.path(reach, msg.x, msg.y);
        const prev = { u, x: u.x, y: u.y, spent, path };
        ctx.busy = true;
        field.move(u, msg.x, msg.y, spent);
        const amb = field.lastAmbush ? { byId: field.lastAmbush.by.id, damage: field.lastAmbush.damage, targetId: u.id } : null;
        field.lastAmbush = null;
        ctx.lastMove = amb || field.over ? null : prev;
        const levelUps = amb ? G.takeLevelUps(this.g) : [];
        this._broadcastWarEvent('move', { id: u.id, path, spent, ambush: amb, levelUps });
        ctx.busy = false;
        this._checkWarTurnAutoEnd(side);
        break;
      }
      case 'undo': {
        const l = ctx.lastMove;
        if (!l || l.u.side !== side || l.u.gone) return reject();
        ctx.lastMove = null;
        l.u.x = l.x; l.u.y = l.y; field.pool[side] += l.spent;
        const backPath = [...l.path.slice(0, -1).reverse(), [l.x, l.y]];
        this._broadcastWarEvent('undo', { id: l.u.id, x: l.x, y: l.y, spent: l.spent, path: backPath });
        break;
      }
      case 'cast': {
        const u = field.units.find((q) => q.id === msg.id && q.side === side && !q.gone);
        const stratId = Number(msg.stratId);
        const t = stratId === 11 ? null : field.units.find((q) => q.id === msg.targetId && !q.gone);
        if (!u || !STRATS[stratId] || !field.canCast(u, stratId, t)) return reject();
        ctx.busy = true; ctx.lastMove = null;
        const maxN = stratId === 11 ? 1 : Math.max(1, Math.floor(field.pool[side] / STRATS[stratId].cost));
        const n = Math.max(1, Math.min(maxN, Number(msg.n) || 1));
        const run = B.castRun(field, u, stratId, t, n);
        const levelUps = G.takeLevelUps(this.g);
        this._broadcastWarEvent('cast', (viewerSide) => ({
          id: u.id,
          stratId,
          targetId: t?.id ?? null,
          n,
          run: redactStratRun(run, stratId, viewerSide, side),
          levelUps,
        }));
        ctx.busy = false;
        this._checkWarTurnAutoEnd(side);
        break;
      }
      case 'retreat': {
        const u = field.units.find((q) => q.id === msg.id && q.side === side && !q.gone);
        const city = Number(msg.city);
        if (!u || !field.retreatTargets(u).includes(city)) return;
        ctx.lastMove = null;
        field.retreat(u, city);
        this._broadcastWarEvent('retreat', { id: u.id, city });
        this._checkWarTurnAutoEnd(side);
        break;
      }
      case 'service': {
        const u = field.units.find((q) => q.id === msg.id && q.side === side && !q.gone);
        if (!u) return;
        const text = msg.kind === 'hospital' ? field.hospital(u) : msg.kind === 'sell' ? field.sellRice(u, msg.q) : field.buyRice(u, msg.q);
        this._broadcastWarEvent('service', { id: u.id, msg: text });
        break;
      }
      case 'shop': {
        const u = field.units.find((q) => q.id === msg.id && q.side === side && !q.gone);
        if (!u) return;
        const res = field.buyEquip(u, Number(msg.eq));
        this._broadcastWarEvent('shop', { id: u.id, eq: Number(msg.eq), res });
        break;
      }
      case 'attack': {
        const a = field.units.find((q) => q.id === msg.attId && q.side === side && !q.gone);
        const d = field.units.find((q) => q.id === msg.defId && q.side !== side && !q.gone);
        if (!a || !d || field.pool[side] < ATTACK_COST || !field.adjacentEnemies(a).includes(d)) return reject();
        ctx.busy = true; ctx.lastMove = null;
        await this._executeFieldAttack(a, d);
        ctx.busy = false;
        this._checkWarTurnAutoEnd(side);
        break;
      }
      case 'endTurn': {
        if (ctx.turnResolve) { const r = ctx.turnResolve; ctx.turnResolve = null; r(); }
        break;
      }
    }
  }

  _checkWarTurnAutoEnd(side) {
    const ctx = this.warCtx;
    if (!ctx) return;
    if (ctx.field.over || ctx.field.pool[side] <= 0) {
      if (ctx.turnResolve) { const r = ctx.turnResolve; ctx.turnResolve = null; r(); }
    }
  }

  // ---------- Online Step-Synchronized 白兵 & 单挑 ----------
  _tacSideOfMember(m) {
    if (!this.warCtx || !m) return null;
    const s = this._warSideOfMember(m, this.warCtx.w);
    return s === 'att' ? 'a' : s === 'def' ? 'd' : null;
  }

  _syncTacticalToMember(m, open = false) {
    if (!this.tacticalCtx || !m?.online || !m.peer) return;
    const tc = this.tacticalCtx;
    const mySide = this._tacSideOfMember(m);
    const proj = projectTactical(tc.battle);
    // Hide opponent's formation while formation lock is still open!
    if (tc.phase === 'formation') {
      for (const s of ['a', 'd']) {
        if (s !== mySide) proj.side[s].formation = 0;
      }
    }
    m.peer.send({
      type: open ? 'TACTICAL_OPEN' : 'TACTICAL_SYNC',
      mySide, // 'a' | 'd' | null (spectator)
      attId: tc.a.id,
      defId: tc.d.id,
      terrain: tc.terrain,
      castleDef: tc.battle.castleDef,
      phase: tc.phase,
      formReady: { ...tc.formReady },
      startReady: { ...tc.startReady },
      paused: tc.paused,
      speed: tc.speed,
      stepSeq: tc.stepSeq,
      proj,
    });
  }

  _broadcastTactical(type, payload = {}) {
    if (!this.warCtx || !this.tacticalCtx) return;
    const tc = this.tacticalCtx;
    for (const m of this._warAudience(this.warCtx.w)) {
      const mySide = this._tacSideOfMember(m);
      const proj = projectTactical(tc.battle);
      if (tc.phase === 'formation') {
        for (const s of ['a', 'd']) if (s !== mySide) proj.side[s].formation = 0;
      }
      m.peer.send({
        type,
        mySide,
        stepSeq: tc.stepSeq,
        paused: tc.paused,
        speed: tc.speed,
        ...payload,
        proj,
      });
    }
  }

  async _runOnlineTactical(a, d, battle, terrain) {
    const aHuman = battle.isHuman('a');
    const dHuman = battle.isHuman('d');
    const needFormA = aHuman;
    const needFormD = dHuman && !battle.castleDef;
    if (!dHuman && battle.castleDef) battle.side.d.formation = 0;

    const tc = {
      a, d, battle, terrain,
      phase: (needFormA || needFormD) ? 'formation' : 'opening',
      formReady: { a: !needFormA, d: !needFormD },
      startReady: { a: !aHuman, d: !dHuman },
      queued: { a: null, d: null },
      auto: { a: false, d: false },
      paused: true,
      speed: this.fastTest ? 4 : 1,
      stepSeq: 0,
      formResolve: null,
      wakeResolve: null,
    };
    this.tacticalCtx = tc;

    for (const m of this._warAudience(this.warCtx.w)) this._syncTacticalToMember(m, true);

    // 1. Simultaneous Blind Formation Lock (20s timeout)
    if (tc.phase === 'formation') {
      await new Promise((resolve) => {
        tc.formResolve = resolve;
        tc._formTimer = setTimeout(resolve, 20000);
        if (tc.formReady.a && tc.formReady.d) { clearTimeout(tc._formTimer); resolve(); }
      });
      clearTimeout(tc._formTimer);
    }
    battle.deploy();
    if (!aHuman) { battle.aiCommands('a'); battle.aiTactic('a'); }
    if (!dHuman) { battle.aiCommands('d'); battle.aiTactic('d'); }

    // 2. Opening Command Pause (both human sides set initial orders/tactics and click 开始交战, 20s timeout)
    tc.phase = 'opening';
    this._broadcastTactical('TACTICAL_DEPLOYED', { startReady: { ...tc.startReady } });
    await new Promise((resolve) => {
      tc.wakeResolve = resolve;
      tc._openTimer = setTimeout(() => { tc.paused = false; resolve(); }, 20000);
      if (tc.startReady.a && tc.startReady.d) { clearTimeout(tc._openTimer); tc.paused = false; resolve(); }
    });
    clearTimeout(tc._openTimer);

    tc.phase = 'fight';
    this._broadcastTactical('TACTICAL_STARTED');

    // 3. Authoritative Step-Synchronized Skirmish Loop (`stepSeq`)
    while (!battle.over && !this.closed) {
      if (battle.duel) {
        await this._runOnlineDuel();
        continue;
      }
      // Execute queued player tactics in canonical ['a', 'd'] order
      if (tc.queued.a || tc.queued.d) {
        const qs = tc.queued.a ? 'a' : 'd';
        const tacId = tc.queued[qs];
        tc.queued[qs] = null;
        if (battle.side[qs].tp >= (TACTICS.find((t) => t.id === tacId)?.cost ?? 99) && battle.canTactic(qs, tacId)) {
          const ev = battle.tactic(qs, tacId);
          tc.stepSeq++;
          this._broadcastTactical('TACTICAL_STEP', { ev });
          if (!this.fastTest) await sleep(350);
          if (ev.ask) await this._resolveOnlineTaunt(ev);
          continue;
        }
      }
      if (tc.paused) {
        await new Promise((r) => { tc.wakeResolve = r; });
        continue;
      }
      const ev = battle.step();
      if (!ev) continue;
      tc.stepSeq++;
      this._broadcastTactical('TACTICAL_STEP', { ev });
      if (ev.type === 'tactic') {
        if (!this.fastTest) await sleep(350);
        if (ev.ask) await this._resolveOnlineTaunt(ev);
      } else if (!this.fastTest) {
        const beat = ev.type === 'attack' || ev.type === 'volley' ? 180 : ev.type === 'move' ? 95 : 40;
        await sleep(Math.max(15, Math.round(beat / Math.max(0.5, tc.speed))));
      }
    }

    this._broadcastTactical('TACTICAL_OVER', { over: battle.over });
    if (!this.fastTest) await sleep(400);
    this.tacticalCtx = null;
  }

  async _resolveOnlineTaunt(ev) {
    const tc = this.tacticalCtx;
    if (!tc) return;
    const { battle } = tc;
    const targetSide = ev.side === 'a' ? 'd' : 'a';
    const targetFaction = this.warCtx.field.faction(targetSide === 'a' ? 'att' : 'def');
    const pvpTaunt = battle.isHuman(ev.side) && battle.isHuman(targetSide);
    const yes = await this._askFaction(targetFaction, {
      kind: 'taunt',
      casterId: battle.side[ev.side].id,
      targetId: battle.side[targetSide].id,
      pvpTaunt,
    }, 15000, false);
    const r = battle.answerTaunt(!!yes);
    tc.stepSeq++;
    this._broadcastTactical('TACTICAL_TAUNT_ANS', { yes: !!yes, res: r });
    if (r?.type === 'duel') await this._runOnlineDuel();
  }

  async _runOnlineDuel() {
    const tc = this.tacticalCtx;
    if (!tc?.battle?.duel) return;
    const { battle } = tc;
    const duel = battle.duel;
    this._broadcastTactical('DUEL_OPEN', { aId: duel.side.a.id, dId: duel.side.d.id, hp: { a: duel.side.a.hp, d: duel.side.d.hp } });

    for (let t; (t = duel.next()) && !this.closed; ) {
      let cmd;
      if (battle.isHuman(t) && !tc.auto[t]) {
        const fac = this.warCtx.field.faction(t === 'a' ? 'att' : 'def');
        const ans = await this._askFaction(fac, {
          kind: 'duel_cmd',
          side: t,
          id: duel.side[t].id,
          foeId: duel.side[t === 'a' ? 'd' : 'a'].id,
          hp: { a: duel.side.a.hp, d: duel.side.d.hp },
        }, 15000, null);
        cmd = ans || duel.aiCommand(t);
      } else {
        cmd = duel.aiCommand(t);
      }
      const before = { a: duel.side.a.hp, d: duel.side.d.hp };
      const act = duel.act(t, cmd);
      const after = { a: duel.side.a.hp, d: duel.side.d.hp };
      tc.stepSeq++;
      this._broadcastTactical('DUEL_BEAT', { side: t, act, before, after, curse: { ...duel.curse } });
      if (!this.fastTest) await sleep(550);
    }

    const end = battle.resolveDuel();
    tc.stepSeq++;
    this._broadcastTactical('DUEL_END', { end });
    if (!this.fastTest) await sleep(450);
  }

  async _handleTacticalCmd(member, msg) {
    const tc = this.tacticalCtx;
    if (!tc) return;
    const side = this._tacSideOfMember(member);
    if (!side || !tc.battle.isHuman(side)) return;
    const S = tc.battle.side[side];

    switch (msg.op) {
      case 'formation': {
        if (tc.phase !== 'formation') return;
        const f = Number(msg.formation);
        if (Number.isInteger(f) && f >= 0 && f < FORMATIONS.length && !(side === 'd' && tc.battle.castleDef)) {
          S.formation = f;
        }
        tc.formReady[side] = true;
        this._broadcastTactical('TACTICAL_FORM_READY', { formReady: { ...tc.formReady } });
        if (tc.formReady.a && tc.formReady.d) tc.formResolve?.();
        break;
      }
      case 'ready': {
        if (tc.phase !== 'opening') return;
        tc.startReady[side] = true;
        this._broadcastTactical('TACTICAL_START_READY', { startReady: { ...tc.startReady } });
        if (tc.startReady.a && tc.startReady.d) {
          tc.paused = false;
          tc.wakeResolve?.();
        }
        break;
      }
      case 'cmd': {
        if (KINDS.includes(msg.kind) && msg.cmd in COMMANDS) {
          S.cmd[msg.kind] = msg.cmd;
          this._broadcastTactical('TACTICAL_SYNC');
        }
        break;
      }
      case 'commandAll': {
        if (msg.cmd in COMMANDS) {
          tc.battle.commandAll(side, msg.cmd);
          this._broadcastTactical('TACTICAL_SYNC', { logHtml: `<em>${G.name(S.id)}：全军${COMMANDS[msg.cmd]}！</em>` });
        }
        break;
      }
      case 'withdrawAll': {
        tc.battle.withdrawAll(side);
        this._broadcastTactical('TACTICAL_SYNC', { logHtml: `<em>${G.name(S.id)}军全军撤退！</em>` });
        break;
      }
      case 'auto': {
        tc.auto[side] = !!msg.on;
        if (tc.auto[side]) tc.battle.aiCommands(side);
        this._broadcastTactical('TACTICAL_SYNC');
        break;
      }
      case 'tactic': {
        if (TACTICS.some((t) => t.id === msg.id) && !tc.queued[side] && tc.battle.canTactic(side, msg.id)) {
          tc.queued[side] = msg.id;
          this._broadcastTactical('TACTICAL_SYNC');
          if (tc.phase === 'fight' && tc.paused) tc.wakeResolve?.();
        }
        break;
      }
      case 'pause': {
        if (tc.phase !== 'fight') return;
        tc.paused = !!msg.on;
        this._broadcastTactical('TACTICAL_SYNC');
        if (!tc.paused) tc.wakeResolve?.();
        break;
      }
      case 'speed': {
        if ([0.5, 1, 2, 4].includes(msg.speed)) {
          tc.speed = msg.speed;
          this._broadcastTactical('TACTICAL_SYNC');
        }
        break;
      }
    }
  }
}

// ---------- Client-Side Room Wrapper (`RoomClient`) ----------
export class RoomClient {
  constructor(peer, { name = '玩家', seatToken = null, packHash = null, isHost = false } = {}) {
    this.peer = peer;
    this.name = name;
    this.seatToken = seatToken;
    this.packHash = packHash;
    this.isHost = isHost;
    this.memberId = null;
    this.roomCode = peer.roomCode ?? '';
    this.myFaction = null;
    this.lobby = null;
    this.g = null;
    this.turnDeadline = null;
    this.liveWar = null;
    this.seatsOnline = {};
    this.listeners = new Map(); // type -> Set<fn>
    this.pendingReq = new Map();
    this.reqSeq = 1;
    this.closed = false;

    peer.onMessage((msg) => this._onMessage(msg));
    peer.onClose(() => {
      this.closed = true;
      for (const [, p] of this.pendingReq) p.resolve({ ok: false, error: '连接已断开' });
      this.pendingReq.clear();
      this._emit('DISCONNECTED', {});
    });
  }

  async handshake({ timeoutMs = 8000 } = {}) {
    if (!this.packHash) this.packHash = await computePackHash();
    return new Promise((resolve, reject) => {
      const clean = () => { clearTimeout(t); offOk(); offErr(); offDisc(); };
      const t = setTimeout(() => { clean(); reject(new Error('握手超时')); }, timeoutMs);
      const offOk = this.on('WELCOME', (msg) => { clean(); resolve(msg); });
      const offErr = this.on('WELCOME_ERR', (msg) => { clean(); reject(new Error(msg.error || '加入被拒绝')); });
      const offDisc = this.on('DISCONNECTED', () => { clean(); reject(new Error('连接在握手完成前断开')); });
      this.peer.send({ type: 'HELLO', name: this.name, seatToken: this.seatToken, packHash: this.packHash, isHost: this.isHost });
    });
  }

  on(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(fn);
    return () => this.listeners.get(type)?.delete(fn);
  }

  _emit(type, msg) {
    for (const fn of this.listeners.get(type) ?? []) fn(msg);
    for (const fn of this.listeners.get('*') ?? []) fn(msg);
  }

  _onMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'WELCOME') {
      this.memberId = msg.memberId;
      this.seatToken = msg.seatToken;
      this.roomCode = msg.roomCode;
      this.isHost = !!msg.isHost;
    } else if (msg.type === 'LOBBY_STATE') {
      this.lobby = msg.lobby;
      this.myFaction = msg.myFaction;
    } else if (msg.type === 'STATE_SYNC' || msg.type === 'GAME_EVENT' || msg.type === 'AI_TURN') {
      if (msg.g) {
        this.g = msg.g;
        if (this.myFaction != null) {
          Object.defineProperty(this.g, 'viewer', { value: this.myFaction, writable: true, configurable: true, enumerable: false });
        }
      }
      if ('myFaction' in msg) this.myFaction = msg.myFaction;
      if ('turnDeadline' in msg) this.turnDeadline = msg.turnDeadline;
      if ('liveWar' in msg) this.liveWar = msg.liveWar;
      if (msg.seatsOnline) this.seatsOnline = msg.seatsOnline;
    } else if (msg.type === 'STRAT_RES') {
      if (msg.g) {
        this.g = msg.g;
        if (this.myFaction != null) {
          Object.defineProperty(this.g, 'viewer', { value: this.myFaction, writable: true, configurable: true, enumerable: false });
        }
      }
      const p = this.pendingReq.get(msg.reqId);
      if (p) { this.pendingReq.delete(msg.reqId); p.resolve(msg); }
    }
    this._emit(msg.type, msg);
  }

  claimFaction(faction) { this.peer.send({ type: 'CLAIM_FACTION', faction }); }
  setReady(ready) { this.peer.send({ type: 'SET_READY', ready: !!ready }); }
  updateHostConfig(config) { this.peer.send({ type: 'HOST_CONFIG', config }); }
  loadHostSave(state) { this.peer.send({ type: 'HOST_LOAD_SAVE', state }); }
  startGame() { this.peer.send({ type: 'HOST_START' }); }
  hostTakeover(faction, mode) { this.peer.send({ type: 'HOST_TAKEOVER', faction, mode }); }
  sendChat(text) { this.peer.send({ type: 'CHAT', text }); }
  answerPrompt(promptId, answer) { this.peer.send({ type: 'PROMPT_ANS', promptId, answer }); }
  spectateWar(on) { this.peer.send({ type: 'SPECTATE_WAR', on: !!on }); }
  warCmd(op, args = {}) { this.peer.send({ type: 'WAR_CMD', op, ...args }); }
  tacticalCmd(op, args = {}) { this.peer.send({ type: 'TACTICAL_CMD', op, ...args }); }

  stratCmd(op, args = {}) {
    if (this.closed) return Promise.resolve({ ok: false, error: '连接已断开' });
    const reqId = `r-${this.reqSeq++}`;
    return new Promise((resolve) => {
      this.pendingReq.set(reqId, { resolve });
      this.peer.send({ type: 'STRAT_CMD', reqId, op, ...args });
    });
  }

  close() {
    this.closed = true;
    this.peer.close();
  }
}

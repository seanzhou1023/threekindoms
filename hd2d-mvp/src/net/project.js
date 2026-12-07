// Fog-safe & RNG-safe state projection for Online Multiplayer (Phase 2, Design §5.2 & Review [P0-5]).
// The authoritative Host holds canonical `g` (including `g.seed`), `Field`, and `Tactical`; every Guest or
// Spectator receives a redacted projection tailored to their faction (`viewerFaction`) or side (`viewerSide`).
import { data, cityKnown, NONE, SERVING, UNAPPEARED } from '../core/game.js';

// Deterministic SHA-256 fingerprint of the active data pack (or 'base' when none is loaded) so Host & Guests
// refuse mismatched mod packs before starting a room.
export async function computePackHash() {
  const D = data();
  if (!D?.pack) return 'base-v1';
  const payload = JSON.stringify({
    pack: D.pack,
    cities: D.cities?.map((c) => [c.id, c.name, c.faction, c.roads]),
    factions: D.factions?.map((f) => [f.id, f.ruler]),
    officers: D.officers?.length ?? 0,
  });
  if (globalThis.crypto?.subtle) {
    const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
    return `${D.pack.id}:${[...new Uint8Array(buf)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('')}`;
  }
  let h = 2166136261 >>> 0;
  for (let i = 0; i < payload.length; i++) h = Math.imul(h ^ payload.charCodeAt(i), 16777619) >>> 0;
  return `${D.pack.id}:${h.toString(16).padStart(8, '0')}`;
}

// Project canonical campaign state `g` for `viewerFaction` (integer faction id, or `null` for spectator).
// Invariant [P0-5]: NEVER strips `c.officers` ID arrays on unscouted cities, so `officerCity(g, id)`,
// `factionOf(g, id)` and `!t.officers.length` remain valid on every client!
export function projectGame(g, viewerFaction = null) {
  const out = structuredClone(g);
  out.seed = 0; // Never leak RNG state to clients
  out.remote = true;

  // Strip any private tokens from seats metadata
  if (out.seats) {
    for (const f of Object.keys(out.seats)) {
      if (out.seats[f] && typeof out.seats[f] === 'object') {
        const { token: _drop, ...pub } = out.seats[f];
        out.seats[f] = pub;
      }
    }
  }

  // Scope private intelligence stores to viewerFaction alone
  if (out.scoutedBy) out.scoutedBy = viewerFaction != null && out.scoutedBy[viewerFaction] ? { [viewerFaction]: out.scoutedBy[viewerFaction] } : {};
  if (out.searchedBy) out.searchedBy = viewerFaction != null && out.searchedBy[viewerFaction] ? { [viewerFaction]: out.searchedBy[viewerFaction] } : {};
  if (out.visitsBy) out.visitsBy = viewerFaction != null && out.visitsBy[viewerFaction] ? { [viewerFaction]: out.visitsBy[viewerFaction] } : {};
  if (out.digests) out.digests = viewerFaction != null && out.digests[viewerFaction] ? { [viewerFaction]: out.digests[viewerFaction] } : {};

  const strict = out.rules?.fogOfWar === 'strict' && out.rules?.preset !== 'coop';
  if (strict) {
    for (const c of out.cities) {
      const known = viewerFaction != null && cityKnown(g, viewerFaction, c.id);
      if (!known && c.faction !== NONE) {
        c.unscouted = true;
        c.gold = null;
        c.rice = null;
        c.reserve = null;
        c.treasure = null;
        c.land = null;
        c.industry = null;
        c.disaster = null;
        c.gov = null;
        for (const id of c.officers) {
          const o = out.officers[id];
          if (o && o.status === SERVING) {
            o.loyalty = null;
            o.soldiers = null;
            o.hp = null;
          }
        }
      }
    }
  }

  // Never leak exact unappeared officer locations if hidden
  for (const o of out.officers) {
    if (o && o.status === UNAPPEARED) {
      o.loyalty = 0;
    }
  }
  return out;
}

// Project active `Field` war state + `war` setup for `viewerSide` ('att' | 'def' | null for spectator).
// Redacts hidden enemy ambushes (`十面埋伏`) and enemy war chest `gold`, and hides opponent's custom
// `布阵` coordinates while `deploying` is still underway!
export function projectWar(field, viewerSide = null, { deploying = false, defaultPos = null } = {}) {
  const snap = field.snapshot();
  const foeSide = viewerSide === 'att' ? 'def' : viewerSide === 'def' ? 'att' : null;
  if (snap.ambush) {
    if (viewerSide == null) snap.ambush = { att: null, def: null };
    else if (foeSide) snap.ambush[foeSide] = null;
  }
  // During simultaneous parallel 布阵, hide the other side's custom unit shifts until both sides finish deploying.
  if (deploying && defaultPos) {
    for (const u of snap.units) {
      if (viewerSide == null || u.side !== viewerSide) {
        const orig = defaultPos[u.id];
        if (orig) { u.x = orig[0]; u.y = orig[1]; }
      }
    }
  }
  const war = structuredClone(field.war);
  if (viewerSide == null) {
    war.att.gold = null;
    war.def.gold = null;
  } else if (foeSide && war[foeSide]) {
    war[foeSide].gold = null;
  }
  const officers = {};
  for (const id of [...field.war.att.ids, ...field.war.def.ids]) {
    if (field.g.officers[id]) officers[id] = structuredClone(field.g.officers[id]);
  }
  return { snap, war, officers };
}

// Project a `Tactical` skirmish snapshot so Guests and Spectators stay 100% step-synchronized with Host.
export function projectTactical(battle) {
  return structuredClone({
    round: battle.round,
    over: battle.over,
    awaitTaunt: battle.awaitTaunt,
    side: {
      a: { id: battle.side.a.id, hp: battle.side.a.hp, tp: battle.side.a.tp, formation: battle.side.a.formation, cmd: battle.side.a.cmd, fx: battle.side.a.fx, fate: battle.side.a.fate, usedThisRound: battle.side.a.usedThisRound },
      d: { id: battle.side.d.id, hp: battle.side.d.hp, tp: battle.side.d.tp, formation: battle.side.d.formation, cmd: battle.side.d.cmd, fx: battle.side.d.fx, fate: battle.side.d.fate, usedThisRound: battle.side.d.usedThisRound },
    },
    units: battle.units.map((u) => ({
      side: u.side, idx: u.idx, kind: u.kind, x: u.x, y: u.y, hp: u.hp, max: u.max, out: u.out, dead: u.dead, face: u.face,
    })),
  });
}

export function applyTacticalProjection(battle, proj) {
  if (!battle || !proj) return;
  battle.round = proj.round;
  battle.over = proj.over;
  battle.awaitTaunt = proj.awaitTaunt;
  for (const s of ['a', 'd']) {
    const ps = proj.side?.[s], bs = battle.side?.[s];
    if (!ps || !bs) continue;
    bs.hp = ps.hp; bs.tp = ps.tp; bs.formation = ps.formation;
    Object.assign(bs.cmd, ps.cmd);
    Object.assign(bs.fx, ps.fx);
    bs.fate = ps.fate;
    bs.usedThisRound = ps.usedThisRound;
  }
  if (Array.isArray(proj.units)) {
    for (const pu of proj.units) {
      const bu = battle.units.find((x) => x.side === pu.side && x.idx === pu.idx);
      if (bu) Object.assign(bu, pu);
    }
  }
}

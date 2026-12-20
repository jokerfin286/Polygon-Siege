import { randomBytes, randomInt } from 'node:crypto';
import { createCoopGame, validCoopAction, validCoopCore } from './coop-game.mjs';

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const codePattern = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;
const keyPattern = /^[A-Za-z0-9_-]{32}$/;
const choicePattern = /^[A-Za-z0-9_-]{1,32}$/;
const statusPath = '/api/coop/status';
const bodyLimit = 1024;
const maxRooms = 80;
const maxActiveRooms = 12;
const maxRoomAge = 45 * 60_000;
const maxWait = 5 * 60_000;
const terminalAge = 120_000;
const connectionWindow = 3_000;
const reconnectWindow = 30_000;
const tickRate = 30;
const neutral = { x: 0, y: 0, dash: false };

function jsonText(res, status, text) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Referrer-Policy': 'no-referrer',
    ...(status === 405 ? { Allow: 'GET, POST' } : {}),
  });
  res.end(text);
}
function json(res, status, value) {
  jsonText(res, status, JSON.stringify(value));
}

function keysOnly(body, keys) {
  return Object.keys(body).every(key => keys.includes(key));
}

async function parseBody(req) {
  if (typeof req.headers['content-type'] !== 'string' ||
      !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']) ||
      Number(req.headers['content-length'] ?? 0) > bodyLimit) {
    req.resume();
    return null;
  }
  let bytes = 0;
  const chunks = [];
  try {
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      bytes += chunk.length;
      if (bytes > bodyLimit) {
        req.resume();
        return null;
      }
      chunks.push(chunk);
    }
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch { return null; }
}

function active(room, now) {
  return room.players.filter(player => now - player.seen < connectionWindow).length;
}

function view(room, now) {
  const snapshot = room.game?.snapshot() ?? null;
  return {
    connected: active(room, now),
    phase: snapshot?.status ?? 'waiting',
    game: snapshot,
  };
}

function playerAt(now, core) {
  return { key: randomBytes(24).toString('base64url'), seen: now, core: core ?? 'circle', burst: 0, burstStart: now };
}

function validInput(body) {
  return keysOnly(body, ['code', 'key', 'x', 'y', 'dash', 'choice', 'action']) &&
    Number.isFinite(body.x) && Math.abs(body.x) <= 1 &&
    Number.isFinite(body.y) && Math.abs(body.y) <= 1 && typeof body.dash === 'boolean' &&
    (body.choice === undefined || typeof body.choice === 'string' && choicePattern.test(body.choice)) &&
    (body.action === undefined || validCoopAction(body.action));
}

export function createCoopService({ origin, gameFactory = createCoopGame, clock = Date.now } = {}) {
  if (typeof origin !== 'string' || new URL(origin).origin !== origin) throw new TypeError('Co-op requires an exact origin');
  const rooms = new Map(), entryLimits = new Map();
  let stopped = false, nextPrune = 0;

  function prune(now) {
    for (const [code, room] of rooms) {
      if (now - room.created >= maxRoomAge || (!room.game && now - room.created >= maxWait) ||
          room.game && room.players.some(player => now - player.seen >= reconnectWindow) ||
          room.ended !== null && now - room.ended >= terminalAge) {
        rooms.delete(code);
      }
    }
    if (now >= nextPrune) {
      nextPrune = now + 60_000;
      for (const [ip, entry] of entryLimits) if (now - entry.start >= 60_000) entryLimits.delete(ip);
    }
  }

  function tick() {
    const now = clock();
    prune(now);
    for (const [code, room] of rooms) {
      if (!room.game || room.ended !== null) continue;
      try {
        if (active(room, now) === 2) {
          room.game.step(1 / tickRate);
          if ((room.game.status ?? room.game.snapshot().status) !== 'playing') room.ended = now;
        } else {
          // A disconnected player's last movement cannot stick on reconnect.
          room.players.forEach((player, slot) => {
            if (now - player.seen >= connectionWindow) room.game.input(slot, neutral);
          });
        }
      } catch {
        // One bad simulation must not take the whole server down.
        rooms.delete(code);
      }
    }
  }

  const timer = setInterval(tick, 1000 / tickRate);
  timer.unref?.();

  function entryAllowed(req, now) {
    // Don't trust user-supplied forwarding headers.
    const ip = req.socket?.remoteAddress ?? 'unknown';
    let entry = entryLimits.get(ip);
    if (!entry || now - entry.start >= 60_000) {
      if (!entry && entryLimits.size >= 3000) return false;
      entryLimits.set(ip, entry = { start: now, count: 0 });
    }
    return ++entry.count <= 30;
  }

  function syncAllowed(player, now) {
    if (now - player.burstStart >= 1000) {
      player.burstStart = now;
      player.burst = 0;
    }
    return ++player.burst <= 75;
  }

  async function handle(req, res) {
    const fail = (status, error) => json(res, status, { error });
    const path = req.url?.split('?')[0];
    if (stopped) return fail(503, 'capacity');
    if ((req.headers.origin !== undefined && req.headers.origin !== origin) ||
        req.headers['sec-fetch-site'] === 'cross-site') return fail(403, 'origin');
    if (path === statusPath) {
      return req.method === 'GET' ? json(res, 200, { enabled: true }) : fail(405, 'method');
    }
    if (req.method !== 'POST') return fail(405, 'method');
    const op = path?.match(/^\/api\/coop\/(create|join|sync|leave)$/)?.[1];
    if (!op) return fail(404, 'notFound');
    const body = await parseBody(req);
    if (!body) return fail(400, 'badRequest');
    if (stopped) return fail(503, 'capacity');
    const now = clock();
    prune(now);

    if (op === 'create' || op === 'join') {
      if (!entryAllowed(req, now)) return fail(429, 'rate');
      if (op === 'create') {
        if (!keysOnly(body, ['core']) || body.core !== undefined && !validCoopCore(body.core)) return fail(400, 'badRequest');
        if (rooms.size >= maxRooms) return fail(503, 'capacity');
        let code;
        do {
          code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('');
        } while (rooms.has(code));
        const first = playerAt(now, body.core);
        const room = { players: [first], game: null, created: now, ended: null };
        rooms.set(code, room);
        return json(res, 200, { code, key: first.key, slot: 0, state: view(room, now) });
      }
    }

    const code = typeof body.code === 'string' && body.code.length <= 16 ? body.code.trim().toUpperCase() : '';
    if (!codePattern.test(code)) return fail(400, 'badRequest');
    if (op === 'join' ? !keysOnly(body, ['code', 'core']) || body.core !== undefined && !validCoopCore(body.core) :
        typeof body.key !== 'string' || !keyPattern.test(body.key) ||
        (op === 'sync' ? !validInput(body) : !keysOnly(body, ['code', 'key']))) {
      return fail(400, 'badRequest');
    }
    const room = rooms.get(code);
    if (!room) return fail(404, 'roomNotFound');
    const activate = () => {
      if (room.game || active(room, now) !== 2) return true;
      if ([...rooms.values()].filter(r => r.game && r.ended === null).length >= maxActiveRooms) return false;
      room.game = gameFactory({ cores: room.players.map(player => player.core) });
      return true;
    };
    if (op === 'join') {
      if (room.players.length !== 1) return fail(409, 'roomFull');
      const second = playerAt(now, body.core);
      room.players.push(second);
      if (!activate()) {
        room.players.pop();
        return fail(503, 'capacity');
      }
      return json(res, 200, { code, key: second.key, slot: 1, state: view(room, now) });
    }
    const slot = room.players.findIndex(player => player.key === body.key);
    if (slot < 0) return fail(403, 'invalidKey');
    if (op === 'leave') {
      rooms.delete(code);
      return json(res, 200, { ok: true });
    }
    const player = room.players[slot];
    if (!syncAllowed(player, now)) return fail(429, 'rate');
    player.seen = now;
    if (!activate()) return fail(503, 'capacity');
    if (room.game && room.ended === null && active(room, now) === 2) {
      const { x, y, dash, choice, action } = body;
      room.game.input(slot, {
        x, y, dash, ...(choice === undefined ? {} : { choice }), ...(action === undefined ? {} : { action }),
      });
    }
    const state = view(room, now);
    // Both clients can poll within one engine tick. Serialize the same
    // authoritative frame at most once while the connection count is stable.
    const cache = room.syncSnapshot;
    if (cache?.frame !== state.game || cache?.connected !== state.connected) {
      room.syncSnapshot = { frame: state.game, connected: state.connected, body: JSON.stringify({ state }) };
    }
    return jsonText(res, 200, room.syncSnapshot.body);
  }

  return {
    handle(req, res) {
      return handle(req, res).catch(() => {
        if (!res.headersSent) json(res, 500, { error: 'unavailable' });
        else res.end();
      });
    },
    close() {
      stopped = true;
      clearInterval(timer);
      rooms.clear();
      entryLimits.clear();
    },
  };
}

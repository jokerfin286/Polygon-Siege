import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { createCoopService } from '../server/coop.mjs';

async function fixture(t, options = {}) {
  let service;
  const server = createServer((req, res) => void service.handle(req, res));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  service = createCoopService({ origin, ...options });
  t.after(() => {
    service.close();
    return new Promise(resolve => server.close(resolve));
  });
  async function send(op, data = {}, status = 200, options = {}) {
    const response = await fetch(origin + '/api/coop/' + op, {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify(data),
      ...options,
    });
    const body = await response.json();
    assert.equal(response.status, status, op + ' ' + JSON.stringify(body));
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('access-control-allow-origin'), null);
    return body;
  }
  return { origin, send };
}

const input = ({ code, key }, extra = {}) => ({ code, key, x: 0, y: 0, dash: false, ...extra });

test('Real HTTP create, join, shared ticks, private keys and explicit leave', async t => {
  const calls = [];
  let ticks = 0, starts = 0;
  let now = 100_000;
  const { send } = await fixture(t, { clock: () => now, gameFactory: () => {
    starts++;
    return {
      input(slot, value) { calls.push({ slot, value }); },
      step(dt) { assert.equal(dt, 1 / 30); ticks++; },
      snapshot() { return { status: 'playing', ticks }; },
    };
  } });
  assert.deepEqual(await send('status', null, 200, { method: 'GET', body: undefined }), { enabled: true });
  const a = await send('create');
  assert.match(a.code, /^[A-Z2-9]{6}$/);
  assert.match(a.key, /^[A-Za-z0-9_-]{32}$/);
  assert.equal(a.slot, 0);
  assert.deepEqual(a.state, { connected: 1, phase: 'waiting', game: null });
  assert.equal((await send('sync', input(a))).state.phase, 'waiting');
  assert.equal(starts, 0);
  const b = await send('join', { code: ' ' + a.code.toLowerCase() + ' ' });
  assert.equal(b.code, a.code);
  assert.notEqual(b.key, a.key);
  assert.equal(b.slot, 1);
  assert.equal(b.state.connected, 2);
  assert.equal(b.state.phase, 'playing');
  assert.deepEqual(await send('join', { code: a.code }, 409), { error: 'roomFull' });
  assert.deepEqual(await send('sync', input({ ...a, key: 'X'.repeat(32) }), 403), { error: 'invalidKey' });
  const first = await send('sync', input(a, { x: 1, y: -0.75, dash: true, choice: 'fire-boost' }));
  assert.deepEqual(Object.keys(first.state).sort(), ['connected', 'game', 'phase']);
  assert.ok(!JSON.stringify(first).includes(a.key) && !JSON.stringify(first).includes(b.key));
  await send('sync', input(b, { x: -0.5 }));
  assert.deepEqual(calls, [
    { slot: 0, value: { x: 1, y: -0.75, dash: true, choice: 'fire-boost' } },
    { slot: 1, value: { x: -0.5, y: 0, dash: false } },
  ]);
  await sleep(120);
  assert.ok((await send('sync', input(a))).state.game.ticks >= 1);
  assert.equal(starts, 1);

  now += 3500;
  assert.equal((await send('sync', input(a))).state.connected, 1);
  const parked = ticks;
  await sleep(90);
  assert.equal(ticks, parked, 'stops advancing until the other player reconnects');
  assert.equal((await send('sync', input(b))).state.connected, 2);
  await sleep(90);
  assert.ok(ticks > parked);
  assert.equal(starts, 1, 'reconnect never starts another simulation');

  assert.deepEqual(await send('leave', { code: b.code, key: b.key }), { ok: true });
  assert.deepEqual(await send('sync', input(a), 404), { error: 'roomNotFound' });
});

test('Validates origin, method, JSON, body bounds, movement, IDs and rate limits', async t => {
  const { send, origin } = await fixture(t, { gameFactory: () => { throw new Error('must not start'); } });
  assert.deepEqual(await send('create', {}, 403, {
    headers: { origin: 'https://example.test', 'content-type': 'application/json' },
  }), { error: 'origin' });
  assert.deepEqual(await send('create', null, 405, { method: 'GET', body: undefined }), { error: 'method' });
  assert.deepEqual(await send('create', null, 400, { body: '[' }), { error: 'badRequest' });
  assert.deepEqual(await send('create', null, 400, { body: ' '.repeat(1025) }), { error: 'badRequest' });
  const chunked = await new Promise((resolve, reject) => {
    const req = request(origin + '/api/coop/create', { method: 'POST', headers: { origin, 'content-type': 'application/json' } }, res => {
      res.resume();
      resolve(res.statusCode);
    });
    req.on('error', reject);
    req.write(' '.repeat(600)); req.write(' '.repeat(600)); req.end();
  });
  assert.equal(chunked, 400);
  const a = await send('create', {}, 200, { headers: { 'content-type': 'application/json' } });
  for (const extra of [{ x: 1.01 }, { y: '1' }, { dash: 1 }, { choice: '../path' }, { choice: 'a'.repeat(33) }, { damage: 9 }]) {
    assert.deepEqual(await send('sync', input(a, extra), 400), { error: 'badRequest' });
  }
  assert.deepEqual(await send('join', { code: '!!!!' }, 400), { error: 'badRequest' });
  for (let i = 0; i < 28; i++) await send('join', { code: 'ZZZZZZ' }, 404);
  assert.deepEqual(await send('create', {}, 429), { error: 'rate' });
});

test('Terminal status remains readable; abandoned active rooms and waiting rooms expire', async t => {
  let now = 100_000;
  let advanced = 0;
  const { send } = await fixture(t, { clock: () => now, gameFactory: () => ({
    input() {},
    step() { advanced++; },
    snapshot() { return { status: advanced ? 'won' : 'playing' }; },
  }) });
  const abandoned = await send('create');
  const a = await send('create');
  const b = await send('join', { code: a.code });
  await sleep(90);
  assert.equal((await send('sync', input(b))).state.phase, 'won');
  assert.equal((await send('sync', input(a))).state.phase, 'won');
  assert.equal(advanced, 1, 'frozen terminal state');
  now += 30_001;
  assert.deepEqual(await send('sync', input(a), 404), { error: 'roomNotFound' });
  now += 300_000;
  assert.deepEqual(await send('join', { code: abandoned.code }, 404), { error: 'roomNotFound' });
});

test('Real native rooms accept core choice, actions and owner-paused combat over HTTP', async t => {
  const { send } = await fixture(t);
  assert.deepEqual(await send('create', { core: 'constructor' }, 400), { error: 'badRequest' });
  assert.deepEqual(await send('create', { core: 'square', coins: 3000 }, 400), { error: 'badRequest' });
  const a = await send('create', { core: 'square' });
  assert.deepEqual(await send('join', { code: a.code, core: 'unknown' }, 400), { error: 'badRequest' });
  const b = await send('join', { code: a.code, core: 'triangle' });
  assert.equal(b.state.phase, 'playing');
  assert.deepEqual(b.state.game.players.map(p => p.shapeId), ['square','triangle']);
  assert.deepEqual(b.state.game.players.map(p => p.maxHp), [175,100]);
  assert.ok(b.state.game.view);
  for (const action of ['replace:99','replace:-1','kill','constructor',0,'pause\n']) {
    assert.deepEqual(await send('sync', input(a, { action }), 400), { error: 'badRequest' });
  }
  const paused = (await send('sync', input(a, { action: 'pause' }))).state.game;
  assert.deepEqual(paused.pause, { slot: 0, kind: 'manual' });
  await sleep(90);
  const same = (await send('sync', input(b, { action: 'resume', x: -1 }))).state.game;
  assert.deepEqual(paused, same, 'the teammate cannot unpause a shared dialog');
  await send('sync', input(a, { action: 'resume' }));
  const one = (await send('sync', input(a, { x: -1 }))).state.game;
  await send('sync', input(b, { x: 1 }));
  await sleep(90);
  const next = (await send('sync', input(b))).state.game;
  assert.ok(next.elapsed > one.elapsed);
  assert.ok(next.players[0].x < one.players[0].x && next.players[1].x > one.players[1].x);
});

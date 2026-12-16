import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createApi } from '../server/api.mjs';
import { blankProgress, readProgress, hasProgress } from '../src/account/progress.ts';
import { AccountError, api } from '../src/account/api.ts';
import { CloudSave } from '../src/account/sync.ts';

function mockStorage() {
  const values = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  } });
  return values;
}

function example(coins) {
  const p = blankProgress();
  p.meta.coins = coins;
  p.meta.rerollStock = 3;
  p.meta.upgrades.s_hp = 2;
  p.meta.unlockedColors.push('gold');
  p.meta.colorId = 'gold';
  p.meta.unlockedThemes.push('ice');
  p.meta.themeId = 'ice';
  p.best = 13_123_456;
  p.scores.push({ name: 'YOU', score: p.best, time: 1257.25, kills: 12_345, level: 210, date: 1, shape: 'star', runId: 'test-1' });
  p.meta.lastPayout = { runId: 'test-1', coins: 750 };
  return p;
}

test('Personal save format preserves valid guest data including large scores', () => {
  const p = example(900);
  assert.deepEqual(readProgress(p), p);
  assert.equal(hasProgress(p), true);
  assert.equal(hasProgress(blankProgress()), false);
  assert.equal(readProgress({ ...p, version: 2 }), null);
  assert.equal(readProgress({ ...p, scores: [null] }), null);
  assert.equal(readProgress({ ...p, meta: { ...p.meta, upgrades: { s_hp: 75 } } }), null);
  assert.equal(readProgress({ ...p, meta: { ...p.meta, coins: -1 } }), null);
  assert.equal(readProgress({ ...p, meta: { ...p.meta, rerollStock: 9 } }), null);
  assert.equal(readProgress({ ...p, meta: { ...p.meta, colorId: 'not-unlocked' } }), null);
});

test('Two sessions, persistent SQLite, registration, login, conflicts, ownership, expiry and logout', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ps-accounts-'));
  const database = join(dir, 'test.sqlite');
  let now = Date.now();
  let backend;
  const server = createServer((req, res) => backend.handle(req, res));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const start = () => createApi({ origin, database, clock: () => now });
  backend = start();
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    backend.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const network = globalThis.fetch;
  function client() {
    let cookie = '';
    let last = '';
    async function fetch(path, opts) {
      const response = await network(origin + path, { ...opts, headers: { ...opts.headers, origin, cookie } });
      if (response.headers.has('set-cookie')) {
        last = response.headers.get('set-cookie');
        cookie = last.split(';')[0];
      }
      return response;
    }
    return { select() { globalThis.fetch = fetch; }, cookie: () => last };
  }
  t.after(() => { globalThis.fetch = network; });
  const deviceA = client(), deviceB = client(), deviceC = client();
  const credentials = { login: 'Тест_51', password: randomUUID(), remember: true };
  deviceA.select();
  await assert.rejects(api.session(), { code: 'expired' });
  await assert.rejects(api.authenticate('register', { ...credentials, password: 'short' }), { code: 'badPassword' });
  await assert.rejects(api.authenticate('register', { ...credentials, login: 'a b' }), { code: 'badLogin' });
  const a = await api.authenticate('register', credentials);
  assert.equal(a.progress, null);
  assert.match(deviceA.cookie(), /HttpOnly; SameSite=Lax/);
  assert.match(deviceA.cookie(), /Max-Age=2592000/);
  assert.deepEqual(await api.session(), a);
  const p = example(501);
  const saved = await api.save(a.user.id, 0, p);
  assert.equal(saved.revision, 1);
  assert.deepEqual(await api.save(a.user.id, 0, p), saved);
  backend.close();
  backend = start();
  assert.deepEqual(await api.session(), saved);
  deviceB.select();
  const otherCase = { ...credentials, login: 'тест_51', remember: false };
  await assert.rejects(api.authenticate('register', otherCase), { code: 'taken' });
  await assert.rejects(api.authenticate('login', { ...credentials, password: randomUUID() }), { code: 'credentials' });
  assert.deepEqual(await api.authenticate('login', otherCase), saved);
  assert.doesNotMatch(deviceB.cookie(), /Max-Age/);
  const changed = await api.save(a.user.id, 1, example(400));
  deviceA.select();
  await assert.rejects(api.save(a.user.id, 1, example(300)), error =>
    error.code === 'conflict' && error.latest.progress.meta.coins === 400);
  await assert.rejects(api.save(a.user.id, 2, { ...p, best: -1 }), { code: 'badSave' });
  assert.deepEqual(await api.session(), changed);
  deviceC.select();
  const c = await api.authenticate('register', { ...credentials, login: 'Another_4' });
  assert.notEqual(c.user.id, a.user.id);
  await assert.rejects(api.save(a.user.id, 0, p), { code: 'expired' });
  assert.equal((await api.session()).progress, null);
  await api.logout(c.user.id);
  await assert.rejects(api.session(), { code: 'expired' });
  deviceB.select();
  await api.logout(a.user.id);
  await assert.rejects(api.session(), { code: 'expired' });
  deviceA.select();
  assert.deepEqual(await api.session(), changed);
  const won = example(400);
  won.meta.winter2026 = true;
  const rewarded = await api.save(a.user.id, changed.revision, won);
  assert.deepEqual(await api.save(a.user.id, changed.revision, won), rewarded, 'lost response remains idempotent');
  deviceB.select();
  await api.authenticate('login', credentials);
  assert.equal((await api.session()).progress.meta.winter2026, true, 'second device reads the unlock');
  await assert.rejects(api.save(a.user.id, changed.revision, example(500)), { code: 'conflict' });
  const retained = await api.save(a.user.id, rewarded.revision, example(37));
  assert.equal(retained.progress.meta.coins, 37, 'old clients still save ordinary changes');
  assert.equal(retained.progress.meta.winter2026, true, 'old clients cannot erase the unlock');
  assert.equal(readProgress({ ...won, meta: { ...won.meta, winter2026: 'yes' } }), null);
  const rewardOnly = blankProgress();
  rewardOnly.meta.winter2026 = true;
  assert.equal(hasProgress(rewardOnly), true);
  deviceC.select();
  await api.authenticate('login', { ...credentials, login: 'Another_4' });
  assert.equal((await api.session()).progress, null, 'unlock cannot leak to a different account');
  deviceA.select();
  now += 31 * 86400 * 1000;
  await assert.rejects(api.session(), { code: 'expired' });
});

const initial = { user: { id: 'alice', login: 'Alice' }, revision: 1, updatedAt: 1, progress: example(12) };

test('A queued save survives a reload, remains per user and retries when connectivity returns', async () => {
  const values = mockStorage();
  const offline = new CloudSave(initial, { save: async () => { throw new Error('offline'); } });
  offline.change(example(75));
  await offline.flush();
  assert.equal(offline.snapshot().status, 'offline');
  assert.equal(values.size, 1);
  const other = new CloudSave({ ...initial, user: { id: 'bob', login: 'Bob' } });
  assert.equal(other.progress.meta.coins, 12);
  const retry = new CloudSave(initial, { save: async (id, revision, progress) => {
    assert.equal(id, 'alice');
    assert.equal(revision, 1);
    assert.deepEqual(progress, example(75));
    return { ...initial, revision: 2, updatedAt: 2, progress };
  } });
  await retry.flush();
  assert.equal(retry.snapshot().status, 'synced');
  assert.equal(values.size, 0);
});

test('Expired sessions retain changes for the original account until it signs in again', async () => {
  const values = mockStorage();
  const stale = new CloudSave(initial, { save: async () => { throw new AccountError('expired'); } });
  stale.change(example(76));
  await stale.flush();
  assert.equal(stale.snapshot().status, 'expired');
  stale.change(example(42));
  assert.equal(stale.dirty, true);
  const next = new CloudSave(initial, { save: async (id, revision, progress) => {
    assert.equal(id, initial.user.id);
    assert.equal(progress.meta.coins, 42);
    return { ...initial, revision: revision + 1, progress };
  } });
  await next.flush();
  assert.equal(next.snapshot().status, 'synced');
  assert.equal(values.size, 0);
});

test('A delayed save response cannot remove a newer queued save from another tab', async () => {
  mockStorage();
  const first = new CloudSave(initial, { save: async () => ({ ...initial, revision: 2, progress: example(80) }) });
  const second = new CloudSave(initial, { save: async () => { throw new Error('offline'); } });
  first.change(example(80));
  second.change(example(70));
  await Promise.all([first.flush(), second.flush()]);
  assert.equal(first.dirty, false);
  assert.equal(new CloudSave(initial).progress.meta.coins, 70);
});

test('Multiple purchases in flight use the last balance and the new revision', async () => {
  mockStorage();
  const sent = [];
  const profile = new CloudSave(initial, { save: async (id, revision, progress) => {
    sent.push([revision, progress.meta.coins]);
    return { ...initial, revision: revision + 1, updatedAt: 2, progress };
  } });
  profile.change(example(10));
  profile.change(example(7));
  profile.change(example(3));
  await profile.flush();
  assert.deepEqual(sent, [[1,10],[2,3]]);
  assert.equal(profile.dirty, false);
});

test('Conflicting devices explicitly choose one complete save and never add balances', async () => {
  for (const local of [false, true]) {
    const values = mockStorage();
    const latest = { ...initial, revision: 2, progress: example(999) };
    const sync = new CloudSave(initial, { save: async (id, revision, progress) => {
      if (revision !== 2) throw new AccountError('conflict', latest);
      return { ...latest, revision: 3, progress };
    } });
    sync.change(example(45));
    await sync.flush();
    assert.equal(sync.snapshot().status, 'conflict');
    if (local) {
      await sync.chooseDevice();
      assert.equal(sync.progress.meta.coins, 45);
      assert.equal(sync.snapshot().status, 'synced');
    } else assert.equal(sync.chooseServer().progress.meta.coins, 999);
    assert.equal(values.size, 0);
  }
});

test('A seasonal reward survives offline and newer ordinary edits in the queue', async () => {
  mockStorage();
  const won = example(12);
  won.meta.winter2026 = true;
  const offline = new CloudSave(initial, { save: async () => { throw new Error('offline'); } });
  offline.change(won);
  await offline.flush();
  offline.change(example(15));
  await offline.flush();
  const retry = new CloudSave(initial, { save: async (id, revision, progress) => {
    assert.equal(id, 'alice');
    assert.equal(progress.meta.coins, 15);
    assert.equal(progress.meta.winter2026, true);
    return { ...initial, revision: revision + 1, progress };
  } });
  await retry.flush();
  assert.equal(retry.snapshot().status, 'synced');
  assert.equal(retry.progress.meta.winter2026, true);
});

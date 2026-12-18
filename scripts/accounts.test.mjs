import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createApi } from '../server/api.mjs';
import { seedLegacyProgress } from './legacy-progress-fixture.mjs';
import { blankProgress, readProgress, hasProgress } from '../src/account/progress.ts';
import { AccountError, api, request } from '../src/account/api.ts';
import { canReset, shopSpent, resetOdds, resetPurchases, resetGuest, saveMeta, loadMeta, newMeta, buildStartConfig, applyAppearance, changeGuestAppearance, WINTER_COLOR, WINTER_ARENA } from '../src/game/meta.ts';
import { importProgress } from '../src/account/migration.ts';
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
  Object.assign(won.meta, { winter2026: true, winterTitle: true, winterTrail2026: true, winterTrailEquipped: true });
  seedLegacyProgress(database, a.user.id, won, changed.revision);
  const rewarded = await api.save(a.user.id, changed.revision, won);
  assert.deepEqual(await api.save(a.user.id, changed.revision, won), rewarded, 'lost response remains idempotent');
  deviceB.select();
  await api.authenticate('login', credentials);
  assert.deepEqual((await api.session()).progress.meta, rewarded.progress.meta, 'second device reads both rewards and choices');
  await assert.rejects(api.save(a.user.id, changed.revision, example(500)), { code: 'conflict' });
  const retained = await request('progress', { userId: a.user.id, revision: rewarded.revision, progress: example(37) });
  assert.equal(retained.progress.meta.coins, 37, 'old clients still save ordinary changes');
  for (const key of ['winter2026', 'winterTitle', 'winterTrail2026', 'winterTrailEquipped']) {
    assert.equal(retained.progress.meta[key], true, 'legacy snapshots cannot clear ' + key);
  }
  const off = { ...retained.progress, meta: { ...retained.progress.meta } };
  delete off.meta.winterTitle;
  delete off.meta.winterTrailEquipped;
  const toggled = await api.save(a.user.id, retained.revision, off);
  assert.deepEqual(toggled.progress.meta, off.meta, 'a new client can intentionally turn both off');
  deviceA.select();
  assert.deepEqual((await api.session()).progress.meta, off.meta);
  await assert.rejects(api.save(a.user.id, rewarded.revision, won), { code: 'conflict' });
  const staleFile = importProgress(toggled.progress, won);
  assert.equal(staleFile.meta.winterTitle, undefined, 'an earlier file cannot re-enable the title');
  assert.equal(staleFile.meta.winterTrailEquipped, undefined, 'an earlier file cannot re-enable the trail');
  assert.equal(staleFile.meta.winter2026, true);
  assert.equal(staleFile.meta.winterTrail2026, true);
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


test('Shop reset: inventory accounting, exact odds, durable guest exchange and stale imports', async () => {
  const values = mockStorage();
  const original = example(777);
  Object.assign(original.meta, { winter2026: true, winterTitle: true, winterTrail2026: true, winterTrailEquipped: true });
  const m = original.meta;
  assert.equal(shopSpent(m), 2000 + 3000 + 240 + 389 + 300 + 420 + 540);
  const used = { ...m, shopSpent: shopSpent(m), rerollStock: 0 };
  assert.equal(shopSpent(used), shopSpent(m), 'consumption does not undo tracked spending');
  assert.equal(canReset({ ...newMeta(), shopSpent: 300 }), false);
  assert.equal(resetPurchases(newMeta(), 'empty', 0), null);
  for (const [spent, expected] of [[1999, [78, 18, 3, 1]], [2000, [62, 26, 10, 2]],
    [10000, [45, 32, 18, 5]], [30000, [30, 35, 25, 10]]]) {
    const owned = { ...newMeta(), rerollStock: 1, shopSpent: spent };
    const tally = { common: 0, rare: 0, epic: 0, legendary: 0 };
    for (let roll = 0; roll < 100; roll++) tally[resetPurchases(owned, 'trial', roll).lastReset.reward]++;
    assert.deepEqual(tally, resetOdds(spent));
    assert.deepEqual(Object.values(tally), expected);
  }
  assert.equal(saveMeta(m), true);
  const next = await resetGuest(m, 'guest-1');
  assert.deepEqual(loadMeta(), next);
  assert.equal(next.coins, 0);
  assert.equal(next.winter2026, true);
  assert.equal(next.winterTitle, true);
  assert.equal(next.winterTrail2026, true);
  assert.equal(next.winterTrailEquipped, true);
  assert.equal(next.lastPayout, undefined);
  assert.equal(shopSpent(next), 0);
  assert.equal(canReset(next), false);
  assert.deepEqual(next.unlockedColors, newMeta().unlockedColors);
  assert.deepEqual(next.unlockedThemes, newMeta().unlockedThemes);
  assert.equal(next.rerollStock, 0);
  assert.deepEqual(next.upgrades, {});
  assert.equal(await resetGuest(m, 'guest-2'), null);
  assert.equal(saveMeta(m), false, 'stale tab cannot restore guest purchases');
  assert.deepEqual(loadMeta(), next);
  const { lastPayout: _cleared, ...resetMeta } = next;
  const after = { ...original, meta: resetMeta, best: 0, scores: [] };
  assert.deepEqual(importProgress(after, original), after);
  assert.deepEqual(readProgress(after), after);
  assert.equal(readProgress({ ...after, meta: { ...next, shopSpent: -1 } }), null);
  assert.equal(readProgress({ ...after, meta: { ...next, resetRewards: { common: -1 } } }), null);
  const repeat = { ...next, rerollStock: 1, shopSpent: 300 };
  assert.equal(saveMeta(repeat), true);
  const again = await resetGuest(repeat, 'guest-3');
  assert.equal(Object.values(again.resetRewards).reduce((a,b) => a+b, 0), 2);
  assert.equal(values.size, 1);
});

test('Atomic online reset: two devices, lost reply, old saves and simultaneous requests', async t => {
  mockStorage();
  const dir = mkdtempSync(join(tmpdir(), 'ps-reset-legacy-'));
  const database = join(dir, 'test.sqlite');
  let backend;
  const server = createServer((req, res) => backend.handle(req, res));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  backend = createApi({ origin, database });
  const network = globalThis.fetch;
  t.after(async () => {
    globalThis.fetch = network;
    await new Promise(resolve => server.close(resolve));
    backend.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const cookies = ['', ''];
  let device = 0, lost = false;
  globalThis.fetch = async (path, opts) => {
    const response = await network(origin + path, { ...opts, headers: { ...opts.headers, origin, cookie: cookies[device] } });
    if (response.headers.has('set-cookie')) cookies[device] = response.headers.get('set-cookie').split(';')[0];
    if (path === '/api/shop/reset' && !lost && response.ok) {
      lost = true;
      await response.text();
      throw new Error('dropped reply');
    }
    return response;
  };
  const credentials = { login: 'ResetTest', password: randomUUID(), remember: false };
  const { user } = await api.authenticate('register', credentials);
  const before = example(835);
  Object.assign(before.meta, { winter2026: true, winterTitle: true, winterTrail2026: true, winterTrailEquipped: true });
  seedLegacyProgress(database, user.id, before);
  const base = await api.save(user.id, 0, before);
  await assert.rejects(request('shop/reset', { userId: user.id, revision: base.revision, requestId: 'old-client' }),
    { code: 'badSave' });
  assert.deepEqual(await api.session(), base);
  const first = new CloudSave(base);
  device = 1;
  const second = new CloudSave(await api.authenticate('login', credentials));
  device = 0;
  const receipt = await first.resetShop('client-1');
  assert.ok(lost);
  assert.equal(receipt.coins, 0);
  assert.equal(receipt.winter2026, true);
  assert.equal(receipt.winterTitle, true);
  assert.equal(receipt.winterTrail2026, true);
  assert.equal(receipt.winterTrailEquipped, true);
  assert.equal(first.snapshotRevision, base.revision + 1);
  assert.equal(first.progress.best, 0);
  assert.deepEqual(first.progress.scores, []);
  assert.equal(receipt.lastPayout, undefined);
  assert.equal(await first.resetShop('double-click'), null);
  device = 1;
  const after = await api.session();
  assert.deepEqual(after.progress.meta, receipt);
  await assert.rejects(api.resetShop(user.id, base.revision, 'client-2'), { code: 'conflict' });
  await assert.rejects(api.resetShop(user.id, after.revision, 'empty'), { code: 'badSave' });
  await assert.rejects(api.save(user.id, after.revision, before), { code: 'conflict' });
  await assert.rejects(request('progress', { userId: user.id, revision: after.revision,
    progress: { ...before, meta: { ...after.progress.meta, coins: before.meta.coins } } }), { code: 'conflict' });
  assert.deepEqual(await api.session(), after);
  second.change(before);
  await second.flush();
  assert.equal(second.snapshot().status, 'synced');
  assert.equal(second.dirty, false);
  assert.deepEqual(second.progress, after.progress);
  assert.equal(second.change(before), false, 'a stale archive cannot replace the cleared generation');
  const paid = { ...receipt, coins: 535, rerollStock: 1, shopSpent: 300 };
  const fresh = await api.save(user.id, after.revision, { ...after.progress, meta: paid });
  assert.deepEqual(await api.resetShop(user.id, base.revision, 'client-1'), fresh);
  const race = await Promise.allSettled(['r1','r2'].map(id => api.resetShop(user.id, fresh.revision, id)));
  assert.equal(race.filter(r => r.status === 'fulfilled').length, 1);
  const final = await api.session();
  assert.equal(final.revision, fresh.revision + 1);
  assert.equal(final.progress.meta.coins, 0);
  assert.equal(Object.values(final.progress.meta.resetRewards).reduce((a,b) => a+b, 0), 2);
});


test('Seasonal rights are independent of equipment, cash, ranks, and old save imports', () => {
  mockStorage();
  const legacy = blankProgress();
  legacy.meta.winter2026 = true;
  const trail = blankProgress();
  trail.meta.winterTrail2026 = true;
  assert.equal(hasProgress(trail), true);
  assert.deepEqual(readProgress(legacy), legacy);
  assert.deepEqual(readProgress(trail), trail);
  assert.equal(readProgress({ ...trail, meta: { ...trail.meta, winterTitle: true } }), null);
  assert.equal(readProgress({ ...legacy, meta: { ...legacy.meta, winterTrailEquipped: true } }), null);
  assert.equal(readProgress({ ...legacy, meta: { ...legacy.meta, winterTrail2026: false } }), null);
  assert.equal(readProgress({ ...trail, meta: { ...trail.meta, winterTrailEquipped: 'yes' } }), null);
  const old = example(3100);
  const equipped = importProgress({ ...legacy, meta: { ...legacy.meta, winterTitle: true } },
    { ...trail, meta: { ...trail.meta, winterTrailEquipped: true } });
  assert.deepEqual(buildStartConfig(equipped.meta), buildStartConfig(blankProgress().meta));
  const kept = importProgress(equipped, old);
  assert.equal(kept.meta.coins, 3100);
  assert.equal(kept.meta.winter2026, true);
  assert.equal(kept.meta.winterTitle, true);
  assert.equal(kept.meta.winterTrail2026, true);
  assert.equal(kept.meta.winterTrailEquipped, true);
  assert.ok(saveMeta(kept.meta));
  assert.deepEqual(loadMeta(), readProgress(kept).meta);
  const off = { ...loadMeta() };
  delete off.winterTitle;
  delete off.winterTrailEquipped;
  assert.ok(saveMeta(off));
  assert.ok(saveMeta(old.meta));
  assert.equal(loadMeta().winter2026, true, 'an old guest copy cannot erase rights');
  assert.equal(loadMeta().winterTrail2026, true);
  assert.equal(loadMeta().winterTrailEquipped, undefined);
  assert.equal(loadMeta().winterTitle, undefined);
});

test('A legacy offline queue preserves newer account equipment choices', async () => {
  const values = mockStorage();
  const initialWithOutfit = { ...initial, progress: example(50) };
  Object.assign(initialWithOutfit.progress.meta, { winter2026: true, winterTitle: true, winterTrail2026: true, winterTrailEquipped: true });
  values.set('polygon-siege-queue-v1:alice', JSON.stringify({ id: 'legacy', revision: 1, progress: example(47) }));
  const cloud = new CloudSave(initialWithOutfit, { save: async (id, revision, progress) => {
    assert.equal(progress.meta.coins, 47);
    assert.equal(progress.meta.winter2026, true);
    assert.equal(progress.meta.winterTitle, true);
    assert.equal(progress.meta.winterTrail2026, true);
    assert.equal(progress.meta.winterTrailEquipped, true);
    return { ...initialWithOutfit, revision: revision + 1, progress };
  } });
  await cloud.flush();
  assert.equal(cloud.snapshot().status, 'synced');
});

function appearanceFixture(coins = 4200) {
  const progress = example(coins);
  const items = ['pr-jade', 'pr-tide', 'pr-ion'];
  Object.assign(progress.meta, {
    resetUnlocks: items,
    resetOwned: items,
    resetEquipped: { skin: items[0], arena: items[1], trail: items[2] },
    winterColor2026: true, winterArena2026: true, winterTrail2026: true,
  });
  return progress;
}

test('Guest appearance switches buy/select atomically, rejects unavailable choices and preserves other types', async () => {
  mockStorage();
  const prior = appearanceFixture().meta;
  const starterSpent = shopSpent(prior);
  assert.equal(saveMeta(prior), true);
  const skin = await changeGuestAppearance('skin', 'rose');
  assert.equal(skin.colorId, 'rose');
  assert.equal(skin.coins, prior.coins - 400);
  assert.equal(skin.shopSpent, starterSpent + 400);
  assert.deepEqual(skin.resetEquipped, { arena: 'pr-tide', trail: 'pr-ion' });
  assert.deepEqual(skin.resetOwned, prior.resetOwned);
  const again = await changeGuestAppearance('skin', 'rose');
  assert.deepEqual(JSON.parse(JSON.stringify(again)), JSON.parse(JSON.stringify(skin)));
  const arena = await changeGuestAppearance('arena', WINTER_ARENA.id);
  assert.equal(arena.winterArenaEquipped, true);
  assert.deepEqual(arena.resetEquipped, { trail: 'pr-ion' });
  const trail = await changeGuestAppearance('trail', 'winter');
  assert.equal(trail.winterTrailEquipped, true);
  assert.equal(trail.resetEquipped, undefined);
  assert.equal((await changeGuestAppearance('trail', 'none')).winterTrailEquipped, undefined);
  const poor = { ...newMeta(), coins: 399 };
  assert.equal(applyAppearance(poor, 'skin', 'rose'), null);
  assert.equal(poor.coins, 399);
  for (const [kind, id] of [['arena', WINTER_ARENA.id], ['skin', WINTER_COLOR.id], ['trail', 'winter'],
    ['trail', 'pr-ion'], ['upgrade', 'pr-coil'], ['skin', { id: 'rose' }]]) {
    assert.equal(applyAppearance(poor, kind, id), null);
  }
});

test('Authenticated appearance revisions make a lost reply and other devices safe, without changing progress', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ps-appearance-'));
  const database = join(dir, 'test.sqlite');
  let backend;
  const server = createServer((req, res) => backend.handle(req, res));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  backend = createApi({ origin, database });
  const network = globalThis.fetch;
  t.after(async () => {
    globalThis.fetch = network;
    await new Promise(resolve => server.close(resolve));
    backend.close();
    rmSync(dir, { recursive: true, force: true });
  });
  let active = 0, drop = true, dropped = false;
  const cookies = ['', ''];
  globalThis.fetch = async (path, opts) => {
    const response = await network(origin + path, { ...opts, headers: { ...opts.headers, origin, cookie: cookies[active] } });
    if (response.headers.has('set-cookie')) cookies[active] = response.headers.get('set-cookie').split(';')[0];
    if (drop && path === '/api/shop/appearance' && response.ok) {
      drop = false; dropped = true; await response.text(); throw new Error('dropped successful reply');
    }
    return response;
  };
  const credentials = { login: 'AppearanceTest', password: randomUUID(), remember: false };
  const { user } = await api.authenticate('register', credentials);
  seedLegacyProgress(database, user.id, appearanceFixture(), 1);
  const first = new CloudSave(await api.session());
  const base = first.progress;
  const revision = first.snapshotRevision;
  active = 1;
  await api.authenticate('login', credentials);
  active = 0;
  const bought = await first.updateAppearance('skin', 'rose');
  assert.equal(dropped, true);
  assert.equal(first.snapshotRevision, revision + 1);
  assert.equal(bought.coins, base.meta.coins - 400);
  assert.equal(bought.colorId, 'rose');
  assert.deepEqual(bought.resetEquipped, { arena: 'pr-tide', trail: 'pr-ion' });
  assert.deepEqual(bought.resetOwned, base.meta.resetOwned);
  assert.deepEqual(first.progress.scores, base.scores);
  assert.equal(first.progress.best, base.best);
  active = 1;
  await assert.rejects(api.updateAppearance(user.id, revision, 'arena', 'sunset'), { code: 'conflict' });
  await assert.rejects(api.updateAppearance(user.id, revision + 1, 'skin', 'pr-jade'), { code: 'badSave' });
  await assert.rejects(api.updateAppearance(randomUUID(), revision + 1, 'arena', 'void'), { code: 'expired' });
  const snap = await api.session();
  assert.equal(snap.revision, revision + 1);
  assert.deepEqual(snap.progress.meta, bought);
  const boughtArena = await api.updateAppearance(user.id, snap.revision, 'arena', 'sunset');
  assert.equal(boughtArena.progress.meta.coins, bought.coins - 1500);
  assert.equal(boughtArena.progress.meta.themeId, 'sunset');
  assert.deepEqual(boughtArena.progress.meta.resetEquipped, { trail: 'pr-ion' });
  const winterSkin = await api.updateAppearance(user.id, boughtArena.revision, 'skin', WINTER_COLOR.id);
  assert.equal(winterSkin.progress.meta.winterColorEquipped, true);
  const winterArena = await api.updateAppearance(user.id, winterSkin.revision, 'arena', WINTER_ARENA.id);
  assert.equal(winterArena.progress.meta.winterArenaEquipped, true);
  const winterTrail = await api.updateAppearance(user.id, winterArena.revision, 'trail', 'winter');
  assert.equal(winterTrail.progress.meta.winterTrailEquipped, true);
  assert.equal(winterTrail.progress.meta.resetEquipped, undefined);
  const jade = await api.updatePrestige(user.id, winterTrail.revision, 'pr-jade', 'equip');
  assert.equal(jade.progress.meta.resetEquipped.skin, 'pr-jade');
  const normal = await api.updateAppearance(user.id, jade.revision, 'skin', 'rose');
  assert.equal(normal.progress.meta.winterColorEquipped, undefined);
  assert.equal(normal.progress.meta.resetEquipped, undefined);
  assert.equal(normal.progress.meta.coins, bought.coins - 1500);
  await assert.rejects(api.save(user.id, revision, base), { code: 'conflict' });
  assert.deepEqual(await api.session(), normal);
});

test('Core case rights and paid draws are account-bound, atomic, idempotent and reset-safe', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ps-cores-'));
  const database = join(dir, 'test.sqlite');
  let backend;
  const server = createServer((req, res) => backend.handle(req, res));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const start = () => createApi({ origin, database, cosmeticOwnerLogin: '', betaTesterLogins: '' });
  backend = start();
  const network = globalThis.fetch;
  let cookie = '', lost = 0, dropResponses = 0;
  globalThis.fetch = async (path, opts) => {
    const response = await network(origin + path, { ...opts, headers: { ...opts.headers, origin, cookie } });
    if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
    if (path === '/api/shop/core' && response.ok && dropResponses > 0) {
      --dropResponses;
      ++lost;
      await response.text();
      throw new TypeError('simulated dropped response');
    }
    return response;
  };
  t.after(async () => {
    globalThis.fetch = network;
    await new Promise(resolve => server.close(resolve));
    backend.close(); rmSync(dir, { recursive: true, force: true });
  });

  mockStorage();
  const { user } = await api.authenticate('register', { login: 'CoreCaseTest', password: randomUUID(), remember: false });
  const startProgress = example(15_000);
  startProgress.meta.coreCollection = { equipped: 'cross', copies: { circle: 4, cross: 4 } };
  const initial = await api.save(user.id, 0, startProgress);
  assert.equal(initial.progress.meta.coreCollection, undefined, 'generic import cannot award cores');
  await assert.rejects(api.changeCore('other-player', initial.revision, { kind: 'open', requestId: 'stale-account' }), { code: 'expired' });
  await assert.rejects(api.changeCore(user.id, initial.revision, { kind: 'equip', id: 'cross' }), { code: 'badSave' });
  await assert.rejects(api.changeCore(user.id, initial.revision, { kind: 'equip', id: 'constructor' }), { code: 'badSave' });
  await assert.rejects(api.changeCore(user.id, initial.revision + 1, { kind: 'open', requestId: 'stale-revision' }), { code: 'conflict' });

  const cloud = new CloudSave(initial);
  dropResponses = 2;
  assert.equal(await cloud.changeCore({ kind: 'open', requestId: 'same-request' }), null);
  const reopened = new CloudSave(await api.session());
  const reward = await reopened.changeCore({ kind: 'open', requestId: 'must-resume' });
  assert.equal(lost, 2);
  assert.ok(reward && typeof reward === 'object');
  const current = await api.session();
  assert.equal(current.progress.meta.coins, 10_000);
  assert.equal(current.revision, initial.revision + 1);
  assert.equal(current.coreCaseRevision, current.revision);
  assert.equal(current.progress.meta.coreCollection.copies.circle >= 1, true);
  assert.equal(current.progress.meta.coreCollection.copies[reward.id], reward.duplicate ? 2 : 1);
  assert.equal(reward.rank, reward.duplicate ? 2 : 1);

  const same = await api.changeCore(user.id, initial.revision, { kind: 'open', requestId: 'same-request' });
  assert.deepEqual(same, { account: current, reward });
  cloud.change(initial.progress);
  await cloud.flush();
  assert.equal(cloud.snapshot().status, 'conflict');
  assert.equal(cloud.staleInventory, true);
  await assert.rejects(cloud.chooseDevice(), { code: 'badSave' });
  assert.deepEqual(await api.session(), current);
  cloud.chooseServer();

  const active = new CloudSave(current);
  assert.equal(await active.changeCore({ kind: 'equip', id: reward.id }), true);
  const equipped = await api.session();
  assert.equal(equipped.progress.meta.coreCollection.equipped, reward.id);
  const secondDevice = new CloudSave(current);
  await secondDevice.refreshAfterExternalReset();
  assert.deepEqual(secondDevice.progress, equipped.progress);

  const tampered = { ...equipped.progress, meta: { ...equipped.progress.meta, coreCollection: startProgress.meta.coreCollection } };
  await assert.rejects(api.save(user.id, equipped.revision, startProgress), { code: 'conflict' });
  assert.equal((await api.session()).progress.meta.coins, 10_000);
  const saved = await api.save(user.id, equipped.revision, tampered, null, equipped.coreCaseRevision);
  assert.deepEqual(saved.progress.meta.coreCollection, equipped.progress.meta.coreCollection);
  const results = await Promise.allSettled(['different-a', 'different-b'].map(requestId =>
    api.changeCore(user.id, saved.revision, { kind: 'open', requestId })));
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  const beforeReset = await api.session();
  assert.equal(beforeReset.progress.meta.coins, 5000);
  const after = await api.resetShop(user.id, beforeReset.revision, 'core-reset');
  assert.equal(after.progress.meta.coins, 0);
  assert.deepEqual(after.progress.meta.coreCollection, beforeReset.progress.meta.coreCollection);
  assert.equal(after.coreCaseRevision, beforeReset.coreCaseRevision);
  backend.close(); backend = start();
  assert.deepEqual(await api.changeCore(user.id, initial.revision, { kind: 'open', requestId: 'same-request' }), { account: after, reward });
  await assert.rejects(api.changeCore(user.id, after.revision, { kind: 'open', requestId: 'no-coins' }), { code: 'badSave' });
  assert.deepEqual(await api.session(), after);
});

test('Core case ledger grants every crossed milestone exactly once and persists consumption', async t => {
  const { DatabaseSync } = await import('node:sqlite');
  const { coreMilestones } = await import('../server/core-milestones.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'core-milestones-'));
  const file = join(dir, 'test.sqlite');
  let db = new DatabaseSync(file);
  t.after(() => { db.close(); rmSync(dir, { recursive: true, force: true }); });
  db.exec("PRAGMA foreign_keys=ON; CREATE TABLE players(id TEXT PRIMARY KEY); INSERT INTO players VALUES('p'), ('other');");
  let milestones = coreMilestones(db);
  milestones.award('p', 'one-short', 99_999);
  assert.deepEqual({ ...milestones.state('p') }, { available: 0, revision: 0 });
  milestones.award('p', 'two-exact', 250_000);
  assert.deepEqual(milestones.fromRun('p', 'two-exact'), [100_000, 250_000]);
  assert.deepEqual({ ...milestones.state('p') }, { available: 2, revision: 2 });
  milestones.award('p', 'all', 1_000_000);
  assert.deepEqual(milestones.fromRun('p', 'all'), [500_000, 1_000_000]);
  assert.deepEqual({ ...milestones.state('p') }, { available: 4, revision: 4 });
  assert.equal(milestones.consume('other'), false);
  assert.equal(milestones.consume('p'), true);
  db.close(); db = new DatabaseSync(file);
  milestones = coreMilestones(db);
  assert.deepEqual({ ...milestones.state('p') }, { available: 3, revision: 5 });
  milestones.award('p', 'after-reset', 2_000_000);
  assert.deepEqual(milestones.fromRun('p', 'after-reset'), []);
  assert.equal(milestones.consume('p'), true);
  assert.equal(milestones.consume('p'), true);
  assert.equal(milestones.consume('p'), true);
  assert.equal(milestones.consume('p'), false);
  assert.deepEqual({ ...milestones.state('p') }, { available: 0, revision: 8 });
});

test('Core case count refreshes without a progress save and ignores an older receipt', async t => {
  mockStorage();
  const network = globalThis.fetch;
  t.after(() => { globalThis.fetch = network; });
  const base = { user: { id: 'case-foreground', login: 'CaseForeground' }, revision: 1, updatedAt: 1, progress: blankProgress() };
  const earned = { ...base, freeCoreCases: 2, coreMilestoneRevision: 2 };
  const opened = { ...base, revision: 2, freeCoreCases: 1, coreMilestoneRevision: 3 };
  let reply = earned;
  globalThis.fetch = async () => Response.json(reply);
  const cloud = new CloudSave(base);
  let changes = 0;
  cloud.subscribe(() => changes++);
  await cloud.refreshAfterExternalReset();
  assert.equal(cloud.freeCoreCases, 2);
  assert.equal(cloud.snapshotRevision, 1);
  assert.equal(changes, 1);
  reply = opened;
  await cloud.refreshAfterExternalReset();
  assert.equal(cloud.freeCoreCases, 1);
  reply = earned;
  await cloud.refreshAfterExternalReset();
  assert.equal(cloud.freeCoreCases, 1);
  cloud.expire();
  assert.equal(cloud.freeCoreCases, 0);
});

test('First 250k grants two cases; 100k then 250k grants one each, not again', async t => {
  const { DatabaseSync } = await import('node:sqlite');
  const { coreMilestones } = await import('../server/core-milestones.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'core-milestone-order-'));
  const file = join(dir, 'test.sqlite');
  let db = new DatabaseSync(file);
  t.after(() => { db.close(); rmSync(dir, { recursive: true, force: true }); });
  db.exec("PRAGMA foreign_keys=ON; CREATE TABLE players(id TEXT PRIMARY KEY); INSERT INTO players VALUES('direct'), ('stepwise');");
  let milestones = coreMilestones(db);
  milestones.award('direct', 'first-250', 250_000);
  assert.deepEqual(milestones.fromRun('direct', 'first-250'), [100_000, 250_000]);
  assert.equal(milestones.state('direct').available, 2);
  milestones.award('direct', 'first-250', 250_000); // A retried finish receipt, not a second credit.
  assert.equal(milestones.state('direct').available, 2);
  milestones.award('stepwise', 'first-100', 100_000);
  assert.deepEqual(milestones.fromRun('stepwise', 'first-100'), [100_000]);
  milestones.award('stepwise', 'repeat-100', 100_000);
  assert.deepEqual(milestones.fromRun('stepwise', 'repeat-100'), []);
  assert.equal(milestones.consume('stepwise'), true);
  milestones.award('stepwise', 'then-250', 250_000);
  assert.deepEqual(milestones.fromRun('stepwise', 'then-250'), [250_000]);
  assert.equal(milestones.state('stepwise').available, 1);
  assert.equal(milestones.consume('stepwise'), true);
  db.close(); db = new DatabaseSync(file);
  milestones = coreMilestones(db);
  for (const [player, count] of [['direct', 2], ['stepwise', 0]]) {
    milestones.award(player, 'later-run', 250_000);
    assert.deepEqual(milestones.fromRun(player, 'later-run'), []);
    assert.equal(milestones.state(player).available, count);
  }
});

test('A newly confirmed case count does not reuse a pre-award session read', async t => {
  mockStorage();
  const network = globalThis.fetch;
  t.after(() => { globalThis.fetch = network; });
  const base = { user: { id: 'case-finish', login: 'CaseFinish' }, revision: 1, updatedAt: 1, progress: blankProgress() };
  let finishOld;
  const old = new Promise(resolve => { finishOld = resolve; });
  let calls = 0;
  globalThis.fetch = async () => ++calls === 1 ? old : Response.json({ ...base, freeCoreCases: 2, coreMilestoneRevision: 2 });
  const cloud = new CloudSave(base);
  const oldRead = cloud.refreshAfterExternalReset();
  await cloud.refreshCoreCases();
  assert.equal(calls, 2);
  assert.equal(cloud.freeCoreCases, 2);
  finishOld(Response.json(base));
  await oldRead;
  assert.equal(cloud.freeCoreCases, 2, 'slow earlier response must not erase the earned cases');
});

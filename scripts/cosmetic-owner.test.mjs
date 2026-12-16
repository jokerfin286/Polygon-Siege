import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createApi } from '../server/api.mjs';
import { blankProgress } from '../src/account/progress.ts';
import { importProgress } from '../src/account/migration.ts';

const route = 'profile/cosmetic-title';
const winter = { winter2026: true, winterTitle: true, winterTrail2026: true, winterTrailEquipped: true };

// The test uses an ephemeral localhost server/SQLite file, never Railway or a real login.
async function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'ps-owner-cosmetics-'));
  const database = join(dir, 'test.sqlite');
  let backend;
  const server = createServer((req, res) => backend.handle(req, res));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const restart = (cosmeticOwnerLogin = '') => {
    backend?.close();
    backend = createApi({ origin, database, cosmeticOwnerLogin });
  };
  restart();
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    backend.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const device = () => {
    let cookie = '';
    return async (path, data = {}, status = 200) => {
      const r = await fetch(origin + '/api/' + path, { method: 'POST',
        headers: { origin, cookie, 'Content-Type': 'application/json', 'X-Polygon': '1' },
        body: JSON.stringify(data),
      });
      const set = r.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const result = await r.json();
      assert.equal(r.status, status, path + ' → ' + JSON.stringify(result));
      return result;
    };
  };
  return { restart, device };
}

const credentials = login => ({ login, password: randomUUID(), remember: true });
function save(device, account, progress, extra = {}) {
  return device('progress', { userId: account.user.id, revision: account.revision, progress, ...extra });
}

test('Exclusive profile cosmetics are server-owned, selectable across sessions, and separate from progress', async t => {
  const { restart, device } = await fixture(t);
  const a = device(), b = device(), other = device(), guest = device();
  const ownerCredentials = credentials('CosmeticOwner');
  const owner = await a('register', ownerCredentials);
  const foreign = await other('register', credentials('CosmeticOther'));
  const initial = blankProgress();
  Object.assign(initial.meta, winter);
  const owned = await save(a, owner, initial, { winterChoices: 1 });
  const plain = await save(other, foreign, blankProgress());
  assert.equal(owned.cosmetics, undefined);
  assert.equal(plain.cosmetics, undefined);
  assert.deepEqual(await a(route, { userId: owner.user.id, title: 'admin' }, 403), { error: 'forbidden' });
  await b('login', ownerCredentials);

  restart(' ＣＯＳＭＥＴＩＣＯＷＮＥＲ ');
  const select = title => a(route, { userId: owner.user.id, title });
  assert.equal((await a('session')).cosmetics?.title, null);
  assert.equal((await b('session')).cosmetics?.title, null);
  assert.equal((await other('session')).cosmetics, undefined);
  await guest(route, { userId: owner.user.id, title: 'admin' }, 401);
  await other(route, { userId: owner.user.id, title: 'admin' }, 401);
  await a(route, { userId: foreign.user.id, title: 'admin' }, 401);
  assert.deepEqual(await other(route, { userId: foreign.user.id, title: 'admin' }, 403), { error: 'forbidden' });
  assert.deepEqual(await a(route, { userId: owner.user.id, title: 'invented-role' }, 400), { error: 'badCosmeticTitle' });

  for (const title of ['admin', 'creator', 'beta', null, 'creator']) {
    assert.deepEqual((await select(title)).cosmetics, { title });
    assert.deepEqual((await b('session')).cosmetics, { title });
    const got = await a('session');
    assert.deepEqual(got.cosmetics, { title });
    assert.deepEqual(got.progress, owned.progress, 'Selecting an exclusive title must not modify personal progress');
    assert.equal(got.revision, owned.revision, 'Cosmetic selection must not invalidate an ordinary save');
  }

  // An old copy or imported progress can contain arbitrary fields, but cannot mint
  // a grant or select an exclusive title; legal balance/preserved winter data still saves.
  const fake = { title: 'admin' };
  const attack = current => {
    const chosen = blankProgress();
    chosen.meta.coins = 400;
    chosen.meta.cosmetics = fake;
    chosen.cosmetics = fake;
    return importProgress(current, chosen);
  };
  const me = await a('session');
  const imported = await save(b, me, attack(me.progress), { cosmetics: fake });
  assert.deepEqual(imported.cosmetics, { title: 'creator' });
  assert.equal(imported.progress.cosmetics, undefined);
  assert.equal(imported.progress.meta.cosmetics, undefined);
  for (const [k,v] of Object.entries(winter)) assert.equal(imported.progress.meta[k], v);
  const forged = await save(other, plain, attack(plain.progress), { cosmetics: fake });
  assert.equal(forged.cosmetics, undefined);
  assert.equal(forged.progress.cosmetics, undefined);
  assert.equal(forged.progress.meta.cosmetics, undefined);
  assert.equal((await other('session')).cosmetics, undefined);
  assert.deepEqual(await guest('leaderboard'), { top: [], mine: null }, 'A badge must not create leaderboard or moderation privileges');
  assert.equal((await other('leaderboard')).cosmetics, undefined);
  restart(' ＣＯＳＭＥＴＩＣＯＷＮＥＲ ');
  assert.deepEqual((await b('session')).cosmetics, { title: 'creator' });
  restart();
  assert.equal((await a('session')).cosmetics, undefined);
  assert.deepEqual(await a(route, { userId: owner.user.id, title: 'admin' }, 403), { error: 'forbidden' });
});

test('Configured but absent login cannot self-claim the grant by registering after startup', async t => {
  const { restart, device } = await fixture(t);
  restart('cosmeticlate');
  const late = device();
  const account = await late('register', credentials('CosmeticLate'));
  assert.equal(account.cosmetics, undefined);
  assert.deepEqual(await late(route, { userId: account.user.id, title: 'admin' }, 403), { error: 'forbidden' });
  assert.equal((await late('session', { userId: account.user.id, cosmetics: { title: 'admin' } })).cosmetics, undefined);
});

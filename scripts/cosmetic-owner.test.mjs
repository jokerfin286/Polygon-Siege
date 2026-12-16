import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createApi } from '../server/api.mjs';
import { DatabaseSync } from 'node:sqlite';
import { seedLegacyProgress } from './legacy-progress-fixture.mjs';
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
  const restart = (cosmeticOwnerLogin = '', betaTesterLogins = '') => {
    backend?.close();
    backend = createApi({ origin, database, cosmeticOwnerLogin, betaTesterLogins });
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
  return { restart, device, database };
}

const credentials = login => ({ login, password: randomUUID(), remember: true });
function save(device, account, progress, extra = {}) {
  return device('progress', { userId: account.user.id, revision: account.revision, progress, ...extra });
}

test('Exclusive profile cosmetics are server-owned, selectable across sessions, and separate from progress', async t => {
  const { restart, device, database } = await fixture(t);
  const a = device(), b = device(), other = device(), guest = device();
  const ownerCredentials = credentials('CosmeticOwner');
  const owner = await a('register', ownerCredentials);
  const foreign = await other('register', credentials('CosmeticOther'));
  const initial = blankProgress();
  Object.assign(initial.meta, winter);
  seedLegacyProgress(database, owner.user.id, initial);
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

test('An exact startup allowlist grants Beta only to three synthetic accounts', async t => {
  const { database, restart, device } = await fixture(t);
  const names = ['TrialTesterA', 'TrialTesterB', 'TrialTesterC'];
  const clients = names.map(() => device());
  const accounts = [];
  for (const [i, client] of clients.entries()) accounts.push(await client('register', credentials(names[i])));
  const outside = device(), guest = device(), founder = device(), late = device();
  const outsider = await outside('register', credentials('TrialBystander'));
  const owner = await founder('register', credentials('TrialFounder'));
  const allow = names.join(',');
  restart(owner.user.login, names[0] + ',invalid!');
  assert.equal((await clients[0]('session')).betaMedal, undefined, 'Malformed list fails closed');
  restart(owner.user.login, [names[0].toLowerCase(), names[1], 'TrialLate'].join(','));
  assert.equal((await clients[0]('session')).betaMedal, undefined, 'Configured display login must match exact stored spelling');
  assert.equal((await clients[1]('session')).betaMedal, true, 'An exact preexisting entry is bound');
  const lateAccount = await late('register', credentials('TrialLate'));
  assert.equal(lateAccount.betaMedal, undefined, 'Missing identity at startup cannot claim after registration');
  restart(owner.user.login, allow);

  // Seed the already-tested ranking membership boundary with synthetic rows:
  // this test exercises capability and privacy, not the replay verifier.
  const db = new DatabaseSync(database);
  const rank = db.prepare('INSERT INTO main_runs (id,player_id,started,rules,seed,status) VALUES (?,?,0,0,0,?)');
  const best = db.prepare('INSERT INTO world_best (player_id,run_id,score,level,shape,ms) VALUES (?,?,?,?,?,?)');
  try {
    for (const [i, account] of accounts.entries()) {
      const run = 'beta-fixture-' + i;
      rank.run(run, account.user.id, 'accepted');
      best.run(account.user.id, run, 300 - i, 3, 'circle', 40000);
    }
    const choose = (client, account, title, status) => client(route, { userId: account.user.id, title }, status);
    const card = name => guest('profile/public', { name });
    await choose(guest, accounts[0], 'beta', 401);
    await choose(outside, accounts[0], 'beta', 401);
    await choose(outside, outsider, 'beta', 403);
    const fake = blankProgress();
    fake.betaMedal = true;
    fake.meta.betaMedal = true;
    const forged = await save(outside, outsider, fake, { betaMedal: true, cosmetics: { title: 'beta' } });
    assert.equal(forged.betaMedal, undefined);
    assert.equal(forged.progress.betaMedal, undefined);
    assert.equal(forged.progress.meta.betaMedal, undefined);
    const creator = await choose(founder, owner, 'creator', 200);
    assert.deepEqual(creator.cosmetics, { title: 'creator' });
    assert.equal(creator.betaMedal, undefined, 'Owner response and title set remain unchanged');

    for (const [i, client] of clients.entries()) {
      const a = accounts[i];
      const first = await client('session');
      assert.equal(first.betaMedal, true);
      assert.deepEqual(first.cosmetics, { title: null }, 'Beta must not auto-equip');
      await choose(client, a, 'admin', 403);
      await choose(client, a, 'creator', 403);
      assert.deepEqual((await choose(client, a, 'beta', 200)).cosmetics, { title: 'beta' });
      assert.deepEqual(await card(names[i]), { profile: null }, 'Not public without opt-in');
      await client('profile/visibility', { userId: a.user.id, public: true });
      assert.deepEqual(await card(names[i]), { profile: { title: 'beta', medals: [{ kind: 'owner-beta' }], runs: [] } });
    }
    assert.equal((await guest('leaderboard')).top.filter(row => row.titleTone === 'beta').length, 3);
    await choose(clients[0], accounts[0], null, 200);
    assert.deepEqual((await card(names[0])).profile, { title: null, medals: [{ kind: 'owner-beta' }], runs: [] });
    await clients[1]('profile/visibility', { userId: accounts[1].user.id, public: false });
    assert.deepEqual(await card(names[1]), { profile: null });
    assert.equal((await guest('leaderboard')).top.find(row => row.name === names[1]).titleTone, undefined);

    db.prepare('UPDATE cosmetic_titles SET title=? WHERE player_id=?').run('admin', accounts[2].user.id);
    assert.deepEqual((await clients[2]('session')).cosmetics, { title: null });
    assert.deepEqual((await card(names[2])).profile, { title: null, medals: [{ kind: 'owner-beta' }], runs: [] });
    db.prepare('UPDATE players SET login=? WHERE id=?').run('TrialtesterC', accounts[2].user.id);
    assert.equal((await clients[2]('session')).betaMedal, undefined, 'A bound ID must still match the exact stored login');
    assert.deepEqual((await card('TrialtesterC')).profile, { title: null, medals: [], runs: [] });
  } finally { db.close(); }
  restart(owner.user.login);
  assert.equal((await clients[0]('session')).betaMedal, undefined, 'Removing config revokes the grant');
  assert.deepEqual((await guest('profile/public', { name: names[0] })).profile, { title: null, medals: [], runs: [] });
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { adminTools, maxAdminCoinTransfer } from '../server/admin.mjs';
import { createApi } from '../server/api.mjs';
import { blankProgress } from '../src/account/progress.ts';
import { seedLegacyProgress } from './legacy-progress-fixture.mjs';

test('Private admin preference and coin audit survive restart without duplicated or stale writes', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ps-admin-tools-'));
  const database = join(dir, 'test.sqlite');
  let backend, now = Date.now();
  const http = createServer((req, res) => backend.handle(req, res));
  await new Promise(resolve => http.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + http.address().port;
  const launch = (cosmeticOwnerLogin = '', betaTesterLogins = '') => {
    backend?.close();
    backend = createApi({ origin, database, clock: () => now, cosmeticOwnerLogin, betaTesterLogins });
  };
  launch();
  t.after(async () => {
    await new Promise(resolve => http.close(resolve));
    backend.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const device = () => {
    let cookie = '';
    return async (path, data = {}, status = 200) => {
      const res = await fetch(origin + '/api/' + path, { method: 'POST', headers: {
        origin, cookie, 'Content-Type': 'application/json', 'X-Polygon': '1',
      }, body: JSON.stringify(data) });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const result = await res.json();
      assert.equal(res.status, status, path + ' → ' + JSON.stringify(result));
      return result;
    };
  };
  const writer = device(), mirror = device(), beta = device(), guest = device();
  const ownerCred = { login: 'OwnerToolPilot', password: randomUUID(), remember: true };
  const betaCred = { login: 'BetaToolPilot', password: randomUUID(), remember: true };
  const { user } = await writer('register', ownerCred);
  const { user: betaUser } = await beta('register', betaCred);
  await mirror('login', ownerCred);
  const progress = blankProgress();
  progress.meta.coins = 325;
  progress.meta.upgrades.s_hp = 2;
  const initial = await writer('progress', { userId: user.id, revision: 0, progress });
  launch(ownerCred.login, betaCred.login);

  const quiet = { enabled: false, recent: [], testScore: null, officialScore: null, testVersion: null };
  assert.deepEqual((await writer('session')).admin, quiet);
  assert.equal((await beta('session')).admin, undefined);
  const read = (client = writer) => client('profile/admin', { userId: user.id });
  const enable = (enabled, client = writer) => client('profile/admin/enable', { userId: user.id, enabled });
  const grant = (amount, requestId, revision = initial.revision, status = 200, client = writer) =>
    client('profile/admin/coins', { userId: user.id, revision, requestId, amount }, status);
  assert.deepEqual((await read()).admin, quiet);
  await guest('profile/admin', { userId: user.id }, 401);
  await beta('profile/admin', { userId: user.id }, 401);
  await beta('profile/admin', { userId: betaUser.id }, 403);
  await beta('profile/admin/enable', { userId: betaUser.id, enabled: true }, 403);
  assert.equal((await grant(1, 'disabled-grant', initial.revision, 403)).error, 'adminDisabled');
  assert.equal((await writer('profile/admin/enable', { userId: user.id, enabled: 'true' }, 400)).error, 'badAdminAction');

  assert.equal((await enable(true)).admin.enabled, true);
  assert.equal((await read(mirror)).admin.enabled, true);
  for (const amount of [0, -1, 1.5, maxAdminCoinTransfer + 1, '100']) {
    assert.equal((await grant(amount, 'bad-amount', initial.revision, 400)).error, 'badAdminAction');
  }
  const transfer = await Promise.all([grant(875, 'same-transfer'), grant(875, 'same-transfer', initial.revision, 200, mirror)]);
  assert.deepEqual(transfer[0], transfer[1]);
  const first = transfer[0];
  assert.equal(first.revision, initial.revision + 1);
  assert.deepEqual(first.progress, { ...progress, meta: { ...progress.meta, coins: 1200 } });
  assert.deepEqual(first.admin.recent, [{ kind: 'coins', at: now, amount: 875 }]);
  assert.equal((await grant(1, 'same-transfer', first.revision, 409)).error, 'conflict');
  assert.equal((await grant(2, 'stale-revision', initial.revision, 409)).latest.revision, first.revision);
  await mirror('progress', { userId: user.id, revision: initial.revision, progress }, 409);

  launch(ownerCred.login, betaCred.login);
  assert.deepEqual((await read()).admin, first.admin);
  assert.deepEqual(await grant(875, 'same-transfer'), first);
  now += 60_001;
  let latest = first;
  for (let ix = 1; ix <= 13; ix++) {
    now++;
    latest = await grant(ix, 'history-' + ix, latest.revision);
  }
  assert.equal(latest.progress.meta.coins, 1291);
  assert.deepEqual(latest.admin.recent.map(entry => entry.amount), [13,12,11,10,9,8,7,6,5,4,3,2]);
  assert(latest.admin.recent.every(entry => Object.keys(entry).sort().join(',') === 'amount,at,kind'));

  const nearlyFull = { ...latest.progress, meta: { ...latest.progress.meta, coins: Number.MAX_SAFE_INTEGER - 1 } };
  seedLegacyProgress(database, user.id, nearlyFull, latest.revision);
  assert.equal((await grant(2, 'overflow', latest.revision, 400)).error, 'coinsOverflow');
  assert.equal((await grant(1, 'exact-cap', latest.revision)).progress.meta.coins, Number.MAX_SAFE_INTEGER);
  assert.equal((await enable(false, mirror)).admin.enabled, false);
  assert.equal((await grant(1, 'disabled-again', latest.revision + 1, 403)).error, 'adminDisabled');
  assert.deepEqual(await guest('leaderboard'), { top: [], mine: null });

  launch('', betaCred.login);
  assert.equal((await writer('session')).admin, undefined);
  await writer('profile/admin', { userId: user.id }, 403);
});

test('An audit storage failure rolls back the coin balance and revision', () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec('PRAGMA foreign_keys=ON; CREATE TABLE players(id TEXT PRIMARY KEY,progress TEXT,revision INTEGER,updated_at INTEGER);');
    db.prepare('INSERT INTO players VALUES (?,?,?,?)').run('local-owner', JSON.stringify(blankProgress()), 1, 0);
    const tools = adminTools(db, () => 12345, {
      hasGrant: id => id === 'local-owner',
      previewTest: () => ({ record: null, official: null, token: null }),
      removeTest: () => 'absent',
    });
    tools.setEnabled('local-owner', { enabled: true });
    db.exec("CREATE TEMP TRIGGER reject_test_audit BEFORE INSERT ON admin_operations BEGIN SELECT RAISE(ABORT, 'test-audit-unavailable'); END;");
    const input = { revision: 1, requestId: 'retry-me', amount: 25 };
    assert.throws(() => tools.addCoins('local-owner', input), /test-audit-unavailable/);
    const row = db.prepare('SELECT revision,progress FROM players WHERE id=?').get('local-owner');
    assert.equal(row.revision, 1);
    assert.equal(JSON.parse(row.progress).meta.coins, 0);
    assert.deepEqual(tools.state('local-owner').recent, []);
    db.exec('DROP TRIGGER reject_test_audit');
    assert.deepEqual(tools.addCoins('local-owner', input), { ok: true });
    assert.deepEqual(tools.state('local-owner').recent, [{ kind: 'coins', at: 12345, amount: 25 }]);
  } finally { db.close(); }
});

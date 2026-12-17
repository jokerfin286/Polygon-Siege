import test from 'node:test';
import assert from 'node:assert/strict';
import { blankProgress } from '../src/account/progress.ts';
import { CloudSave } from '../src/account/sync.ts';

function account(revision, coins, enabled) {
  const progress = blankProgress();
  progress.meta.coins = coins;
  return { user: { id: 'local-owner', login: 'LocalOwner' }, updatedAt: revision, revision, progress,
    admin: { enabled, recent: [], testScore: null, testVersion: null, officialScore: null } };
}
function deferred() {
  let resolve;
  const promise = new Promise(fn => { resolve = fn; });
  return { promise, resolve };
}

test('A stale concurrent preference read cannot overwrite a completed write', async t => {
  const held = deferred();
  t.mock.method(globalThis, 'fetch', async url => {
    if (url === '/api/session') return held.promise;
    assert.equal(url, '/api/profile/admin/enable');
    return Response.json(account(1, 10, true));
  });
  const cloud = new CloudSave(account(1, 10, false));
  assert.equal(cloud.admin.enabled, false);
  const old = cloud.refreshAdmin();
  await cloud.setAdminEnabled(true);
  held.resolve(Response.json(account(1, 10, false)));
  await old;
  assert.equal(cloud.admin.enabled, true);
});

test('Admin credit flushes local progress and retries a lost reply using the same operation', async t => {
  const held = deferred(), requests = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, '/api/profile/admin/coins');
    requests.push(JSON.parse(init.body));
    if (requests.length === 1) throw new TypeError('Connection dropped');
    return Response.json(account(3, 37, true));
  });
  const cloud = new CloudSave(account(1, 10, true), {
    save: async (_id, revision, progress) => {
      assert.equal(revision, 1);
      assert.equal(progress.meta.coins, 12);
      return held.promise;
    },
  });
  cloud.change(account(1, 12, true).progress);
  const adding = cloud.adminCredit(25);
  assert.equal(requests.length, 0);
  held.resolve(account(2, 12, true));
  await adding;
  assert.equal(requests.length, 2);
  assert.deepEqual(requests[0], requests[1]);
  assert.equal(requests[0].revision, 2);
  assert.equal(requests[0].amount, 25);
  assert.equal(cloud.progress.meta.coins, 37);
  assert.equal(cloud.snapshotRevision, 3);
});

test('A local save appearing during a credit is held for conflict instead of overwriting coins', async t => {
  const held = deferred(), sent = deferred();
  t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(url, '/api/profile/admin/coins');
    sent.resolve();
    return held.promise;
  });
  let saves = 0;
  const cloud = new CloudSave(account(1, 10, true), { save: async () => { saves++; } });
  const adding = cloud.adminCredit(25);
  await sent.promise;
  // A local callback changes progression while the authoritative credit is running.
  cloud.change(account(1, 12, true).progress);
  held.resolve(Response.json(account(2, 35, true)));
  await assert.rejects(adding, { code: 'conflict' });
  assert.equal(saves, 0);
  assert.equal(cloud.progress.meta.coins, 12);
  assert.equal(cloud.snapshot().conflict.progress.meta.coins, 35);
});

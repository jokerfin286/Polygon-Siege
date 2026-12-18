import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createApi } from '../server/api.mjs';
import { RESET_UNLOCK_TERMS } from '../src/game/prestige.ts';
import { headlessGame } from '../server/replay.mjs';
import { blankProgress } from '../src/account/progress.ts';
import { adminTestRules, buildMainRules as rules, portableMainRules, command, hz, RunLog } from '../src/ranking/run.ts';

function play(ticket, options) {
  const g = headlessGame();
  const log = new RunLog(ticket);
  let proof;
  g.onResult = result => { proof = log.proof(result); };
  g.applyMeta(ticket.config);
  g.reset(ticket);
  if (options) {
    for (const action of [
      { kind: 'immortality', enabled: true }, { kind: 'oneHit', enabled: true },
      { kind: 'multiplier', value: 10 },
    ]) assert(log.adminAction(g, action));
    if (options.public) assert(log.adminAction(g, { kind: 'publish', enabled: true }));
  }
  for (let n = 0; n < 24000 && !proof; n++) {
    if (options && !options.waitForScore && n > 0) {
      assert(log.adminAction(g, { kind: 'finish' }));
      break;
    }
    if (options?.waitForScore && g.score >= options.waitForScore) {
      assert(log.adminAction(g, { kind: 'finish' }));
      break;
    }
    if (g.phase === 'levelup') {
      log.record(command.pick);
      g.pick(g.choices[0].key);
    }
    log.frame(g, 1 / hz);
  }
  assert(proof, 'Synthetic player must finish by actual permitted gameplay inputs');
  return proof;
}

test('Admin test publication is entitled, explicit, atomic, isolated, and uses the ordinary World row schema', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ps-admin-ranking-'));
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
  const creator = { login: 'OwnerTestPilot', password: randomUUID(), remember: true };
  const betaCred = { login: 'BetaTestPilot', password: randomUUID(), remember: true };
  const { user } = await writer('register', creator);
  const { user: betaUser } = await beta('register', betaCred);
  await mirror('login', creator);
  const seed = async (client, id) => client('progress', { userId: id, revision: 0, progress: blankProgress() });
  const primary = await seed(writer, user.id), betaProfile = await seed(beta, betaUser.id);
  const start = (client = writer, profile = primary, status = 200) => client('runs/start',
    { userId: profile.user.id, revision: profile.revision, mode: 'main', rules }, status);
  const submit = (proof, client = writer, status = 200) => client('runs/finish',
    { userId: user.id, mode: 'main', ...proof }, status);
  const wait = proof => { now += Math.ceil(proof.ticks * 1000 / hz) + 10_000; };
  const boardFor = (client = guest, scope = 'build') => client('leaderboard', { board: scope });

  launch(creator.login, betaCred.login);
  assert.deepEqual((await writer('session')).cosmetics, { title: null });
  assert.equal((await beta('session')).betaMedal, true);
  assert.equal((await start(beta, betaProfile)).adminAllowed, undefined);
  await start(guest, primary, 401);
  const preference = (enabled, who = writer) =>
    who('profile/admin/enable', { userId: user.id, enabled });
  const state = async () => (await writer('profile/admin', { userId: user.id })).admin;
  assert.equal((await state()).enabled, false);
  assert.equal((await start()).adminAllowed, undefined);
  assert.equal((await preference(true)).admin.enabled, true);

  const ordinaryTicket = await start();
  assert.equal(ordinaryTicket.adminAllowed, true);
  assert.equal(ordinaryTicket.adminRules, adminTestRules);
  const ordinary = play(ordinaryTicket);
  wait(ordinary);
  const official = await submit(ordinary);
  assert.equal(official.accepted, true);
  assert.equal(official.adminTest, undefined);
  const control = await boardFor();
  const normalScore = control.top[0]?.score ?? 0;
  assert.equal(normalScore, ordinary.outcome.score);
  await writer('profile/visibility', { userId: user.id, public: true });
  const publicProfile = async (board = 'build') =>
    (await guest('profile/public', { name: creator.login, board })).profile;
  assert.equal((await publicProfile()).rankedBuild.score, normalScore);

  // Fixture-only, on temporary SQLite: a portable ticket whose server-issued
  // capability predates the cutover. It can still finish, but no old starts.
  await writer('runs/start', { userId: user.id, revision: primary.revision,
    mode: 'main', rules: portableMainRules }, 400);
  const archiveTicket = { ...ordinaryTicket, runId: randomUUID(), rules: portableMainRules };
  const remainingArchive = { ...archiveTicket, runId: randomUUID() };
  const archivedDb = new DatabaseSync(database);
  try {
    const issue = archivedDb.prepare('INSERT INTO main_runs (id, player_id, started, rules, seed, config) VALUES (?,?,?,?,?,?)');
    const grant = archivedDb.prepare('INSERT INTO admin_test_runs (run_id, admin_rules) VALUES (?,?)');
    for (const ticket of [archiveTicket, remainingArchive]) {
      issue.run(ticket.runId, user.id, now, ticket.rules, ticket.seed, JSON.stringify(ticket.config));
      grant.run(ticket.runId, adminTestRules);
    }
  } finally { archivedDb.close(); }
  const archivedRun = play(archiveTicket, { public: true, waitForScore: normalScore + 100 });
  wait(archivedRun);
  const archivedReceipt = await submit(archivedRun);
  assert.equal(archivedReceipt.accepted, true);
  assert.equal(archivedReceipt.board, undefined);
  assert.equal(archivedReceipt.visibleTest, true);
  const archivedBoard = await boardFor(guest, 'archive');
  assert.equal(archivedBoard.top[0].score, archivedRun.outcome.score);
  assert.deepEqual(await boardFor(), control);


  const privateRun = play(await start(), { waitForScore: normalScore + 100 });
  wait(privateRun);
  assert.equal((await preference(false, mirror)).admin.enabled, false);
  assert.equal((await start()).adminAllowed, undefined);
  assert.deepEqual(await submit(privateRun), { board: 'build', accepted: true, personalBest: false, worldRecord: false,
    adminTest: true, publicTest: false, testPersonalBest: false, visibleTest: false });
  assert.deepEqual(await boardFor(), control);
  assert.equal((await preference(true)).admin.enabled, true);

  const logs = [];
  t.mock.method(console, 'info', value => logs.push(JSON.parse(value)));
  const publicRun = play(await start(), { public: true, waitForScore: normalScore + 500 });
  wait(publicRun);
  const receipts = await Promise.all([submit(publicRun), submit(publicRun, mirror)]);
  assert.deepEqual(receipts[0], receipts[1]);
  assert.deepEqual(receipts[0], { board: 'build', accepted: true, personalBest: false, worldRecord: false,
    adminTest: true, publicTest: true, testPersonalBest: true, visibleTest: true });
  assert.deepEqual(logs, [{ event: 'admin-test-leaderboard-published', time: now, rules }]);

  const board = await boardFor();
  assert.equal(board.top.length, 1);
  assert.deepEqual(board.top[0], { rank: 1, name: creator.login, score: publicRun.outcome.score,
    shape: publicRun.outcome.shape, level: publicRun.outcome.level, ms: publicRun.outcome.ms });
  assert.deepEqual((await boardFor(writer)).mine, board.top[0]);
  assert.equal((await publicProfile()).rankedBuild, undefined, 'Visible admin override never shows the underlying ordinary build');
  assert.equal((await publicProfile('archive')).rankedBuild, undefined);
  assert.deepEqual(await submit(ordinary), { board: 'build', accepted: true, personalBest: true, worldRecord: false },
    'A visible test above a previously celebrated normal score suppresses a retried record banner');
  assert.deepEqual((await writer('session')).progress, primary.progress);

  const lower = play(await start(), { public: true });
  wait(lower);
  const lowerReceipt = await submit(lower);
  assert.deepEqual(lowerReceipt, { board: 'build', accepted: true, personalBest: false, worldRecord: false, adminTest: true,
    publicTest: true, testPersonalBest: false, visibleTest: false });
  assert.deepEqual(await boardFor(), board);

  launch(creator.login, betaCred.login);
  assert.deepEqual(await boardFor(), board);
  assert.deepEqual(await submit(publicRun), receipts[0]);
  assert.equal(logs.length, 1);

  const pendingTest = play(await start(), { public: true, waitForScore: normalScore + 800 });
  const pendingOrdinary = play(await start());
  wait(pendingTest); wait(pendingOrdinary);
  launch('', betaCred.login);
  assert.equal((await start()).adminAllowed, undefined);
  assert.deepEqual(await boardFor(), control);
  assert.equal((await submit(pendingTest)).accepted, false);
  assert.equal((await submit(publicRun, writer, 400)).error, 'badRun');
  assert.equal((await submit(pendingOrdinary)).accepted, true, 'An already issued ordinary proof remains valid after revocation');
  const finalOrdinaryBest = Math.max(ordinary.outcome.score, pendingOrdinary.outcome.score);
  const revoked = await boardFor();
  assert.equal(revoked.top.length, finalOrdinaryBest > 0 ? 1 : 0);
  assert.equal(revoked.top[0]?.score ?? 0, finalOrdinaryBest);
  assert.equal(logs.length, 1);

  // The new engine may reopen a database with both kinds of overrides.
  // Only the owner's authorized projection is restored after re-granting.
  launch(creator.login, betaCred.login);
  const afterRestart = (await boardFor()).top;
  assert.equal(afterRestart.length, 1);
  assert.equal(afterRestart[0].score, Math.max(finalOrdinaryBest, publicRun.outcome.score));
  assert.deepEqual(Object.keys(afterRestart[0]).sort(), ['level', 'ms', 'name', 'rank', 'score', 'shape']);
  assert.deepEqual(await boardFor(guest, 'archive'), archivedBoard);
  assert.equal(logs.length, 1);

  const preview = await state();
  assert.equal(preview.testScore, publicRun.outcome.score);
  assert.equal(preview.officialScore, finalOrdinaryBest || null);
  const replacement = play(await start(), { public: true, waitForScore: publicRun.outcome.score + 200 });
  wait(replacement);
  assert.equal((await submit(replacement)).testPersonalBest, true);
  const current = await state();
  assert(current.testVersion && current.testVersion !== preview.testVersion);
  const remove = (testVersion, requestId, caller = writer, status = 200, board = 'build') =>
    caller('profile/admin/remove-test', { userId: user.id, testVersion, requestId, board }, status);
  assert(current.archive.testVersion);
  assert.notEqual(current.archive.testVersion, current.testVersion);
  await remove(current.archive.testVersion, 'archive-token-on-build', writer, 409);
  await remove(current.testVersion, 'build-token-on-archive', writer, 409, 'archive');
  assert.equal((await remove(preview.testVersion, 'stale-preview', writer, 409)).latest.admin.testVersion, current.testVersion);
  await preference(false);
  assert.equal((await remove(current.testVersion, 'remove-off', writer, 403)).error, 'adminDisabled');
  await preference(true);
  const removed = await Promise.all([remove(current.testVersion, 'remove-current'),
    remove(current.testVersion, 'remove-current', mirror)]);
  assert.deepEqual(removed[0], removed[1]);
  const { enabled, recent, testScore, officialScore, testVersion } = removed[0].admin;
  assert.deepEqual({ enabled, recent, testScore, officialScore, testVersion }, {
    enabled: true, recent: [{ kind: 'testRemoved', at: now }],
    testScore: null, officialScore: finalOrdinaryBest || null, testVersion: null,
  });
  assert.deepEqual(await boardFor(), revoked);
  assert.equal((await publicProfile()).rankedBuild.score, finalOrdinaryBest, 'Removing a test restores only the true current build');
  assert.deepEqual(await boardFor(guest, 'archive'), archivedBoard, 'Build deletion preserves the archived override');
  assert.deepEqual((await writer('session')).progress, primary.progress);

  // Explicit archival cleanup never touches the current ordinary World row.
  const archivedGone = await remove(current.archive.testVersion, 'remove-old', writer, 200, 'archive');
  assert.equal(archivedGone.admin.archive, undefined);
  assert.deepEqual(await boardFor(guest, 'archive'), { top: [], mine: null });
  assert.deepEqual(await boardFor(), revoked);
  assert.equal((await submit(archivedRun)).visibleTest, false, 'a retried receipt does not restore a removed archive item');
  const lateArchivedProof = play(remainingArchive, { public: true, waitForScore: normalScore + 100 });
  wait(lateArchivedProof);
  assert.equal((await submit(lateArchivedProof)).visibleTest, true);
  assert.equal((await boardFor(guest, 'archive')).top[0].score, lateArchivedProof.outcome.score);

  // The full reset must clear both partitions, not merely hide the projection.
  const secondPublic = play(await start(), { public: true, waitForScore: finalOrdinaryBest + 500 });
  wait(secondPublic);
  assert.equal((await submit(secondPublic)).visibleTest, true);
  const oldPending = play(await start());
  wait(oldPending);
  const stocked = await writer('progress', { userId: user.id, revision: primary.revision,
    progress: { ...primary.progress, meta: { ...primary.progress.meta, coins: 515, upgrades: { s_hp: 1 } } } });
  const reset = (caller = writer, status = 200) => caller('shop/reset', {
    userId: user.id, revision: stocked.revision, requestId: 'wipe-two-ranks', confirmReset: RESET_UNLOCK_TERMS,
  }, status);
  const beforeWipe = await boardFor();
  const faultDb = new DatabaseSync(database);
  t.mock.method(console, 'error', () => {});
  try {
    faultDb.exec("CREATE TRIGGER test_fail_wipe BEFORE DELETE ON admin_test_best_build BEGIN SELECT RAISE(ABORT, 'fixture-wipe-failure'); END");
    assert.equal((await reset(writer, 500)).error, 'unavailable');
    assert.deepEqual(await writer('session'), stocked);
    assert.deepEqual(await boardFor(), beforeWipe);
  } finally {
    faultDb.exec('DROP TRIGGER IF EXISTS test_fail_wipe');
    faultDb.close();
  }
  const done = await Promise.all([reset(), reset(mirror)]);
  assert.deepEqual(done[0], done[1]);
  assert.equal(done[0].revision, stocked.revision + 1);
  assert.equal(done[0].admin.testScore, null);
  assert.equal(done[0].admin.officialScore, null);
  assert.equal(done[0].admin.enabled, true);
  assert.deepEqual(done[0].admin.recent, archivedGone.admin.recent);
  assert.equal(done[0].progress.meta.coins, 0);
  assert.deepEqual(await boardFor(), { top: [], mine: null });
  assert.deepEqual(await boardFor(guest, 'archive'), { top: [], mine: null });
  assert.equal(await publicProfile(), null);
  const wipeCheck = new DatabaseSync(database);
  try { assert.equal(wipeCheck.prepare('SELECT count(*) AS n FROM world_build_loadouts').get().n, 0); }
  finally { wipeCheck.close(); }
  assert.equal((await submit(oldPending, writer, 400)).error, 'badRun');
  assert.equal((await submit(secondPublic, writer, 400)).error, 'badRun');
});

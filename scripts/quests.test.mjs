import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { createApi } from '../server/api.mjs';
import { quests, questDayStart, questWeekStart } from '../server/quests.mjs';
import { ranking } from '../server/ranking.mjs';
import { headlessGame } from '../server/replay.mjs';
import { RunLog, buildMainRules, command } from '../src/ranking/run.ts';
import { blankProgress } from '../src/account/progress.ts';

const day = 86_400_000;
const monday = Date.parse('2026-12-20T21:00:00Z');
const def = (id, metric, target, rule) => ({
  id, metric, target, title: { ru: id, en: id }, description: { ru: id, en: id }, rule,
});
const catalog = {
  daily: [def('d1', 'score', 100, { single: true }), def('d2', 'duration', 900)],
  weekly: [
    def('w1', 'kills', 100, { core: 'circle', minDuration: 10, minScore: 20 }),
    def('w2', 'runs', 3, { mode: 'endless', minimum: 10, minLevel: 3 }),
    def('w3', 'bosses', 2, { boss: 'bossA' }),
    def('w4', 'beacons', 10), def('w5', 'combo', 50), def('w6', 'level', 50),
  ],
  world: [def('wo1', 'kills', 30), def('wo2', 'runs', 1)],
};
function store(t) {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE players(id TEXT PRIMARY KEY, login TEXT, login_key TEXT);');
  db.exec("INSERT INTO players VALUES ('a','A','a'),('b','B','b')");
  t.after(() => db.close());
  return db;
}
const outcome = {
  shape: 'circle', score: 60, kills: 12, ms: 12_500, level: 4,
};
const stats = { endless: true, bosses: ['bossA', 'bossA', 'bossB'], beacons: 2, combo: 15 };
const progress = (state, scope) => state[scope].quests.map(q => q.progress);

test('UTC+3 rotation, Monday groups, cross-midnight verification and catalog cycles', t => {
  const db = store(t);
  let now = monday - 1;
  assert.equal(questDayStart(now), monday - day);
  assert.equal(questWeekStart(now), monday - 7 * day);
  assert.equal(questDayStart(monday), monday);
  assert.equal(questWeekStart(monday), monday);
  const service = quests(db, () => now, catalog);
  const start = now;
  const before = service.status('a');
  assert.equal(before.daily.endsAt, monday);
  assert.equal(before.weekly.endsAt, monday);
  now = monday + 10_000;
  service.accrue('a', start, outcome, stats);
  const after = service.status('a');
  assert.equal(after.daily.endsAt, monday + day);
  assert.equal(after.weekly.endsAt, monday + 7 * day);
  assert.deepEqual(progress(after, 'daily'), [12]);
  assert.deepEqual(progress(after, 'weekly'), [2, 15, 4]);
  const reopened = quests(db, () => now, catalog);
  assert.deepEqual(reopened.status('a'), after);
  const cycle = reopened.status('a', monday + 7 * day);
  assert.equal(cycle.daily.quests[0].id, 'd1');
  assert.deepEqual(cycle.weekly.quests.map(q => q.id), ['w1', 'w2', 'w3']);
  assert.deepEqual(progress(cycle, 'weekly'), [0, 0, 0]);
});

test('World is shared, capped, stalls until next day and never uses queued runs from prior round', t => {
  const db = store(t);
  let now = monday;
  const service = quests(db, () => now, catalog);
  // Old ranked tickets are ineligible even if finished after launch.
  service.accrue('a', now - 1, outcome, stats);
  assert.deepEqual(progress(service.status('a'), 'weekly'), [0, 0, 0]);
  service.accrue('a', now, outcome, stats);
  assert.equal(service.status(null).world.quest.progress, 12);
  assert.deepEqual(progress(service.status(null), 'daily'), [0]);
  service.accrue('a', now, { ...outcome, score: 55, kills: 12, ms: 9_999 }, stats);
  assert.deepEqual(progress(service.status('a'), 'daily'), [60]);
  assert.deepEqual(progress(service.status('a'), 'weekly'), [12, 1, 2]);
  service.accrue('b', now, outcome, stats);
  assert.equal(service.status('a').world.quest.progress, 30);
  assert.equal(service.status('b').world.quest.completed, true);
  assert.equal(service.status('b').world.nextAt, monday + day);
  assert.equal(service.status('b', monday + day - 1).world.quest.id, 'wo1');
  now += day;
  assert.equal(service.status('b').world.quest.id, 'wo2');
  service.accrue('b', now - 1, outcome, stats);
  assert.equal(service.status('a').world.quest.progress, 0);
  service.accrue('b', now, outcome, stats);
  assert.equal(service.status('a').world.quest.progress, 1);
  now += day * 3;
  const pending = service.status(null);
  assert.equal(pending.world.quest.id, 'wo1');
  assert.deepEqual(progress(pending, 'weekly'), [0, 0, 0]);
  assert.equal(pending.authenticated, false);
});

function play(ticket) {
  const game = headlessGame(), log = new RunLog(ticket);
  let result;
  game.onResult = outcome => { result = outcome; };
  game.applyMeta(ticket.config);
  game.reset(ticket);
  for (let frame = 0; frame < 36000 && !result; frame++) {
    if (game.phase === 'levelup') {
      log.record(command.pick);
      game.pick(game.choices[0].key);
    }
    log.frame(game, 1 / 60);
  }
  assert.ok(result);
  return log.proof(result);
}

test('Real ranked receipts: exact-once, lower accepted score counts, forged score ignored, reset preserves quest state', async t => {
  const db = store(t);
  let now = monday;
  const fixture = { ...catalog, daily: [def('d', 'runs', 10)], world: [def('w', 'runs', 10)] };
  const service = quests(db, () => now, fixture), ranks = ranking(db, () => now, { quests: service });
  const start = { revision: 0, mode: 'main', rules: buildMainRules };
  const account = { user: { id: 'a' }, progress: blankProgress(), revision: 0 };
  const proofs = [0, 1].map(() => ({ ...start, ...play(ranks.start(account, start)) }))
    .sort((a, b) => b.outcome.score - a.outcome.score);
  const forged = { ...start, ...play(ranks.start(account, start)) };
  forged.outcome.score++;
  now += 900_000;
  const finish = proof => ranks.finish('a', proof);
  const receipts = await Promise.all([finish(proofs[0]), finish(proofs[0])]);
  assert.equal(receipts[0].accepted, true);
  assert.deepEqual(receipts[0], receipts[1]);
  assert.equal((await finish(proofs[1])).personalBest, false);
  assert.equal((await finish(forged)).accepted, false);
  assert.equal((await finish(proofs[0])).accepted, true);
  const expected = service.status('a');
  assert.deepEqual(progress(expected, 'daily'), [2]);
  assert.equal(expected.world.quest.progress, 2);
  db.exec('BEGIN IMMEDIATE');
  ranks.clearForReset('a');
  db.exec('COMMIT');
  assert.deepEqual(service.status('a'), expected);
  assert.equal((await finish(proofs[0])).error, 'badRun');
});

test('Quest GET authenticates only using cookie, allows guests, blocks cross-origin and does not cache', async t => {
  let api;
  const server = createServer((req, res) => api.handle(req, res));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  api = createApi({ origin, database: ':memory:', clock: () => monday });
  t.after(async () => { await new Promise(resolve => server.close(resolve)); api.close(); });
  const guest = await fetch(origin + '/api/quests');
  assert.equal(guest.status, 200);
  assert.equal(guest.headers.get('cache-control'), 'no-store');
  assert.equal((await guest.json()).authenticated, false);
  assert.equal((await fetch(origin + '/api/quests', { headers: { origin: 'https://other.invalid' } })).status, 403);
  const register = await fetch(origin + '/api/register', {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json', 'x-polygon': '1' },
    body: JSON.stringify({ login: 'QuestPilot', password: randomUUID() }),
  });
  assert.equal(register.status, 200);
  const cookie = register.headers.get('set-cookie').split(';')[0];
  const player = await fetch(origin + '/api/quests', { headers: { cookie } });
  assert.equal(player.status, 200);
  const state = await player.json();
  assert.equal(state.authenticated, true);
  assert.equal(state.daily.quests.length, 1);
  assert.equal(state.weekly.quests.length, 3);
  assert.equal(state.serverTime, monday);
});

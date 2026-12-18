import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { createApi } from '../server/api.mjs';
import { headlessGame, replay } from '../server/replay.mjs';
import { RESET_UNLOCK_TERMS } from '../src/game/prestige.ts';
import { canKeepCore } from '../src/game/defs.ts';
import { buildStartConfig } from '../src/game/meta.ts';
import { blankProgress, CORE_SCORE_MILESTONES } from '../src/account/progress.ts';
import { buildMainRules, progressiveComboMainRules, fixedCoreMainRules, swapBuildMainRules, legacyBuildMainRules, rules, RunLog, command, radix } from '../src/ranking/run.ts';

function play(ticket, keepCore = false) {
  const game = headlessGame();
  const log = new RunLog(ticket);
  let result, skipped = false;
  game.onResult = outcome => { result = outcome; };
  game.applyMeta(ticket.config);
  game.reset(ticket);
  for (let frame = 0; frame < 36000 && !result; frame++) {
    if (game.phase === 'levelup') {
      assert.ok(game.choices.length > 0);
      if (keepCore && !skipped && canKeepCore(game.choices)) {
        const previous = game.shapeId;
        assert.equal(game.keepCore(), true);
        log.record(command.keepCore);
        assert.equal(game.shapeId, previous);
        skipped = true;
      } else {
        // Preserve the starting form until the first all-core offer in this scenario.
        const ordinary = keepCore ? game.choices.findIndex(c => c.def.kind !== 'shape') : 0;
        const index = Math.max(0, ordinary);
        log.record(command.pick + index);
        game.pick(game.choices[index].key);
      }
    }
    if (game.phase === 'clear') game.leaveRun();
    if (frame % 120 === 40) {
      game.keys.clear();
      if (frame < 1800) game.keys.add(['d', 's', 'a', 'w'][Math.floor(frame / 120) % 4]);
    }
    if (frame % 120 === 92 && frame < 2000) game.tryDash();
    log.frame(game, 1 / 60);
  }
  assert.ok(result?.score > 0);
  if (keepCore && !skipped) return null;
  const proof = log.proof(result);
  assert.deepEqual(replay(ticket, ticket.config, proof), proof.outcome);
  if (keepCore) {
    // Declining the offer only works at that exact point in the simulation.
    assert.ok(proof.actions.some(action => action % radix === command.keepCore));
    assert.equal(replay(ticket, ticket.config, { ...proof, actions: [command.keepCore, ...proof.actions] }), null);
  }
  return proof;
}

test('Issued classic, build and fixed-core tickets coexist with the new combo rules', async t => {
  let api;
  let now = Date.now();
  const server = createServer((req, res) => api.handle(req, res));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const directory = mkdtempSync(join(tmpdir(), 'ps-world-cutover-'));
  const database = join(directory, 'temporary.sqlite');
  api = createApi({ origin, database, clock: () => now });
  const fixtures = new DatabaseSync(database);
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    api.close(); fixtures.close(); rmSync(directory, { recursive: true, force: true });
  });
  function client() {
    let cookie = '';
    return async (path, data = {}, status = 200) => {
      const response = await fetch(origin + '/api/' + path, { method: 'POST',
        headers: { origin, cookie, 'Content-Type': 'application/json', 'X-Polygon': '1' },
        body: JSON.stringify(data) });
      const set = response.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const body = await response.json();
      assert.equal(response.status, status, path + ' ' + JSON.stringify(body));
      return body;
    };
  }
  const guest = client(), player = client();
  const { user } = await player('register', { login: 'NormalRulesTest', password: randomUUID(), profilePublic: true });
  const progress = blankProgress();
  progress.meta.upgrades.s_hp = 1;
  const { revision } = await player('progress', { userId: user.id, progress, revision: 0 });
  const start = { userId: user.id, revision, mode: 'main' };
  await player('runs/start', { ...start, rules }, 400);
  const oldConfig = buildStartConfig(progress.meta);
  const issue = fixtures.prepare('INSERT INTO main_runs (id,player_id,started,rules,seed,config) VALUES (?,?,?,?,?,?)');
  function oldTicket(seed) {
    const runId = randomUUID();
    issue.run(runId, user.id, now, rules, seed, JSON.stringify(oldConfig));
    return { runId, seed, rules, config: oldConfig };
  }
  const existing = oldTicket(11), archived = oldTicket(42);
  await player('runs/start', { ...start, rules: legacyBuildMainRules }, 400);
  const previousBuild = { ...oldTicket(18), rules: legacyBuildMainRules };
  fixtures.prepare('UPDATE main_runs SET rules=? WHERE id=?').run(previousBuild.rules, previousBuild.runId);
  await player('runs/start', { ...start, rules: swapBuildMainRules }, 400);
  const previousSwap = { ...oldTicket(21), rules: swapBuildMainRules };
  fixtures.prepare('UPDATE main_runs SET rules=? WHERE id=?').run(previousSwap.rules, previousSwap.runId);
  // Seed the durable collection in the isolated account database.
  progress.meta.coreCollection = { equipped: 'octagon', copies: { circle: 1, octagon: 4 } };
  fixtures.prepare('UPDATE players SET progress=? WHERE id=?').run(JSON.stringify(progress), user.id);
  const candidate = await player('runs/start', { ...start, rules: buildMainRules });
  assert.deepEqual(candidate.config.startCore, { id: 'octagon', rank: 3 });
  assert.equal(archived.rules, rules);
  assert.equal(candidate.rules, buildMainRules);
  assert.equal(candidate.adminAllowed, undefined);
  await player('runs/start', { ...start, rules: fixedCoreMainRules }, 400);
  const fixedCore = { ...oldTicket(candidate.seed), rules: fixedCoreMainRules, config: candidate.config };
  fixtures.prepare('UPDATE main_runs SET rules=?,config=? WHERE id=?')
    .run(fixedCore.rules, JSON.stringify(fixedCore.config), fixedCore.runId);
  const previousCombo = { ...oldTicket(candidate.seed), rules: progressiveComboMainRules, config: candidate.config };
  fixtures.prepare('UPDATE main_runs SET rules=?,config=? WHERE id=?')
    .run(previousCombo.rules, JSON.stringify(previousCombo.config), previousCombo.runId);
  const [oldProof, archivedProof, newProof, fixedCoreProof, previousComboProof] =
    [existing, archived, candidate, fixedCore, previousCombo].map(ticket => play(ticket));
  now += 1_000_000;
  const publish = proof => player('runs/finish', { userId: user.id, mode: 'main', ...proof });
  const accepted = await publish(oldProof);
  assert.equal(accepted.accepted, true);
  const oldSnapshot = await player('leaderboard');
  assert.equal(oldSnapshot.mine.score, oldProof.outcome.score);
  assert.deepEqual(await player('leaderboard', { board: 'archive' }), oldSnapshot);
  assert.deepEqual(await player('leaderboard', { board: 'build' }), { top: [], mine: null });
  const profile = board => guest('profile/public', { board, name: user.login });
  assert.ok((await profile('archive')).profile);
  assert.equal((await profile('build')).profile, null);
  const newResult = await publish(newProof);
  const crossed = CORE_SCORE_MILESTONES.filter(n => n <= newProof.outcome.score);
  assert.deepEqual(newResult, { board: 'build', accepted: true, personalBest: true, worldRecord: true,
    ...(crossed.length ? { coreMilestones: crossed, freeCoreCases: crossed.length } : {}) });
  assert.deepEqual(await player('leaderboard'), oldSnapshot);
  const newSnapshot = await player('leaderboard', { board: 'build' });
  assert.equal(newSnapshot.mine.score, newProof.outcome.score);
  assert.equal(newSnapshot.mine.shape, 'octagon');
  const { rankedBuild, ...shared } = (await profile('build')).profile;
  assert.deepEqual(shared, (await profile('archive')).profile);
  assert.equal(rankedBuild.score, newProof.outcome.score);
  assert.equal(rankedBuild.shape, newProof.outcome.shape);
  assert.deepEqual(Object.keys(shared).sort(), ['medals','runs','title']);
  assert.deepEqual(await guest('leaderboard', { board: 'build' }), { top: newSnapshot.top, mine: null });
  assert.equal((await publish(archivedProof)).accepted, true);
  assert.equal((await player('leaderboard')).mine.score, Math.max(oldProof.outcome.score, archivedProof.outcome.score));
  assert.deepEqual(await player('leaderboard', { board: 'build' }), newSnapshot);
  assert.deepEqual(await publish(newProof), newResult, 'retries read only their own partition');
  const previousBuildProof = play(previousBuild);
  const previousReceipt = await publish(previousBuildProof);
  assert.equal(previousReceipt.accepted, true);
  assert.equal(previousReceipt.board, 'build');
  const previousSwapProof = play(previousSwap);
  assert.equal((await publish(previousSwapProof)).board, 'build');
  const fixedCoreReceipt = await publish(fixedCoreProof);
  assert.equal(fixedCoreReceipt.accepted, true);
  assert.equal(fixedCoreReceipt.board, 'build');
  const previousComboReceipt = await publish(previousComboProof);
  assert.equal(previousComboReceipt.accepted, true);
  assert.equal(previousComboReceipt.board, 'build');
  assert.equal((await player('leaderboard', { board: 'build' })).mine.score,
    Math.max(newProof.outcome.score, previousBuildProof.outcome.score, previousSwapProof.outcome.score, fixedCoreProof.outcome.score, previousComboProof.outcome.score));
  assert.equal((await player('leaderboard')).mine.score, Math.max(oldProof.outcome.score, archivedProof.outcome.score));
});

test('A natural ranked run can keep its core and replay with exact results', () => {
  const progress = blankProgress();
  progress.meta.upgrades = { s_hp: 8, s_dmg: 8, s_regen: 6, s_rate: 6, s_armor: 5, s_xp: 6, s_pickup: 5 };
  const config = buildStartConfig(progress.meta);
  const ticket = { runId: 'keep-core-ranked', seed: 1, rules: swapBuildMainRules, config };
  assert.ok(play(ticket, true), 'a real core offer was declined');
});

test('A natural boss token run replays exactly and awards only its verified core milestone', async t => {
  const progress = blankProgress();
  progress.meta.upgrades = { s_hp: 8, s_dmg: 8, s_regen: 6, s_rate: 6, s_armor: 5, s_xp: 6, s_pickup: 5 };
  const config = buildStartConfig(progress.meta);
  const ticket = { runId: 'chosen-replacement', seed: 2, rules: swapBuildMainRules };
  const g = headlessGame();
  const log = new RunLog(ticket);
  g.applyMeta(config);
  g.reset(ticket);
  let result, replaced = false;
  g.onResult = outcome => { result = outcome; };
  const preferred = /Mine Layer|Helper Drone|Orbit Guard|Ally Shape|Sentinel Kit|Mortar Drone|Wasp|Mite|Medic|Plating|Vitality|Regeneration/i;
  for (let frame = 0; frame < 36000 && !result; frame++) {
    if (g.phase === 'levelup') {
      const priorities = g.choices.map((o, i) => [i, (preferred.test(o.def.name) ? 7 : 0) + (o.level > 1 ? 4 : 0)]);
      const index = priorities.sort((a, b) => b[1] - a[1])[0][0];
      log.record(command.pick + index);
      g.pick(g.choices[index].key);
    }
    const original = g.buildCardId(0);
    if (!replaced && original) {
      const options = g.buildReplacementChoices(original);
      if (options.length === 3) {
        assert.equal(log.replaceBuild(g, original, 2), true);
        assert.equal(g.buildCardId(0), options[2].def.id);
        replaced = true;
      }
    }
    g.keys.clear();
    if (g.buildTokenDrop && !replaced) {
      const dx = g.buildTokenDrop.x - g.px, dy = g.buildTokenDrop.y - g.py;
      g.keys.add(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'a' : 'd') : (dy < 0 ? 'w' : 's'));
    } else if (frame < 13000) g.keys.add(['d', 's', 'a', 'w'][Math.floor(frame / 520) % 4]);
    log.frame(g, 1 / 60);
  }
  assert.ok(replaced && result?.score > 0);
  const proof = log.proof(result);
  assert.ok(proof.actions.some(action => action % radix === command.chooseReplacement + 2));
  assert.deepEqual(replay(ticket, config, proof), proof.outcome);
  assert.equal(proof.outcome.score, 125168);
  let backend, now = Date.now();
  const server = createServer((req, res) => backend.handle(req, res));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const dir = mkdtempSync(join(tmpdir(), 'ps-core-milestone-replay-'));
  const database = join(dir, 'test.sqlite');
  backend = createApi({ origin, database, clock: () => now });
  const fixtures = new DatabaseSync(database);
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    fixtures.close(); backend.close(); rmSync(dir, { recursive: true, force: true });
  });
  let cookie = '';
  async function post(path, data, status = 200) {
    const response = await fetch(origin + '/api/' + path, { method: 'POST',
      headers: { origin, cookie, 'Content-Type': 'application/json', 'X-Polygon': '1' },
      body: JSON.stringify(data) });
    const set = response.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const json = await response.json();
    assert.equal(response.status, status, path + ' ' + JSON.stringify(json));
    return json;
  }
  const { user } = await post('register', { login: 'MilestoneRun', password: randomUUID() });
  const initial = await post('progress', { userId: user.id, progress, revision: 0 });
  const start = now;
  const issue = fixtures.prepare('INSERT INTO main_runs (id,player_id,started,rules,seed,config) VALUES (?,?,?,?,?,?)');
  const attempt = (id, rules = ticket.rules) => issue.run(id, user.id, start, rules, ticket.seed, JSON.stringify(config));
  attempt(ticket.runId);
  attempt('bad-milestone-score');
  now += 1_000_000;
  const corrupt = await post('runs/finish', {
    userId: user.id, mode: 'main', ...proof, runId: 'bad-milestone-score',
    outcome: { ...proof.outcome, score: 1_000_000 },
  });
  assert.equal(corrupt.accepted, false);
  assert.equal((await post('session', {})).freeCoreCases, undefined);
  const accepted = await post('runs/finish', { userId: user.id, mode: 'main', ...proof });
  assert.equal(accepted.accepted, true);
  assert.deepEqual(accepted.coreMilestones, [100_000]);
  assert.equal(accepted.freeCoreCases, 1);
  assert.deepEqual(await post('runs/finish', { userId: user.id, mode: 'main', ...proof }), accepted);
  let state = await post('session', {});
  assert.equal(state.revision, initial.revision, 'reward balance does not overwrite ordinary progress');
  assert.equal(state.freeCoreCases, 1);
  const free = await post('shop/core', { userId: user.id, kind: 'open', revision: state.revision, requestId: 'redeem-milestone' });
  assert.ok(free.reward.id);
  assert.equal(free.account.freeCoreCases, undefined);
  assert.equal(free.account.progress.meta.coins, 0);
  assert.equal((await post('runs/finish', {userId: user.id, mode: 'main', ...proof})).freeCoreCases, 0);
  const reset = await post('shop/reset', { userId: user.id, revision: free.account.revision,
    requestId: 'reset-after-case', confirmReset: RESET_UNLOCK_TERMS });
  attempt('repeated-milestone');
  const repeated = await post('runs/finish', { ...proof, userId: user.id, mode: 'main', runId: 'repeated-milestone' });
  assert.equal(repeated.accepted, true);
  assert.equal(repeated.coreMilestones, undefined);
  state = await post('session', {});
  assert.equal(state.freeCoreCases, undefined);
  assert.equal(state.coreMilestoneRevision, reset.coreMilestoneRevision);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApi } from '../server/api.mjs';
import { isRankingImprovement, ranking } from '../server/ranking.mjs';
import { headlessGame, replay } from '../server/replay.mjs';
import { projectPublicProfile } from '../server/public-profile.mjs';
import { buildStartConfig, newMeta, PRESTIGE_LOADOUT } from '../src/game/meta.ts';
import { blankProgress } from '../src/account/progress.ts';
import { migrationRoute, importProgress, pages, transferUrl } from '../src/account/migration.ts';
import { RunLog, command, radix, buildMainRules, legacyMainRules, rules } from '../src/ranking/run.ts';
import { startRanked, Submissions } from '../src/ranking/client.ts';
import { CloudSave } from '../src/account/sync.ts';

const config = buildStartConfig({ ...newMeta(), rerollStock: 1 });
function play(ticket, offset = 0, loadout = config) {
  const g = headlessGame();
  const log = new RunLog(ticket);
  let result;
  g.onResult = r => { result = r; };
  g.applyMeta(loadout);
  g.reset(ticket);
  for (let i = 0; i < 25000 && !result; i++) {
    if (g.phase === 'levelup') {
      if (g.rerolls) { log.record(command.reroll); g.reroll(); }
      log.record(command.pick);
      g.pick(g.choices[0].key);
    }
    if (i === 40) { g.pause(); log.frame(g, 4); g.resume(); }
    if (i % 110 === 60) g.tryDash();
    if (i === 90) g.keys.add('d');
    if (i === 210 + offset) g.keys.clear();
    if (i === 210) {
      g.canvas.getBoundingClientRect = () => ({ width: 360, height: 760 });
      g.resize();
    }
    log.frame(g, i % 2 ? 1 / 48 : 1 / 80);
  }
  assert.ok(result);
  return { proof: log.proof(result), result };
}

test('Replay includes choices, dash, rerolls and touch-independent movement, rejects invalid endings', () => {
  const ticket = { runId: randomUUID(), seed: 11, rules };
  const { proof } = play(ticket);
  assert.ok(proof.actions.some(n => n % radix === command.reroll));
  assert.deepEqual(replay(ticket, config, proof), proof.outcome);
  for (const bad of [
    { ...proof, ticks: proof.ticks - 1 }, { ...proof, ticks: proof.ticks + 1 },
    { ...proof, actions: [command.endless, ...proof.actions] },
    { ...proof, actions: [command.pick, ...proof.actions] },
    { ...proof, outcome: { ...proof.outcome, score: 13_999_999 } },
  ]) assert.equal(replay(ticket, config, bad), null);
});

test('Main game only, two devices, lost receipt, lower score, private data and read-only review', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ps-rank-'));
  const database = join(dir, 'test.sqlite');
  let now = Date.now(), backend;
  const server = createServer((req, res) => backend.handle(req, res));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  backend = createApi({ origin, database, clock: () => now });
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    backend.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const device = () => {
    let cookie = '';
    return async (path, body = {}, status = 200) => {
      const r = await fetch(origin + '/api/' + path, { method: 'POST',
        headers: { origin, cookie, 'Content-Type': 'application/json', 'X-Polygon': '1' }, body: JSON.stringify(body) });
      if (r.headers.has('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0];
      const data = await r.json();
      assert.equal(r.status, status, path + ' ' + (data.error || ''));
      return data;
    };
  };
  const first = device(), second = device(), other = device(), guest = device();
  const credentials = { login: 'Orbit', password: randomUUID() };
  const { user } = await first('register', credentials);
  await second('login', credentials);
  const { user: otherUser } = await other('register', { login: 'OtherPilot', password: randomUUID() });
  const old = blankProgress();
  old.best = 13_000_000;
  old.meta.rerollStock = 1;
  await first('progress', { userId: user.id, progress: old, revision: 0 });
  assert.deepEqual(await first('leaderboard', { board: 'build' }), { top: [], mine: null });
  const start = { userId: user.id, revision: 1, mode: 'main', rules: buildMainRules };
  await guest('runs/start', start, 401);
  await first('runs/start', { ...start, mode: 'holiday' }, 400);
  await first('runs/start', { ...start, revision: 0 }, 400);
  const a = await first('runs/start', start), b = await second('runs/start', start);
  assert.deepEqual(a.config, config);
  assert.deepEqual(b.config, config);
  assert.notEqual(a.runId, b.runId);
  const runs = [a,b].map((ticket, i) => ({ ...start, ...play(ticket, i * 200, ticket.config).proof }))
    .sort((x, y) => y.outcome.score - x.outcome.score);
  await first('runs/finish', runs[0], 400); // too early
  now += 900_000;
  await second('runs/finish', { ...runs[0], mode: 'holiday' }, 400);
  const [best, duplicate] = await Promise.all([first('runs/finish', runs[0]), second('runs/finish', runs[0])]);
  assert.deepEqual(best, duplicate);
  assert.deepEqual(best, { board: 'build', accepted: true, personalBest: true, worldRecord: true });
  assert.deepEqual(await second('runs/finish', runs[0]), best);
  assert.deepEqual(await second('runs/finish', runs[1]), { board: 'build', accepted: true, personalBest: false, worldRecord: false });
  const third = await first('runs/start', start);
  const forged = play(third).proof;
  forged.outcome.score += 999;
  now += 900_000;
  assert.deepEqual(await first('runs/finish', { ...start, ...forged }), { board: 'build', accepted: false, personalBest: false, worldRecord: false });
  const board = await second('leaderboard', { board: 'build' });
  assert.equal(board.top.length, 1);
  const { score, shape, level, ms } = runs[0].outcome;
  assert.deepEqual(board.mine, { name: credentials.login, score, shape, level, ms, rank: 1 });
  assert.deepEqual(board.top[0], board.mine);
  assert.deepEqual(Object.keys(board.top[0]).sort(), ['level', 'ms', 'name', 'rank', 'score', 'shape']);
  const peek = { board: 'build', userId: user.id, login: user.login };
  assert.deepEqual(await guest('leaderboard', peek), { top: board.top, mine: null });
  assert.deepEqual(await other('leaderboard', peek), { top: board.top, mine: null });
  assert.deepEqual(await second('leaderboard', { board: 'build', userId: otherUser.id, login: otherUser.login }), board);
  assert.equal((await first('session')).progress.best, old.best);
  const check = spawnSync(process.execPath, ['server/review.mjs', credentials.login], {
    encoding: 'utf8', env: { ...process.env, POLYGON_DB: database, RAILWAY_PROJECT_ID: '', RAILWAY_SERVICE_ID: '' },
  });
  assert.equal(check.status, 0, check.stderr);
  assert.equal(JSON.parse(check.stdout).matches, true);
});

test('Only a strictly higher verified result sets a world record; an earned receipt survives later bests', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE players(id TEXT PRIMARY KEY, login TEXT, login_key TEXT)');
  const addPlayer = db.prepare('INSERT INTO players VALUES (?,?,?)');
  addPlayer.run('a', 'PilotA', 'pilota');
  addPlayer.run('b', 'PilotB', 'pilotb');
  let now = Date.now();
  const ranks = ranking(db, () => now);
  const issueLegacy = db.prepare('INSERT INTO main_runs (id,player_id,started,rules,seed,config) VALUES (?,?,?,?,?,?)');
  const samples = [11, 42, 99, 333, 809].map(seed => {
    const { result } = play({ runId: randomUUID(), seed, rules });
    return { seed, score: result.score };
  }).sort((a, b) => a.score - b.score);
  const low = samples[0], mid = samples.find(n => n.score > low.score), high = samples.at(-1);
  assert.ok(mid && high.score > mid.score);
  function proof(id, seed) {
    const ticket = { runId: randomUUID(), seed, rules };
    issueLegacy.run(ticket.runId, id, now, rules, seed, JSON.stringify(config));
    return { mode: 'main', ...play(ticket).proof };
  }
  const first = proof('a', low.seed), tie = proof('b', low.seed);
  const better = proof('b', mid.seed), highest = proof('a', high.seed);
  const equalPersonal = proof('a', low.seed), lowerPersonal = proof('a', low.seed);
  now += 900_000;
  const firstReceipt = { accepted: true, personalBest: true, worldRecord: true };
  assert.deepEqual(await ranks.finish('a', first), firstReceipt);
  assert.deepEqual(await ranks.finish('a', equalPersonal), { accepted: true, personalBest: false, worldRecord: false });
  assert.equal(ranks.board('a').mine.score, low.score);
  assert.deepEqual(await ranks.finish('b', tie), { accepted: true, personalBest: true, worldRecord: false });
  assert.deepEqual(ranks.board().top.map(x => x.rank), [1, 1]);
  assert.deepEqual(await ranks.finish('b', better), firstReceipt);
  assert.equal(ranks.board('a').mine.score, low.score);
  assert.deepEqual(await ranks.finish('a', first), firstReceipt);
  assert.deepEqual(await ranks.finish('a', highest), firstReceipt);
  assert.deepEqual(await ranks.finish('a', lowerPersonal), { accepted: true, personalBest: false, worldRecord: false });
  assert.equal(ranks.board('a').mine.score, high.score);
  assert.deepEqual(await ranks.finish('a', first), { accepted: true, personalBest: false, worldRecord: true });
  assert.deepEqual(await ranks.finish('b', better), firstReceipt);
  assert.deepEqual(ranks.board().top.map(x => x.score), [high.score, mid.score]);
});

test('An already issued v1 ticket still finishes under its original rules', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE players(id TEXT PRIMARY KEY, login TEXT, login_key TEXT)');
  db.prepare('INSERT INTO players VALUES (?,?,?)').run('legacy', 'LegacyPilot', 'legacypilot');
  let now = Date.now();
  const ranks = ranking(db, () => now);
  const old = { runId: randomUUID(), seed: 11, rules: legacyMainRules };
  const progress = blankProgress();
  progress.meta.rerollStock = 1;
  const account = { user: { id: 'legacy' }, revision: 1, progress };
  db.prepare('INSERT INTO main_runs (id,player_id,started,rules,seed,config) VALUES (?,?,?,?,?,?)')
    .run(old.runId, account.user.id, now, old.rules, old.seed, JSON.stringify(config));
  const { proof } = play(old, 0, config);
  assert.ok(proof.outcome.score > 0);
  now += Math.ceil(proof.ticks * 1000 / 60) + 3000;
  assert.deepEqual(await ranks.finish('legacy', { mode: 'main', ...proof }),
    { accepted: true, personalBest: true, worldRecord: true });
  assert.equal(ranks.board('legacy').mine.score, proof.outcome.score);
  assert.deepEqual(ranks.start(account, { mode: 'main', rules: legacyMainRules, revision: 1 }), { error: 'badRun' });
  assert.deepEqual(ranks.start(account, { mode: 'main', rules, revision: 1 }), { error: 'badRun' });
  assert.equal(ranks.start(account, { mode: 'main', rules: buildMainRules, revision: 1 }).rules, buildMainRules);
});

test('Shared places, exactly 100 entries and pinned own place below the cut', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE players(id TEXT PRIMARY KEY, login TEXT, login_key TEXT)');
  const ranks = ranking(db, Date.now);
  const addPlayer = db.prepare('INSERT INTO players VALUES (?,?,?)');
  const addRun = db.prepare("INSERT INTO main_runs (id,player_id,started,rules,seed,status) VALUES (?,?,0,1,1,'accepted')");
  const addBest = db.prepare("INSERT INTO world_best VALUES (?,?,?,20,'star',99000)");
  for (let i = 0; i < 102; i++) {
    const name = 'pilot' + i;
    addPlayer.run(name, name, name);
    addRun.run(name, name);
    addBest.run(name, name, i === 1 ? 200 : 200 - i);
  }
  const board = ranks.board('pilot101');
  assert.equal(board.top.length, 100);
  assert.deepEqual(board.top.slice(0,3).map(row => row.rank), [1,1,3]);
  assert.equal(board.mine.rank, 102);
  db.close();
});

test('Pages routes preserve an explicit export and a guest fallback. Imports keep old scores private', () => {
  const site = 'https://game.example.org';
  assert.equal(migrationRoute(pages, site, () => false), site + '/');
  assert.equal(migrationRoute(new URL(pages + '?ignore=old#private'), site, () => true), site + '/#from-pages');
  assert.equal(migrationRoute(new URL(transferUrl), site, () => true), 'transfer');
  for (const location of [pages + '?guest=1', site, 'file:///game/index.html', 'https://jokerfin286.github.io/other/']) {
    assert.equal(migrationRoute(new URL(location), site, () => true), null);
  }
  const a = blankProgress(), b = blankProgress();
  a.meta.coins = 450; b.meta.coins = 700;
  a.best = 13_500_000;
  a.scores = [{ name: 'YOU', score: a.best, shape: 'star', level: 210, kills: 12, time: 1600, date: 1 }];
  b.scores = [...a.scores, { ...a.scores[0], score: 550, date: 2 }];
  a.meta.winter2026 = true;
  const saved = importProgress(a, b);
  assert.equal(saved.meta.winter2026, true, "an older guest import cannot erase earned cosmetics");
  assert.equal(saved.meta.coins, 700);
  assert.equal(saved.best, a.best);
  assert.equal(saved.scores.length, 2);
  assert.equal(a.meta.coins, 450);
});

test('A checkpoint and a queued finish survive a reload and retry only for the same profile', async t => {
  const values = new Map();
  const storage = {
    get length() { return values.size; }, key: i => [...values.keys()][i],
    setItem: (k, v) => values.set(k, v), getItem: k => values.get(k), removeItem: k => values.delete(k),
  };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  const { proof, result } = play({ runId: randomUUID(), seed: 99 });
  const states = [];
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; delete globalThis.localStorage; });
  globalThis.fetch = async () => { throw new Error('offline'); };
  const player = id => new Submissions(id, status => states.push(status));
  player('one').checkpoint(proof);
  player('one').finish(result);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(states.at(-1), 'retry');
  let calls = 0;
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    assert.deepEqual(body, { ...proof, mode: 'main', userId: 'one' });
    calls++;
    return Response.json({ board: 'build', accepted: true, personalBest: true, worldRecord: false });
  };
  await player('two').retry();
  assert.equal(calls, 0);
  await player('one').retry();
  assert.equal(calls, 1);
  assert.equal(states.at(-1), 'best');
  assert.equal(values.size, 0);
});

test('Client distinguishes world record receipts and keeps every status tied to its run', async t => {
  const values = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    get length() { return values.size; }, key: i => [...values.keys()][i],
    setItem: (k, v) => values.set(k, v), getItem: k => values.get(k), removeItem: k => values.delete(k),
  } });
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; delete globalThis.localStorage; });
  const receipts = [
    { board: 'build', accepted: true, personalBest: true, worldRecord: true },
    { board: 'build', accepted: true, personalBest: true, worldRecord: false },
    { board: 'build', accepted: true, personalBest: false, worldRecord: false },
    { board: 'build', accepted: false, personalBest: false, worldRecord: false },
    { accepted: true, personalBest: true, worldRecord: true },
  ];
  const expected = ['worldRecord', 'best', 'verified', 'rejected', 'verified'];
  const runIds = receipts.map(() => randomUUID());
  runIds.forEach((runId, i) => values.set('polygon-siege-finish-v1:player:' + runId, JSON.stringify({
    runId, ticks: 100 + i, actions: [], outcome: { score: 100 + i },
  })));
  globalThis.fetch = async (_url, init) => Response.json(receipts[runIds.indexOf(JSON.parse(init.body).runId)]);
  const states = [];
  await new Submissions('player', (status, runId) => states.push([status, runId])).retry();
  assert.deepEqual(states, runIds.flatMap((id, i) => [['pending', id], [expected[i], id]]));
  assert.equal(values.size, 0);
});

test('Ranked start flushes queued progress and binds the immutable server loadout', async t => {
  const values = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    setItem: (k, v) => values.set(k, v), getItem: k => values.get(k), removeItem: k => values.delete(k),
  } });
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; delete globalThis.localStorage; });
  const user = { id: 'ranked-player', login: 'Racer' };
  const blank = blankProgress();
  const paid = { ...blank, meta: { ...blank.meta, upgrades: { s_hp: 2 }, rerollStock: 1 } };
  const ticket = { runId: randomUUID(), seed: 11, rules: buildMainRules };
  const account = { user, revision: 1, updatedAt: 0, progress: blank };
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  const cloud = new CloudSave(account, { save: async (id, revision, progress) => {
    assert.equal(id, user.id);
    assert.equal(revision, 1);
    assert.deepEqual(progress, paid);
    await wait;
    return { ...account, revision: 2, progress: paid };
  } });
  cloud.change(paid);
  let requests = 0;
  let authoritative = true;
  const config = buildStartConfig(paid.meta);
  globalThis.fetch = async (url, init) => {
    requests++;
    assert.equal(url, '/api/runs/start');
    assert.deepEqual(JSON.parse(init.body), { userId: user.id, mode: 'main', rules: buildMainRules, revision: 2, loadout: PRESTIGE_LOADOUT });
    // The local view may change by the time the start response arrives.
    cloud.progress = blank;
    return Response.json(authoritative ? { ...ticket, config } : ticket);
  };
  const starting = startRanked(cloud);
  assert.equal(requests, 0);
  release();
  const locked = await starting;
  assert.deepEqual(locked, { ...ticket, config });
  assert.equal(requests, 1);
  assert.equal(cloud.progress.meta.upgrades.s_hp, undefined);

  authoritative = false;
  cloud.progress = paid;
  await assert.rejects(startRanked(cloud), /Invalid ticket/);
  assert.equal(requests, 2);
});

test('Verified ranking eligibility starts at one and strictly improves the previous score', () => {
  assert.equal(isRankingImprovement(0), false);
  assert.equal(isRankingImprovement(1), true);
  assert.equal(isRankingImprovement(1, 1), false);
  assert.equal(isRankingImprovement(0, 1), false);
  assert.equal(isRankingImprovement(2, 1), true);
});

test('Ranking waits for an unambiguous receipt, preserving queued proof across reloads', async t => {
  const values = new Map();
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const originalFetch = globalThis.fetch;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    get length() { return values.size; }, key: i => [...values.keys()][i],
    setItem: (k, v) => values.set(k, v), getItem: k => values.get(k), removeItem: k => values.delete(k),
  } });
  t.after(() => {
    globalThis.fetch = originalFetch;
    if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
    else delete globalThis.localStorage;
  });

  const { proof, result: run } = play({ runId: randomUUID(), seed: 11 });
  const statuses = [];
  let receipt = { personalBest: true };
  globalThis.fetch = async (url, init) => {
    assert.equal(url, '/api/runs/finish');
    assert.deepEqual(JSON.parse(init.body), { ...proof, mode: 'main', userId: 'local-player' });
    return Response.json(receipt);
  };
  let tried;
  const firstTry = new Promise(resolve => { tried = resolve; });
  new Submissions('local-player', (status, id) => {
    assert.equal(id, run.runId);
    statuses.push(status);
    if (status !== 'pending') tried();
  }).finish(run, proof);
  await firstTry;
  assert.deepEqual(statuses.splice(0), ['pending', 'retry']);
  assert.ok(values.size > 0);
  const retry = new Submissions('local-player', status => statuses.push(status));
  await retry.retry();
  assert.deepEqual(statuses.splice(0), ['pending', 'retry']);
  assert.ok(values.size > 0);
  receipt = { board: 'build', accepted: true, personalBest: true, worldRecord: true };
  await retry.retry();
  assert.deepEqual(statuses, ['pending', 'worldRecord']);
  assert.equal(values.size, 0);
});

test('Public profile projects only eligible medals and three safe personal runs at UTC day precision', () => {
  const personal = blankProgress();
  Object.assign(personal.meta, {
    coins: 888,
    winter2026: true, winterTitle: true, winterTrail2026: true,
    lastReset: { id: 'hidden-reset', reward: 'rare' }, resetRewards: { rare: 8 },
  });
  const run = (score, date, time = 1.2346) =>
    ({ score, date, time, shape: 'circle', level: 2, kills: 16, runId: 'private-run' });
  personal.scores = [
    run(17, 0), run(20, Date.parse('2026-12-17T00:01:00+14:00')), run(19, Number.MAX_SAFE_INTEGER),
    run(10_000, 0, Number.MAX_VALUE), run(18, 0),
  ];
  const json = JSON.stringify({ ...personal, cosmetics: { title: 'admin' }, profilePublic: true });
  const outside = projectPublicProfile(json, false, 'admin');
  assert.deepEqual(outside, {
    title: 'winter',
    medals: [{ kind: 'winter' }, { kind: 'trail' }, { kind: 'rare' }],
    runs: [
      { score: 20, shape: 'circle', level: 2, ms: 1235, date: Date.UTC(2026, 11, 16) },
      { score: 19, shape: 'circle', level: 2, ms: 1235, date: 0 },
      { score: 18, shape: 'circle', level: 2, ms: 1235, date: 0 },
    ],
  });
  const owner = projectPublicProfile(json, true, 'creator');
  assert.equal(owner.title, 'creator');
  assert.deepEqual(owner.medals, [
    { kind: 'owner-admin' }, { kind: 'owner-creator' }, { kind: 'owner-beta' }, ...outside.medals,
  ]);
  assert.equal(projectPublicProfile(json, true, 'unknown').title, 'winter');
  assert.deepEqual(projectPublicProfile('unreadable', false, null), { title: null, medals: [], runs: [] });
});

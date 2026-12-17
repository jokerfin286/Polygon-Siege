import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { blankProgress, readProgress } from '../src/account/progress.ts';
import { createApi } from '../server/api.mjs';
import { headlessGame, replay } from '../server/replay.mjs';
import { WEAPONS } from '../src/game/defs.ts';
import { RunLog, buildMainRules, command, rules } from '../src/ranking/run.ts';
import { resetPurchases, buildStartConfig, PRESTIGE_LOADOUT, resetGuest, newMeta, saveMeta, loadMeta } from '../src/game/meta.ts';
import { PRESTIGE, prestigeKinds, applyPrestige, drawPrestige, RESET_UNLOCK_TERMS } from '../src/game/prestige.ts';
import { CloudSave } from '../src/account/sync.ts';

test('Guest reset clears balance, history and payout while preserving medals and unlock rights', async () => {
  const values = new Map([['polygon-siege-scores-v1', '[123]'], ['polygon-siege-best-v1', '123']]);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  } });
  const base = { ...newMeta(), coins: 9500, upgrades: { s_hp: 2 },
    winter2026: true, winterColor2026: true, lastPayout: { runId: 'earlier-run', coins: 178 } };
  saveMeta(base);
  const a = await resetGuest(base, 'guest-one');
  assert.equal(loadMeta().coins, 0);
  assert.equal(loadMeta().lastPayout, undefined);
  assert.equal(loadMeta().winterColor2026, true);
  assert.deepEqual(loadMeta().upgrades, {});
  assert.equal(values.has('polygon-siege-scores-v1'), false);
  assert.equal(values.has('polygon-siege-best-v1'), false);
  assert.equal(a.resetUnlocks.length, 1);
  let current = a;
  for (let i=1; i<=PRESTIGE.length; i++) {
    const next = resetPurchases({ ...current, upgrades: { s_hp: 1 } }, 'further-' + i, 0, () => 0);
    const prior = current.resetUnlocks;
    const unlocked = next.lastReset.unlocks ?? [];
    assert.equal(unlocked.length, i < PRESTIGE.length ? 1 : 0);
    assert.ok(unlocked.every(id => !prior.includes(id)));
    assert.deepEqual(next.resetUnlocks, [...prior, ...unlocked]);
    assert.deepEqual(next.resetOwned, undefined);
    current = next;
  }
  assert.equal(current.resetUnlocks.length, PRESTIGE.length);
});

test('A reset selects a uniformly indexed eligible category before drawing one remaining item', () => {
  const full = PRESTIGE.filter(i => i.kind === prestigeKinds[0]);
  const nearlyFull = PRESTIGE.filter(i => i.kind === prestigeKinds[1]).slice(0, -1);
  const meta = { ...newMeta(), resetUnlocks: [...full, ...nearlyFull].map(i => i.id) };
  for (const [category, expectedItemCount] of [[0, 1], [1, 3], [2, 3]]) {
    const bounds = [];
    const result = drawPrestige(meta, max => {
      bounds.push(max);
      return bounds.length === 1 ? category : max - 1;
    });
    assert.deepEqual(bounds, [3, expectedItemCount]);
    const pool = PRESTIGE.filter(i => i.kind === prestigeKinds[category + 1] && !meta.resetUnlocks.includes(i.id));
    assert.deepEqual(result, [pool.at(-1).id]);
  }
  assert.deepEqual(drawPrestige({ ...meta, resetUnlocks: PRESTIGE.map(i => i.id) }, () => {
    assert.fail('an exhausted catalog should not call the random source');
  }), []);
});

test('A v2.4.8 reset receipt with four categories still loads and its unlocks survive the next reset', () => {
  const progress = blankProgress();
  const legacyUnlocks = prestigeKinds.map(kind => PRESTIGE.find(item => item.kind === kind).id);
  progress.meta = { ...progress.meta, upgrades: { s_hp: 1 }, resetUnlocks: legacyUnlocks,
    resetRewards: { common: 1 }, lastReset: { id: 'legacy-four', reward: 'common', unlocks: legacyUnlocks } };
  const migrated = readProgress(progress);
  assert.deepEqual(migrated.meta.lastReset.unlocks, legacyUnlocks);
  const next = resetPurchases(migrated.meta, 'first-new', 0, () => 0);
  assert.equal(next.lastReset.unlocks.length, 1);
  assert.deepEqual(next.resetUnlocks, [...legacyUnlocks, ...next.lastReset.unlocks]);
});

function play(ticket, moving = false) {
  const g = headlessGame();
  const log = new RunLog(ticket);
  let result;
  g.onResult = r => { result = r; };
  g.applyMeta(ticket.config);
  g.reset(ticket);
  for (let i=0; i<25000 && !result; i++) {
    if (g.phase === 'levelup') {
      log.record(command.pick); g.pick(g.choices[0].key);
    }
    if (moving && i % 150 === 0) {
      g.keys.clear();
      g.keys.add(['d', 's', 'a', 'w'][(i / 150) % 4]);
    }
    log.frame(g, 1/60);
  }
  assert.ok(result?.score > 0);
  return log.proof(result);
}

test('Two sessions: reset wipes only the authenticated account records, restored requests never cause another roll', async t => {
  let api, now = Date.now();
  const server = createServer((req, res) => api.handle(req, res));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  api = createApi({ origin, database: ':memory:', clock: () => now });
  t.after(() => { server.close(); api.close(); });
  function client() {
    let cookie = '';
    return async (path, body = {}, status = 200) => {
      const r = await fetch(origin + '/api/' + path, { method: 'POST', headers: {
        origin, cookie, 'Content-Type': 'application/json', 'X-Polygon': '1',
      }, body: JSON.stringify(body) });
      if (r.headers.has('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0];
      const data = await r.json();
      assert.equal(r.status, status, path + ' ' + JSON.stringify(data));
      return data;
    };
  }
  const a = client(), b = client(), other = client();
  const credentials = { login: 'PrestigePilot', password: randomUUID() };
  const id = (await a('register', credentials)).user.id;
  await b('login', credentials);
  const otherId = (await other('register', { login: 'UntouchedPilot', password: randomUUID() })).user.id;
  const otherProgress = await other('progress', { userId: otherId, revision: 0, progress: blankProgress() });
  const otherStart = { userId: otherId, revision: otherProgress.revision, mode: 'main', rules: buildMainRules };
  const otherRun = play(await other('runs/start', otherStart));
  now += 900000;
  assert.equal((await other('runs/finish', { userId: otherId, mode: 'main', ...otherRun })).accepted, true);
  const untouched = await other('leaderboard', { board: 'build' });
  assert.ok(untouched.mine.score > 0);
  const progress = blankProgress();
  progress.meta.coins = 18000;
  progress.meta.upgrades.s_hp = 1;
  let previous = await a('progress', { userId: id, revision: 0, progress });
  const start = () => ({ userId: id, revision: previous.revision, mode: 'main', rules: buildMainRules, loadout: PRESTIGE_LOADOUT });
  let ticket = await a('runs/start', start());
  const proof = play(ticket);
  now += 900000;
  assert.equal((await a('runs/finish', { userId: id, mode: 'main', ...proof })).accepted, true);
  const board = await b('leaderboard', { board: 'build' });
  assert.ok(board.mine.score > 0);
  const row = { name: 'YOU', score: proof.outcome.score, level: proof.outcome.level, kills: proof.outcome.kills,
    time: proof.outcome.ms / 1000, shape: proof.outcome.shape, date: now, runId: ticket.runId };
  progress.scores = [row];
  progress.best = row.score;
  progress.meta.lastPayout = { runId: ticket.runId, coins: 202 };
  previous = await a('progress', { userId: id, revision: previous.revision, progress });
  const preReset = previous;
  const reset = (requestId, from = previous.revision, actor = a, status = 200) =>
    actor('shop/reset', { userId: id, revision: from, requestId, confirmReset: RESET_UNLOCK_TERMS }, status);
  const legacyReset = (requestId, status) => a('shop/reset', {
    userId: id, revision: preReset.revision, requestId, confirmReset: 'arsenal-full-v1',
  }, status);
  assert.deepEqual(await legacyReset('unconfirmed-latest-terms', 400), { error: 'badSave' });
  assert.deepEqual(await a('session'), preReset);
  assert.deepEqual(await a('leaderboard', { board: 'build' }), board);
  const first = await reset('first-transaction');
  assert.equal(first.progress.meta.coins, 0);
  assert.deepEqual(first.progress.scores, []);
  assert.equal(first.progress.best, 0);
  assert.equal(first.progress.meta.lastPayout, undefined);
  assert.deepEqual(await a('leaderboard', { board: 'build' }), { top: untouched.top, mine: null });
  assert.deepEqual(await other('leaderboard', { board: 'build' }), untouched);
  assert.equal((await a('runs/finish', { userId: id, mode: 'main', ...proof }, 400)).error, 'badRun');
  assert.deepEqual(await b('session'), first);
  assert.deepEqual(await reset('first-transaction'), first);
  assert.deepEqual(await legacyReset('first-transaction', 200), first, 'old retries can retrieve a completed receipt only');
  assert.equal(first.progress.meta.resetUnlocks.length, 1);
  await b('progress', { userId: id, revision: preReset.revision, progress: preReset.progress }, 409);

  const fresh = { ...first.progress, meta: { ...first.progress.meta, coins: 18000 } };
  previous = await a('progress', { userId: id, revision: first.revision, progress: fresh,
    resetEpoch: first.progress.meta.lastReset.id });
  const update = (itemId, action, actor = a, revision = previous.revision) =>
    actor('shop/prestige', { userId: id, revision, itemId, action });
  await a('shop/prestige', { userId: id, revision: previous.revision, itemId: 'not-an-item', action: 'buy' }, 400);
  for (const itemId of first.progress.meta.resetUnlocks) {
    const item = PRESTIGE.find(i => i.id === itemId);
    const before = previous;
    previous = await update(itemId, 'buy');
    assert.equal(previous.progress.meta.coins, before.progress.meta.coins - item.cost);
    assert.deepEqual(await update(itemId, 'buy', b, before.revision), previous);
    if (item.kind !== 'upgrade') {
      previous = await update(itemId, 'equip');
      assert.equal(previous.progress.meta.resetEquipped[item.kind], item.id);
    }
  }
  const upgrade = PRESTIGE.find(i => i.kind === 'upgrade' && previous.progress.meta.resetOwned.includes(i.id));
  ticket = await b('runs/start', start());
  if (upgrade) assert.equal(ticket.config.mods[upgrade.stat], upgrade.amount);
  assert.deepEqual(ticket.config, buildStartConfig(previous.progress.meta));
  const boostedProof = play(ticket);
  now += 900000;
  assert.equal((await b('runs/finish', { userId: id, mode: 'main', ...boostedProof })).accepted, true);
  assert.ok((await b('leaderboard', { board: 'build' })).mine.score > 0);
  const second = await reset('second-transaction');
  assert.equal(second.progress.meta.resetUnlocks.length, 2);
  assert.equal(second.progress.meta.resetUnlocks[0], first.progress.meta.resetUnlocks[0]);
  assert.notEqual(second.progress.meta.resetUnlocks[1], first.progress.meta.resetUnlocks[0]);
  assert.equal(second.progress.meta.resetOwned, undefined);
  assert.equal(second.progress.meta.coins, 0);
  assert.deepEqual(await b('leaderboard', { board: 'build' }), { top: untouched.top, mine: null });
  assert.deepEqual(await b('session'), second);
  previous = await a('progress', { userId: id, revision: second.revision,
    progress: { ...second.progress, meta: { ...second.progress.meta, coins: 18000 } },
    resetEpoch: second.progress.meta.lastReset.id });
  previous = await update(first.progress.meta.resetUnlocks[0], 'buy');
  const retry = await reset('first-transaction', previous.revision, b, 409);
  assert.deepEqual(retry.latest, previous);
  assert.deepEqual(await a('session'), previous);
  const legacy = structuredClone(previous.progress);
  delete legacy.meta.resetUnlocks; delete legacy.meta.resetOwned; delete legacy.meta.resetEquipped;
  delete legacy.meta.lastReset.unlocks;
  await b('progress', { userId: id, revision: previous.revision, progress: legacy }, 409);
  assert.deepEqual((await b('progress', { userId: id, revision: previous.revision, progress: legacy,
    resetEpoch: previous.progress.meta.lastReset.id })).progress, previous.progress);
});

test('Fresh reset account snapshot wins over a stale local queue on startup', () => {
  const initial = blankProgress();
  initial.meta = { ...initial.meta, coins: 18_000, upgrades: { s_hp: 1 } };
  const resetMeta = resetPurchases(initial.meta, 'current-reset', 0);
  const fresh = { user: { id: 'alice', login: 'Alice' }, progress: { ...initial, meta: resetMeta, best: 800 }, revision: 2, updatedAt: 2 };
  const key = 'polygon-siege-queue-v1:alice';
  const queue = JSON.stringify({ id: 'queued-old', revision: 1, progress: { ...initial, meta: { ...initial.meta, coins: 0 } } });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: name => name === key ? queue : null } });
  const cloud = new CloudSave(fresh);
  assert.equal(cloud.progress.meta.coins, 18_000);
  assert.equal(cloud.progress.best, 800);
  assert.equal(cloud.snapshotRevision, 2);
  assert.equal(cloud.snapshot().status, 'conflict');
  assert.equal(cloud.staleInventory, true);
});

test('Only unlocked items can be bought; purchase never equips a cosmetic implicitly', () => {
  const meta = { ...newMeta(), coins: 700 };
  assert.equal(applyPrestige(meta, 'pr-jade', 'buy', 0), null);
  const unlocked = { ...meta, resetUnlocks: ['pr-jade'] };
  assert.equal(applyPrestige(unlocked, 'pr-jade', 'equip', 0), null);
  const bought = applyPrestige(unlocked, 'pr-jade', 'buy', 0);
  assert.equal(bought.coins, 50);
  assert.equal(bought.resetEquipped, undefined);
  assert.strictEqual(applyPrestige(bought, 'pr-jade', 'buy', 650), bought);
});

test('An unlocked upgrade only enters start config after purchase', () => {
  const item = PRESTIGE.find(i => i.kind === 'upgrade');
  const unlocked = { ...newMeta(), coins: item.cost, resetUnlocks: [item.id] };
  assert.notEqual(buildStartConfig(unlocked).mods[item.stat], item.amount);
  const bought = applyPrestige(unlocked, item.id, 'buy', 0);
  assert.equal(buildStartConfig(bought).mods[item.stat], item.amount);
});


const upgradeIds = ['pr-coil', 'pr-shell', 'pr-core'];

test('Legacy and current Prestige upgrades freeze different, deterministic replay loadouts', () => {
  const meta = { ...newMeta(), resetUnlocks: upgradeIds, resetOwned: upgradeIds };
  const old = buildStartConfig(meta, false);
  const next = buildStartConfig(meta);
  assert.deepEqual(old.mods, { rate: .04, hp: 12, dmg: .04 });
  assert.deepEqual(next.mods, { prestigeCoil: .25, prestigeShell: 18, prestigeCore: .12 });
  const ticket = { runId: 'compat-play', rules, seed: 1361 };
  for (const config of [old, next]) {
    const proof = play({ ...ticket, config }, true);
    assert.deepEqual(replay(ticket, config, proof), proof.outcome);
  }
  assert.notDeepEqual(play({ ...ticket, config: old }, true).outcome, play({ ...ticket, config: next }, true).outcome);
});

test('Prestige effects apply at weapon volley and hit time, rather than as base start stats', () => {
  const ticket = { runId: 'effects-play', rules, seed: 1361 };
  const g = headlessGame();
  g.applyMeta(buildStartConfig({ ...newMeta(), resetUnlocks: upgradeIds, resetOwned: upgradeIds }));
  g.reset(ticket);
  const target = g.enemies[0];
  Object.assign(target, { active: true, x: g.px + 80, y: g.py, vx: 0, vy: 0 });
  g.random = () => .5; // No critical strikes in this isolated effect calculation.
  const volley = (id = 'disc', slot = 0) => {
    g.aimTarget = target;
    for (const p of g.projs) p.active = false;
    g.fireWeapon(WEAPONS[id], slot);
    return g.projs.find(p => p.active).dmg;
  };
  const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, [actual, expected]);
  const normal = volley();
  close(volley(), normal);
  close(volley(), normal);
  close(volley(), normal);
  // A different weapon does not advance this weapon's charge.
  close(volley('bullet', 0), WEAPONS.bullet.dmg * g.stats.dmg);
  close(volley('disc', 1), normal * 1.25);
  g.pvx = g.stats.speed * .69;
  close(volley(), normal);
  g.pvx = g.stats.speed * .71;
  close(volley(), normal * 1.12);

  const full = g.hp;
  g.invuln = 0;
  g.hurtPlayer(24, g.px + 2, g.py);
  assert.equal(g.hp, full - 6);
  g.invuln = 0;
  g.elapsed = 19.9;
  g.hurtPlayer(24, g.px + 2, g.py);
  assert.equal(g.hp, full - 30);
  g.invuln = 0;
  g.elapsed = 20;
  g.hurtPlayer(17, g.px + 2, g.py);
  assert.equal(g.hp, full - 30);
  g.reset(ticket);
  g.invuln = 0;
  g.hurtPlayer(17, g.px + 2, g.py);
  assert.equal(g.hp, g.maxHp);
});

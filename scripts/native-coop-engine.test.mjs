import test from 'node:test';
import assert from 'node:assert/strict';
import { headlessGame } from '../server/replay.mjs';
import { Game } from '../src/game/engine.ts';
import { BOSS_IDS, UPGRADES } from '../src/game/defs.ts';
import { buildMainRules } from '../src/ranking/run.ts';

function pair() {
  const games = [headlessGame(), headlessGame()];
  for (const [i, g] of games.entries()) {
    g.reset({ runId: 'native-coop-test-' + i, seed: 1361 + i, rules: buildMainRules });
    g.onResult = () => assert.fail('co-op must not settle a solo result');
    g.onCheckpoint = () => assert.fail('co-op must not checkpoint solo data');
  }
  Game.linkCoop(...games);
  return games;
}
const step = (a, b) => Game.stepCoop(a, b, 1 / 60);

test('one shared world and one native director, but separate player gear and position', () => {
  const [a, b] = pair();
  for (const key of ['enemies', 'hazards', 'pickups', 'ebullets']) assert.equal(a[key], b[key]);
  for (const key of ['projs', 'orbitals', 'helpers', 'mines']) assert.notEqual(a[key], b[key]);
  assert.notEqual(a.px, b.px);
  a.rankedMove = [-1, 0];
  const bx = b.px, ax = a.px;
  step(a, b);
  assert.equal(a.elapsed, b.elapsed);
  assert.equal(b.px, bx);
  assert.ok(a.px < ax);
  a.spawnT = b.spawnT = 0;
  step(a, b);
  assert.ok(a.enemies.some(e => e.active));
  assert.equal(b.spawnT, 0, 'secondary director never ran');
});

test('native hitboxes can hurt either pilot and the surviving pilot keeps the world alive', () => {
  const [a, b] = pair();
  const ahp = a.hp, bhp = b.hp;
  a.invuln = b.invuln = 0;
  a.eShoot(b.px, b.py, 0, 0, 20, 6, '#fff');
  step(a, b);
  assert.equal(a.hp, ahp);
  assert.ok(b.hp < bhp);
  a.hurtPlayer(a.hp * 5, a.px, a.py);
  assert.equal(a.phase, 'dead');
  const before = b.elapsed;
  step(a, b);
  assert.ok(b.elapsed > before);
});

test('a shared ordinary XP orb is awarded to the nearest pilot exactly once; real level-up pauses both', () => {
  const [a, b] = pair();
  const start = a.elapsed;
  b.dropPickup(b.px, b.py, 30, false);
  assert.equal(a.pickups.filter(p => p.active).length, 1);
  step(a, b);
  assert.equal(a.xp, 0);
  assert.ok(b.xp > 0);
  assert.ok(b.choices.length);
  assert.equal(b.phase, 'levelup');
  const clock = a.elapsed;
  assert.ok(clock > start);
  step(a, b);
  assert.equal(a.elapsed, clock);
});

test('one pilot can damage the other pilot’s enemy, and frozen teammate targets extend a native shock arc', () => {
  const [a, b] = pair();
  a.applyUpgrade(UPGRADES.find(x => x.id === 'frost'));
  b.applyUpgrade(UPGRADES.find(x => x.id === 'shock'));
  a.random = () => 0.1;
  const e = a.spawnEnemy('ecircle', 380, 240, 15);
  const remote = a.spawnEnemy('ecircle', 380 + 240, 240, 15);
  a.damageEnemy(e, 1, false, 0, 0);
  assert.ok(e.frozen > 0);
  const hp = e.hp;
  b.damageEnemy(e, 30, false, 0, 0);
  assert.ok(e.hp < hp);
  assert.ok(remote.hp < remote.maxHp, '240-unit arc exceeds base 210 range');
  assert.equal(a.coopComboCount, 1);
  assert.equal(b.coopComboCount, 1);
});

test('native boss kills in either slot advance one shared campaign into Endless', () => {
  const [a, b] = pair();
  for (const [i, id] of BOSS_IDS.entries()) {
    const g = i % 2 ? a : b;
    const e = g.spawnEnemy(id, 50, 50, 1);
    g.killEnemy(e);
  }
  assert.equal(a.bossesCleared, BOSS_IDS.length);
  assert.equal(b.bossesCleared, BOSS_IDS.length);
  step(a, b);
  assert.ok(a.victory && b.victory && a.endless && b.endless);
  assert.equal(a.phase, 'playing');
  assert.equal(b.phase, 'playing');
});

test('boss replacement token is dropped centrally even after a guest kill; guest can collect it once', () => {
  const [a, b] = pair();
  const e = b.spawnEnemy(BOSS_IDS[0], b.px, b.py, 1);
  b.killEnemy(e);
  assert.ok(a.buildTokenDrop);
  assert.equal(b.buildTokenDrop, null);
  step(a, b);
  assert.equal(a.buildTokenDrop, null);
  assert.equal(a.buildTokenHeld, false);
  assert.equal(b.buildTokenHeld, true);
});

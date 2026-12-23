import test from 'node:test';
import assert from 'node:assert/strict';
import { headlessGame } from '../server/replay.mjs';
import { UPGRADES } from '../src/game/defs.ts';
import { riftMainRules, distorterMainRules } from '../src/ranking/run.ts';

const ticket = { runId: 'arena-preservation', rules: riftMainRules, seed: 319 };
const setup = (rules = riftMainRules) => {
  const g = headlessGame();
  g.onResult = () => {};
  g.reset({...ticket, rules});
  return g;
};
function step(g, n = 1) {
  while (n--) {
    if (g.phase === 'levelup') g.pick(g.choices[0].key);
    g.frame(1 / 60);
  }
}
function offer(g) {
  const boss = g.spawnBoss(); assert.ok(boss);
  g.killEnemy(boss); return g.riftField;
}

test('ignoring the portal consumes neither RNG nor main arena progression', () => {
  const a = setup(distorterMainRules), b = setup();
  offer(a); offer(b);
  assert.equal(a.riftField, null);
  const far = b.riftField.portal;
  assert.ok(Math.hypot(far.x - b.px, far.y - b.py) > far.r + b.pr);
  step(a, 1020); step(b, 1020);
  assert.equal(b.riftField.status, 'expired');
  assert.equal(a.score, b.score); assert.equal(a.kills, b.kills);
  assert.equal(a.hp, b.hp); assert.equal(a.elapsed, b.elapsed);
  assert.equal(a.seed, b.seed);
  assert.deepEqual(a.enemies.filter(e => e.active), b.enemies.filter(e => e.active));
});

test('suspended world freezes, then restores loot, enemy, beacon, spawn clocks and cleared build effects', () => {
  const g = setup(); g.applyUpgrade(UPGRADES.find(d => d.id === 'mine'));
  const f = offer(g); const gate = f.portal; assert.ok(gate);
  g.px = gate.x; g.py = gate.y; g.fx.hitStop = 0;
  g.cursedBeacon = {x: 100, y: 120, expires: 20, started: 0, pulses: 0};
  g.toxicClouds = [{x: 300, y: 300, power: 1, expires: 2, nextTick: 1}];
  g.dropMine(350, 420);
  const mine = g.mines.find(m => m.active); assert.ok(mine);
  const enemy = g.spawnEnemy('esquare', 60, 60, 1);
  const loot = g.buildTokenDrop;
  assert.ok(loot); assert.ok(enemy);
  step(g); assert.equal(g.riftField.status, 'active');
  assert.deepEqual([g.worldW, g.worldH], [1280, 960]);
  const s = g.suspendedArena, age = enemy.age, oldBossTime = g.bossT;
  // A token earned before the excursion may replace the card inside it.
  g.buildTokenHeld = true; assert.ok(g.replaceBuildCard('mine', 0));
  assert.equal(mine.active, false);
  const oldCloudTick = s.clouds[0].nextTick;
  const oldExpiry = s.beacon.expires;
  assert.equal(g.cursedBeacon, null);
  assert.equal(g.buildTokenDrop, null);
  // Controlled fixture: isolate the clock and map-restore assertions from combat.
  // Game time, AI, upgrade choices and hitstop still go through normal frame().
  g.adminImmortal = true;
  let frames = 0;
  while (g.riftField.status === 'active' && frames++ < 9500) {
    step(g); assert.equal(enemy.age, age, 'suspended enemy must not move or tick');
  }
  assert.equal(g.riftField.status, 'cleared');
  assert.deepEqual([g.worldW, g.worldH], [2220, 1665]);
  assert.equal(g.enemies, s.enemies);
  assert.equal(g.cursedBeacon, s.beacon);
  assert.equal(g.buildTokenDrop, loot);
  assert.ok(Math.abs(g.bossT - oldBossTime - 90) < 1e-8);
  assert.ok(Math.abs(g.cursedBeacon.expires - oldExpiry - 90) < 1e-8);
  assert.ok(Math.abs(g.toxicClouds[0].nextTick - oldCloudTick - 90) < 1e-8);
  assert.equal(g.mines, s.mines); assert.equal(mine.active, false);
  assert.equal(g.wave, 1);
  assert.ok(g.invuln >= 1);
});

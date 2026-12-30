import test from 'node:test';
import assert from 'node:assert/strict';
import { headlessGame } from '../server/replay.mjs';
import { BOSS_IDS, DISTORTER_CAMPAIGN_BOSS_IDS as CAMPAIGN_BOSS_IDS, DISTORTER_ID, DISTORTER_NODE_ID, WEAPONS } from '../src/game/defs.ts';
import { distorterMainRules, elementalPairMainRules } from '../src/ranking/run.ts';

function game(rules = distorterMainRules, winter = false) {
  const g = headlessGame();
  g.reset({ runId: 'distorter-test', seed: 1361, rules }, winter);
  return g;
}
function encounter(g = game()) {
  const boss = g.spawnEnemy(DISTORTER_ID, 460, 360, 1);
  assert.ok(boss);
  g.updateDistorter(boss, 1 / 60);
  return [g, boss];
}

test('v9 legacy seeded order is unchanged, v10 inserts Distorter third, then the original eight in rotation', () => {
  const legacy = game(elementalPairMainRules);
  const next = game();
  assert.equal(legacy.bossRotation, next.bossRotation);
  assert.deepEqual(legacy.campaignBossIds, BOSS_IDS);
  assert.deepEqual(next.campaignBossIds, [...BOSS_IDS, DISTORTER_ID]);
  assert.deepEqual(next.campaignBossIds, CAMPAIGN_BOSS_IDS);
  assert.equal(legacy.spawnEnemy(DISTORTER_ID, 100, 100, 1), undefined);
  const oldOrder = [], newOrder = [];
  for (const [g, order] of [[legacy, oldOrder], [next, newOrder]]) {
    for (let i = 0; i < g.campaignBossIds.length; i++) {
      const boss = g.spawnBoss();
      assert.ok(boss);
      order.push(boss.def.id);
      g.killEnemy(boss);
      g.bossCount++;
    }
  }
  assert.equal(newOrder[2], DISTORTER_ID);
  assert.deepEqual(newOrder.filter(id => id !== DISTORTER_ID), oldOrder);
  next.endless = true;
  const endless = [];
  for (let i = 0; i < CAMPAIGN_BOSS_IDS.length; i++) {
    const boss = next.spawnBoss();
    endless.push(boss.def.id);
    next.killEnemy(boss);
    next.bossCount++;
  }
  assert.deepEqual([...new Set(endless)].sort(), [...CAMPAIGN_BOSS_IDS].sort());
  assert.deepEqual(next.questStatistics.bosses, newOrder);
  assert.equal(next.questStatistics.endless, true);
  assert.equal(game(distorterMainRules, true).spawnEnemy(DISTORTER_ID, 100, 100, 1), undefined);
});

test('three links start as warnings, become damaging, and cool down; phase two moves nodes with a fresh warning', () => {
  const [g, boss] = encounter();
  const field = g.distorterField;
  assert.equal(field.phase, 1);
  assert.equal(field.nodes.length, 3);
  assert.equal(field.links.length, 3);
  assert.ok(field.links.every(l => !l.active));
  const link = field.links[0];
  g.px = (link.x + link.toX) / 2;
  g.py = (link.y + link.toY) / 2;
  g.invuln = 0;
  const hp = g.hp;
  g.updateDistorter(boss, 1.14);
  assert.equal(g.hp, hp);
  g.updateDistorter(boss, 0.02);
  assert.ok(g.distorterField.links.every(l => l.active));
  assert.ok(g.hp < hp);
  g.updateDistorter(boss, 1.4);
  assert.equal(g.distorterField.links.length, 0);
  boss.hp = boss.maxHp / 2;
  g.updateDistorter(boss, 1 / 60);
  const second = g.distorterField;
  assert.equal(second.phase, 2);
  assert.ok(second.links.every(l => !l.active));
  g.updateDistorter(boss, 0.1);
  assert.notDeepEqual(g.distorterField.nodes, field.nodes);
  for (let i = 0; i < second.nodes.length; i++) {
    const a = second.nodes[i], b = g.distorterField.nodes[i];
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 5, 'phase motion is smooth');
  }
});

test('a real player laser breaks a node and its edges without scoring or loot; boss death clears the field', () => {
  const [g, boss] = encounter();
  const n = g.distorterField.nodes[0];
  const e = g.enemies.find(a => a.id === n.id);
  assert.equal(e.def.id, DISTORTER_NODE_ID);
  g.px = n.x - 110; g.py = n.y;
  g.aimA = 0; g.aimTarget = e;
  g.stats.dmg = 500;
  const before = [g.kills, g.score, g.combo, g.xp, g.pickups.filter(p => p.active).length];
  g.fireWeapon(WEAPONS.laser, 0);
  assert.equal(e.active, false);
  assert.equal(g.distorterField.nodes.length, 2);
  assert.equal(g.distorterField.links.length, 1);
  assert.ok(g.distorterField.links.every(l => l.a !== n.id && l.b !== n.id));
  assert.deepEqual([g.kills, g.score, g.combo, g.xp, g.pickups.filter(p => p.active).length], before);
  assert.deepEqual(g.questStatistics.bosses, []);
  g.killEnemy(boss);
  assert.deepEqual(g.questStatistics.bosses, [DISTORTER_ID]);
  assert.equal(g.distorterField, null);
  assert.ok(!g.enemies.some(a => a.active && a.def.id === DISTORTER_NODE_ID));
});

test('director schedules Distorter at 5:30 at earliest, delaying it while an earlier boss survives', () => {
  const g = game();
  g.elapsed = 150;
  g.spawnDirector(1 / 60);
  const first = g.enemies.find(e => e.active && e.def.boss);
  assert.notEqual(first.def.id, DISTORTER_ID);
  g.killEnemy(first);
  g.elapsed = 240;
  g.spawnDirector(1 / 60);
  const second = g.enemies.find(e => e.active && e.def.boss);
  assert.notEqual(second.def.id, DISTORTER_ID);
  g.elapsed = 330;
  g.spawnDirector(1 / 60);
  assert.equal(g.enemies.find(e => e.active && e.def.boss), second);
  g.killEnemy(second);
  g.elapsed = 332;
  g.spawnDirector(1 / 60);
  assert.equal(g.enemies.find(e => e.active && e.def.boss)?.def.id, DISTORTER_ID);
});

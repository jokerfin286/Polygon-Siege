import test from 'node:test';
import assert from 'node:assert/strict';
import { headlessGame } from '../server/replay.mjs';
import { UPGRADES } from '../src/game/defs.ts';
import { TOXIC_CLOUD_RADIUS, MAX_TOXIC_CLOUDS, offeredElementalPair } from '../src/game/elementalPairs.ts';
import { buildStartConfig, newMeta } from '../src/game/meta.ts';
import { beaconMainRules, buildMainRules } from '../src/ranking/run.ts';

const defs = new Map(UPGRADES.map(d => [d.id,d]));
function setup(ids, rules = buildMainRules, winter = false) {
  const g = headlessGame();
  g.applyMeta(buildStartConfig(newMeta()));
  g.reset({ runId: 'elemental-pairs', seed: 1361, rules }, winter);
  for (const id of ids) g.applyUpgrade(defs.get(id));
  g.effectBudget = 192;
  g.random = () => .99; // the target's indicated freeze is already active
  return g;
}

test('Hints appear only when a new card completes a pair; a removed card cannot act as partner', () => {
  for (const frost of ['frost', 'freeze']) {
    assert.equal(offeredElementalPair('shock', { [frost]: 1 }), 'ice-lightning');
    assert.equal(offeredElementalPair(frost, { shock: 1 }), 'ice-lightning');
    assert.equal(offeredElementalPair('shock', { [frost]: 1 }, frost), null);
  }
  assert.equal(offeredElementalPair('freeze', { frost: 1, shock: 1 }), null);
  assert.equal(offeredElementalPair('poison', { fire: 1 }), 'fire-poison');
  assert.equal(offeredElementalPair('fire', { poison: 1 }), 'fire-poison');
  assert.equal(offeredElementalPair('fire', { fire: 1, poison: 1 }), null);
  assert.equal(offeredElementalPair('fire', { poison: 1 }, 'poison'), null);
  assert.equal(offeredElementalPair('poison', {}), null);
});

test('Lightning reaches farther only from frozen targets and only under new ordinary rules', () => {
  for (const [ids, rules, freeze, winter, shouldJump] of [
    [['frost','shock'], buildMainRules, true, false, true],
    [['freeze','shock'], buildMainRules, true, false, true],
    [['frost','shock'], buildMainRules, false, false, false],
    [['shock'], buildMainRules, true, false, false],
    [['frost','shock'], beaconMainRules, true, false, false],
    [['frost','shock'], buildMainRules, true, true, false],
  ]) {
    const g = setup(ids, rules, winter);
    const e = g.spawnEnemy('esquare', g.px + 20, g.py, 10);
    const far = g.spawnEnemy('esquare', e.x + 255, e.y, 10);
    if (freeze) e.frozen = 1;
    g.damageEnemy(e, 10, false, 0, 0);
    assert.equal(far.hp < far.maxHp, shouldJump, JSON.stringify({ ids,rules,freeze,winter }));
  }
});

test('Only fire + poison deaths leave a bounded local cloud that hurts enemies over time', () => {
  for (const [ids, rules, shouldCloud] of [
    [['fire','poison'], buildMainRules, true],
    [['fire'], buildMainRules, false],
    [['poison'], buildMainRules, false],
    [['fire','poison'], beaconMainRules, false],
  ]) {
    const g = setup(ids, rules);
    const source = g.spawnEnemy('ecircle', g.px+20, g.py, 1);
    const near = g.spawnEnemy('esquare', source.x+TOXIC_CLOUD_RADIUS-4, g.py, 10);
    const far = g.spawnEnemy('esquare', source.x+TOXIC_CLOUD_RADIUS+40, g.py, 10);
    g.damageEnemy(source, 20, false, 0, 0);
    assert.equal(g.toxicClouds.length, shouldCloud ? 1 : 0);
    assert.equal(near.hp, near.maxHp);
    g.elapsed = .3;
    g.updateToxicClouds();
    assert.equal(near.hp < near.maxHp, shouldCloud);
    assert.equal(far.hp, far.maxHp);
    assert.equal(near.poison,0, 'secondary damage does not refresh the original debuff');
    g.elapsed = 2.01;
    g.updateToxicClouds();
    assert.equal(g.toxicClouds.length, 0);
  }
  const g = setup(['fire','poison']);
  for (let i=0;i<MAX_TOXIC_CLOUDS+2;i++) {
    g.damageEnemy(g.spawnEnemy('ecircle', g.px+i, g.py, 1), 20, false, 0, 0);
  }
  assert.equal(g.toxicClouds.length, MAX_TOXIC_CLOUDS);
  const target=g.spawnEnemy('ecircle',g.px,g.py,.1);
  target.burn=1;target.poison=1;target.poisonDps=5;
  g.elapsed=.3;
  const before=g.toxicClouds[0];
  g.updateToxicClouds();
  assert.equal(target.active,false);
  assert.equal(g.toxicClouds[0], before, 'a cloud death cannot spawn more clouds');
  g.withdrawBuildCard(defs.get('poison'));
  assert.equal(g.toxicClouds.length, 0);
});

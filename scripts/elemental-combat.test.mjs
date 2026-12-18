import test from 'node:test';
import assert from 'node:assert/strict';
import { headlessGame } from '../server/replay.mjs';
import { WEAPONS, UPGRADES } from '../src/game/defs.ts';

const cases = {
  frost: ['#7dd3fc', e => e.frozen > 0],
  fire: ['#ff7a45', e => e.burn > 0 && e.burnDps > 0],
  shock: ['#c4b5fd', (_e, near) => near.hp < near.maxHp],
  poison: ['#a3e635', e => e.poison > 0 && e.poisonDps > 0],
};
function setup(mod, enabled = true) {
  const g = headlessGame();
  g.reset();
  g.beaconRules = enabled;
  g.phase = 'playing';
  g.random = () => 0.1; // deterministic successful rank-one cryo roll
  g.applyUpgrade(UPGRADES.find(x => x.id === mod));
  const e = g.spawnEnemy('ecircle', g.px + 80, g.py, 100);
  const near = g.spawnEnemy('ecircle', g.px + 215, g.py + 80, 100);
  g.aimTarget = e;
  g.aimA = 0;
  return { g, e, near };
}

for (const [mod, [color, proc]] of Object.entries(cases)) {
  test(mod + ' at rank one colors each native attack and affects enemies', () => {
    for (const w of Object.values(WEAPONS)) {
      const { g, e, near } = setup(mod);
      const colors = [];
      g.fx.beam = (...a) => colors.push(a[5]);
      g.fx.lightning = (...a) => colors.push(a[4]);
      g.fx.ring = (...a) => colors.push(a[6]);
      g.weapons = [w.id];
      if (w.kind === 'orbit') {
        g.rebuildOrbitals();
        const o = g.orbitals.find(x => x.active);
        colors.push(o.color);
        e.x = g.px + o.dist * Math.cos(Math.PI/3 + 0.4), e.y = g.py + o.dist * Math.sin(Math.PI/3 + 0.4);
        g.updateOrbitals(1 / 60);
      } else {
        g.fireWeapon(w, 0);
        colors.push(...g.projs.filter(p => p.active).map(p => p.color));
        for (let i = 0; i < 60 && !proc(e, near); i++) g.updateProjs(1 / 60);
      }
      assert.ok(colors.includes(color), mod + ': ' + w.id + ' missing color: ' + colors);
      assert.ok(proc(e, near), mod + ': ' + w.id + ' missing effect');
    }
  });
}
test('legacy ranked Nova stays non-elemental', () => {
  const { g, e } = setup('fire', false);
  g.fireWeapon(WEAPONS.nova, 0);
  assert.ok(e.hp < e.maxHp);
  assert.equal(e.burn, 0);
});



test('Cross regenerates from rank 1 in new ordinary runs; Sanctuary stacks and legacy starts are unchanged', async () => {
  const { buildCoreStartConfig, newMeta } = await import('../src/game/meta.ts');
  const { buildMainRules, balancedComboMainRules } = await import('../src/ranking/run.ts');
  const { UPGRADES } = await import('../src/game/defs.ts');
  const meta = { ...newMeta(), coreCollection: { equipped: 'cross', copies: { cross: 1 } } };
  const make = rules => {
    const g = headlessGame();
    g.applyMeta(buildCoreStartConfig(meta));
    g.reset({ runId: 'cross-hp', seed: 1361, rules });
    g.spawnT = g.bossT = 100;
    return g;
  };
  const tick = g => { for (let i = 0; i < 60; i++) g.frame(1 / 60); };
  const current = make(buildMainRules), previous = make(balancedComboMainRules);
  assert.equal(current.shapeId, 'cross');
  assert.equal(previous.shapeId, 'cross');
  current.hp = previous.hp = 100;
  tick(current); tick(previous);
  assert.ok(Math.abs(current.hp - 100.75) < 1e-8);
  assert.equal(previous.hp, 100);
  const sanctuary = UPGRADES.find(card => card.id === 'crossSanctuary');
  current.applyUpgrade(sanctuary);
  previous.applyUpgrade(sanctuary);
  current.hp = previous.hp = 100;
  tick(current); tick(previous);
  assert.ok(Math.abs(current.hp - 101.5) < 1e-8);
  assert.ok(Math.abs(previous.hp - 100.75) < 1e-8);
  current.hp = current.maxHp - .1;
  tick(current);
  assert.equal(current.hp, current.maxHp);
});

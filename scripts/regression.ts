import assert from 'node:assert/strict';
import { WINTER_BOSS, WINTER_BOSS_TIMES, WINTER_BOSS_CRYSTALS, WINTER_BOSS_VALUES, WINTER_KILLS_PER_CRYSTAL,
  WINTER_CRYSTAL_GOAL, WINTER_SECONDS, WINTER_OPENS, WINTER_CLOSES, winterOpen, winterCountdown } from '../src/game/winterEvent';
import { POLAR_FORGER, EVIL_SANTA } from '../src/game/winterBosses';
import { adjacentMount, segmentDistanceSq } from '../src/game/aim';
import { BOSS_IDS, CAMPAIGN_BOSS_IDS, MIMIC_ID, DESTROYER_ID, FRACTAL_ID, DISTORTER_ID, ENEMIES, EXPANSION_UPGRADES, SHAPES, UPGRADES, WEAPONS } from '../src/game/defs';
import { RU_ENEMIES, RU_SHAPES, RU_UPGRADES, enemyTactic, t } from '../src/i18n';
import { THEMES, loadMeta, saveMeta } from '../src/game/meta';
import { blankProgress, readProgress } from '../src/account/progress';
import { distorterMainRules, mimicMainRules, destroyerMainRules, fractalMainRules } from '../src/ranking/run';
import type { PublicState, Game as GameType } from '../src/game/engine';

const WINTER_BOSSES = [WINTER_BOSS, POLAR_FORGER, EVIL_SANTA] as const;

const storage = new Map<string, string>();
Object.defineProperty(globalThis, 'window', { configurable: true, value: { innerWidth: 960, innerHeight: 720, devicePixelRatio: 1 } });
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => storage.set(key, value),
  removeItem: (key: string) => storage.delete(key),
} });

const gradient = { addColorStop: () => {} };
const context = new Proxy({}, {
  get: (_, key) => {
    if (key === 'createRadialGradient' || key === 'createLinearGradient') return () => gradient;
    if (key === 'measureText') return () => ({ width: 30 });
    return () => {};
  },
  set: () => true,
});
const canvas = {
  width: 0, height: 0, getContext: () => context,
  getBoundingClientRect: () => ({ width: 960, height: 720 }),
} as unknown as HTMLCanvasElement;

interface TestHooks {
  updateWeapons(dt: number): void;
  updateProjs(dt: number): void;
  updateEnemies(dt: number): void;
  updateEBullets(dt: number): void;
  hurtPlayer(damage: number, x: number, y: number): void;
  updateHazards(dt: number): void;
  updatePickups(dt: number): void;
  updateWinterDrops(): void;
  updateHelpers(dt: number): void;
  spawnDirector(dt: number): void;
  gainXP(value: number): void;
  die(): void;
  spawnBoss(): void;
  bossCount: number;
  damageEnemy(enemy: NonNullable<ReturnType<GameType['spawnEnemy']>>, damage: number, crit: boolean, kx: number, ky: number): void;
  killEnemy(enemy: NonNullable<ReturnType<GameType['spawnEnemy']>>): void;
}
const hooks = (game: GameType) => game as unknown as TestHooks;
const upgrade = (game: GameType, id: string, ranks = 1) => {
  const definition = UPGRADES.find((u) => u.id === id);
  assert.ok(definition, `Unknown upgrade: ${id}`);
  for (let i = 0; i < ranks; i++) game.applyUpgrade(definition);
};

async function main() {
  const { Game, getBestCache, setBestCache } = await import('../src/game/engine');
  const { render } = await import('../src/game/render');
  const { loadScores, clearScores, loadShakeEnabled, saveShakeEnabled, loadBest,
    addResult, clearPendingResult, loadPendingResult, savePendingResult, settleResult } = await import('../src/game/storage');
  let passed = 0;
  const test = (name: string, run: () => void) => {
    run(); passed++; console.log(`PASS ${name}`);
  };
  const game = () => {
    const value = new Game(canvas, () => {});
    value.reset(); value.invuln = 100000;
    return value;
  };

  test('Camera shows 8% more without changing the arena or stacking zoom on restart', () => {
    const value = game();
    for (const ranked of [false, true]) {
      for (let i = 0; i < 2; i++) {
        value.reset(ranked ? { runId: 'zoom', seed: 777 } : undefined);
        assert.equal(value.worldW, 2220);
        assert.equal(value.worldH, 1665);
        assert.ok(Math.abs(value.W / value.viewScale - 1296) < 1e-6);
        assert.ok(Math.abs(value.H / value.viewScale - 972) < 1e-6);
        assert.ok(Math.abs((value.px - value.camX) * value.viewScale - value.W / 2) < 1e-6);
      }
    }
  });

  test('New Year opening and closing times use inclusive/exclusive UTC boundaries', () => {
    assert.equal(WINTER_OPENS, Date.parse('2026-12-16T10:00:00+03:00'));
    assert.equal(WINTER_CLOSES, Date.parse('2027-01-11T00:00:00Z'));
    assert.deepEqual(winterCountdown(WINTER_OPENS - 1), { days: 0, clock: '00:00:01' });
    assert.deepEqual(winterCountdown(WINTER_OPENS), { days: 25, clock: '17:00:00' });
    assert.deepEqual(winterCountdown(WINTER_CLOSES - 1000), { days: 0, clock: '00:00:01' });
    assert.deepEqual(winterCountdown(WINTER_CLOSES + 1), { days: 0, clock: '00:00:00' });
    assert.equal(winterOpen(WINTER_OPENS - 1), false);
    assert.equal(winterOpen(WINTER_OPENS), true);
    assert.equal(winterOpen(WINTER_CLOSES - 1), true);
    assert.equal(winterOpen(WINTER_CLOSES), false);
  });

  test('Winter objectives require all three seasonal bosses and 500 collected crystals', () => {
    const value = game();
    const previousBest = getBestCache();
    setBestCache(123);
    const outcomes: boolean[] = [];
    let checkpoints = 0;
    value.onResult = () => outcomes.push(value.winterMode && value.winterWon);
    value.onCheckpoint = () => { checkpoints++; return true; };
    const killMob = () => {
      const mob = value.spawnEnemy('ecircle', 180, 190, 1);
      assert.ok(mob);
      hooks(value).killEnemy(mob);
    };
    const dropped = () => value.winterDrops.reduce((sum, drop) => sum + drop.value, 0);
    const reachGoal = () => {
      for (let i = 0; i < WINTER_CRYSTAL_GOAL * WINTER_KILLS_PER_CRYSTAL && dropped() < WINTER_CRYSTAL_GOAL; i++) killMob();
      assert.ok(dropped() >= WINTER_CRYSTAL_GOAL);
    };
    const clearXP = () => { for (const pickup of value.pickups) pickup.active = false; };
    const collect = () => {
      clearXP(); // Isolate physical crystals from the separate XP/level-up flow.
      for (const drop of [...value.winterDrops]) {
        value.px = drop.x; value.py = drop.y;
        hooks(value).updateWinterDrops();
      }
    };
    try {
      value.reset(undefined, true, 'close-crystals');
      value.invuln = 100000;
      let bossCrystals = 0;
      for (const [index, def] of WINTER_BOSSES.entries()) {
        value.elapsed = WINTER_BOSS_TIMES[index] - 0.01;
        hooks(value).spawnDirector(0);
        assert.ok(!value.enemies.some(e => e.active && e.def.id === def.id));
        value.elapsed = WINTER_BOSS_TIMES[index];
        hooks(value).spawnDirector(0);
        const boss = value.enemies.find(e => e.active && e.def.id === def.id);
        assert.ok(boss, def.id);
        hooks(value).killEnemy(boss);
        hooks(value).spawnDirector(0);
        assert.ok(!value.enemies.some(e => e.active && e.def.id === def.id));
        assert.equal(value.winterBossesDefeated, index + 1);
        assert.equal(value.winterBossDefeated, index === WINTER_BOSSES.length - 1);
        assert.equal(value.bossesCleared, 0);
        assert.equal(value.winterDrops.length, (index + 1) * WINTER_BOSS_CRYSTALS);
        bossCrystals += WINTER_BOSS_VALUES[index] * WINTER_BOSS_CRYSTALS;
        assert.equal(dropped(), bossCrystals);
      }
      assert.equal(value.winterCrystals, 0);
      clearXP();
      value.frame(1 / 60);
      assert.equal(value.winterWon, false, 'Bosses alone are not a victory');
      assert.equal(value.phase, 'playing');
      for (let i = 1; i < WINTER_KILLS_PER_CRYSTAL; i++) killMob();
      assert.equal(dropped(), bossCrystals);
      killMob();
      assert.ok(dropped() > bossCrystals, 'Monsters also drop physical crystals');
      reachGoal();
      const offered = dropped();
      assert.equal(value.winterCrystals, 0);
      collect();
      assert.equal(value.winterCrystals, offered);
      value.frame(1 / 60);
      assert.equal(value.phase, 'dead');
      assert.equal(value.winterWon, true);
      assert.equal(value.coinsEarned, 0);
      assert.equal(value.endless, false);
      assert.equal(getBestCache(), 123);
      value.frame(0.05);
      value.checkpoint();
      assert.equal(checkpoints, 0);
      assert.deepEqual(outcomes, [true]);

      value.reset(undefined, true);
      reachGoal();
      collect();
      value.frame(1 / 60);
      assert.ok(value.winterCrystals >= WINTER_CRYSTAL_GOAL);
      assert.equal(value.winterWon, false, 'Crystals alone are not a victory');
      assert.equal(value.phase, 'playing');
      value.elapsed = WINTER_SECONDS - 0.02;
      value.pause();
      value.frame(60);
      assert.equal(value.elapsed, WINTER_SECONDS - 0.02);
      value.resume();
      value.frame(0.03);
      assert.equal(value.elapsed, WINTER_SECONDS);
      assert.equal(value.phase, 'dead');
      assert.equal(value.winterWon, false);
      assert.deepEqual(outcomes, [true, false]);

      value.reset(undefined, true);
      hooks(value).die();
      assert.deepEqual(outcomes, [true, false, false]);
      value.reset({ runId: 'ranked-regression', seed: 777 });
      assert.equal(value.winterMode, false);
      assert.equal(value.winterWon, false);
      assert.equal(value.winterCrystals, 0);
      assert.equal(value.winterDrops.length, 0);
      assert.equal(value.winterBossDefeated, false);
      for (const def of WINTER_BOSSES) {
        assert.equal(value.spawnEnemy(def.id, 180, 190, 1), undefined);
        assert.ok(!BOSS_IDS.includes(def.id));
      }
      assert.equal(value.elapsed, 0);
      assert.equal(value.phase, 'playing');
    } finally { setBestCache(previousBest); }
  });

  test('Every muzzle hits the target, including even mount counts and sidearms', () => {
    for (const radius of Object.values(SHAPES).map((s) => s.size)) {
      for (const count of [1, 2, 3, 4, 5]) for (const angle of [0, 0.74, Math.PI / 2, Math.PI, -1.2]) {
        for (const distance of [35, 90, 300, 900]) {
          const target = { x: 500 + Math.cos(angle) * distance, y: 500 + Math.sin(angle) * distance };
          const original = adjacentMount(500, 500, radius, angle, 0, 0, 1, target);
          for (let wi = 0; wi < 4; wi++) for (let i = 0; i < (wi === 0 ? count : 1); i++) {
            const mount = adjacentMount(500, 500, radius, angle, wi, i, count, target);
            const x2 = mount.x + Math.cos(mount.angle) * 2000;
            const y2 = mount.y + Math.sin(mount.angle) * 2000;
            assert.ok(segmentDistanceSq(target.x, target.y, mount.x, mount.y, x2, y2) < 0.00001);
            if (wi === 0 && i === 0) { assert.equal(mount.x, original.x); assert.equal(mount.y, original.y); }
          }
        }
      }
    }
  });

  test('Two and four lasers originate at adjacent mounts and intersect a small enemy', () => {
    for (const count of [2, 4]) {
      const g = game();
      g.shapeId = 'triangle'; g.weapons = ['laser']; g.wcd = [0]; g.recompute();
      upgrade(g, 'barrels', count - 1);
      const enemy = g.spawnEnemy('ecircle', g.px + 420, g.py, 1)!;
      enemy.hp = enemy.maxHp = 10000; enemy.r = 2;
      hooks(g).updateWeapons(0);
      const beams = g.fx.beams.filter((b) => b.active);
      assert.equal(beams.length, count);
      assert.ok(new Set(beams.map((b) => `${b.x1},${b.y1}`)).size === count);
      for (const b of beams) assert.ok(segmentDistanceSq(enemy.x, enemy.y, b.x1, b.y1, b.x2, b.y2) < 0.001);
      assert.ok(enemy.hp < enemy.maxHp);
    }
  });

  test('Secondary weapons work without Auxiliary Fire and keep independent cooldowns', () => {
    const g = game();
    g.shapeId = 'triangle'; g.weapons = ['laser']; g.wcd = [0]; g.recompute();
    upgrade(g, 'wslot'); upgrade(g, 'w_rail');
    const enemy = g.spawnEnemy('ecircle', g.px + 300, g.py, 1)!;
    enemy.hp = enemy.maxHp = 10000;
    hooks(g).updateWeapons(0);
    assert.equal(g.fx.beams.filter((b) => b.active).length, 2);
    assert.notEqual(g.wcd[0], g.wcd[1]);
    assert.notEqual(g.getWeaponMount(0).y, g.getWeaponMount(1).y);
  });

  test('Shape changes replace the primary, not an already equipped sidearm', () => {
    const g = game();
    upgrade(g, 'wslot'); upgrade(g, 'w_rail');
    upgrade(g, 'shape_triangle');
    assert.deepEqual(g.weapons, ['laser', 'rail']);
  });

  test('All native weapons retain their target with five mounts', () => {
    for (const shape of Object.values(SHAPES)) {
      const g = game();
      g.shapeId = shape.id; g.weapons = [shape.weapon]; g.wcd = [0]; g.recompute();
      upgrade(g, 'barrels', 4);
      const enemy = g.spawnEnemy('ecircle', g.px + 160, g.py, 1)!;
      enemy.hp = enemy.maxHp = 10000; enemy.speed = 0;
      hooks(g).updateWeapons(0);
      for (let i = 0; i < 90; i++) hooks(g).updateProjs(1 / 60);
      assert.ok(enemy.hp < enemy.maxHp, `${shape.name} failed to hit`);
      assert.ok(g.projs.filter((p) => p.active).length <= g.projs.length);
    }
  });

  test('Swept collision detects fast projectiles between frames', () => {
    const g = game();
    const enemy = g.spawnEnemy('ecircle', g.px + 30, g.py, 1)!;
    enemy.hp = enemy.maxHp = 1000;
    const p = g.projs[0];
    Object.assign(p, { active: true, x: g.px, y: g.py, vx: 1200, vy: 0, r: 2, dmg: 10, life: 1, homing: 0 });
    hooks(g).updateProjs(0.05);
    assert.ok(enemy.hp < 1000);
  });

  test('Each shape has two exclusive, rank-capped, functional mastery upgrades', () => {
    for (const shape of Object.keys(SHAPES)) {
      const g = game(); g.shapeId = shape; g.recompute();
      const choices = g.availableChoices().filter((c) => c.def.forShape);
      assert.equal(choices.length, 2);
      assert.ok(choices.every((c) => c.def.forShape === shape));
      const before = JSON.stringify(g.stats);
      for (const choice of choices) upgrade(g, choice.def.id, 8);
      assert.notEqual(JSON.stringify(g.stats), before);
      assert.ok(choices.every((c) => g.owned[c.def.id] === 3));
      assert.equal(g.availableChoices().filter((c) => c.def.forShape).length, 0);
    }
  });

  test('Queued levels and rerolls offer a core on each fifth level until all cores are taken', () => {
    const g = game();
    const levels: number[] = [];
    g.onState = (state) => { if (state.phase === 'levelup') levels.push(state.level); };
    g.rerolls = 2;
    hooks(g).gainXP(800);
    assert.ok(g.level >= 10);
    for (let level = 2; level <= 10; level++) {
      assert.equal(levels.at(-1), level);
      if (level % 5 === 0) {
        assert.ok(g.choices.some((c) => c.def.shape));
        g.reroll();
        assert.ok(g.choices.some((c) => c.def.shape));
      }
      assert.equal(new Set(g.choices.map((c) => c.key)).size, 3);
      g.pick(g.choices[0].key);
    }
    for (const core of UPGRADES.filter((u) => u.kind === 'shape')) g.applyUpgrade(core);
    g.level = 15; g.pendingLevels = 0;
    g.rollChoices();
    assert.equal(g.choices.length, 3);
    assert.ok(g.choices.every((c) => !c.def.shape));
  });

  test('New cores drop without prerequisites and their masteries turn off on a shape change', () => {
    const g = game();
    const choices = g.availableChoices();
    for (const shape of ['diamond', 'star', 'cross']) {
      const card = choices.find((c) => c.def.shape === shape)!;
      assert.ok(card);
      g.phase = 'levelup'; g.choices = [card];
      g.pick(card.key);
      assert.equal(g.weapons[0], SHAPES[shape].weapon);
      assert.ok(!g.availableChoices().some((c) => c.def.shape === shape));
      const enemy = g.spawnEnemy('esquare', g.px + 160, g.py, 100)!;
      for (const c of g.availableChoices().filter((c) => c.def.forShape)) g.applyUpgrade(c.def);
      g.stats!.crit = 0;
      hooks(g).updateWeapons(0);
      if (shape === 'diamond') {
        assert.ok(Math.abs(enemy.maxHp - enemy.hp - WEAPONS.rail.dmg * SHAPES.diamond.dmg * 1.2) < 0.001);
        assert.ok(g.stats!.speed > SHAPES.diamond.speed);
      } else if (shape === 'star') {
        const missiles = g.projs.filter((p) => p.active && p.kind === 'missile');
        assert.equal(missiles.length, 3);
        assert.ok(missiles.every((p) => p.aoe > WEAPONS.missile.aoe!));
        assert.equal(g.stats!.diamondLens, 0);
      } else {
        assert.equal(g.stats!.starSwarm, 0);
        assert.equal(g.orbitals.filter((o) => o.active).length, 2);
        assert.equal(g.maxHp, SHAPES.cross.hp + 15);
        assert.ok(enemy.hp < enemy.maxHp);
        assert.ok(g.wcd[0] < WEAPONS.nova.cd / SHAPES.cross.rate);
      }
      render(g, 1);
      enemy.active = false;
    }
    upgrade(g, 'shape_square');
    assert.equal(g.orbitals.filter((o) => o.active).length, 0);
    assert.equal(g.stats!.regen, 0);
  });

  test('Solar Flare speeds up missiles without affecting secondary orbs', () => {
    const g = game();
    for (const id of ['shape_star', 'starFlare', 'wslot', 'w_orb']) upgrade(g, id);
    g.spawnEnemy('esquare', g.px + 300, g.py, 1);
    hooks(g).updateWeapons(0);
    for (const kind of ['missile', 'orb'] as const) {
      const p = g.projs.find((shot) => shot.active && shot.kind === kind)!;
      const speed = WEAPONS[kind].speed * (kind === 'missile' ? 1.2 : 1);
      assert.ok(Math.abs(Math.hypot(p.vx, p.vy) - speed) < 0.001);
    }
  });

  test('First Strike, Close Quarters, Battle Rhythm and Pit Stop respond to combat state', () => {
    const g = game();
    for (const id of ['openingHit', 'closeQuarters', 'battleRhythm', 'waveRepair']) upgrade(g, id);
    const target = g.spawnEnemy('esquare', g.px + 300, g.py, 10)!;
    hooks(g).damageEnemy(target, 10, false, 0, 0);
    assert.equal(target.hp, target.maxHp - 12.5);
    target.x = g.px + 100;
    hooks(g).damageEnemy(target, 10, false, 0, 0);
    assert.ok(Math.abs(target.maxHp - target.hp - 24.3) < 0.001);
    hooks(g).updateWeapons(0);
    const normal = g.wcd[0];
    g.wcd[0] = 0; g.combo = 10;
    hooks(g).updateWeapons(0);
    assert.ok(Math.abs(g.wcd[0] * 1.12 - normal) < 0.001);
    g.hp = 50; g.elapsed = 29.99;
    g.frame(0.02); g.frame(0.02);
    assert.equal(g.hp, 50 + g.maxHp * 0.06);
  });

  test('Shield discharge and dash wake require their matching defenses', () => {
    const g = game();
    const eligible = () => g.availableChoices().filter((c) => ['shieldPulse', 'dashWake'].includes(c.def.id));
    assert.equal(eligible().length, 0);
    upgrade(g, 'shieldmax'); upgrade(g, 'dash');
    assert.equal(eligible().length, 2);
    for (const card of eligible()) g.applyUpgrade(card.def);
    const target = g.spawnEnemy('esquare', g.px + 80, g.py, 5)!;
    g.invuln = 0; g.shield = 1;
    hooks(g).hurtPlayer(20, target.x, target.y);
    assert.equal(g.hp, g.maxHp);
    assert.equal(target.hp, target.maxHp - 35);
    g.dashT = 0.12;
    for (const [i, offset] of [70, 105, 150].entries()) {
      Object.assign(g.ebullets[i], { active: true, x: g.px + offset, y: g.py, life: 3 });
    }
    hooks(g).updateEBullets(0);
    assert.deepEqual(g.ebullets.slice(0, 3).map((b) => b.active), [false, true, true]);
    upgrade(g, 'dashWake');
    hooks(g).updateEBullets(0);
    assert.deepEqual(g.ebullets.slice(0, 3).map((b) => b.active), [false, false, true]);
  });

  test('Screen shake can be stopped instantly and stays off across resets and boss events', () => {
    const g = game();
    assert.equal(loadShakeEnabled(), true);
    g.fx.addShake(30); g.fx.update(0.01);
    assert.ok(g.fx.shake > 0);
    saveShakeEnabled(false);
    g.fx.setShakeEnabled(loadShakeEnabled());
    assert.deepEqual([g.fx.shake, g.fx.shakeX, g.fx.shakeY], [0, 0, 0]);
    g.reset();
    const boss = g.spawnEnemy('b_eclipse', g.px + 260, g.py, 1)!;
    hooks(g).killEnemy(boss);
    g.fx.update(1 / 60);
    assert.deepEqual([g.fx.shake, g.fx.shakeX, g.fx.shakeY], [0, 0, 0]);
    assert.ok(g.fx.rings.some((ring) => ring.active));
    saveShakeEnabled(true);
    g.fx.setShakeEnabled(loadShakeEnabled());
    g.fx.addShake(4);
    assert.equal(g.fx.shake, 4);
  });

  test('Defensive upgrades, healing and boss damage change actual outcomes', () => {
    const g = game();
    upgrade(g, 'fieldMedicine', 3);
    g.hp = 10;
    Object.assign(g.pickups[0], { active: true, heal: true, life: 10, x: g.px, y: g.py, vx: 0, vy: 0 });
    hooks(g).updatePickups(0);
    assert.ok(Math.abs(g.hp - (10 + g.maxHp * 0.12 * 1.6)) < 0.001);
    upgrade(g, 'bossHunter', 3);
    const boss = g.spawnEnemy('b_maw', g.px + 300, g.py, 1)!;
    const before = boss.hp;
    hooks(g).damageEnemy(boss, 10, false, 0, 0);
    assert.ok(Math.abs(before - boss.hp - 16) < 0.001);
    upgrade(g, 'bastion', 3); upgrade(g, 'secondSkin', 3);
    assert.ok(Math.abs(g.stats!.damageReduction - 0.24) < 0.001);
    assert.ok(Math.abs(g.stats!.invulnBonus - 0.30) < 0.001);
  });

  test('Rerolls stay consumable and pausing stops the simulation', () => {
    const g = game();
    g.applyMeta({ mods: {}, rerollTokens: 5, coinMul: 1, color: '#38f5e0', theme: THEMES[0] });
    g.reset();
    let spent = 0; g.onSpendReroll = () => { spent++; };
    g.reroll(); assert.equal(g.rerolls, 5);
    g.phase = 'levelup'; g.rollChoices();
    for (let i = 0; i < 3; i++) g.reroll();
    g.rollChoices(); assert.equal(g.rerolls, 2); assert.equal(spent, 3);
    g.reset(); assert.equal(g.rerolls, 2);
    g.pause(); const elapsed = g.elapsed; g.frame(0.5);
    assert.equal(g.elapsed, elapsed);
    g.resume(); assert.equal(g.phase, 'playing');
  });

  test('Secondary chains and explosions terminate and never award duplicate kills', () => {
    const g = game();
    for (const id of ['chainhit', 'shock', 'explode', 'deathbomb', 'fire', 'poison']) upgrade(g, id, 3);
    for (let i = 0; i < 24; i++) g.spawnEnemy('ecircle', g.px + 100 + i % 6 * 12, g.py + Math.floor(i / 6) * 12, 1);
    const target = g.enemies.find((e) => e.active)!;
    hooks(g).damageEnemy(target, 50, false, 0, 0);
    assert.ok(g.kills > 0 && g.kills <= 24);
    const kills = g.kills;
    hooks(g).killEnemy(target);
    assert.equal(g.kills, kills);
    assert.ok(Number.isFinite(g.score));
  });

  test('New enemies and all boss phases simulate and render in every arena', () => {
    for (const definition of Object.values(ENEMIES)) {
      const g = game();
      if (definition.id === DISTORTER_ID) g.reset({ runId: 'regression-distorter', seed: 53, rules: distorterMainRules });
      if (definition.id === MIMIC_ID) g.reset({ runId: 'regression-mimic', seed: 53, rules: mimicMainRules });
      if (definition.id === FRACTAL_ID) g.reset({ runId: 'regression-fractal', seed: 53, rules: fractalMainRules });
      if (definition.id === DESTROYER_ID) g.reset({ runId: 'regression-destroyer', seed: 53, rules: destroyerMainRules });
      g.weapons = []; g.wcd = []; g.recompute();
      const e = g.spawnEnemy(definition.id, g.px + 270, g.py, 1)!;
      e.atkT = 0;
      if (definition.boss) e.hp = e.maxHp * 0.45;
      for (let i = 0; i < 360; i++) {
        hooks(g).updateEnemies(1 / 60);
        hooks(g).updateHazards(1 / 60);
        g.fx.update(1 / 60);
      }
      assert.ok(Number.isFinite(e.x) && Number.isFinite(e.y));
      if (definition.boss) assert.equal(e.enraged, true);
      for (const theme of THEMES) { g.theme = theme; render(g, 6); }
    }
  });

  test('Eclipse and Weaver warn before hitting, respect safe gaps and change pattern in phase two', () => {
    for (const id of ['b_eclipse', 'b_weaver']) {
      for (const enraged of [false, true]) for (const dodge of [false, true]) {
        const g = game();
        g.invuln = 0;
        const boss = g.spawnEnemy(id, g.px + 390, g.py, 1)!;
        boss.atkT = 0;
        if (enraged) {
          boss.hp *= 0.4;
          hooks(g).updateEnemies(0);
          boss.atkT = 0;
        }
        hooks(g).updateEnemies(0);
        const pattern = boss.pattern;
        assert.ok(pattern);
        render(g, 1);
        if (pattern.kind === 'web') {
          assert.equal(pattern.strands.length, enraged ? 6 : 3);
          if (dodge) { g.px += 70; g.py += 70; }
        } else if (pattern.kind === 'eclipse' && dodge) {
          g.px = pattern.x; g.py = pattern.y;
        }
        while (boss.windup > 0.02) hooks(g).updateEnemies(1 / 60);
        assert.equal(g.hp, g.maxHp);
        hooks(g).updateEnemies(0.03);
        assert.equal(boss.pattern, undefined);
        assert.equal(g.hp, dodge ? g.maxHp : g.maxHp - boss.dmg);
        if (pattern.kind === 'eclipse' && dodge) {
          assert.equal(g.hazards.some((h) => h.active), enraged);
          hooks(g).updateHazards(1.2);
          assert.equal(g.hp < g.maxHp, enraged);
        }
      }
    }
  });

  test('Boss rotation visits every boss without repetition', () => {
    const g = game();
    const seen = new Set<string>();
    for (let i = 0; i < BOSS_IDS.length; i++) {
      for (const e of g.enemies) e.active = false;
      hooks(g).bossCount = i;
      hooks(g).spawnBoss();
      const boss = g.enemies.find((e) => e.active && e.def.boss)!;
      assert.ok(boss); seen.add(boss.def.id);
    }
    assert.equal(seen.size, BOSS_IDS.length);
  });

  const clearCampaign = (g: GameType) => {
    const ids = [BOSS_IDS[0], ...BOSS_IDS];
    let expectedScore = 0;
    for (const [combo, id] of ids.entries()) {
      expectedScore += ENEMIES[id].score * (1 + combo * 0.06);
      hooks(g).killEnemy(g.spawnEnemy(id, g.px + 250, g.py, 1)!);
      assert.equal(g.phase, 'playing');
    }
    g.frame(0);
    assert.equal(g.phase, 'clear');
    assert.equal(g.victory, true);
    assert.equal(g.bonusScore, 5000);
    assert.equal(g.bonusCoins, 100);
    assert.ok(Math.abs(g.score - expectedScore - 5000) < 0.001);
    assert.equal(g.coinsEarned, 0);
  };

  test('Campaign clear freezes play and cashing out saves one full result', () => {
    clearScores();
    const g = game();
    const states: PublicState[] = [];
    g.onState = (state) => states.push(state);
    clearCampaign(g);
    const time = g.elapsed;
    g.frame(1 / 60);
    assert.equal(g.elapsed, time);
    assert.equal(loadScores().length, 0);
    g.leaveRun();
    g.leaveRun();
    assert.equal(g.phase, 'menu');
    const results = states.filter((state) => state.phase === 'dead');
    assert.equal(results.length, 1);
    assert.equal(results[0].coinsEarned, Math.floor((g.score - 5000) / 100 + g.kills * 0.5) + 100);
    assert.deepEqual(loadScores().map((row) => row.score), [Math.floor(g.score)]);
  });

  test('Endless keeps the build, spawns bosses again and saves once on exit or death', () => {
    for (const ending of ['paused', 'levelup', 'death'] as const) {
      clearScores();
      const g = game();
      upgrade(g, 'salvage');
      upgrade(g, 'dmg');
      hooks(g).bossCount = BOSS_IDS.length;
      clearCampaign(g);
      const oldScore = g.score;
      g.continueEndless();
      g.continueEndless();
      assert.equal(g.phase, 'playing');
      assert.equal(g.endless, true);
      assert.equal(g.owned.dmg, 1);
      assert.equal(loadScores().length, 0);
      assert.equal(loadPendingResult()?.score, Math.floor(oldScore));
      g.elapsed += 61;
      hooks(g).spawnDirector(1 / 60);
      const boss = g.enemies.find((e) => e.active && e.def.boss)!;
      assert.ok(boss.maxHp > ENEMIES[boss.def.id].hp * 1.5);
      hooks(g).killEnemy(boss);
      g.frame(0);
      assert.equal(g.phase, 'playing');
      assert.equal(g.bonusScore, 5000);
      assert.ok(g.score > oldScore);
      if (ending === 'paused') g.pause();
      if (ending === 'levelup') hooks(g).gainXP(10);
      if (ending === 'death') hooks(g).die();
      else assert.equal(g.phase, ending);
      g.leaveRun();
      assert.equal(g.phase, 'menu');
      assert.equal(loadPendingResult(), null);
      assert.deepEqual(loadScores().map((row) => row.score), [Math.floor(g.score)]);
      assert.equal(g.coinsEarned, Math.floor(((g.score - 5000) / 100 + g.kills * 0.5) * 1.12) + 100);
      g.reset();
      assert.equal(g.endless, false);
      assert.equal(g.bonusScore, 0);
    }
  });

  test('Crossing 13 million in Endless survives a reload with one score and one payout', () => {
    storage.clear();
    saveMeta({ ...loadMeta(), coins: 375, rerollStock: 2 });
    const g = game();
    upgrade(g, 'salvage');
    g.coinMul = 1.3;
    clearCampaign(g);
    g.continueEndless();
    g.score = 12_999_999;
    g.checkpoint();
    assert.equal(loadPendingResult()?.score, 12_999_999);
    hooks(g).killEnemy(g.spawnEnemy('ecircle', g.px + 80, g.py, 1)!);
    g.frame(1 / 60);
    render(g, g.elapsed);
    assert.ok(g.score > 13_000_000);
    const pending = loadPendingResult()!;
    assert.equal(pending.score, Math.floor(g.score));
    assert.equal(pending.coins, Math.floor(((g.score - 5000) / 100 + g.kills * 0.5) * 1.3 * 1.12) + 100);
    assert.equal(loadScores().length, 0);
    assert.equal(loadMeta().coins, 375);
    assert.equal(settleResult(pending).credit, pending.coins);
    assert.equal(loadPendingResult(), null);
    assert.equal(settleResult(pending).credit, 0);
    assert.equal(loadBest(), pending.score);
    assert.equal(loadMeta().coins, 375 + pending.coins);
    assert.equal(loadMeta().rerollStock, 2);
    assert.deepEqual(loadScores().map(r => r.score), [pending.score]);
  });

  test('Endless credits only the signed-in player while preserving guest and other player saves', () => {
    storage.clear();
    const guest = game();
    clearCampaign(guest);
    const guestRun = loadPendingResult()!;
    const g = game();
    g.onCheckpoint = result => savePendingResult(result, 'alice');
    clearCampaign(g);
    g.continueEndless();
    g.score = 13_123_456;
    g.checkpoint();
    const result = loadPendingResult('alice')!;
    assert.equal(result.score, 13_123_456);
    assert.equal(loadPendingResult('bob'), null);
    assert.deepEqual(loadPendingResult(), guestRun);
    const p = blankProgress();
    p.meta.coins = 550;
    const saved = addResult(result, p.meta, p.scores, p.best);
    const account = readProgress({ ...p, ...saved })!;
    assert.equal(account.meta.coins, 550 + result.coins);
    assert.equal(account.best, result.score);
    assert.equal(addResult(result, account.meta, account.scores, account.best).credit, 0);
    clearPendingResult(result.runId, 'alice');
    assert.equal(loadPendingResult('alice'), null);
    assert.deepEqual(loadPendingResult(), guestRun);
    assert.equal(loadMeta().coins, 0);
    assert.deepEqual(loadScores(), []);
  });

  test('Checkpoints update on the timer, pause and level-up, never before victory', () => {
    storage.clear();
    const g = game();
    g.pause(); g.checkpoint();
    assert.equal(loadPendingResult(), null);
    g.resume();
    clearCampaign(g);
    g.continueEndless();
    for (const pickup of g.pickups) pickup.active = false;
    g.score += 300;
    for (let i = 0; i < 62; i++) g.frame(0.05);
    assert.equal(loadPendingResult()?.score, Math.floor(g.score));
    g.score += 10;
    g.pause();
    assert.equal(loadPendingResult()?.score, Math.floor(g.score));
    g.resume();
    for (const p of g.pickups.slice(0, 3)) {
      Object.assign(p, { active: true, x: g.px, y: g.py, life: 3, v: 50, heal: false });
    }
    g.frame(1 / 60);
    assert.ok(g.pendingLevels > 0);
    assert.equal(g.phase, 'levelup');
    assert.equal(loadPendingResult()?.level, g.level);
    assert.equal(loadPendingResult()?.score, Math.floor(g.score));
    g.leaveRun();
    assert.equal(loadPendingResult(), null);
    assert.equal(loadMeta().coins, g.coinsEarned);
  });

  test('A failed write leaves a retriable checkpoint and invalid data cannot replace it', () => {
    storage.clear();
    const g = game();
    clearCampaign(g);
    const pending = loadPendingResult()!;
    assert.equal(savePendingResult({ ...pending, score: NaN }), false);
    const write = localStorage.setItem;
    const status: boolean[] = [];
    g.onSaveStatus = ok => status.push(ok);
    try {
      localStorage.setItem = () => { throw new Error('Storage unavailable'); };
      g.checkpoint();
      assert.deepEqual(status, [false]);
      assert.equal(settleResult(pending).saved, false);
    } finally { localStorage.setItem = write; }
    assert.deepEqual(loadPendingResult(), pending);
    const remove = localStorage.removeItem;
    try {
      localStorage.removeItem = () => { throw new Error('Interrupted after credit'); };
      settleResult(pending);
    } finally { localStorage.removeItem = remove; }
    assert.equal(loadMeta().coins, pending.coins);
    assert.equal(settleResult(loadPendingResult()!).credit, 0);
    assert.equal(loadScores().length, 1);
    assert.equal(loadPendingResult(), null);
    assert.equal(loadMeta().coins, pending.coins);
    storage.set('polygon-siege-pending-result-v1', '{');
    assert.equal(loadPendingResult(), null);
    storage.set('polygon-siege-pending-result-v1', JSON.stringify({ ...pending, coins: -1 }));
    assert.equal(loadPendingResult(), null);
    storage.clear();
  });

  test('Recovery preserves earlier records and purchases even with a damaged score row', () => {
    storage.clear();
    const legacy = { name: 'YOU', score: 20_000_000, time: 1600, level: 210, kills: 12000, shape: 'star', date: 1 };
    storage.set('polygon-siege-scores-v1', JSON.stringify([legacy, null]));
    saveMeta({ ...loadMeta(), coins: 25, upgrades: { s_hp: 2 } });
    const g = game();
    clearCampaign(g);
    const result = loadPendingResult()!;
    settleResult(result);
    assert.equal(loadBest(), legacy.score);
    assert.deepEqual(loadScores().map(r => r.score), [legacy.score, result.score]);
    assert.equal(loadMeta().coins, 25 + result.coins);
    assert.deepEqual(loadMeta().upgrades, { s_hp: 2 });
    storage.clear();
  });

  test('Dash pulse deals damage, collector pulls XP and mortar hits nearby enemies', () => {
    const g = game();
    upgrade(g, 'dash');
    upgrade(g, 'dashNova');
    const foe = g.spawnEnemy('esquare', g.px + 65, g.py, 4)!;
    const beforeDash = foe.hp;
    g.tryDash();
    g.frame(1 / 60);
    assert.ok(foe.hp < beforeDash);

    upgrade(g, 'tractorDrone');
    upgrade(g, 'mortarDrone');
    const shard = g.pickups[0];
    Object.assign(shard, { active: true, x: g.px + g.stats!.pickup + 80, y: g.py, vx: 0, vy: 0, heal: false, v: 5, life: 15 });
    hooks(g).updateHelpers(0);
    const splashTarget = g.spawnEnemy('esquare', g.px + 90, g.py, 4)!;
    const beforeMortar = splashTarget.hp;
    for (const helper of g.helpers) helper.cd = 0;
    hooks(g).updateHelpers(0);
    assert.ok(shard.vx < 0);
    assert.ok(splashTarget.hp < beforeMortar);
  });

  test('Every upgrade, enemy and boss has Russian text and tactics', () => {
    for (const u of UPGRADES) assert.ok(RU_UPGRADES[u.id]?.name && RU_UPGRADES[u.id]?.desc, u.id);
    for (const e of Object.values(ENEMIES)) {
      assert.ok(RU_ENEMIES[e.id], e.id);
      assert.ok(enemyTactic('en', e.id) && enemyTactic('ru', e.id), e.id);
    }
    for (const shape of Object.keys(SHAPES)) assert.ok(RU_SHAPES[shape]?.name && RU_SHAPES[shape]?.desc, shape);
    for (const boss of CAMPAIGN_BOSS_IDS) {
      const key = 'atk_' + ENEMIES[boss].atk;
      assert.notEqual(t('en', key), key);
      assert.notEqual(t('ru', key), t('en', key));
    }
    assert.equal(BOSS_IDS.length, 8);
    assert.equal(CAMPAIGN_BOSS_IDS.length, 12);
    assert.equal(EXPANSION_UPGRADES.length, 42);
    assert.equal(new Set(UPGRADES.map((item) => item.id)).size, UPGRADES.length);
    assert.equal(Object.keys(WEAPONS).length, 11);
    assert.equal(t('en', 'bnr_bossIn', { name: 'IRON MAW' }), 'IRON MAW INBOUND');
    assert.equal(t('ru', 'bossPhase', { n: 2 }), '\u0424\u0410\u0417\u0410 2');
  });

  console.log(`${passed} regression groups passed.`);
}

await main().catch((error) => { console.error(error); process.exitCode = 1; });

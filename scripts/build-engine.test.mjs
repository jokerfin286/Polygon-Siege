import test from 'node:test';
import assert from 'node:assert/strict';
import { headlessGame } from '../server/replay.mjs';
import { BOSS_IDS, UPGRADES, SHAPE_ORDER } from '../src/game/defs.ts';
import { WINTER_BOSS } from '../src/game/winterEvent.ts';
import { CORE_CASE_TABLE, applyCoreCase, readCoreCollection } from '../src/game/cores.ts';
import { buildCoreStartConfig, buildStartConfig, newMeta } from '../src/game/meta.ts';
import { buildMainRules, progressiveComboMainRules, fixedCoreMainRules, swapBuildMainRules, legacyBuildMainRules, portableMainRules, RunLog, command, radix } from '../src/ranking/run.ts';

const ticket = { runId: 'local-build-mechanics', seed: 1361, rules: swapBuildMainRules };
const defs = new Map(UPGRADES.map(d => [d.id, d]));
const cards = ['dmg', 'rate', 'hp', 'spd', 'pspd', 'crit'];
function setup(run = ticket, winter = false, guestBuild = false, tweaks = {}) {
  const g = headlessGame();
  let state;
  g.onState = v => { state = v; };
  const config = buildStartConfig(newMeta());
  g.applyMeta({ ...config, mods: tweaks });
  g.reset(run, winter, undefined, guestBuild);
  return [g, () => { g.push(); return state; }];
}
function add(g, ...ids) { for (const id of ids) g.applyUpgrade(defs.get(id)); }
function killAt(g, id, x, y) {
  const e = g.spawnEnemy(id, x, y, 1);
  assert.ok(e);
  g.killEnemy(e); // Local engine fixture: exercise the exact death handler, never a remote run.
  return { x: e.x, y: e.y };
}

test('Six distinct cards, ranks remain selectable, shape and weapon stay outside the limit', () => {
  const [g, state] = setup();
  add(g, ...cards, 'dmg');
  assert.equal(g.owned.dmg, 2);
  assert.deepEqual(state().build.slots.map(s => [s.id, s.rank]), cards.map((id, i) => [id, i === 0 ? 2 : 1]));
  const available = g.availableChoices();
  assert.ok(available.some(c => c.def.id === 'dmg' && c.level === 3));
  assert.ok(available.some(c => c.def.kind === 'shape'));
  assert.ok(available.some(c => c.def.id === 'wslot'));
  assert.ok(available.every(c => c.level > 1 || ['shape', 'weapon'].includes(c.def.kind) || c.def.id === 'wslot'));
  assert.ok(!available.some(c => c.def.kind === 'weapon'));
  add(g, 'wslot');
  assert.ok(g.availableChoices().some(c => c.def.kind === 'weapon'));
  add(g, 'armor', 'w_laser', 'shape_square');
  assert.equal(g.owned.armor, undefined);
  assert.equal(g.shapeId, 'square');
  assert.ok(g.weapons.includes('laser'));
  assert.equal(state().build.slots.length, 6);
});

test('Actual boss death places a physical token; collision collects it; only one is retained into Endless', () => {
  const [g, state] = setup();
  const log = new RunLog(ticket);
  add(g, 'dmg');
  killAt(g, 'ecircle', g.px + 80, g.py);
  assert.equal(g.buildTokenDrop, null);
  const position = killAt(g, BOSS_IDS[0], g.px + 110, g.py);
  assert.deepEqual(g.buildTokenDrop, position);
  killAt(g, BOSS_IDS[1], g.px + 200, g.py);
  assert.deepEqual(g.buildTokenDrop, position);
  assert.equal(state().build.token, false);
  assert.equal(g.replaceBuildCard('dmg', 0), false);
  for (const p of g.pickups) p.active = false;
  g.spawnT = g.bossT = 100;
  g.keys.add('d');
  for (let i = 0; i < 80 && g.buildTokenDrop; i++) log.frame(g, 1 / 60);
  g.keys.clear();
  assert.equal(g.buildTokenDrop, null);
  assert.equal(state().build.token, true);
  assert.equal(state().build.canReplace, true);
  g.endless = true;
  killAt(g, BOSS_IDS[0], g.px + 90, g.py);
  assert.equal(g.buildTokenDrop, null, 'holding the first token prevents a second drop');
  assert.equal(g.replaceBuildCard('dmg', 0), true);
  assert.notEqual(g.buildCardId(0), 'dmg');
  const next = killAt(g, BOSS_IDS[0], g.px + 110, g.py);
  assert.deepEqual(g.buildTokenDrop, next, 'an actual repeated Endless boss kill may award another token');
});

test('Replacement is deterministic, uses one token, preserves slot order and permanent Armory stats', () => {
  const make = () => {
    const [g, state] = setup(ticket, false, false, { dmg: .24 });
    add(g, ...cards, 'dmg', 'dmg');
    killAt(g, BOSS_IDS[0], g.px, g.py);
    g.updateBuildTokenDrop();
    assert.ok(Math.abs(g.stats.dmg - 1.72) < 1e-10);
    assert.equal(g.replaceBuildCard('not-in-slots'), false);
    g.phase = 'levelup';
    assert.equal(g.replaceBuildCard('dmg', 0), false);
    g.phase = 'playing';
    assert.equal(state().build.token, true);
    const offers = g.buildReplacementChoices('dmg');
    assert.equal(offers.length, 3);
    assert.deepEqual(g.buildReplacementChoices('dmg'), offers);
    assert.equal(new Set(offers.map(c => c.def.id)).size, 3);
    assert.ok(offers.every(c => c.level === 1 && !cards.includes(c.def.id)));
    assert.equal(g.owned.dmg, 3);
    for (const invalid of [-1, 3, 0.5, undefined]) assert.equal(g.replaceBuildCard('dmg', invalid), false);
    assert.equal(state().build.token, true);
    const log = new RunLog(ticket);
    assert.equal(log.replaceBuild(g, 'dmg', 1), true);
    assert.equal(log.actions[0] % radix, command.chooseReplacement + 1);
    const next = g.buildCardId(0);
    assert.equal(next, offers[1].def.id);
    assert.notEqual(next, 'dmg');
    assert.ok(!cards.includes(next));
    assert.deepEqual(state().build.slots.map(s => s.id), [next, ...cards.slice(1)]);
    assert.equal(g.owned[next], 1);
    assert.equal(g.owned.dmg, undefined);
    assert.equal(g.mods.dmg, .24);
    assert.equal(g.stats.dmg, 1.24);
    assert.equal(g.replaceBuildCard(next), false);
    return next;
  };
  assert.equal(make(), make());
});

test('Removing a temporary build card cleans up its own summons without removing another card’s objects', () => {
  const [g] = setup();
  add(g, 'mine', 'bombdrop', 'drone');
  g.updateHelpers(1 / 60);
  g.dropMine(g.px, g.py);
  g.dropMine(g.px, g.py, .5, 'bombdrop');
  killAt(g, BOSS_IDS[0], g.px, g.py);
  g.updateBuildTokenDrop();
  assert.ok(g.replaceBuildCard('mine', 0));
  assert.equal(g.mines.filter(m => m.active && m.source === 'mine').length, 0);
  assert.equal(g.mines.filter(m => m.active && m.source === 'bombdrop').length, 1);
  assert.ok(g.helpers.some(h => h.active && h.kind === 1));
  assert.equal(g.mods.mine, undefined);
  killAt(g, BOSS_IDS[0], g.px, g.py);
  g.updateBuildTokenDrop();
  assert.ok(g.replaceBuildCard('drone', 0));
  assert.ok(!g.helpers.some(h => h.active && h.kind === 1));
  assert.equal(g.mods.drone, undefined);
});

test('Replacement neither offers a card that depends on the outgoing Dash nor leaves Dash active', () => {
  const [g, state] = setup();
  assert.equal(!!state().owned.dash, false);
  add(g, 'dash');
  assert.equal(!!state().owned.dash, true);
  g.dashT = 0.1;
  g.dashCd = 0.8;
  assert.ok(g.availableChoices().some(c => c.def.id === 'dashWake'));
  const eligible = g.availableChoices('dash');
  assert.ok(eligible.length);
  assert.ok(eligible.every(c => c.def.req !== 'dash'));
  killAt(g, BOSS_IDS[0], g.px, g.py);
  g.updateBuildTokenDrop();
  assert.ok(g.replaceBuildCard('dash', 0));
  assert.equal(g.hasDash, false);
  assert.equal(!!state().owned.dash, false);
  assert.equal(g.dashT, 0);
  assert.equal(g.dashCd, 0);
});

test('Maxed full build and a depleted choice pool do not trap the game on an empty level', () => {
  const [g] = setup();
  add(g, ...cards);
  g.pool = g.pool.filter(c => c.def.id === 'dmg' && c.level === 2);
  g.pendingLevels = 2;
  g.phase = 'levelup';
  g.rollChoices();
  g.pick('dmg:2');
  assert.equal(g.phase, 'playing');
  assert.equal(g.pendingLevels, 0);
  assert.equal(g.choices.length, 0);
  assert.equal(g.score, 0);
});

test('Old ranked, winter and unselected guest runs have no build state; explicit ordinary guest works', () => {
  for (const [runTicket, winter, guestFlag] of [[{ ...ticket, rules: portableMainRules }, false, false], [ticket, true, true], [null, false, false]]) {
    const [g, state] = setup(runTicket, winter, guestFlag);
    add(g, ...cards, 'armor');
    assert.equal(g.owned.armor, 1);
    assert.equal(state().build, null);
    killAt(g, winter ? WINTER_BOSS.id : BOSS_IDS[0], g.px, g.py);
    assert.equal(g.buildTokenDrop, null);
  }
  const [guest, state] = setup(null, false, true);
  add(guest, ...cards, 'armor');
  assert.equal(guest.owned.armor, undefined);
  assert.equal(state().build.limit, 6);
});

test('An empty level earns no synthetic score with build rules; classic still gets its historical bonus', () => {
  for (const [rules, extra] of [[buildMainRules, 0], [portableMainRules, 250]]) {
    const [g] = setup({ ...ticket, rules });
    g.pool = [];
    g.levelUp();
    assert.equal(g.phase, 'playing');
    assert.equal(g.score, extra);
  }
});

test('Mine Layer rank four lays more mines on the same route only under build rules', () => {
  const follow = (rules, rank) => {
    const run = { ...ticket, rules };
    const [g] = setup(run);
    const log = new RunLog(run);
    g.spawnT = g.bossT = 100;
    add(g, ...Array(rank).fill('mine'));
    const times = [];
    const drop = g.dropMine.bind(g);
    g.dropMine = (...args) => { times.push(g.elapsed); drop(...args); };
    g.keys.add('d');
    for (let i = 0; i < 180; i++) log.frame(g, 1 / 60);
    return times;
  };
  const old1 = follow(portableMainRules, 1), old4 = follow(portableMainRules, 4);
  const next1 = follow(buildMainRules, 1), next4 = follow(buildMainRules, 4);
  assert.deepEqual(old1, old4);
  assert.deepEqual(old1, next1, 'rank one stays the same');
  assert.ok(next4.length > next1.length);
  assert.ok(closeEnough(next1[1] - next1[0], .7));
  assert.ok(closeEnough(next4[1] - next4[0], .52));
});
function closeEnough(value, expected) {
  return Math.abs(value - expected) < 1 / 60 + 1e-8;
}

test('Keeping a core preserves the equipped build and consumes only the current offer', () => {
  for (const winter of [false, true]) {
    const [g] = setup(ticket, winter);
    add(g, 'shape_square', 'hp', 'wslot', 'w_laser');
    const before = () => ({
      shape: g.shapeId, weapons: [...g.weapons], owned: { ...g.owned },
      hp: g.hp, rerolls: g.rerolls, points: g.score, slots: [...g.buildSlots],
    });
    const original = before();
    assert.equal(g.keepCore(), false);
    g.phase = 'levelup';
    g.choices = g.availableChoices().filter(c => c.def.kind !== 'shape').slice(0, 3);
    const regular = g.choices;
    assert.equal(g.keepCore(), false);
    assert.equal(g.choices, regular);
    const cores = g.availableChoices().filter(c => c.def.kind === 'shape').slice(0, 3);
    assert.equal(cores.length, 3);
    const rejected = [
      [], cores.slice(0, 1), cores.slice(0, 2),
      [cores[0], ...regular.slice(0, 2)], [regular[0], ...cores.slice(0, 2)],
    ];
    for (const offer of rejected) {
      g.choices = offer;
      g.pendingLevels = 1;
      assert.equal(g.keepCore(), false);
      assert.equal(g.phase, 'levelup');
      assert.equal(g.choices, offer);
      assert.equal(g.pendingLevels, 1);
      assert.deepEqual(before(), original);
    }
    g.choices = cores;
    g.pendingLevels = 1;
    g.level = 8;
    assert.equal(g.keepCore(), true);
    assert.equal(g.phase, 'levelup', 'another earned reward is still offered');
    assert.equal(g.pendingLevels, 0);
    assert.ok(g.choices.length > 0);
    assert.deepEqual(before(), original);
    g.choices = cores;
    assert.equal(g.keepCore(), true);
    assert.equal(g.phase, 'playing');
    assert.deepEqual(g.choices, []);
    assert.deepEqual(before(), original);
    assert.equal(g.keepCore(), false);
  }
});

test('Old build tickets retain one-step swaps; limited pools give only real eligible offers', () => {
  const [old] = setup({ ...ticket, rules: legacyBuildMainRules });
  add(old, 'dmg');
  killAt(old, BOSS_IDS[0], old.px, old.py);
  old.updateBuildTokenDrop();
  assert.deepEqual(old.buildReplacementChoices('dmg'), []);
  assert.equal(old.replaceBuildCard('dmg', 0), false);
  assert.equal(old.replaceBuildCard('dmg'), true);
  const [g, state] = setup();
  add(g, 'dmg');
  killAt(g, BOSS_IDS[0], g.px, g.py);
  g.updateBuildTokenDrop();
  g.pool = g.pool.filter(c => c.def.id === 'rate' && c.level === 1);
  assert.deepEqual(g.buildReplacementChoices('dmg').map(c => c.def.id), ['rate']);
  assert.equal(g.replaceBuildCard('dmg', 1), false);
  assert.equal(state().build.token, true);
  g.pool = [];
  assert.deepEqual(g.buildReplacementChoices('dmg'), []);
  assert.equal(g.replaceBuildCard('dmg', 0), false);
  assert.equal(g.owned.dmg, 1);
  assert.equal(state().build.token, true);
});

test('New runs lock the selected shape and rank; winter and existing tickets stay on their original rules', () => {
  const shape = { ...newMeta(), coreCollection: { equipped: 'octagon', copies: { octagon: 4 } } };
  const enabled = { ...ticket, rules: buildMainRules };
  const actual = headlessGame();
  actual.applyMeta(buildCoreStartConfig(shape));
  actual.reset(enabled);
  assert.equal(actual.shapeId, 'octagon');
  assert.deepEqual(actual.weapons, ['shell']);
  assert.equal(actual.maxHp, 318);
  assert.ok(actual.availableChoices().every(choice => choice.def.kind !== 'shape'));
  actual.applyUpgrade(defs.get('shape_square'));
  assert.equal(actual.shapeId, 'octagon');
  assert.equal(actual.owned.shape_square, undefined);
  for (const [t, winter] of [[ticket, false], [enabled, true]]) {
    actual.reset(t, winter);
    assert.equal(actual.shapeId, 'circle');
    assert.equal(actual.maxHp, 120);
    assert.ok(actual.availableChoices().some(choice => choice.def.kind === 'shape'));
  }
  actual.reset(undefined, false, undefined, true);
  assert.equal(actual.shapeId, 'octagon');
  assert.equal(actual.maxHp, 318);
});

test('Core case odds match shape order, Circle is included and repeats reach a bounded rank', () => {
  const empty = readCoreCollection(null);
  assert.deepEqual(empty, { equipped: 'circle', copies: { circle: 1 } });
  assert.deepEqual(CORE_CASE_TABLE.map(item => item.id), SHAPE_ORDER);
  assert.equal(CORE_CASE_TABLE.reduce((sum, item) => sum + item.weight, 0), 1000);
  assert.ok(CORE_CASE_TABLE.every((item, index, list) => index === 0 || item.weight < list[index-1].weight));
  let offset = 0;
  for (const item of CORE_CASE_TABLE) {
    for (const roll of [offset, offset + item.weight - 1]) {
      assert.equal(applyCoreCase(empty, roll).reward.id, item.id);
    }
    offset += item.weight;
  }
  const circle = applyCoreCase(empty, 0);
  assert.deepEqual(circle.reward, { id: 'circle', rank: 2, duplicate: true });
  assert.equal(applyCoreCase(applyCoreCase(circle.collection, 0).collection, 0).reward.rank, 3);
  assert.equal(applyCoreCase({ equipped: 'circle', copies: { circle: 4 } }, 0).collection.copies.circle, 4);
  assert.deepEqual(applyCoreCase(empty, 999).reward, { id: 'cross', rank: 1, duplicate: false });
  assert.equal(readCoreCollection({ equipped: 'cross', copies: {} }).equipped, 'circle');
});


test('Ordinary kill points grow through long combo chains and reset when the timer expires', () => {
  const combos = [1, 2, 10, 50, 80, 81, 100, 200, 999, 1000];
  const gains = [];
  const [g] = setup({ ...ticket, rules: buildMainRules });
  g.spawnT = g.bossT = 100;
  const getKill = () => {
    const before = g.score;
    const bonus = g.comboScoreBonus;
    const enemy = g.spawnEnemy('ecircle', g.px + 80, g.py, 1);
    const base = enemy.score;
    g.killEnemy(enemy);
    const points = (g.score - before) / base;
    assert.ok(Math.abs(points - (1 + bonus)) < 1e-10);
    return points;
  };
  for (let n = 1; n <= 1000; n++) {
    const gain = getKill();
    if (combos.includes(n)) gains.push(gain);
    assert.equal(g.combo, n);
  }
  assert.ok(gains.every((gain, i) => !i || gain > gains[i - 1]));
  assert.equal(gains[0], 1);
  assert.ok(Math.abs(gains[1] - 1.05) < 1e-10);
  assert.ok(gains[8] > 6.9 && gains[9] < 7);
  // Avoid unrelated pickup and combat effects; expire through the real loop.
  for (const p of g.pickups) p.active = false;
  for (let i = 0; i < 145; i++) g.frame(1 / 60);
  assert.equal(g.combo, 0);
  assert.ok(Math.abs(getKill() - 1) < 1e-10);
});

test('Combo Engine and guest bonuses use the same curve, while old tickets and winter retain their cap', () => {
  const [guest] = setup(null, false, true);
  const [current] = setup({ ...ticket, rules: buildMainRules });
  const [old] = setup({ ...ticket, rules: fixedCoreMainRules });
  const [winter] = setup({ ...ticket, rules: buildMainRules }, true);
  for (const g of [guest, current, old, winter]) g.combo = 100;
  assert.equal(guest.comboScoreBonus, current.comboScoreBonus);
  assert.equal(guest.showsFirstComboKill, true);
  assert.equal(old.comboScoreBonus, 5);
  assert.equal(winter.comboScoreBonus, 5);
  assert.equal(old.showsFirstComboKill, false);
  assert.equal(winter.showsFirstComboKill, false);
  assert.ok(old.availableChoices().every(choice => choice.def.kind !== 'shape'));
  const regular = current.comboScoreBonus;
  add(current, 'combo');
  assert.ok(current.comboScoreBonus > regular);
  killAt(current, 'ecircle', current.px + 100, current.py);
  assert.ok(current.comboT > 2.1);
});


test('New combo balance lowers only the bonus while v2.6.1 replays keep their original curve', () => {
  const [previous] = setup({ ...ticket, rules: progressiveComboMainRules });
  const [current] = setup({ ...ticket, rules: buildMainRules });
  for (const n of [0, 1, 2, 50, 80, 81, 100, 1000]) {
    previous.combo = current.combo = n;
    const v6 = n <= 80 ? n * 0.06 : 4.8 + (2.4 * (n - 80)) / (40 + (n - 80));
    assert.equal(previous.comboScoreBonus, v6);
    assert.equal(current.comboScoreBonus, v6 * (5 / 6));
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createCoopGame } from '../server/coop-game.mjs';
import { headlessGame } from '../server/replay.mjs';
import { BOSS_IDS, SHAPES, UPGRADES } from '../src/game/defs.ts';

function pair(cores) {
  const games = [];
  const room = createCoopGame({
    seed: 52, cores,
    factory() { const game = headlessGame(); games.push(game); return game; },
  });
  const [a, b] = games;
  const frame = () => room.step(1 / 30);
  function frozen() {
    const before = [a.elapsed, b.elapsed];
    for (let i = 0; i < 10; i++) frame();
    assert.deepEqual([a.elapsed, b.elapsed], before, 'a team pause freezes both native clocks');
  }
  return { room, a, b, frame, frozen };
}

const pick = (room, slot, id) => room.input(slot, { choice: id });
const act = (room, slot, action) => room.input(slot, { action });

test('Native co-op uses the selected base cores and ordinary stats in a shared arena', () => {
  const { room, a, b, frame } = pair(['square', 'triangle']);
  const initial = room.snapshot();
  assert.equal(initial.pause, null);
  assert.deepEqual(initial.players.map(p => p.shapeId), ['square', 'triangle']);
  assert.deepEqual(initial.players.map(p => p.maxHp), [SHAPES.square.hp, SHAPES.triangle.hp]);
  assert.deepEqual(initial.players.map(p => p.weapons[0]), [SHAPES.square.weapon, SHAPES.triangle.weapon]);
  assert.equal(initial.worldW, a.worldW);
  assert.equal(initial.worldH, a.worldH);
  assert.equal(a.enemies, b.enemies);
  assert.equal(a.pickups, b.pickups);
  assert.notEqual(a.projs, b.projs);
  assert.equal(room.snapshot(), initial, 'unchanged snapshots are reused for polling');
  room.input(0, { x: -1, y: -1, dash: true, choice: 'damage' });
  assert.ok(Math.abs(Math.hypot(...a.rankedMove) - 1) < 1e-12);
  frame();
  const next = room.snapshot();
  assert.ok(next.players[0].x < initial.players[0].x);
  assert.equal(next.players[1].x, initial.players[1].x);
  assert.equal(next.elapsed, 1 / 30);
  assert.equal(next.players[0].build.slots.length, 0);
  assert.ok(next.view);
});

test('Personal genuine XP choices freeze both players; teammate cannot choose or resume', () => {
  const { room, a, b, frame, frozen } = pair();
  frame();
  a.gainXP(a.xpNeed + 2);
  assert.equal(a.phase, 'levelup');
  assert.equal(b.xp, 0);
  assert.equal(b.phase, 'playing');
  const fromEngine = a.choices.map(c => c.def.id);
  const oldCard = fromEngine[0];
  pick(room, 1, oldCard);
  act(room, 1, 'resume');
  frozen();
  assert.equal(a.phase, 'levelup');
  pick(room, 0, 'not-offered');
  assert.equal(a.phase, 'levelup');
  pick(room, 0, oldCard);
  assert.equal(a.phase, 'playing');
  assert.ok(a.owned[oldCard]);
  assert.equal(b.owned[oldCard], undefined);
  assert.equal(room.snapshot().pause, null);
  const elapsed = a.elapsed;
  frame();
  assert.ok(a.elapsed > elapsed && b.elapsed > elapsed);
});

test('Manual pause and two-stage native token replacement freeze both clocks', () => {
  const { room, a, b, frame, frozen } = pair();
  frame();
  act(room, 1, 'pause');
  assert.deepEqual(room.snapshot().pause, { slot: 1, kind: 'manual' });
  act(room, 0, 'resume');
  frozen();
  act(room, 1, 'resume');
  assert.equal(room.snapshot().pause, null);

  a.applyUpgrade(UPGRADES.find(def => def.id === 'hp'));
  a.buildTokenHeld = true; // Controlled fixture of the boss reward already picked up.
  act(room, 1, 'openReplace');
  assert.equal(room.snapshot().pause, null);
  act(room, 0, 'openReplace');
  assert.deepEqual(room.snapshot().pause, { slot: 0, kind: 'replace' });
  assert.deepEqual(room.snapshot().players[0].replace, { slot: null, choices: [] });
  frozen();
  act(room, 1, 'cancelReplace');
  act(room, 0, 'replace:0');
  const offers = room.snapshot().players[0].replace.choices;
  assert.ok(offers.length >= 1);
  assert.ok(offers.every(item => item.level === 1 && item.id !== 'hp'));
  pick(room, 1, offers[0].id);
  frozen();
  act(room, 0, 'cancelReplace');
  assert.equal(room.snapshot().pause, null);
  assert.ok(room.snapshot().players[0].build.token);
  act(room, 0, 'replace:0');
  assert.deepEqual(room.snapshot().players[0].replace.choices, offers);
  pick(room, 0, offers[0].id);
  assert.equal(room.snapshot().pause, null);
  assert.equal(room.snapshot().players[0].build.token, false);
  assert.equal(a.buildCardId(0), offers[0].id);
  assert.equal(b.buildCardId(0), undefined);
});

test('A downed pilot does not end the run; campaign victory pauses before Endless', () => {
  const { room, a, b, frame, frozen } = pair();
  a.hp = 0; a.phase = 'dead';
  frame();
  assert.equal(room.status, 'playing');
  for (const id of BOSS_IDS) b.defeatedBosses.add(id);
  frame();
  assert.deepEqual(room.snapshot().pause, { slot: 1, kind: 'victory' });
  frozen();
  act(room, 0, 'endless');
  frozen();
  act(room, 1, 'endless');
  assert.equal(room.snapshot().pause, null);
  assert.equal(room.snapshot().players[1].endless, true);
  b.hp = 0; b.phase = 'dead';
  frame();
  assert.equal(room.status, 'lost');
  assert.equal(room.snapshot().pause, null);
});

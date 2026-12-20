import test from 'node:test';
import assert from 'node:assert/strict';
import { createCoopGame } from '../server/coop-game.mjs';

test('movement is normalized, dash requires an edge and arena bounds hold', () => {
  const game = createCoopGame();
  const start = game.snapshot();
  assert.deepEqual(start.players.map(p => p.element), ['ice', 'lightning']);
  game.input(0, { x: 1e5, y: -1e5, dash: true, choice: 'damage' });
  game.input(7, { x: -1 });
  game.step(0.1);
  const mid = game.snapshot();
  assert.equal(mid.players[1].x, start.players[1].x);
  assert.ok(Math.abs(Math.hypot(mid.players[0].x - start.players[0].x, mid.players[0].y - start.players[0].y) - 52) < 0.1);
  assert.deepEqual(mid.players[0].build, []);
  for (let i = 0; i < 40; i++) {
    game.input(0, { x: 1, y: -1, dash: true });
    game.step(0.05);
    const p = game.snapshot().players[0];
    assert.ok(p.x <= 942 && p.y >= 18);
  }
  game.step(Infinity);
  assert.equal(game.snapshot().status, 'playing');
});

test('a teammate freeze extends chain reach by 35%, without increasing second-hit damage', () => {
  const game = createCoopGame();
  let before = game.snapshot(), found = false;
  for (let i = 0; i < 900; i++) {
    game.step(1 / 60);
    const after = game.snapshot();
    if (after.comboCount > before.comboCount) {
      const fx = after.effects.filter(e => e.kind === 'combo').at(-1);
      const target = before.enemies.find(e => Math.hypot(e.x - fx.x, e.y - fx.y) < 0.01);
      const second = before.enemies.find(e => Math.hypot(e.x - fx.toX, e.y - fx.toY) < 0.01);
      assert.ok(target?.frozen);
      const jump = Math.hypot(fx.toX - fx.x, fx.toY - fx.y);
      assert.ok(jump > 170 && jump < 170 * 1.35, 'the first combo reaches beyond ordinary Lightning range');
      assert.ok(second);
      assert.notEqual(second.id, target.id);
      if (second.hp > 7) assert.equal(after.enemies.find(e => e.id === second.id).hp, second.hp - 7);
      found = true; break;
    }
    before = after;
  }
  assert.ok(found, 'cooperative combo should appear in a paired game');
});

test('independent level choices and two coordinated players can beat four shared waves', () => {
  const game = createCoopGame();
  let sawBoss = false;
  for (let i = 0; i < 1800 && game.snapshot().status === 'playing'; i++) {
    const s = game.snapshot();
    sawBoss ||= s.enemies.some(e => e.boss);
    for (const [j, p] of s.players.entries()) {
      if (p.choices) {
        game.input(j, { choice: j === 0 ? 'fast-arc' : 'deep-freeze' });
        assert.ok(game.snapshot().players[j].choices, 'cannot use teammate card');
      }
      game.input(j, {
        x: (480 + 290 * Math.cos(i / 73) - p.x) / 65,
        y: (300 + 220 * Math.sin(i / 73) - p.y) / 65,
        dash: i % 75 === 0,
        choice: p.choices?.[j === 0 ? 2 : 0]?.id,
      });
    }
    game.step(0.05);
  }
  const done = game.snapshot();
  assert.ok(sawBoss);
  assert.equal(done.wave, done.totalWaves);
  assert.equal(done.status, 'won');
  assert.ok(done.comboCount > 0);
  assert.deepEqual(done.players[0].build, Array(3).fill('deep-freeze'));
  assert.deepEqual(done.players[1].build, Array(3).fill('damage'));
  game.step(0.1);
  assert.deepEqual(game.snapshot(), done);
});

test('one player can fall without ending match; both falling ends it', () => {
  const game = createCoopGame();
  let justOne = false;
  for (let i = 0; i < 1200 && game.snapshot().status === 'playing'; i++) {
    const s = game.snapshot();
    if (s.players.filter(p => p.hp === 0).length === 1) justOne = true;
    for (const [j, p] of s.players.entries()) game.input(j, { y: -1, choice: p.choices ? 'vitality' : undefined });
    game.step(0.05);
  }
  assert.ok(justOne);
  assert.equal(game.snapshot().status, 'lost');
  const copy = game.snapshot();
  copy.players[0].build.push('forged');
  assert.ok(!game.snapshot().players[0].build.includes('forged'));
});

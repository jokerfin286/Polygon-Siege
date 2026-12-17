import test from 'node:test';
import assert from 'node:assert/strict';
import { headlessGame, replay, replayAdminAware } from '../server/replay.mjs';
import { buildStartConfig, newMeta } from '../src/game/meta.ts';
import { command, adminCommand, adminTestRules, decodeAdminTestAction, encodeAdminTestAction, hz, rules, radix, RunLog, summary } from '../src/ranking/run.ts';

const config = buildStartConfig(newMeta());

test('Test control encoding is bounded, round-trips and does not overlap ordinary controls', () => {
  for (const action of [
    { kind: 'immortality', enabled: false }, { kind: 'immortality', enabled: true },
    { kind: 'oneHit', enabled: false }, { kind: 'oneHit', enabled: true },
    { kind: 'publish', enabled: false }, { kind: 'publish', enabled: true },
    { kind: 'multiplier', value: 1 }, { kind: 'multiplier', value: 10 },
    { kind: 'boss', index: 0 }, { kind: 'boss', index: 'random' },
    { kind: 'upgrade' }, { kind: 'finish' },
  ]) {
    const code = encodeAdminTestAction(action);
    assert.ok(code > 4005 && code < radix);
    assert.deepEqual(decodeAdminTestAction(code), action);
  }
  for (const action of [
    { kind: 'multiplier', value: 0 }, { kind: 'multiplier', value: 11 },
    { kind: 'multiplier', value: 1.5 }, { kind: 'boss', index: -1 }, { kind: 'boss', index: 16 },
  ]) assert.equal(encodeAdminTestAction(action), null);
  for (const code of [1952, 4000, 4005, 4022, 4095]) assert.equal(decodeAdminTestAction(code), null);
});

test('A genuine authorized pause, controls, and finish replay exactly with sealed metadata', () => {
  const ticket = { runId: 'private-test-input', seed: 8, rules, adminAllowed: true, adminRules: adminTestRules };
  const game = headlessGame();
  const log = new RunLog(ticket);
  let result, proof;
  game.onResult = outcome => { result = outcome; proof = log.proof(outcome); };
  game.applyMeta(config);
  game.reset(ticket);
  assert.equal(log.canFinishAdminTest(game), false);
  assert.equal(log.adminAction(game, { kind: 'finish' }), false);
  game.pause();
  assert(log.adminAction(game, { kind: 'immortality', enabled: true }));
  assert.equal(log.canFinishAdminTest(game), false, 'An instant paused finish cannot use a zero-tick journal');
  game.resume();
  for (let i = 0; i < 10; i++) log.frame(game, 1 / hz);
  game.pause();
  for (const action of [
    { kind: 'oneHit', enabled: true },
    { kind: 'multiplier', value: 3 },
    { kind: 'boss', index: 'random' },
    { kind: 'publish', enabled: true },
  ]) assert(log.adminAction(game, action));
  assert.equal(log.adminAction(game, { kind: 'publish', enabled: true }), false, 'A refused no-op must not enter the proof');
  assert(log.adminAction(game, { kind: 'upgrade' }));
  assert.equal(game.phase, 'levelup');
  log.record(command.pick);
  game.pick(game.choices[0].key);
  assert(log.canFinishAdminTest(game));
  assert(log.adminAction(game, { kind: 'finish' }));
  assert(result && proof, 'Finish emits the recorded command in the synchronous callback');
  assert.equal(proof.actions.at(-1) % radix, adminCommand.finish);
  assert.deepEqual(replayAdminAware(ticket, config, proof, true, adminTestRules), {
    outcome: summary(result), usedAdminTest: true, publicAdminTest: true,
  });
  assert.equal(replay(ticket, config, proof), null, 'The same journal is never accepted as a normal replay');
  assert.equal(replayAdminAware(ticket, config, proof, false, adminTestRules), null);
  assert.equal(replayAdminAware(ticket, config, proof, true, adminTestRules + 1), null);
});

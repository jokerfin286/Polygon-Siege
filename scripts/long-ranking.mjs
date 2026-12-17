import assert from 'node:assert/strict';
import { headlessGame, replay } from '../server/replay.mjs';
import { RunLog, command, rules } from '../src/ranking/run.ts';
import { buildStartConfig, newMeta, SHOP } from '../src/game/meta.ts';

// Complete a real campaign by sending inputs only. No account or network is involved.
const ticket = { runId: 'regression-endless', seed: 10, rules };
const config = buildStartConfig({ ...newMeta(), upgrades: Object.fromEntries(SHOP.map(x => [x.id, x.max])) });
const preferred = ['multi','dmg','hp','shieldmax','regen','pierce','rate','cd','orbit','salvage',
  'drone','armor','fire','shock','explode','companion','bastion','leech'];
function priority(choice) {
  const pos = preferred.indexOf(choice.def.stat);
  return pos >= 0 ? pos : choice.def.kind === 'shape' ? 90 : 60;
}

const game = headlessGame();
const log = new RunLog(ticket);
let result, checkpoint, continued = 0, finished = 0;
game.onResult = r => { result = r; finished++; };
game.onCheckpoint = r => {
  if (game.phase === 'clear') checkpoint = structuredClone(log.proof(r));
  return true;
};
game.applyMeta(config);
game.reset(ticket);
for (let frame = 0; frame < 120000 && !result; frame++) {
  if (game.phase === 'levelup') {
    const choice = [...game.choices].sort((a,b) => priority(a) - priority(b))[0];
    log.record(command.pick + game.choices.indexOf(choice));
    game.pick(choice.key);
  }
  if (game.phase === 'clear') {
    log.record(command.endless);
    game.continueEndless();
    continued++;
  }
  if (game.endless && game.phase === 'playing' && game.score > 13_300_000) {
    game.pause();
    assert.equal(game.phase, 'paused');
    game.leaveRun();
    break;
  }
  if (frame % 130 === 30) game.tryDash();
  if (frame % 65 === 0) {
    game.keys.clear();
    game.keys.add(['d','s','a','w'][Math.floor(frame / 65) % 4]);
  }
  log.frame(game, 1 / 60);
}
assert.equal(continued, 1);
assert.ok(result && checkpoint && result.score > 13_000_000);
assert.equal(game.phase, 'menu');
assert.equal(finished, 1);
assert.ok(result.coins > 0, 'An ordinary Endless exit settles its run');
const proof = log.proof(result);
assert.equal(checkpoint.runId, proof.runId);
assert.ok(proof.outcome.score > checkpoint.outcome.score);
assert.deepEqual(replay(ticket, config, checkpoint), checkpoint.outcome);
assert.deepEqual(replay(ticket, config, proof), proof.outcome);
console.log('Campaign and Endless verified under one ticket', proof.outcome);

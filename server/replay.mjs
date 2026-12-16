import { Game } from '../src/game/engine.ts';
import { hz, maxInputs, maxTicks, radix, command, summary, move } from '../src/ranking/run.ts';
import { WINTER_CRYSTAL_GOAL } from '../src/game/winterEvent.ts';

const noop = () => {};

export function headlessGame() {
  const canvas = {
    getContext: () => ({ setTransform: noop }),
    getBoundingClientRect: () => ({ width: 1200, height: 900 }),
  };
  const game = new Game(canvas, noop);
  game.onCheckpoint = () => true;
  // Hit stop is simulation state. Particles, sound and the camera don't affect inputs.
  for (const effect of ['update', 'burst', 'lightning', 'beam', 'ring', 'text', 'doFlash', 'addShake']) {
    game.fx[effect] = noop;
  }
  return game;
}

export function validProof({ ticks, actions, outcome }) {
  return Number.isSafeInteger(ticks) && ticks > 0 && ticks <= maxTicks &&
    Array.isArray(actions) && actions.length > 0 && actions.length <= maxInputs &&
    actions.every(n => Number.isSafeInteger(n) && n >= 0 && n < (ticks + 1) * radix) &&
    typeof outcome?.shape === 'string' && outcome.shape.length <= 32 &&
    ['score','level','ms','kills'].every(k => Number.isSafeInteger(outcome[k]) && outcome[k] >= 0);
}

function apply(game, code) {
  if (code < 63 * 63 && game.phase === 'playing') game.rankedMove = move(code, game.usesPortableMath);
  else if (code === command.dash && game.phase === 'playing') game.tryDash();
  else if (code >= command.pick && code < command.reroll && game.phase === 'levelup') {
    const choice = game.choices[code - command.pick];
    if (!choice) return false;
    game.pick(choice.key);
  } else if (code === command.reroll && game.phase === 'levelup' && game.rerolls > 0) game.reroll();
  else if (code === command.endless && game.phase === 'clear') game.continueEndless();
  else return false;
  return true;
}

// The optional observer is for the local, read-only replay review command.
export function replay(ticket, config, proof, onMismatch) {
  return simulate(ticket, config, proof, false, undefined, onMismatch);
}

export function replayWinter(ticket, config, proof, modifier) {
  return simulate(ticket, config, proof, true, modifier);
}

function simulate(ticket, config, proof, winter, modifier, onMismatch) {
  const fail = (reason, tick, fields) => {
    onMismatch?.({ reason, tick, fields });
    return null;
  };
  if (!validProof(proof) || ticket.runId !== proof.runId) return fail('invalid-proof');
  let result;
  const game = headlessGame();
  game.onResult = r => { result = summary(r); };
  game.applyMeta(config);
  game.reset(ticket, winter, modifier);
  const { ticks, actions, outcome } = proof;
  let i = 0, at = Math.floor(actions[0] / radix);
  for (let tick = 0; tick <= ticks; tick++) {
    while (i < actions.length && at === tick) {
      if (!apply(game, actions[i++] % radix)) return fail('unexpected-action', tick);
      if (i < actions.length) at += Math.floor(actions[i] / radix);
    }
    if (tick === ticks) break;
    if (game.phase !== 'playing' || !game.rankedMove) return fail('unexpected-phase-or-input', tick);
    game.frame(1 / hz);
  }
  if (i !== actions.length) return fail('unused-actions', ticks);
  // A checkpoint is payable only after all campaign bosses have been defeated.
  if (!winter && !result && game.victory) game.leaveRun();
  if (!result) return fail('missing-finish', ticks);
  const fields = Object.keys(result).filter(k => result[k] !== outcome[k]);
  if (fields.length) return fail('outcome-mismatch', ticks, fields);
  return winter
    ? { won: game.winterWon && game.winterBossDefeated && game.winterCrystals >= WINTER_CRYSTAL_GOAL }
    : result;
}

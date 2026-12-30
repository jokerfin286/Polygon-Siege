import { Game } from '../src/game/engine.ts';
import { isRiftMainRules, adminTestRules, decodeAdminTestAction, isChoiceSwapRules, legacyBuildMainRules, isBuildMainRules, buildOfferSize, buildSlotLimit, portableMainRules, hz, maxInputs, maxTicks, radix, command, summary, move } from '../src/ranking/run.ts';
import { readRankedLoadout } from '../src/ranking/public-build.ts';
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

function apply(game, code, adminAllowed, tick, rules) {
  if (code < 63 * 63 && game.phase === 'playing') game.rankedMove = move(code, game.usesPortableMath);
  else if (code === command.dash && game.phase === 'playing') game.tryDash();
  else if (code >= command.pick && code < command.reroll && game.phase === 'levelup') {
    const choice = game.choices[code - command.pick];
    if (!choice) return false;
    game.pick(choice.key);
  } else if (code === command.reroll && game.phase === 'levelup' && game.rerolls > 0) game.reroll();
  else if (code === command.keepCore) return game.keepCore();
  else if (code === command.activateBeacon) return game.activateCursedBeacon();
  else if (code === command.endless && game.phase === 'clear') game.continueEndless();
  else if (code >= command.replaceBuild && code < command.replaceBuild + buildSlotLimit) {
    if (rules !== legacyBuildMainRules || game.phase !== 'playing') return false;
    const id = game.buildCardId(code - command.replaceBuild);
    return id !== undefined && game.replaceBuildCard(id);
  } else if (code >= command.chooseReplacement && code < command.chooseReplacement + buildSlotLimit * buildOfferSize) {
    if (!isChoiceSwapRules(rules) || game.phase !== 'playing') return false;
    const offset = code - command.chooseReplacement;
    const id = game.buildCardId(Math.floor(offset / buildOfferSize));
    return id !== undefined && game.replaceBuildCard(id, offset % buildOfferSize);
  } else {
    if (!adminAllowed) return false;
    const action = decodeAdminTestAction(code);
    return action !== null && (action.kind !== 'finish' || (tick > 0 && game.usedAdminTest)) && game.applyAdminTestAction(action);
  }
  return true;
}

// The optional observer is for the local, read-only replay review command.
export function replay(ticket, config, proof, onMismatch) {
  return simulate(ticket, config, proof, false, undefined, onMismatch);
}

export function replayWinter(ticket, config, proof, modifier) {
  return simulate(ticket, config, proof, true, modifier);
}

// Worker API. Authorization/version come from the stored ticket only, never
// from the proof body. The replay still checks every tick and exact outcome.
export function replayAdminAware(ticket, config, proof, adminAllowed, adminRules = adminTestRules) {
  const enabled = adminAllowed === true && adminRules === adminTestRules &&
    (ticket.rules === portableMainRules || isBuildMainRules(ticket.rules));
  return simulate(ticket, config, proof, false, undefined, undefined, enabled, true);
}

function simulate(ticket, config, proof, winter, modifier, onMismatch, adminAllowed = false, details = false) {
  const fail = (reason, tick, fields) => {
    onMismatch?.({ reason, tick, fields });
    return null;
  };
  if (!validProof(proof) || ticket.runId !== proof.runId) return fail('invalid-proof');
  let result, questStats;
  const game = headlessGame();
  game.onResult = r => {
    result = summary(r);
    if (!winter && details && !game.usedAdminTest) questStats = game.questStatistics;
  };
  game.applyMeta(config);
  game.reset({ ...ticket, adminAllowed, adminRules: adminAllowed ? adminTestRules : undefined }, winter, modifier);
  const { ticks, actions, outcome } = proof;
  let i = 0, at = Math.floor(actions[0] / radix);
  for (let tick = 0; tick <= ticks; tick++) {
    while (i < actions.length && at === tick) {
      if (!apply(game, actions[i++] % radix, adminAllowed, tick, ticket.rules)) return fail('unexpected-action', tick);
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
  if (winter) return { won: game.winterWon && game.winterBossDefeated && game.winterCrystals >= WINTER_CRYSTAL_GOAL };
  let rankedLoadout;
  if (details && isBuildMainRules(ticket.rules) && !game.usedAdminTest) {
    const cards = [];
    for (let slot = 0; slot < buildSlotLimit; slot++) {
      const id = game.buildCardId(slot);
      if (id !== undefined) cards.push({ id, rank: game.owned[id] });
    }
    rankedLoadout = readRankedLoadout({ cards, weapons: game.weapons });
  }
  return details ? {
    outcome: result,
    ...(game.serverPaysFullRun && !game.usedAdminTest ? { verifiedRunCoins: game.verifiedRunCoins } : {}),
    ...(isRiftMainRules(ticket.rules) && !game.serverPaysFullRun && !game.usedAdminTest && game.riftBonusCoins > 0
      ? { riftBonusCoins: game.riftBonusCoins } : {}),
    ...(rankedLoadout ? { rankedLoadout } : {}),
    ...(questStats ? { questStats } : {}),
    usedAdminTest: game.usedAdminTest === true,
    publicAdminTest: game.usedAdminTest === true && game.publicAdminTest === true,
  } : result;
}

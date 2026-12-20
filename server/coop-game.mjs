import { randomInt, randomUUID } from 'node:crypto';
import { Game } from '../src/game/engine.ts';
import { SHAPE_ORDER } from '../src/game/defs.ts';
import { buildStartConfig, newMeta } from '../src/game/meta.ts';
import { packCoopView } from '../src/game/coopWire.ts';
import { buildMainRules, buildSlotLimit } from '../src/ranking/run.ts';

const still = [0, 0];
const tick = 1 / 60;
const noop = () => {};
const makeGame = () => new Game({
  getContext: () => ({ setTransform: noop }),
  getBoundingClientRect: () => ({ width: 1200, height: 900 }),
}, noop);
const actions = new Set(['pause', 'resume', 'openReplace', 'cancelReplace', 'endless',
  ...Array.from({ length: buildSlotLimit }, (_, slot) => 'replace:' + slot)]);

export const validCoopCore = value => typeof value === 'string' && SHAPE_ORDER.includes(value);
export const validCoopAction = action => typeof action === 'string' && actions.has(action);
const choiceView = c => ({ id: c.def.id, rank: c.def.rarity, level: c.level });

export function createCoopGame({
  cores = ['circle', 'circle'], factory = makeGame, seed = randomInt(0x100000000),
} = {}) {
  const games = [], publicStates = [];
  let manual = null, replacement = null, status = 'playing';
  let accumulator = 0, cached = null, victoryDismissed = false;
  const dashHeld = [false, false];

  for (const slot of [0, 1]) {
    const game = factory();
    const id = validCoopCore(cores[slot]) ? cores[slot] : 'circle';
    // No account data or settlement is involved in this isolated normal-mode
    // session. The selected shape starts at its ordinary base characteristics.
    game.onResult = noop;
    game.onCheckpoint = () => true;
    game.onSpendReroll = noop;
    game.onState = state => { publicStates[slot] = state; };
    game.applyMeta({ ...buildStartConfig(newMeta()), startCore: { id, rank: 1 } });
    game.reset({ runId: randomUUID(), seed: (seed + slot) >>> 0, rules: buildMainRules });
    game.rankedMove = still;
    games.push(game);
  }

  Game.linkCoop(games[0], games[1]);

  function reason() {
    if (status !== 'playing') return null;
    const upgrade = games.findIndex(g => g.phase === 'levelup' && g.hp > 0);
    if (upgrade >= 0) return { slot: upgrade, kind: 'upgrade' };
    if (!victoryDismissed) {
      // The native joint engine mirrors its automatic Endless transition.
      // Stop both clocks on this victory frame until the owner continues.
      const victory = games.findIndex(g => g.hp > 0 && (g.phase === 'clear' || g.victory));
      if (victory >= 0) return { slot: victory, kind: 'victory' };
    }
    if (replacement) return { slot: replacement.owner, kind: 'replace' };
    return manual === null ? null : { slot: manual, kind: 'manual' };
  }

  function stopMotion() {
    for (const game of games) {
      game.rankedMove = still;
      game.wantDash = false;
    }
  }

  function previewReplacement(game, owner, action) {
    if (!validCoopAction(action) || !action.startsWith('replace:')) return false;
    const slot = Number(action.slice(8));
    const id = game.buildCardId(slot);
    const options = id ? game.buildReplacementChoices(id) : [];
    if (!options.length) return false;
    replacement = { owner, slot, id, options };
    cached = null;
    stopMotion();
    return true;
  }

  function input(slot, packet) {
    if ((slot !== 0 && slot !== 1) || status !== 'playing' || !packet || typeof packet !== 'object') return;
    const game = games[slot];
    const dash = packet.dash === true && !dashHeld[slot];
    dashHeld[slot] = packet.dash === true;
    if (game.hp <= 0 || game.phase === 'dead') return;
    const block = reason();
    if (block) {
      if (block.slot !== slot) return;
      if (block.kind === 'upgrade') {
        const offered = typeof packet.choice === 'string' && game.choices.find(c => c.def.id === packet.choice);
        if (offered) { game.pick(offered.key); cached = null; }
      } else if (block.kind === 'replace') {
        const index = replacement.options.findIndex(c => c.def.id === packet.choice);
        if (packet.action === 'cancelReplace' || index >= 0 && game.replaceBuildCard(replacement.id, index)) {
          replacement = null;
          cached = null;
        } else previewReplacement(game, slot, packet.action);
      } else if (block.kind === 'manual') {
        if (packet.action === 'resume') { manual = null; cached = null; }
      } else if (block.kind === 'victory' && packet.action === 'endless') {
        victoryDismissed = true;
        cached = null;
        for (const player of games) if (player.phase === 'clear' && player.hp > 0) player.continueEndless();
      }
      return;
    }
    if (packet.action === 'pause') {
      manual = slot;
      cached = null;
      stopMotion();
      return;
    }
    if (packet.action === 'openReplace') {
      game.push();
      if (publicStates[slot].build?.canReplace) {
        replacement = { owner: slot, slot: null, id: null, options: [] };
        cached = null;
        stopMotion();
      }
      return;
    }
    if (previewReplacement(game, slot, packet.action)) return;
    const x = Number.isFinite(packet.x) ? Math.min(1, Math.max(-1, packet.x)) : 0;
    const y = Number.isFinite(packet.y) ? Math.min(1, Math.max(-1, packet.y)) : 0;
    const scale = Math.max(1, Math.hypot(x, y));
    game.rankedMove = [x / scale, y / scale];
    if (dash) game.tryDash();
  }

  function step(dt) {
    if (!Number.isFinite(dt) || dt <= 0 || status !== 'playing' || reason()) return;
    accumulator = Math.min(0.1, accumulator + dt);
    while (accumulator >= tick - 1e-8 && status === 'playing') {
      accumulator = Math.max(0, accumulator - tick);
      Game.stepCoop(games[0], games[1], tick);
      cached = null;
      if (games.every(game => game.hp <= 0 || game.phase === 'dead')) status = 'lost';
      if (status !== 'playing' || reason()) {
        accumulator = 0;
        stopMotion();
        break;
      }
    }
  }

  function snapshot() {
    if (cached) return cached;
    const [arena] = games;
    const view = packCoopView(arena, games[1]);
    return cached = {
      status, elapsed: Math.max(...games.map(g => g.elapsed)),
      wave: Math.max(...games.map(g => g.wave)), worldW: arena.worldW, worldH: arena.worldH,
      pause: reason(), comboCount: arena.coopComboCount,
      players: games.map((game, slot) => {
        game.push();
        const state = publicStates[slot];
        return {
          x: game.px, y: game.py, hp: state.hp, maxHp: state.maxHp, xp: game.xp, xpNeed: game.xpNeed,
          level: state.level, score: state.score, shapeId: state.shapeId, pr: game.pr, rot: game.aimA,
          phase: state.phase, choices: state.choices.length ? state.choices.map(choiceView) : null,
          build: state.build, hasDash: game.hasDash, weapons: state.weapons, endless: game.endless,
          replace: replacement?.owner === slot
            ? { slot: replacement.slot, choices: replacement.options.map(choiceView) } : null,
        };
      }),
      view,
    };
  }
  return { get status() { return status; }, step, input, snapshot };
}

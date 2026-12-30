import { CAMPAIGN_BOSS_IDS } from '../game/defs.ts';
import { winterMath } from '../game/winterMath.ts';
import type { Game } from '../game/engine.ts';
import type { RunResult } from '../game/storage.ts';

// Bump when changing game rules, RNG, simulation or action encoding.
export const legacyMainRules = 1;
export const portableMainRules = 2;
export const legacyBuildMainRules = 3;
export const swapBuildMainRules = 4;
export const fixedCoreMainRules = 5;
export const progressiveComboMainRules = 6;
export const balancedComboMainRules = 7;
export const beaconMainRules = 8;
export const elementalPairMainRules = 9;
export const distorterMainRules = 10;
export const riftMainRules = 11;
export const evolutionMainRules = 12;
export const mimicMainRules = 13;
export const destroyerMainRules = 14;
export const fractalMainRules = 15;
export const selectedMainRules = 16;
export const buildMainRules = selectedMainRules;
export const isRiftMainRules = (version: number | undefined) =>
  version === riftMainRules || version === evolutionMainRules || version === mimicMainRules || version === destroyerMainRules || version === fractalMainRules || version === selectedMainRules;
export const buildWorldRules = [legacyBuildMainRules, swapBuildMainRules, fixedCoreMainRules, progressiveComboMainRules, balancedComboMainRules, beaconMainRules, elementalPairMainRules, distorterMainRules, riftMainRules, evolutionMainRules, mimicMainRules, destroyerMainRules, fractalMainRules, selectedMainRules] as const;
export const isFixedCoreRules = (version: number | undefined) =>
  version === fixedCoreMainRules || version === progressiveComboMainRules || version === balancedComboMainRules || version === beaconMainRules || version === elementalPairMainRules || version === distorterMainRules || isRiftMainRules(version);
export const isChoiceSwapRules = (version: number | undefined) => version === swapBuildMainRules || isFixedCoreRules(version);
export const isBuildMainRules = (version: number | undefined) => version === legacyBuildMainRules || isChoiceSwapRules(version);
export const buildOfferSize = 3;
export const buildSlotLimit = 6;
export const rules = portableMainRules;
export const hz = 60;
export const maxTicks = 12 * 3600 * hz;
export const maxInputs = 300_000;
export const radix = 4096;
export const command = { dash: 4000, pick: 4001, reroll: 4004, endless: 4005, replaceBuild: 4052, keepCore: 4058, chooseReplacement: 4060, activateBeacon: 4080 } as const;

// A server-issued capability is never read from a submitted proof. Version 1
// below reserves an independent action namespace, leaving ordinary codes intact.
export const adminTestRules = 1;
export const adminCommand = {
  immortalityOff: 4006, immortalityOn: 4007,
  oneHitOff: 4008, oneHitOn: 4009,
  publishOff: 4010, publishOn: 4011,
  multiplierFirst: 4012, multiplierLast: 4021,
  bossFirst: 4032, bossLast: 4047,
  bossRandom: 4048, upgrade: 4049, finish: 4050,
} as const;

export type AdminTestAction =
  | { kind: 'immortality' | 'oneHit' | 'publish'; enabled: boolean }
  | { kind: 'multiplier'; value: number }
  | { kind: 'boss'; index: number | 'random' }
  | { kind: 'upgrade' | 'finish' };

export function encodeAdminTestAction(action: AdminTestAction): number | null {
  switch (action.kind) {
    case 'immortality': return typeof action.enabled === 'boolean' ? action.enabled ? adminCommand.immortalityOn : adminCommand.immortalityOff : null;
    case 'oneHit': return typeof action.enabled === 'boolean' ? action.enabled ? adminCommand.oneHitOn : adminCommand.oneHitOff : null;
    case 'publish': return typeof action.enabled === 'boolean' ? action.enabled ? adminCommand.publishOn : adminCommand.publishOff : null;
    case 'multiplier':
      return Number.isInteger(action.value) && action.value >= 1 && action.value <= 10
        ? adminCommand.multiplierFirst + action.value - 1 : null;
    case 'boss':
      if (action.index === 'random') return adminCommand.bossRandom;
      return Number.isInteger(action.index) && action.index >= 0 &&
          action.index < Math.min(CAMPAIGN_BOSS_IDS.length, adminCommand.bossLast - adminCommand.bossFirst + 1)
        ? adminCommand.bossFirst + action.index : null;
    case 'upgrade': return adminCommand.upgrade;
    case 'finish': return adminCommand.finish;
    default: return null;
  }
}

export function decodeAdminTestAction(code: number): AdminTestAction | null {
  if (!Number.isInteger(code)) return null;
  if (code === adminCommand.immortalityOff || code === adminCommand.immortalityOn)
    return { kind: 'immortality', enabled: code === adminCommand.immortalityOn };
  if (code === adminCommand.oneHitOff || code === adminCommand.oneHitOn)
    return { kind: 'oneHit', enabled: code === adminCommand.oneHitOn };
  if (code === adminCommand.publishOff || code === adminCommand.publishOn)
    return { kind: 'publish', enabled: code === adminCommand.publishOn };
  if (code >= adminCommand.multiplierFirst && code <= adminCommand.multiplierLast)
    return { kind: 'multiplier', value: code - adminCommand.multiplierFirst + 1 };
  if (code >= adminCommand.bossFirst && code <= adminCommand.bossLast && code - adminCommand.bossFirst < CAMPAIGN_BOSS_IDS.length)
    return { kind: 'boss', index: code - adminCommand.bossFirst };
  if (code === adminCommand.bossRandom) return { kind: 'boss', index: 'random' };
  if (code === adminCommand.upgrade) return { kind: 'upgrade' };
  if (code === adminCommand.finish) return { kind: 'finish' };
  return null;
}

export interface Ticket { runId: string; seed: number; rules?: number; adminAllowed?: boolean; adminRules?: number }
export interface Proof {
  runId: string;
  ticks: number;
  actions: number[];
  outcome: ReturnType<typeof summary>;
}

export function summary(r: RunResult) {
  return { score: r.score, level: r.level, kills: r.kills, shape: r.shape, ms: Math.round(r.time * 1000) };
}

// Apply exactly the input that the server will replay, including touch rounding.
export function move(code: number, portable = false): [number, number] {
  const x = Math.floor(code / 63) - 31, y = code % 63 - 31;
  const scale = Math.max(31, (portable ? winterMath.hypot(x, y) : Math.hypot(x, y)));
  return [x / scale, y / scale];
}

export class RunLog {
  readonly runId: string;
  private ticks = 0;
  private lastTick = 0;
  private movement = -1;
  private fraction = 0;
  private actions: number[] = [];
  constructor(ticket: Ticket) { this.runId = ticket.runId; }

  get full() { return this.actions.length > maxInputs || this.ticks > maxTicks; }

  // Delta ticks in the high bits. A long stretch of steady movement costs one entry.
  record(code: number) {
    if (this.full) return;
    this.actions.push((this.ticks - this.lastTick) * radix + code);
    this.lastTick = this.ticks;
  }

  canFinishAdminTest(g: Game): boolean {
    return this.ticks > 0 && g.usedAdminTest && !this.full && this.actions.length < maxInputs;
  }

  adminAction(g: Game, action: AdminTestAction): boolean {
    const code = encodeAdminTestAction(action);
    if (code === null || this.full || this.actions.length >= maxInputs ||
        (action.kind === 'finish' && !this.canFinishAdminTest(g))) return false;
    const length = this.actions.length;
    const lastTick = this.lastTick;
    // Explicit finish can synchronously notify onResult. The proof must see
    // this command; failed actions leave both the stream and its cursor alone.
    this.record(code);
    if (g.applyAdminTestAction(action)) return true;
    this.actions.length = length;
    this.lastTick = lastTick;
    return false;
  }

  activateBeacon(g: Game): boolean {
    if (this.full || this.actions.length >= maxInputs || !g.activateCursedBeacon()) return false;
    this.record(command.activateBeacon);
    return true;
  }

  replaceBuild(g: Game, id: string, choice?: number): boolean {
    let index = 0;
    while (index < buildSlotLimit && g.buildCardId(index) !== id) index++;
    if (index >= buildSlotLimit || this.full || this.actions.length >= maxInputs) return false;
    if (!g.replaceBuildCard(id, choice)) return false;
    this.record(choice === undefined ? command.replaceBuild + index
      : command.chooseReplacement + index * buildOfferSize + choice);
    return true;
  }

  frame(g: Game, dt: number) {
    if (g.phase !== 'playing') { g.frame(dt); return; }
    this.fraction += Math.max(0, Math.min(dt, 0.05)) * hz;
    while (this.fraction >= 1 && g.phase === 'playing') {
      this.fraction--;
      const [x, y] = g.readMovement();
      const code = (Math.round(x * 31) + 31) * 63 + Math.round(y * 31) + 31;
      if (code !== this.movement) {
        this.movement = code;
        g.rankedMove = move(code, g.usesPortableMath);
        this.record(code);
      }
      if (g.wantDash) this.record(command.dash);
      this.ticks++;
      g.frame(1 / hz);
    }
    if (g.phase !== 'playing') this.fraction = 0;
  }

  proof(result: RunResult): Proof | null {
    if (this.full || this.runId !== result.runId) return null;
    return { runId: this.runId, ticks: this.ticks, actions: this.actions, outcome: summary(result) };
  }
}

import { winterMath } from '../game/winterMath.ts';
import type { Game } from '../game/engine.ts';
import type { RunResult } from '../game/storage.ts';

// Bump when changing game rules, RNG, simulation or action encoding.
export const legacyMainRules = 1;
export const portableMainRules = 2;
export const rules = portableMainRules;
export const hz = 60;
export const maxTicks = 12 * 3600 * hz;
export const maxInputs = 300_000;
export const radix = 4096;
export const command = { dash: 4000, pick: 4001, reroll: 4004, endless: 4005 } as const;

export interface Ticket { runId: string; seed: number; rules?: number }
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

import { winterMath } from './winterMath.ts';
import type { EnemyDef } from './defs.ts';

export const POLAR_FORGER = {
  id: 'b_polar_forger', name: 'POLAR FORGER', sides: 8, hp: 820, speed: 59,
  dmg: 24, r: 46, xp: 480, score: 1900, atk: 'frostBoss', atkCd: 3.8, color: '#ffc480',
  boss: true, motif: 'mortar', spawnAfter: 120, weight: 0,
} satisfies EnemyDef;

export const EVIL_SANTA = {
  id: 'b_evil_santa', name: 'EVIL SANTA', sides: 6, hp: 1250, speed: 64,
  dmg: 26, r: 49, xp: 620, score: 2700, atk: 'frostBoss', atkCd: 3.6, color: '#ff747f',
  boss: true, motif: 'maw', spawnAfter: 210, weight: 0,
} satisfies EnemyDef;

export const WINTER_BOSS_MINIONS = {
  w_cinder_cog: {
    id: 'w_cinder_cog', name: 'Cinder Cog', sides: 6, hp: 58, speed: 84,
    dmg: 11, r: 16, xp: 13, score: 52, atk: 'charge', atkCd: 5.3, color: '#ffc081',
    motif: 'lance', spawnAfter: 210, weight: 0,
  },
  w_tinsel_wraith: {
    id: 'w_tinsel_wraith', name: 'Tinsel Wraith', sides: 4, hp: 49, speed: 91,
    dmg: 10, r: 17, xp: 17, score: 68, atk: 'skirmish', atkCd: 4.3, color: '#d3acff',
    motif: 'wings', spawnAfter: 210, weight: 0,
  },
  w_coal_knight: {
    id: 'w_coal_knight', name: 'Coal Knight', sides: 5, hp: 100, speed: 49,
    dmg: 13, r: 21, xp: 25, score: 91, atk: 'bulwark', atkCd: 4.6, color: '#ff9bac',
    motif: 'shield', spawnAfter: 210, weight: 0,
  },
} satisfies Record<string, EnemyDef>;

export type WinterBossMinionId = keyof typeof WINTER_BOSS_MINIONS;
export type WinterBossHazard = { x: number; y: number; r: number; delay: number; scale: number };
export type WinterBossPattern = { hazards: WinterBossHazard[]; interval: number; minionId?: WinterBossMinionId };

const SANTA_MINIONS = ['w_cinder_cog', 'w_tinsel_wraith', 'w_coal_knight'] as const;
const tau = Math.PI * 2;

/** Phase is one-based; cast starts at zero in each phase. World-space circles lock when cast. */
export function winterBossPattern(
  id: string, phase: number, cast: number, x: number, y: number, px: number, py: number,
  pvx: number, pvy: number,
): WinterBossPattern {
  const hazards: WinterBossHazard[] = [];
  const aim = winterMath.atan2(py - y, px - x);
  const lead = Math.min(.18, 38 / Math.max(1, winterMath.hypot(pvx, pvy)));
  const targetX = px + pvx * lead;
  const targetY = py + pvy * lead;
  const add = (ox: number, oy: number, r: number, delay: number, scale = 1) =>
    hazards.push({ x: targetX + ox, y: targetY + oy, r, delay, scale });
  const polar = (angle: number, dist: number, r: number, delay: number, scale = 1) =>
    add(winterMath.cos(angle) * dist, winterMath.sin(angle) * dist, r, delay, scale);
  const axis = (cast % 2) * Math.PI / 2;

  if (id === POLAR_FORGER.id) {
    if (phase <= 1) {
      // A three-plate strike. The axis alternates; either perpendicular side is safe.
      for (const step of [-1, 0, 1]) polar(axis, step * 116, step ? 49 : 62, 1.04, step ? .78 : 1);
      return { hazards, interval: 3.8 };
    }
    if (cast % 2 === 0) {
      // Two offset rows, with a wide channel through the center.
      for (const side of [-1, 1]) for (const step of [-1, 0, 1]) {
        add(side * 108, step * 108 + side * 22, 46, side > 0 ? 1.23 : .87, .84);
      }
    } else {
      // Strike along the other axis, then sweep away from the original impact.
      for (const step of [-2, -1, 0, 1, 2]) polar(axis, step * 113, step ? 44 : 60, .82 + Math.abs(step) * .19, step ? .76 : 1);
    }
    return { hazards, interval: 3.35 };
  }

  if (id === EVIL_SANTA.id) {
    const stage = phase <= 1 ? 0 : phase === 2 ? 1 : 2;
    const minionId = cast % 3 === 0 ? SANTA_MINIONS[stage] : undefined;
    switch (stage) {
      case 0:
        // Gifts land in a short arc; space behind and in front stays open first.
        for (const side of [-1, 1]) polar(aim + side * 1.08, 123, 51, .9, .82);
        add(0, 0, 63, 1.25);
        return { hazards, interval: 3.6, minionId };
      case 1: {
        // Ring with a 90-degree doorway. The doorway alternates each cast.
        const doorway = aim + (cast % 2 ? Math.PI : 0);
        for (const slot of [1, 2, 3, 4, 5, 6, 7]) polar(doorway + slot * tau / 8, 177, 52, .94, .72);
        add(0, 0, 64, 1.36);
        return { hazards, interval: 3.45, minionId };
      }
      default:
        // A diagonal pair hits first; a perpendicular pair opens a new escape route
        // before the center goes off. The sweep alternates with every cast.
        for (const side of [-1, 1]) {
          polar(axis + Math.PI / 4, side * 137, 52, .76, .84);
          polar(axis - Math.PI / 4, side * 161, 52, 1.12, .76);
        }
        add(0, 0, 67, 1.43);
        return { hazards, interval: 3.05, minionId };
    }
  }

  return { hazards, interval: 4.1 };
}

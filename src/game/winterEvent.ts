import type { EnemyDef } from './defs.ts';
import { THEMES, type StartConfig } from './meta.ts';

export const WINTER_RULES = 1;
export const WINTER_SECONDS = 480;
export const WINTER_CRYSTAL_GOAL = 500;
export const WINTER_BOSS_TIME = 55;
export const WINTER_BOSS_TIMES = [WINTER_BOSS_TIME, 120, 210] as const;
export const WINTER_BOSS_BREAK = 16;
export const WINTER_BOSS_VALUES = [24, 38, 55] as const;
export const WINTER_PHASES = [2, 2, 3] as const;
export const WINTER_REWARDS = ['trail', 'color', 'arena'] as const;
export type WinterReward = typeof WINTER_REWARDS[number];
export const WINTER_MODIFIERS = ['close-crystals', 'winter-patrol', 'wider-frost'] as const;
export type WinterModifier = typeof WINTER_MODIFIERS[number];
const DAY_MS = 86_400_000;

export function winterDay(now = Date.now()) { return Math.floor(now / DAY_MS); }
export function winterModifier(now = Date.now()): WinterModifier {
  const offset = winterDay(now) - winterDay(WINTER_OPENS);
  return WINTER_MODIFIERS[((offset % WINTER_MODIFIERS.length) + WINTER_MODIFIERS.length) % WINTER_MODIFIERS.length];
}

export function buildWinterStartConfig(): StartConfig {
  return { mods: {}, rerollTokens: 0, coinMul: 1, color: '#bfe8ff', theme: THEMES.find(theme => theme.id === 'ice') ?? THEMES[0] };
}
export const WINTER_BOSS_CRYSTALS = 3;
export const WINTER_KILLS_PER_CRYSTAL = 3;
export const WINTER_BOSS: EnemyDef = {
  id: 'b_frost', name: 'FROST SENTINEL', sides: 6, hp: 650, speed: 61,
  dmg: 22, r: 43, xp: 440, score: 1400, atk: 'frostBoss', atkCd: 4.1,
  color: '#78cfef', motif: 'frost', boss: true, spawnAfter: WINTER_BOSS_TIME, weight: 0,
};
export const WINTER_OPENS = Date.UTC(2026, 11, 16, 7);
export const WINTER_CLOSES = Date.UTC(2027, 0, 11);

export function winterOpen(now = Date.now()) {
  return now >= WINTER_OPENS && now < WINTER_CLOSES;
}

export function winterCountdown(now: number) {
  const end = now < WINTER_OPENS ? WINTER_OPENS : WINTER_CLOSES;
  const seconds = Math.max(0, Math.ceil((end - now) / 1000));
  const days = Math.floor(seconds / 86400);
  const clock = [Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, '0')).join(':');
  return { days, clock };
}

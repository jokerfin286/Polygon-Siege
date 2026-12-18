import { SHAPE_ORDER } from './defs.ts';

export const CORE_CASE_PRICE = 5000;
const weights = [270, 200, 150, 110, 83, 63, 48, 36, 25, 15];
export const CORE_CASE_TABLE = SHAPE_ORDER.map((id, i) => ({ id, weight: weights[i] }));
export const CORE_CASE_WEIGHT = 1000;
const MAX_COPIES = 4;
export type CoreCollection = { equipped: string; copies: Record<string, number> };
export type CoreReward = { id: string; rank: number; duplicate: boolean };
export type CoreAction = { kind: 'open'; requestId: string } | { kind: 'equip'; id: string };

export const CORE_BONUS: Readonly<Record<string, { stat: 'hp' | 'dmg' | 'rate' | 'spd' | 'aoe'; step: number }>> = {
  circle: { stat: 'hp', step: 6 },
  triangle: { stat: 'rate', step: .04 },
  square: { stat: 'hp', step: 9 },
  pentagon: { stat: 'dmg', step: .05 },
  hexagon: { stat: 'rate', step: .04 },
  heptagon: { stat: 'dmg', step: .05 },
  octagon: { stat: 'hp', step: 14 },
  diamond: { stat: 'dmg', step: .05 },
  star: { stat: 'rate', step: .04 },
  cross: { stat: 'aoe', step: .05 },
};

export function coreRank(copies: number): number {
  return copies >= 4 ? 3 : copies >= 2 ? 2 : copies >= 1 ? 1 : 0;
}

export function readCoreCollection(raw: unknown): CoreCollection {
  const x = raw && typeof raw === 'object' ? raw as Partial<CoreCollection> : {};
  const copies: Record<string, number> = { circle: 1 };
  for (const id of SHAPE_ORDER) {
    const n = x.copies?.[id];
    if (typeof n === 'number' && Number.isSafeInteger(n) && n > 0) copies[id] = Math.min(n, MAX_COPIES);
  }
  const equipped = typeof x.equipped === 'string' && SHAPE_ORDER.includes(x.equipped) && copies[x.equipped] > 0
    ? x.equipped : 'circle';
  return { equipped, copies };
}

export function applyCoreCase(collection: CoreCollection, roll: number): { collection: CoreCollection; reward: CoreReward } {
  if (!Number.isInteger(roll) || roll < 0 || roll >= CORE_CASE_WEIGHT) throw new RangeError('Invalid core draw');
  const current = readCoreCollection(collection);
  for (const { id, weight } of CORE_CASE_TABLE) {
    roll -= weight;
    if (roll >= 0) continue;
    const previous = current.copies[id] ?? 0;
    current.copies[id] = Math.min(MAX_COPIES, previous + 1);
    return { collection: current, reward: { id, duplicate: previous > 0, rank: coreRank(current.copies[id]) } };
  }
  throw new Error('Invalid core odds');
}

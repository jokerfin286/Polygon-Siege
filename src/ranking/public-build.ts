import { SHAPES, UPGRADES, WEAPONS, type WeaponId } from '../game/defs.ts';
import { buildSlotLimit } from './run.ts';

export type RankedLoadout = {
  cards: { id: string; rank: number }[];
  weapons: WeaponId[];
};
export type RankedBuild = RankedLoadout & { score: number; level: number; shape: string; ms: number };

const buildDefinitions = new Map(UPGRADES.filter(d => d.kind !== 'shape' && d.kind !== 'weapon' && d.id !== 'wslot')
  .map(def => [def.id, def]));
const has = (map: object, key: string) => Object.prototype.hasOwnProperty.call(map, key);

export const rankedBuildCard = (id: string) => buildDefinitions.get(id);

/** Re-project on both boundaries so no other account or replay fields can escape. */
export function readRankedLoadout(value: unknown): RankedLoadout | null {
  if (!value || typeof value !== 'object') return null;
  const { cards, weapons } = value as Partial<RankedLoadout>;
  if (!Array.isArray(cards) || cards.length > buildSlotLimit || !Array.isArray(weapons) ||
      weapons.length < 1 || weapons.length > Object.keys(WEAPONS).length) return null;
  const seenCards = new Set<string>();
  const seenWeapons = new Set<WeaponId>();
  const cleanCards: RankedLoadout['cards'] = [];
  for (const card of cards) {
    if (!card || typeof card.id !== 'string' || seenCards.has(card.id)) return null;
    const def = rankedBuildCard(card.id);
    if (!def || !Number.isInteger(card.rank) || card.rank < 1 || card.rank > def.max) return null;
    seenCards.add(card.id);
    cleanCards.push({ id: card.id, rank: card.rank });
  }
  for (const weapon of weapons) {
    if (typeof weapon !== 'string' || !has(WEAPONS, weapon) || seenWeapons.has(weapon)) return null;
    seenWeapons.add(weapon);
  }
  return { cards: cleanCards, weapons: [...seenWeapons] };
}

export function readRankedBuild(value: unknown): RankedBuild | null {
  if (!value || typeof value !== 'object') return null;
  const { score, shape, level, ms } = value as RankedBuild;
  const loadout = readRankedLoadout(value);
  if (!loadout || typeof shape !== 'string' || !has(SHAPES, shape) ||
      !Number.isSafeInteger(score) || score < 1 || !Number.isSafeInteger(level) || level < 1 ||
      !Number.isSafeInteger(ms) || ms < 0) return null;
  return { score, shape, level, ms, ...loadout };
}

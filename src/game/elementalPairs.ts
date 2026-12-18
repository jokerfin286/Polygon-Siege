export const FROZEN_JUMP_MULTIPLIER = 1.35;
export const TOXIC_CLOUD_RADIUS = 88;
export const TOXIC_CLOUD_SECONDS = 2;
export const TOXIC_CLOUD_INTERVAL = .5;
export const MAX_TOXIC_CLOUDS = 8;

export type ElementalPair = 'ice-lightning' | 'fire-poison';

/** A hint is for adding a partner, not for upgrading an already active card. */
export function offeredElementalPair(
  id: string, owned: Record<string, number>, outgoing?: string,
): ElementalPair | null {
  const has = (key: string) => key !== outgoing && (owned[key] ?? 0) > 0;
  if (has(id)) return null;
  const hasIce = has('frost') || has('freeze');
  if ((id === 'frost' || id === 'freeze') && !hasIce && has('shock') ||
      id === 'shock' && hasIce) return 'ice-lightning';
  if (id === 'fire' && has('poison') || id === 'poison' && has('fire')) return 'fire-poison';
  return null;
}

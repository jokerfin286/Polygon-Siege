import type { GuideScene } from './engine.ts';
import type { UpgDef } from './defs.ts';

// Economic and offer modifiers have no special attack animation.
const nonVisual = new Set(['score','salvage','lucky','combo','xpm']);
const prerequisites: Record<string, string[]> = {
  droneDmg: ['drone'], droneRate: ['drone'], companionDmg: ['companion'], formation: ['drone','companion'],
  shieldorbs: ['orbit'], shieldreg: ['shieldmax'], dashcd: ['dash'], firedmg: ['fire'], frostpow: ['frost'], shockpow: ['shock'],
  shatter: ['frost'], toxinCatalyst: ['poison'], chainReach: ['shock'],
  wpower: ['wslot','w_laser'], aux: ['wslot','w_laser'], wslot: [],
};
export const guideHasScene = (upgrade: UpgDef) => !nonVisual.has(upgrade.id);

export function guideUpgradeScene(upgrade: UpgDef, rank: number): { scene: GuideScene; req: string[] } {
  const req = upgrade.kind === 'shape' ? [] : [...new Set([...(upgrade.req ? [upgrade.req] : []), ...(prerequisites[upgrade.id] ?? [])])];
  // Shape cards preview the resulting shape, weapon cards isolate their actual weapon.
  const core = upgrade.shape ?? upgrade.forShape ?? (['ricochet','homing','pierce'].includes(upgrade.id) ? 'circle' : upgrade.id === 'aoe' ? 'octagon' : upgrade.id === 'focus' ? 'triangle' : 'square');
  const weapon = upgrade.weapon;
  const cards = [...req.map(id => ({ id, rank: 1 })), ...(!weapon && upgrade.kind !== 'shape' ? [{ id: upgrade.id, rank }] : [])];
  if (upgrade.id === 'wslot') cards.push({ id: 'w_laser', rank: 1 });
  return { scene: { core, weapon, effect: upgrade.id, cards }, req };
}

/** Evolutions derive from existing build slots, not a new slot or RNG. */
export const EVOLUTIONS = [
  {
    id: 'cold-circuit', tone: 'sky', cards: ['frostDrone', 'shockDrone'],
    ru: { name: 'Холодный контур', description: 'Второй удар Искровой букашки переносит остаток заморозки от Крио-клеща на другую цель (до 0,35 с). Без дополнительных ударов.' },
    en: { name: 'Cold Circuit', description: 'Spark Bug’s second hit carries remaining Cryo Mite freeze to another target (up to 0.35 s). No extra hits.' },
  },
  {
    id: 'reserve-circuit', tone: 'emerald', cards: ['healDrone', 'shieldDrone'],
    ru: { name: 'Резервный контур', description: 'При полном здоровье Мед-под направляет свой неиспользованный импульс в заряд недостающего щита (до 0,35 с зарядки за импульс).' },
    en: { name: 'Reserve Circuit', description: 'At full health, Medic Pod redirects its unused pulse into missing shield charge (up to 0.35 s recharge per pulse).' },
  },
  {
    id: 'defense-perimeter', tone: 'violet', cards: ['turret', 'beacon'],
    ru: { name: 'Огневой периметр', description: 'Если ты и автотурель в ауре одного маяка, турель в первую очередь стреляет по ближайшему к тебе врагу внутри общей ауры. Без увеличения урона или дальности.' },
    en: { name: 'Defense Perimeter', description: 'When you and an auto-turret share a beacon aura, the turret prioritizes the enemy closest to you inside that aura. No extra damage or range.' },
  },
  {
    id: 'medevac', tone: 'emerald', cards: ['tractorDrone', 'fieldMedicine'],
    ru: { name: 'Медэвакуация', description: 'При 50% здоровья или меньше Дрон-сборщик сначала притягивает ближайшую дальнюю аптечку вместо одного осколка опыта. Не более четырёх предметов за импульс.' },
    en: { name: 'Medevac', description: 'At 50% health or less, Collector Drone pulls the closest distant health pickup instead of one XP shard. Up to four items per pulse.' },
  },
  {
    id: 'seeking-path', tone: 'sky', cards: ['homing', 'pierce'],
    ru: { name: 'Ищущая траектория', description: 'После пробития самонаводящийся снаряд выбирает ближайшего врага, которого ещё не пробил на текущем участке полёта. Если целей нет, летит прямо. Без дополнительных пробитий.' },
    en: { name: 'Seeking Path', description: 'After piercing, homing shots seek the nearest enemy not already hit on this leg of flight. With no fresh target they fly straight. No extra pierces.' },
  },
  {
    id: 'emergency-barrier', tone: 'violet', cards: ['shieldDrone', 'panicPulse'],
    ru: { name: 'Аварийный барьер', description: 'Потеря заряда щита тоже запускает готовый Аварийный импульс. Он отталкивает врагов и убирает пули, расходуя обычную перезарядку 8 с.' },
    en: { name: 'Emergency Barrier', description: 'Losing a shield charge also triggers a ready Emergency Pulse. It pushes enemies and clears bullets, spending the normal 8 s cooldown.' },
  },
  {
    id: 'cover-fire', tone: 'amber', cards: ['golem', 'mortarDrone'],
    ru: { name: 'Огонь прикрытия', description: 'Миномётный дрон приоритетно обстреливает ближайшего к голему врага в пределах 100 единиц от голема и обычной дальности дрона. Если взрыв заденет меньше врагов, выбирает обычную цель.' },
    en: { name: 'Cover Fire', description: 'Mortar Drone prioritizes the enemy closest to a golem within 100 units of it and the drone’s ordinary range. It keeps the normal target if the redirected blast would hit fewer enemies.' },
  },
] as const;
export type EvolutionId = typeof EVOLUTIONS[number]['id'];
type Owned = Readonly<Record<string, number>>;

export function hasEvolution(id: EvolutionId, owned: Owned) {
  return EVOLUTIONS.find(e => e.id === id)!.cards.every(card => (owned[card] ?? 0) > 0);
}
export function activeEvolutions(owned: Owned): EvolutionId[] {
  return EVOLUTIONS.filter(e => hasEvolution(e.id, owned)).map(e => e.id);
}
export function offeredEvolutions(id: string, owned: Owned, outgoing?: string) {
  if (id === outgoing || (owned[id] ?? 0) > 0) return [];
  return EVOLUTIONS.filter(e => e.cards.some(card => card === id) &&
    e.cards.every(card => card === id || (card !== outgoing && (owned[card] ?? 0) > 0)));
}
export const COLD_CIRCUIT_MAX_FREEZE = .35;
export const COLD_CIRCUIT_BOSS_FACTOR = .4;

export const RESERVE_CIRCUIT_RECHARGE = .35;
export const BEACON_AURA_RADIUS = 160;

export const GRAVITY_WELL_RADIUS = 165;
export const MEDEVAC_HP_FRACTION = .5;

export const COVER_FIRE_RADIUS = 100;

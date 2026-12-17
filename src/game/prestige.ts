import type { Meta, ThemeDef } from './meta.ts';

export const RESET_UNLOCK_TERMS = 'arsenal-one-item-v2';

export const prestigeKinds = ['skin', 'arena', 'trail', 'upgrade'] as const;
export type PrestigeKind = typeof prestigeKinds[number];
export type PrestigeAction = 'buy' | 'equip' | 'unequip';
type Item = { id: string; kind: PrestigeKind; cost: number; ru: string; en: string; tint: string; stat?: string; amount?: number };
export const PRESTIGE: readonly Item[] = [
  { id: 'pr-jade', kind: 'skin', cost: 650, ru: 'Нефритовый осколок', en: 'Jade Shard', tint: '#69ffc0' },
  { id: 'pr-fuchsia', kind: 'skin', cost: 900, ru: 'Розовый кварц', en: 'Rose Quartz', tint: '#ff77ad' },
  { id: 'pr-chrome', kind: 'skin', cost: 1150, ru: 'Лунный хром', en: 'Lunar Chrome', tint: '#d3e2ed' },
  { id: 'pr-tide', kind: 'arena', cost: 1400, ru: 'Подлёдный океан', en: 'Subglacial Ocean', tint: '#58e0d9' },
  { id: 'pr-eclipse', kind: 'arena', cost: 1750, ru: 'Медное затмение', en: 'Copper Eclipse', tint: '#ec976c' },
  { id: 'pr-archive', kind: 'arena', cost: 2100, ru: 'Аметистовый архив', en: 'Amethyst Archive', tint: '#bd8bff' },
  { id: 'pr-ion', kind: 'trail', cost: 900, ru: 'Ионный поток', en: 'Ion Stream', tint: '#47daff' },
  { id: 'pr-ember', kind: 'trail', cost: 1100, ru: 'Шлейф кометы', en: 'Comet Tail', tint: '#ff8b67' },
  { id: 'pr-echo', kind: 'trail', cost: 1300, ru: 'Лиловое эхо', en: 'Violet Echo', tint: '#d587ff' },
  { id: 'pr-coil', kind: 'upgrade', cost: 1250, ru: 'Резонансная катушка', en: 'Resonant Coil', tint: '#8de8ff', stat: 'prestigeCoil', amount: .25 },
  { id: 'pr-shell', kind: 'upgrade', cost: 1400, ru: 'Керамический панцирь', en: 'Ceramic Shell', tint: '#a6e2bb', stat: 'prestigeShell', amount: 18 },
  { id: 'pr-core', kind: 'upgrade', cost: 1550, ru: 'Кинетическое ядро', en: 'Kinetic Core', tint: '#ffbf78', stat: 'prestigeCore', amount: .12 },
];
const find = (id: unknown) => PRESTIGE.find(item => item.id === id);
export type PrestigeFields = {
  resetUnlocks?: string[];
  resetOwned?: string[];
  resetEquipped?: Partial<Record<Exclude<PrestigeKind, 'upgrade'>, string>>;
};
export function readPrestige(m: PrestigeFields): PrestigeFields | null {
  const clean = (value: unknown) => Array.isArray(value) && value.length <= PRESTIGE.length &&
    value.every(id => !!find(id)) && new Set(value).size === value.length;
  const { resetUnlocks: unlocked, resetOwned: owned, resetEquipped: equipped } = m;
  if (unlocked !== undefined && !clean(unlocked) || owned !== undefined && !clean(owned)) return null;
  if (owned?.some(id => !unlocked?.includes(id))) return null;
  if (equipped !== undefined && (!equipped || typeof equipped !== 'object' || Array.isArray(equipped) ||
      Object.entries(equipped).some(([kind, id]) => kind === 'upgrade' || find(id)?.kind !== kind || !owned?.includes(id)))) return null;
  return { ...(unlocked?.length ? { resetUnlocks: [...unlocked] } : {}),
    ...(owned?.length ? { resetOwned: [...owned] } : {}),
    ...(equipped && Object.keys(equipped).length ? { resetEquipped: { ...equipped } } : {}) };
}
export function legacySafePrestige(next: Meta, prior?: Meta | null): Meta {
  const { resetUnlocks: _a, resetOwned: _b, resetEquipped: _c, lastReset, ...m } = next;
  return { ...m, ...(readPrestige(prior ?? {}) ?? {}),
    ...(prior?.lastReset ? { lastReset: prior.lastReset } : lastReset ? { lastReset: { id: lastReset.id, reward: lastReset.reward } } : {}) };
}
export function drawPrestige(m: Meta, randomIndex: (max: number) => number) {
  const unlocked = new Set(m.resetUnlocks);
  const pools = prestigeKinds
    .map(kind => PRESTIGE.filter(item => item.kind === kind && !unlocked.has(item.id)))
    .filter(pool => pool.length > 0);
  if (!pools.length) return [];
  // Choose the category first so categories with more remaining items are not favored.
  const pool = pools[randomIndex(pools.length)];
  return [pool[randomIndex(pool.length)].id];
}
export function applyPrestige(m: Meta, itemId: unknown, action: unknown, spent: number): Meta | null {
  const item = find(itemId);
  if (!item || !m.resetUnlocks?.includes(item.id)) return null;
  const owned = m.resetOwned?.includes(item.id) ?? false;
  if (action === 'buy') {
    if (owned) return m;
    if (m.coins < item.cost || !Number.isSafeInteger(spent + item.cost)) return null;
    return { ...m, coins: m.coins - item.cost, shopSpent: spent + item.cost, resetOwned: [...m.resetOwned ?? [], item.id] };
  }
  if (!owned || item.kind === 'upgrade' || (action !== 'equip' && action !== 'unequip')) return null;
  const equipment = { ...m.resetEquipped };
  if (action === 'equip') {
    if (equipment[item.kind] === item.id) return m;
    equipment[item.kind] = item.id;
  } else {
    if (equipment[item.kind] !== item.id) return m;
    delete equipment[item.kind];
  }
  return { ...m, resetEquipped: equipment };
}
const arenaPalettes: Record<string, [ThemeDef['bg'], ThemeDef['style'], ThemeDef['gridKind']]> = {
  'pr-tide': [['#10343f', '#05222c', '#010b16'], 'ice', 'rings'],
  'pr-eclipse': [['#3a2221', '#231324', '#100812'], 'dunes', 'rings'],
  'pr-archive': [['#332052', '#180c2b', '#080413'], 'void', 'hex'],
};
export function prestigeArena(m: Meta): ThemeDef | null {
  const item = find(m.resetEquipped?.arena);
  const preset = item && arenaPalettes[item.id];
  if (!item || !preset) return null;
  const [bg, style, gridKind] = preset;
  return { id: item.id, name: item.en, desc: '', cost: item.cost, bg, style, gridKind, accent: item.tint,
    grid: item.tint + '22', edge: item.tint + '45', star: item.tint + '99', fog: item.tint + '21', mote: item.tint + '80' };
}
export const prestigeSkin = (m: Meta) => find(m.resetEquipped?.skin)?.tint;
const trails: Record<string, readonly string[]> = {
  'pr-ion': ['#bbfaff', '#47daff', '#566bff'],
  'pr-ember': ['#fff0a8', '#ff9b67', '#fc4367'],
  'pr-echo': ['#ffd4ff', '#d587ff', '#7657e2'],
};
export const prestigeTrail = (m: Meta) => trails[m.resetEquipped?.trail ?? ''];

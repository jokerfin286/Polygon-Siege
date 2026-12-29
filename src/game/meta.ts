import { applyCoreCase, CORE_CASE_PRICE, CORE_CASE_WEIGHT, coreRank, readCoreCollection, type CoreAction, type CoreCollection, type CoreReward } from './cores.ts';
import { SHAPE_ORDER } from './defs.ts';
import { PRESTIGE, applyPrestige, drawPrestige, prestigeArena, prestigeSkin, readPrestige, type PrestigeFields, type PrestigeAction } from './prestige.ts';

/* Persistent meta-progression: coins, shop upgrades, reroll tokens, cosmetics. */

export type GridKind = 'square' | 'hex' | 'diag' | 'rings' | 'none';
export type ArenaStyle = 'stars' | 'void' | 'dunes' | 'bog' | 'ice' | 'ruins' | 'hall';

export interface ThemeDef {
  id: string;
  name: string;
  desc: string;
  cost: number;
  bg: [string, string, string];
  grid: string;
  gridKind: GridKind;
  star: string;
  edge: string;
  accent: string;
  style: ArenaStyle;
  /** drifting ambient mote colour */
  mote: string;
  /** large soft background shapes */
  fog: string;
}

export const THEMES: ThemeDef[] = [
  {
    id: 'nebula', name: 'Nebula', desc: 'Stardust and distant suns', cost: 0,
    bg: ['#101a34', '#0a0f22', '#05070f'], grid: 'rgba(90,140,220,0.075)', gridKind: 'square',
    star: 'rgba(180,215,255,0.5)', edge: 'rgba(56,245,224,0.16)', accent: '#38f5e0',
    style: 'stars', mote: 'rgba(140,200,255,0.5)', fog: 'rgba(60,110,220,0.10)',
  },
  {
    id: 'void', name: 'Deep Void', desc: 'Drifting debris in silence', cost: 0,
    bg: ['#161426', '#0b0a16', '#040309'], grid: 'rgba(150,120,220,0.06)', gridKind: 'none',
    star: 'rgba(210,195,255,0.45)', edge: 'rgba(167,139,250,0.18)', accent: '#a78bfa',
    style: 'void', mote: 'rgba(190,170,255,0.4)', fog: 'rgba(120,80,220,0.10)',
  },
  {
    id: 'sunset', name: 'Solar Flare', desc: 'Heat dunes and rising embers', cost: 1500,
    bg: ['#3d1c22', '#23101a', '#0d0509'], grid: 'rgba(251,146,60,0.07)', gridKind: 'diag',
    star: 'rgba(255,214,170,0.5)', edge: 'rgba(251,146,60,0.22)', accent: '#fb923c',
    style: 'dunes', mote: 'rgba(255,170,80,0.65)', fog: 'rgba(255,120,40,0.11)',
  },
  {
    id: 'toxic', name: 'Toxic Bog', desc: 'Honeycomb mire and gas bubbles', cost: 2200,
    bg: ['#12281f', '#0a1712', '#040a07'], grid: 'rgba(74,222,128,0.075)', gridKind: 'hex',
    star: 'rgba(190,255,205,0.4)', edge: 'rgba(74,222,128,0.22)', accent: '#4ade80',
    style: 'bog', mote: 'rgba(130,255,160,0.5)', fog: 'rgba(40,200,110,0.10)',
  },
  {
    id: 'ice', name: 'Cryo Field', desc: 'Ice shards and drifting snow', cost: 3000,
    bg: ['#122436', '#0a1622', '#04080f'], grid: 'rgba(125,211,252,0.085)', gridKind: 'diag',
    star: 'rgba(225,244,255,0.62)', edge: 'rgba(125,211,252,0.24)', accent: '#7dd3fc',
    style: 'ice', mote: 'rgba(225,245,255,0.75)', fog: 'rgba(90,180,255,0.10)',
  },
  {
    id: 'crimson', name: 'Crimson War', desc: 'Ruins, ash and warning sirens', cost: 4200,
    bg: ['#331017', '#1c0a10', '#0c0406'], grid: 'rgba(255,77,109,0.075)', gridKind: 'square',
    star: 'rgba(255,190,190,0.42)', edge: 'rgba(255,45,85,0.26)', accent: '#ff2d55',
    style: 'ruins', mote: 'rgba(255,140,140,0.45)', fog: 'rgba(220,40,60,0.11)',
  },
  {
    id: 'gold', name: 'Golden Hall', desc: 'Ancient rings and floating pollen', cost: 6000,
    bg: ['#2f2712', '#1a1509', '#0a0803'], grid: 'rgba(250,204,21,0.08)', gridKind: 'rings',
    star: 'rgba(255,240,190,0.6)', edge: 'rgba(250,204,21,0.3)', accent: '#facc15',
    style: 'hall', mote: 'rgba(255,225,130,0.7)', fog: 'rgba(230,180,40,0.11)',
  },
];

export interface ColorDef { id: string; name: string; hex: string; cost: number }

export const COLORS: ColorDef[] = [
  { id: 'teal',   name: 'Teal',    hex: '#38f5e0', cost: 0 },
  { id: 'sky',    name: 'Sky',     hex: '#5ce1ff', cost: 0 },
  { id: 'violet', name: 'Violet',  hex: '#a78bfa', cost: 0 },
  { id: 'lime',   name: 'Lime',    hex: '#a3e635', cost: 0 },
  { id: 'rose',   name: 'Rose',    hex: '#fb7185', cost: 400 },
  { id: 'amber',  name: 'Amber',   hex: '#fbbf24', cost: 400 },
  { id: 'coral',  name: 'Coral',   hex: '#ff7a45', cost: 400 },
  { id: 'pink',   name: 'Magenta', hex: '#f472b6', cost: 800 },
  { id: 'mint',   name: 'Mint',    hex: '#6ee7b7', cost: 800 },
  { id: 'white',  name: 'Pearl',   hex: '#f1f5f9', cost: 1200 },
  { id: 'gold',   name: 'Gold',    hex: '#ffd700', cost: 2000 },
  { id: 'crimson',name: 'Crimson', hex: '#ff2d55', cost: 2000 },
];

// Event rewards deliberately live outside the purchase catalogs above.
export const WINTER_COLOR = { id: 'winter2026-color', name: 'Frostglow', hex: '#b8f4ff' } as const;
export const WINTER_ARENA: ThemeDef = {
  id: 'winter2026-arena', name: 'Polar Night', desc: 'A frozen ring beneath the aurora', cost: 0,
  bg: ['#142747', '#10142f', '#060a18'], grid: 'rgba(126,182,251,0.12)', gridKind: 'rings',
  star: 'rgba(234,248,255,0.66)', edge: 'rgba(176,143,255,0.27)', accent: '#aadbff',
  style: 'ice', mote: 'rgba(229,243,255,0.62)', fog: 'rgba(129,109,245,0.12)',
};

export interface ShopDef {
  id: string;
  name: string;
  icon: string;
  desc: string;
  stat: string;   // maps to engine mods
  per: number;    // amount added per level
  max: number;
  base: number;   // base cost
  suffix?: string;
}

export const SHOP: ShopDef[] = [
  { id: 's_dmg',    name: 'Warhead',     icon: '⚔', stat: 'dmg',    per: 0.08, max: 8, base: 260, desc: 'Start each run with +8% damage', suffix: '%' },
  { id: 's_hp',     name: 'Bulwark',     icon: '🛡', stat: 'hp',     per: 20,   max: 8, base: 240, desc: 'Start with +20 max HP' },
  { id: 's_regen',  name: 'Nanoblood',   icon: '✚', stat: 'regen',  per: 0.5,  max: 6, base: 320, desc: 'Start with +0.5 HP/sec regen' },
  { id: 's_spd',    name: 'Overdrive',   icon: '⛸', stat: 'spd',    per: 0.05, max: 6, base: 270, desc: 'Start with +5% move speed', suffix: '%' },
  { id: 's_crit',   name: 'Targeting',   icon: '✦', stat: 'crit',   per: 0.03, max: 6, base: 360, desc: 'Start with +3% crit chance', suffix: '%' },
  { id: 's_rate',   name: 'Autoloader',  icon: '⚡', stat: 'rate',   per: 0.06, max: 6, base: 360, desc: 'Start with +6% fire rate', suffix: '%' },
  { id: 's_pickup', name: 'Magnet Coil', icon: '🧲', stat: 'pickup', per: 0.25, max: 5, base: 210, desc: 'Start with +25% gem magnet', suffix: '%' },
  { id: 's_xp',     name: 'Neural Link', icon: '📘', stat: 'xpm',    per: 0.08, max: 6, base: 300, desc: 'Start with +8% XP gain', suffix: '%' },
  { id: 's_armor',  name: 'Ablative',    icon: '🧱', stat: 'armor',  per: 1,    max: 5, base: 420, desc: 'Start with +1 armor (flat block)' },
  { id: 's_luck',   name: 'Fortune',     icon: '🍀', stat: 'lucky',  per: 0.35, max: 3, base: 650, desc: 'Better upgrade rarities appear' },
  { id: 's_coin',   name: 'Investor',    icon: '💰', stat: 'coinmul',per: 0.15, max: 5, base: 480, desc: '+15% coins earned per run', suffix: '%' },
];

/* ---------------- reroll tokens (consumable) ---------------- */

/** You may never hold more than this many tokens. */
export const REROLL_MAX = 5;
/** Price of the next token climbs with how many you already hold. */
export function rerollCost(stock: number): number {
  return 300 + Math.max(0, stock) * 120;   // 300 / 420 / 540 / 660 / 780
}

export interface Meta extends PrestigeFields {
  coins: number;
  coreCollection?: CoreCollection;
  colorId: string;
  themeId: string;
  unlockedColors: string[];
  unlockedThemes: string[];
  upgrades: Record<string, number>;
  /** consumable reroll tokens, capped at REROLL_MAX */
  rerollStock: number;
  // Stored with the balance in a single write so a recovery can safely retry.
  lastPayout?: { runId: string; coins: number };
  /** Missing in pre-v2.2 saves; reconstructed from the inventory on first use. */
  shopSpent?: number;
  resetRewards?: Partial<Record<ResetReward, number>>;
  lastReset?: { id: string; reward: ResetReward; unlocks?: string[] };
  // Private cosmetics only. These never enter the ranked start config.
  winter2026?: true; // Medal and permission to use the title.
  winterTrail2026?: true;
  winterTrailEquipped?: true;
  winterColor2026?: true;
  winterArena2026?: true;
  winterColorEquipped?: true;
  winterArenaEquipped?: true;
  winterTitle?: true;
}

const KEY = 'polygon-siege-meta-v1';
const GUEST_GENERATION_KEY = 'polygon-siege-guest-generation-v1';
type GuestGeneration = { id: string; initial: Meta };

function guestGeneration(): GuestGeneration | null {
  const raw = localStorage.getItem(GUEST_GENERATION_KEY);
  if (!raw) return null;
  const entry = JSON.parse(raw) as GuestGeneration;
  if (!entry || !/^[a-z0-9-]{1,80}$/i.test(entry.id) || !entry.initial || entry.initial.lastReset?.id !== entry.id) {
    throw new Error('Invalid guest generation');
  }
  return entry;
}

export function guestHistoryGeneration() {
  return guestGeneration()?.id ?? null;
}

function metaKey(generation: GuestGeneration | null) {
  return generation ? KEY + ':' + generation.id : KEY;
}


export function newMeta(): Meta {
  return {
    coins: 0, colorId: 'teal', themeId: 'nebula',
    unlockedColors: COLORS.filter((c) => c.cost === 0).map((c) => c.id),
    unlockedThemes: THEMES.filter((t) => t.cost === 0).map((t) => t.id),
    upgrades: {},
    rerollStock: 0,
  };
}

export function loadMeta(): Meta {
  const def = newMeta();
  try {
    const generation = guestGeneration();
    const raw = localStorage.getItem(metaKey(generation));
    if (!raw && !generation) return def;
    const m = raw ? JSON.parse(raw) : generation!.initial;
    const upgrades: Record<string, number> = { ...(m.upgrades || {}) };
    // migration: the old permanent "Dice Bay" upgrade is gone — refund as tokens
    let migrated = 0;
    if (upgrades.s_reroll) { migrated = Math.min(REROLL_MAX, upgrades.s_reroll); delete upgrades.s_reroll; }
    return {
      coins: Math.max(0, Math.floor(m.coins || 0)),
      colorId: m.colorId || 'teal',
      themeId: m.themeId || 'nebula',
      unlockedColors: Array.from(new Set([...def.unlockedColors, ...(m.unlockedColors || [])])),
      unlockedThemes: Array.from(new Set([...def.unlockedThemes, ...(m.unlockedThemes || [])])),
      upgrades,
      ...(m.coreCollection ? { coreCollection: readCoreCollection(m.coreCollection) } : {}),
      rerollStock: Math.max(0, Math.min(REROLL_MAX, Math.floor(m.rerollStock ?? migrated))),
      ...(Number.isSafeInteger(m.shopSpent) && m.shopSpent >= 0 ? { shopSpent: m.shopSpent } : {}),
      ...readResetRecord(m),
      ...readPrestige(m),
      ...readWinterRecord(m, false),
      lastPayout: typeof m.lastPayout?.runId === 'string' && Number.isSafeInteger(m.lastPayout.coins) &&
        m.lastPayout.coins >= 0 ? m.lastPayout : undefined,
    };
  } catch { return def; }
}

export function saveMeta(m: Meta, expectedReset = m.lastReset?.id) {
  try {
    // An older tab must not resurrect inventory after another tab reset it.
    const generation = guestGeneration();
    const key = metaKey(generation);
    const raw = localStorage.getItem(key);
    let previous: Meta | undefined = generation?.initial;
    if (raw) {
      try { previous = JSON.parse(raw); } catch { /* replace malformed legacy data */ }
    }
    if (previous?.lastReset && previous.lastReset.id !== expectedReset) return false;
    localStorage.setItem(key, JSON.stringify(preserveWinterMeta(m, previous)));
    return true;
  } catch { return false; }
}

const winterFields = ['winter2026', 'winterTrail2026', 'winterTrailEquipped', 'winterTitle',
  'winterColor2026', 'winterArena2026', 'winterColorEquipped', 'winterArenaEquipped'] as const;
type WinterCosmetics = Pick<Meta, typeof winterFields[number]>;

export function readWinterRecord(m: WinterCosmetics, strict = true): WinterCosmetics | null {
  if (strict && (winterFields.some(key => m[key] !== undefined && m[key] !== true) ||
    (m.winterTitle && !m.winter2026) || (m.winterTrailEquipped && !m.winterTrail2026) ||
    (m.winterColorEquipped && !m.winterColor2026) || (m.winterArenaEquipped && !m.winterArena2026))) return null;
  const result: WinterCosmetics = {};
  if (m.winter2026 === true) {
    result.winter2026 = true;
    if (m.winterTitle === true) result.winterTitle = true;
  }
  if (m.winterTrail2026 === true) {
    result.winterTrail2026 = true;
    if (m.winterTrailEquipped === true) result.winterTrailEquipped = true;
  }
  if (m.winterColor2026 === true) {
    result.winterColor2026 = true;
    if (m.winterColorEquipped === true) result.winterColorEquipped = true;
  }
  if (m.winterArena2026 === true) {
    result.winterArena2026 = true;
    if (m.winterArenaEquipped === true) result.winterArenaEquipped = true;
  }
  return result;
}

// Seasonal rights survive an older copy. Imports and legacy clients cannot choose
// equipment on behalf of a profile that already owns it.
export function preserveWinterMeta(meta: Meta, other: Meta | null | undefined, keepOtherChoices = false): Meta {
  if (!other) return meta;
  const winter2026: true | undefined = meta.winter2026 === true || other.winter2026 === true ? true : undefined;
  const winterTrail2026: true | undefined = meta.winterTrail2026 === true || other.winterTrail2026 === true ? true : undefined;
  const winterTitle = keepOtherChoices && other.winter2026 === true
    ? other.winterTitle === true || undefined : meta.winterTitle;
  const winterTrailEquipped = keepOtherChoices && other.winterTrail2026 === true
    ? other.winterTrailEquipped === true || undefined : meta.winterTrailEquipped;
  const winterColor2026: true | undefined = meta.winterColor2026 === true || other.winterColor2026 === true ? true : undefined;
  const winterArena2026: true | undefined = meta.winterArena2026 === true || other.winterArena2026 === true ? true : undefined;
  const colorChoices = keepOtherChoices && other.winterColor2026 === true ? other : meta;
  const arenaChoices = keepOtherChoices && other.winterArena2026 === true ? other : meta;
  const winterColorEquipped: true | undefined = colorChoices.winterColor2026 === true && colorChoices.winterColorEquipped === true ? true : undefined;
  const winterArenaEquipped: true | undefined = arenaChoices.winterArena2026 === true && arenaChoices.winterArenaEquipped === true ? true : undefined;
  const cosmetics = { winter2026, winterTrail2026, winterTitle, winterTrailEquipped,
    winterColor2026, winterArena2026, winterColorEquipped, winterArenaEquipped };
  return winterFields.some(key => cosmetics[key] !== meta[key]) ? { ...meta, ...cosmetics } : meta;
}

export function shopCost(def: ShopDef, level: number): number {
  return Math.round(def.base * Math.pow(1.62, level));
}

export function getTheme(m: Meta): ThemeDef {
  return THEMES.find((t) => t.id === m.themeId) || THEMES[0];
}

export function getColor(m: Meta): string {
  return (COLORS.find((c) => c.id === m.colorId) || COLORS[0]).hex;
}

export interface StartConfig {
  startCore?: { id: string; rank: number };
  mods: Record<string, number>;
  /** tokens carried into the run — consumed permanently when used */
  rerollTokens: number;
  coinMul: number;
  /** Immutable server-issued moderation policy, omitted on ordinary tickets. */
  botRewardLimit?: true;
  color: string;
  theme: ThemeDef;
}

// Client render-only overlay. The ranked start configuration remains identical.
export function withWinterAppearance(config: StartConfig, meta: Meta): StartConfig {
  const color = prestigeSkin(meta) ?? (meta.winterColor2026 === true && meta.winterColorEquipped === true ? WINTER_COLOR.hex : config.color);
  const theme = prestigeArena(meta) ?? (meta.winterArena2026 === true && meta.winterArenaEquipped === true ? WINTER_ARENA : config.theme);
  return color === config.color && theme === config.theme ? config : { ...config, color, theme };
}

export const PRESTIGE_LOADOUT = 'prestige-upgrades-v1';

const legacyResetMods: Partial<Record<string, readonly [string, number]>> = {
  'pr-coil': ['rate', .04], 'pr-shell': ['hp', 12], 'pr-core': ['dmg', .04],
};

export function buildStartConfig(m: Meta, prestigeUpgrades = true): StartConfig {
  const mods: Record<string, number> = {};
  let coinMul = 1;
  for (const def of SHOP) {
    const lv = m.upgrades[def.id] || 0;
    if (lv <= 0) continue;
    const amt = def.per * lv;
    if (def.stat === 'coinmul') coinMul += amt;
    else mods[def.stat] = (mods[def.stat] || 0) + amt;
  }
  for (const item of PRESTIGE) {
    if (!m.resetOwned?.includes(item.id)) continue;
    const [stat, amount] = prestigeUpgrades ? [item.stat, item.amount] : legacyResetMods[item.id] ?? [];
    if (stat && amount) mods[stat] = (mods[stat] || 0) + amount;
  }
  return {
    mods,
    rerollTokens: Math.max(0, Math.min(REROLL_MAX, m.rerollStock || 0)),
    coinMul,
    color: getColor(m),
    theme: getTheme(m),
  };
}

export function buildCoreStartConfig(m: Meta): StartConfig {
  const start = buildStartConfig(m);
  const c = readCoreCollection(m.coreCollection);
  const rank = coreRank(c.copies[c.equipped]);
  return c.equipped === 'circle' && rank === 1 ? start : { ...start, startCore: { id: c.equipped, rank } };
}

export async function changeGuestCore(action: CoreAction): Promise<{ meta: Meta; reward?: CoreReward } | null> {
  const commit = () => {
    const current = loadMeta();
    const collection = readCoreCollection(current.coreCollection);
    if (action.kind === 'equip') {
      if (!SHAPE_ORDER.includes(action.id) || !collection.copies[action.id]) return null;
      const meta = { ...current, coreCollection: { ...collection, equipped: action.id } };
      return saveMeta(meta) ? { meta } : null;
    }
    if (current.coins < CORE_CASE_PRICE) return null;
    const { collection: next, reward } = applyCoreCase(collection, Math.floor(Math.random() * CORE_CASE_WEIGHT));
    const meta = { ...current, coins: current.coins - CORE_CASE_PRICE, coreCollection: next };
    return saveMeta(meta) ? { meta, reward } : null;
  };
  return globalThis.navigator?.locks ? navigator.locks.request(KEY, commit) : commit();
}

/* Collectible emblems are private cosmetics, never gameplay modifiers. */
export const RESET_REWARDS = ['common', 'rare', 'epic', 'legendary'] as const;
export type ResetReward = typeof RESET_REWARDS[number];

export function readResetRecord(m: Meta): Pick<Meta, 'lastReset' | 'resetRewards'> | null {
  if (m.lastReset === undefined && m.resetRewards === undefined) return {};
  const last = m.lastReset, rewards = m.resetRewards;
  if (!last || typeof last.id !== 'string' || !/^[a-z0-9-]{1,80}$/i.test(last.id) ||
      !RESET_REWARDS.includes(last.reward) || !rewards || typeof rewards !== 'object' ||
      Array.isArray(rewards) || !rewards[last.reward] ||
      !Object.keys(rewards).every(id => RESET_REWARDS.includes(id as ResetReward))) return null;
  const resetRewards: NonNullable<Meta['resetRewards']> = {};
  for (const tier of RESET_REWARDS) {
    const n = rewards[tier];
    if (n === undefined) continue;
    if (!Number.isSafeInteger(n) || n < 1) return null;
    resetRewards[tier] = n;
  }
  if (last.unlocks !== undefined && (!Array.isArray(last.unlocks) || last.unlocks.length > 4 ||
      last.unlocks.some(id => !m.resetUnlocks?.includes(id)) ||
      new Set(last.unlocks.map(id => PRESTIGE.find(i => i.id === id)?.kind)).size !== last.unlocks.length)) return null;
  return { lastReset: { id: last.id, reward: last.reward, ...(last.unlocks?.length ? { unlocks: [...last.unlocks] } : {}) }, resetRewards };
}

export function sameReset(a: Meta, b: Meta) {
  return a.lastReset?.id === b.lastReset?.id && a.lastReset?.reward === b.lastReset?.reward &&
    RESET_REWARDS.every(tier => a.resetRewards?.[tier] === b.resetRewards?.[tier]);
}

// Legacy files did not log purchases. Count every level, each owned item once,
// and only the rerolls still visible; spent pre-v2.2 tokens are unknowable.
function inventoryCost(m: Meta) {
  let total = 0;
  for (const c of COLORS) if (m.unlockedColors.includes(c.id)) total += c.cost;
  for (const t of THEMES) if (m.unlockedThemes.includes(t.id)) total += t.cost;
  for (const item of SHOP) {
    const levels = Math.min(item.max, m.upgrades[item.id] || 0);
    for (let i = 0; i < levels; i++) total += shopCost(item, i);
  }
  for (let i = 0; i < Math.min(REROLL_MAX, m.rerollStock); i++) total += rerollCost(i);
  for (const item of PRESTIGE) if (m.resetOwned?.includes(item.id)) total += item.cost;
  return total;
}

export function shopSpent(m: Meta) {
  return Math.max(m.shopSpent ?? 0, inventoryCost(m));
}

export function canReset(m: Meta) {
  return inventoryCost(m) > 0;
}

export function resetOdds(spent: number): Record<ResetReward, number> {
  if (spent >= 30000) return { common: 30, rare: 35, epic: 25, legendary: 10 };
  if (spent >= 10000) return { common: 45, rare: 32, epic: 18, legendary: 5 };
  if (spent >= 2000) return { common: 62, rare: 26, epic: 10, legendary: 2 };
  return { common: 78, rare: 18, epic: 3, legendary: 1 };
}

export function resetPurchases(m: Meta, id: string, roll: number, randomIndex = (max: number) => Math.floor(Math.random() * max)): Meta | null {
  if (!canReset(m) || id === m.lastReset?.id || !Number.isInteger(roll) || roll < 0 || roll >= 100) return null;
  const odds = resetOdds(shopSpent(m));
  let threshold = 0;
  const reward = RESET_REWARDS.find(tier => roll < (threshold += odds[tier]))!;
  const count = (m.resetRewards?.[reward] ?? 0) + 1;
  if (!Number.isSafeInteger(count)) return null;
  const unlocks = drawPrestige(m, randomIndex);
  const base = newMeta();
  const { resetOwned: _owned, resetEquipped: _equipped, ...retained } = m;
  return {
    ...retained, colorId: base.colorId, themeId: base.themeId, unlockedColors: base.unlockedColors,
    unlockedThemes: base.unlockedThemes, upgrades: {}, rerollStock: 0, shopSpent: 0,
    resetUnlocks: [...m.resetUnlocks ?? [], ...unlocks],
    resetRewards: { ...m.resetRewards, [reward]: count }, lastReset: { id, reward, ...(unlocks.length ? { unlocks } : {}) },
  };
}

export async function resetGuest(expected: Meta, id: string) {
  function commit() {
    const current = loadMeta();
    // Do not exchange a different inventory than the one the player confirmed.
    if (!sameReset(expected, current) || expected.coins !== current.coins ||
        shopSpent(expected) !== shopSpent(current) || expected.rerollStock !== current.rerollStock ||
        JSON.stringify(expected.resetOwned ?? []) !== JSON.stringify(current.resetOwned ?? []) ||
        SHOP.some(d => expected.upgrades[d.id] !== current.upgrades[d.id]) ||
        COLORS.some(c => expected.unlockedColors.includes(c.id) !== current.unlockedColors.includes(c.id)) ||
        THEMES.some(t => expected.unlockedThemes.includes(t.id) !== current.unlockedThemes.includes(t.id))) return null;
    const next = resetPurchases(current, id, Math.floor(Math.random() * 100));
    if (!next || !/^[a-z0-9-]{1,80}$/i.test(id)) return null;
    const cleared = { ...next, coins: 0, lastPayout: undefined };
    try {
      // This is the single commit point. Pre-reset writers only know earlier
      // namespaces, so even an interleaved old write cannot restore balances,
      // history, or checkpoints in the new guest profile.
      const previousGeneration = guestGeneration();
      localStorage.setItem(GUEST_GENERATION_KEY, JSON.stringify({ id, initial: cleared }));
      // Remove only the previous guest namespace after committing the new one.
      // Cleanup errors cannot undo the reset or expose old account checkpoints.
      const suffix = previousGeneration ? ':guest:' + previousGeneration.id : '';
      for (const key of [metaKey(previousGeneration), ...['polygon-siege-scores-v1', 'polygon-siege-best-v1',
        'polygon-siege-pending-result-v1'].map(name => name + suffix)]) {
        try { localStorage.removeItem(key); } catch { /* previous generation stays inaccessible */ }
      }
      return cleared;
    } catch { return null; }
  }
  return globalThis.navigator?.locks ? navigator.locks.request(KEY, commit) : commit();
}

export async function changeGuestPrestige(id: string, action: PrestigeAction) {
  function commit() {
    const m = loadMeta();
    const next = applyPrestige(m, id, action, shopSpent(m));
    return next && (next === m || saveMeta(next)) ? next : null;
  }
  return globalThis.navigator?.locks ? navigator.locks.request(KEY, commit) : commit();
}

export type AppearanceKind = 'skin' | 'arena' | 'trail';

// Apply an ordinary/seasonal purchase or equip and clear the reset override
// together. Each kind is independent. A retry of the same choice costs zero.
export function applyAppearance(m: Meta, kind: unknown, id: unknown): Meta | null {
  if (kind !== 'skin' && kind !== 'arena' && kind !== 'trail') return null;
  const equipment = { ...m.resetEquipped };
  const replaced = !!equipment[kind];
  delete equipment[kind];
  const next = { ...m };
  if (replaced) next.resetEquipped = Object.keys(equipment).length ? equipment : undefined;
  if (kind === 'trail') {
    if (id !== 'winter' && id !== 'none' || id === 'winter' && !m.winterTrail2026) return null;
    const equipped = id === 'winter' ? true : undefined;
    if (!replaced && m.winterTrailEquipped === equipped) return m;
    return { ...next, winterTrailEquipped: equipped };
  }

  const skin = kind === 'skin';
  const winter = skin ? WINTER_COLOR.id : WINTER_ARENA.id;
  const equipped = skin ? m.winterColorEquipped : m.winterArenaEquipped;
  if (id === winter) {
    if (!(skin ? m.winterColor2026 : m.winterArena2026)) return null;
    if (!replaced && equipped) return m;
    return skin ? { ...next, winterColorEquipped: true } : { ...next, winterArenaEquipped: true };
  }

  const item = (skin ? COLORS : THEMES).find(entry => entry.id === id);
  if (!item) return null;
  const unlocked = skin ? m.unlockedColors : m.unlockedThemes;
  const existing = unlocked.includes(item.id);
  if (!replaced && existing && !equipped && (skin ? m.colorId : m.themeId) === item.id) return m;
  if (!existing) {
    const spent = shopSpent(m) + item.cost;
    if (m.coins < item.cost || !Number.isSafeInteger(spent)) return null;
    next.coins = m.coins - item.cost;
    next.shopSpent = spent;
  }
  return skin
    ? { ...next, colorId: item.id, unlockedColors: existing ? unlocked : [...unlocked, item.id], winterColorEquipped: undefined }
    : { ...next, themeId: item.id, unlockedThemes: existing ? unlocked : [...unlocked, item.id], winterArenaEquipped: undefined };
}

export async function changeGuestAppearance(kind: AppearanceKind, id: string) {
  function commit() {
    const current = loadMeta();
    const next = applyAppearance(current, kind, id);
    return next && (next === current || saveMeta(next)) ? next : null;
  }
  return globalThis.navigator?.locks ? navigator.locks.request(KEY, commit) : commit();
}

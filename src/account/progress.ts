import { readCoreCollection } from '../game/cores.ts';
import { readPrestige } from '../game/prestige.ts';
import { COLORS, SHOP, THEMES, REROLL_MAX, newMeta, preserveWinterMeta, readResetRecord, readWinterRecord, type Meta } from '../game/meta.ts';
import { SHAPES } from '../game/defs.ts';
import type { ScoreRow } from '../game/storage.ts';

export interface Progress {
  version: 1;
  meta: Meta;
  scores: ScoreRow[];
  best: number;
}

export interface Player { id: string; login: string }
export type CosmeticTitle = 'admin' | 'creator' | 'beta';
export const isCosmeticTitle = (value: unknown): value is CosmeticTitle =>
  value === 'admin' || value === 'creator' || value === 'beta';

export interface AccountCosmetics { title: CosmeticTitle | null }

export const MAX_ADMIN_CREDIT = 1_000_000;
export type AdminJournalEntry = { kind: 'coins' | 'testRemoved'; at: number; amount?: number };
export type AdminRankingBoard = 'build' | 'archive';
export interface AdminRankRecord {
  testScore: number | null;
  officialScore: number | null;
  testVersion: string | null;
}
export interface AccountAdmin extends AdminRankRecord {
  enabled: boolean;
  recent: AdminJournalEntry[];
  archive?: AdminRankRecord;
}

export interface Account {
  user: Player;
  revision: number;
  updatedAt: number;
  progress: Progress | null;
  resetEpoch?: string;
  coreCaseRevision?: number;
  riftCreditRevision?: number;
  freeCoreCases?: number;
  coreMilestoneRevision?: number;
  cosmetics?: AccountCosmetics;
  admin?: AccountAdmin;
  playerManagement?: true;
  betaMedal?: true;
  botMedal?: true;
  profilePublic?: boolean;
}

export const loginPattern = /^[\p{L}\p{N}][\p{L}\p{N}_-]{2,19}$/u;
export const passwordMin = 12;
export const passwordMax = 128;
export const maxSaveBytes = 32 * 1024;
export const CORE_SCORE_MILESTONES = [100_000, 250_000, 500_000, 1_000_000] as const;

export function blankProgress(): Progress {
  return { version: 1, meta: newMeta(), scores: [], best: 0 };
}

export function hasProgress(p: Progress) {
  const m = p.meta;
  return !!(p.best || p.scores.length || m.coins || m.rerollStock || Object.values(m.upgrades).some(Boolean)
    || m.lastReset || m.shopSpent || m.winter2026 === true || m.winterTrail2026 === true || m.winterColor2026 === true || m.winterArena2026 === true || m.colorId !== 'teal' || m.themeId !== 'nebula'
    || (m.coreCollection && (m.coreCollection.equipped !== 'circle' || Object.entries(m.coreCollection.copies).some(([id, n]) => n > (id === 'circle' ? 1 : 0))))
    || COLORS.some(c => c.cost && m.unlockedColors.includes(c.id))
    || THEMES.some(t => t.cost && m.unlockedThemes.includes(t.id)));
}

function count(n: unknown, max = Number.MAX_SAFE_INTEGER): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= max;
}
function isId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-z0-9-]{1,80}$/i.test(id);
}

function unlocks(input: unknown, defs: { id: string; cost: number }[]) {
  if (!Array.isArray(input) || input.length > defs.length ||
    !input.every(id => defs.some(d => d.id === id))) return null;
  return defs.filter(d => !d.cost || input.includes(d.id)).map(d => d.id);
}

// Keep only supported fields when importing a file or accepting a cloud save.
// This checks the format of a personal save. It does not certify competitive scores.
export function readProgress(input: unknown): Progress | null {
  const p = input as Progress;
  if (p?.version !== 1 || !count(p.best) || !Array.isArray(p.scores) || p.scores.length > 10) return null;
  const m = p.meta;
  if (!m || !count(m.coins) || !count(m.rerollStock, REROLL_MAX) || !m.upgrades ||
      typeof m.upgrades !== 'object' || Array.isArray(m.upgrades)) return null;
  const unlockedColors = unlocks(m.unlockedColors, COLORS);
  const unlockedThemes = unlocks(m.unlockedThemes, THEMES);
  if (!unlockedColors?.includes(m.colorId) || !unlockedThemes?.includes(m.themeId)) return null;
  const upgrades: Record<string, number> = {};
  for (const [id, level] of Object.entries(m.upgrades)) {
    const item = SHOP.find(u => u.id === id);
    if (!item || !count(level, item.max)) return null;
    if (level) upgrades[id] = level;
  }
  const meta: Meta = {
    coins: m.coins, colorId: m.colorId, themeId: m.themeId,
    unlockedColors, unlockedThemes, upgrades, rerollStock: m.rerollStock,
  };
  if (m.coreCollection !== undefined) meta.coreCollection = readCoreCollection(m.coreCollection);
  const prestige = readPrestige(m);
  if (!prestige) return null;
  Object.assign(meta, prestige);
  const record = readResetRecord(m);
  if (!record) return null;
  Object.assign(meta, record);
  if (m.shopSpent !== undefined) {
    if (!count(m.shopSpent)) return null;
    meta.shopSpent = m.shopSpent;
  }
  const winter = readWinterRecord(m);
  if (!winter) return null;
  Object.assign(meta, winter);
  if (m.lastPayout != null) {
    if (!isId(m.lastPayout.runId) || !count(m.lastPayout.coins)) return null;
    meta.lastPayout = { runId: m.lastPayout.runId, coins: m.lastPayout.coins };
  }
  const scores: ScoreRow[] = [];
  for (const row of p.scores) {
    if (!row || !count(row.score) || !count(row.level) || !row.level || !count(row.kills) ||
        !Number.isFinite(row.time) || row.time < 0 || !count(row.date) ||
        typeof row.shape !== 'string' || !Object.prototype.hasOwnProperty.call(SHAPES, row.shape) ||
        (row.runId != null && !isId(row.runId))) return null;
    const { score, level, time, shape, kills, date, runId } = row;
    scores.push({ name: 'YOU', score, level, time, shape, kills, date, ...(runId ? { runId } : {}) });
  }
  scores.sort((a, b) => b.score - a.score);
  return { version: 1, meta, scores, best: Math.max(p.best, scores[0]?.score ?? 0) };
}

// Merge rights without merging balances or scores. Keep current equipment
// choices only when applying an imported copy or a legacy format/snapshot.
export function preserveWinter(progress: Progress, other: Progress | null, keepOtherChoices = false): Progress {
  const meta = preserveWinterMeta(progress.meta, other?.meta, keepOtherChoices);
  return meta === progress.meta ? progress : { ...progress, meta };
}


// Cloud-owned core rights are never imported or taken from a client snapshot.
export function preserveCoreCollection(progress: Progress, server: Progress | null): Progress {
  if (progress.meta.coreCollection === server?.meta.coreCollection) return progress;
  const { coreCollection: _untrusted, ...meta } = progress.meta;
  const trusted = server?.meta.coreCollection;
  return { ...progress, meta: trusted === undefined ? meta : { ...meta, coreCollection: readCoreCollection(trusted) } };
}

import { CORE_CASE_TABLE, type CoreReward, type CoreAction } from '../game/cores.ts';
import type { AppearanceKind } from '../game/meta.ts';
import { RESET_UNLOCK_TERMS, type PrestigeAction } from '../game/prestige.ts';
import { CORE_SCORE_MILESTONES, MAX_ADMIN_CREDIT, isCosmeticTitle, readProgress, type Account, type AccountAdmin, type AdminRankRecord, type AdminRankingBoard, type AdminJournalEntry, type CosmeticTitle, type Progress } from './progress.ts';

export class AccountError extends Error {
  code: string;
  latest?: Account;
  constructor(code: string, latest?: Account) {
    super(code);
    this.code = code;
    this.latest = latest;
  }
}

export function codeOf(error: unknown) {
  return error instanceof AccountError ? error.code : 'unavailable';
}

export interface Credentials {
  login: string;
  password: string;
  remember: boolean;
  profilePublic?: boolean;
}

function readRankRecord(value: unknown): AdminRankRecord | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const { testScore, officialScore, testVersion } = value as AdminRankRecord;
  const validScore = (score: number | null) => score === null || (Number.isSafeInteger(score) && score >= 0);
  if (!validScore(testScore) || !validScore(officialScore) ||
      (testScore === null ? testVersion !== null :
        typeof testVersion !== 'string' || !/^[a-z0-9._~-]{16,128}$/i.test(testVersion))) return undefined;
  return { testScore, officialScore, testVersion };
}

function readAdmin(value: unknown): AccountAdmin | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const { enabled, recent, archive: rawArchive } = value as AccountAdmin;
  const scores = readRankRecord(value);
  const archive = readRankRecord(rawArchive);
  if (!scores || typeof enabled !== 'boolean' || !Array.isArray(recent) || recent.length > 12) return undefined;
  const entries: AdminJournalEntry[] = [];
  for (const item of recent) {
    if (!item || !Number.isSafeInteger(item.at) || item.at < 0 ||
        (item.kind !== 'coins' && item.kind !== 'testRemoved')) return undefined;
    if (item.kind === 'coins') {
      if (!Number.isSafeInteger(item.amount) || item.amount! < 1 || item.amount! > MAX_ADMIN_CREDIT) return undefined;
      entries.push({ kind: item.kind, at: item.at, amount: item.amount });
    } else entries.push({ kind: item.kind, at: item.at });
  }
  return { enabled, recent: entries, ...scores, ...(archive?.testVersion ? { archive } : {}) };
}

export function checkAccount(data: Account): Account {
  if (!data?.user || typeof data.user.login !== 'string' || typeof data.user.id !== 'string' ||
      !Number.isSafeInteger(data.revision) || data.revision < 0 || !Number.isFinite(data.updatedAt) ||
      (data.riftCreditRevision !== undefined && (!Number.isSafeInteger(data.riftCreditRevision) ||
        data.riftCreditRevision <= 0 || data.riftCreditRevision > (data.coreCaseRevision ?? 0))) ||
      (data.coreCaseRevision !== undefined && (!Number.isSafeInteger(data.coreCaseRevision) ||
        data.coreCaseRevision <= 0 || data.coreCaseRevision > data.revision))) {
    throw new AccountError('unavailable');
  }
  const maximumCases = CORE_SCORE_MILESTONES.length;
  const cases = data.freeCoreCases ?? 0;
  const milestoneRevision = data.coreMilestoneRevision ?? 0;
  if (!Number.isInteger(cases) || cases < 0 || cases > maximumCases ||
      !Number.isInteger(milestoneRevision) || milestoneRevision < 0 || milestoneRevision > maximumCases * 2 ||
      milestoneRevision < cases || (milestoneRevision - cases) % 2 !== 0 ||
      (milestoneRevision + cases) / 2 > maximumCases) throw new AccountError('unavailable');
  const botMedal: true | undefined = data.botMedal === true ? true : undefined;
  const title = data.cosmetics?.title;
  const betaMedal: true | undefined = data.betaMedal === true ? true : undefined;
  const cosmetics = title === null || (isCosmeticTitle(title) && (!betaMedal || title === 'beta')) ? { title } : undefined;
  const profilePublic = data.profilePublic === true;
  const admin = readAdmin(data.admin);
  if (!data.revision && data.progress === null) return { ...data, cosmetics, betaMedal, botMedal, profilePublic, admin };
  const progress = readProgress(data.progress);
  if (!progress || (data.resetEpoch !== undefined &&
      (typeof data.resetEpoch !== 'string' || !/^[a-z0-9-]{1,80}$/i.test(data.resetEpoch) ||
       (progress.meta.lastReset !== undefined && progress.meta.lastReset.id !== data.resetEpoch)))) throw new AccountError('badSave');
  return { ...data, progress, cosmetics, betaMedal, botMedal, profilePublic, admin };
}

export async function request(path: string, body: object, signal?: AbortSignal) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  else signal?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(() => controller.abort(), path === 'runs/finish' || path === 'winter/finish' ? 100_000 : 9000);
  try {
    const response = await fetch('/api/' + path, {
      method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
      headers: { 'Content-Type': 'application/json', 'X-Polygon': '1' },
      body: JSON.stringify(body), signal: controller.signal, keepalive: path === 'progress',
    });
    const data = await response.json();
    if (!response.ok) throw new AccountError(data.error || 'unavailable', data.latest && checkAccount(data.latest));
    return data;
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', cancel); }
}

export const api = {
  async session() { return checkAccount(await request('session', {})); },
  async authenticate(mode: 'login' | 'register', credentials: Credentials) {
    return checkAccount(await request(mode, credentials));
  },
  async save(userId: string, revision: number, progress: Progress, resetEpoch = progress.meta.lastReset?.id ?? null, coreCaseRevision = 0) {
    return checkAccount(await request('progress', {
      userId, revision, progress, winterChoices: 2, riftWalletVersion: 1, resetEpoch, ...(coreCaseRevision ? { coreCaseRevision } : {}),
    }));
  },
  async changeCore(userId: string, revision: number, action: CoreAction): Promise<{ account: Account; reward?: CoreReward }> {
    const data = await request('shop/core', { userId, revision, ...action });
    const account = checkAccount(data?.account);
    if (action.kind === 'equip') {
      if ((account.progress?.meta.coreCollection?.equipped ?? 'circle') !== action.id) throw new AccountError('unavailable');
      return { account };
    }
    const reward = data?.reward as CoreReward | undefined;
    if (!reward || !CORE_CASE_TABLE.some(entry => entry.id === reward.id) ||
        !Number.isInteger(reward.rank) || reward.rank < 1 || reward.rank > 3 || typeof reward.duplicate !== 'boolean') {
      throw new AccountError('unavailable');
    }
    return { account, reward };
  },
  async updateAppearance(userId: string, revision: number, kind: AppearanceKind, itemId: string) {
    return checkAccount(await request('shop/appearance', { userId, revision, kind, itemId }));
  },
  async updatePrestige(userId: string, revision: number, itemId: string, action: PrestigeAction) {
    return checkAccount(await request('shop/prestige', { userId, revision, itemId, action }));
  },
  async resetShop(userId: string, revision: number, requestId: string) {
    return checkAccount(await request('shop/reset', { userId, revision, requestId, confirmReset: RESET_UNLOCK_TERMS }));
  },
  async setCosmeticTitle(userId: string, title: CosmeticTitle | null) {
    return checkAccount(await request('profile/cosmetic-title', { userId, title }));
  },
  async setProfileVisibility(userId: string, isPublic: boolean) {
    return checkAccount(await request('profile/visibility', { userId, public: isPublic }));
  },
  async setAdminEnabled(userId: string, enabled: boolean) {
    return checkAccount(await request('profile/admin/enable', { userId, enabled }));
  },
  async adminCredit(userId: string, revision: number, amount: number, requestId: string) {
    return checkAccount(await request('profile/admin/coins', { userId, revision, amount, requestId }));
  },
  async adminRemoveTest(userId: string, testVersion: string, requestId: string, board: AdminRankingBoard = 'build') {
    return checkAccount(await request('profile/admin/remove-test', {
      userId, testVersion, requestId, ...(board === 'archive' ? { board } : {}),
    }));
  },
  async logout(userId: string) { await request('logout', { userId }); },
};

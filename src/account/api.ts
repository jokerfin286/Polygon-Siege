import { isCosmeticTitle, readProgress, type Account, type CosmeticTitle, type Progress } from './progress.ts';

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

export function checkAccount(data: Account): Account {
  if (!data?.user || typeof data.user.login !== 'string' || typeof data.user.id !== 'string' ||
      !Number.isSafeInteger(data.revision) || data.revision < 0 || !Number.isFinite(data.updatedAt)) {
    throw new AccountError('unavailable');
  }
  const title = data.cosmetics?.title;
  const betaMedal: true | undefined = data.betaMedal === true ? true : undefined;
  const cosmetics = title === null || (isCosmeticTitle(title) && (!betaMedal || title === 'beta')) ? { title } : undefined;
  const profilePublic = data.profilePublic === true;
  if (!data.revision && data.progress === null) return { ...data, cosmetics, betaMedal, profilePublic };
  const progress = readProgress(data.progress);
  if (!progress) throw new AccountError('badSave');
  return { ...data, progress, cosmetics, betaMedal, profilePublic };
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
  async save(userId: string, revision: number, progress: Progress) {
    return checkAccount(await request('progress', { userId, revision, progress, winterChoices: 2 }));
  },
  async resetShop(userId: string, revision: number, requestId: string) {
    return checkAccount(await request('shop/reset', { userId, revision, requestId }));
  },
  async setCosmeticTitle(userId: string, title: CosmeticTitle | null) {
    return checkAccount(await request('profile/cosmetic-title', { userId, title }));
  },
  async setProfileVisibility(userId: string, isPublic: boolean) {
    return checkAccount(await request('profile/visibility', { userId, public: isPublic }));
  },
  async logout(userId: string) { await request('logout', { userId }); },
};

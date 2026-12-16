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
}

export function checkAccount(data: Account): Account {
  if (!data?.user || typeof data.user.login !== 'string' || typeof data.user.id !== 'string' ||
      !Number.isSafeInteger(data.revision) || data.revision < 0 || !Number.isFinite(data.updatedAt)) {
    throw new AccountError('unavailable');
  }
  const title = data.cosmetics?.title;
  const cosmetics = title === null || isCosmeticTitle(title) ? { title } : undefined;
  if (!data.revision && data.progress === null) return { ...data, cosmetics };
  const progress = readProgress(data.progress);
  if (!progress) throw new AccountError('badSave');
  return { ...data, progress, cosmetics };
}

export async function request(path: string, body: object) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), path === 'runs/finish' ? 100_000 : 9000);
  try {
    const response = await fetch('/api/' + path, {
      method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
      headers: { 'Content-Type': 'application/json', 'X-Polygon': '1' },
      body: JSON.stringify(body), signal: controller.signal, keepalive: path === 'progress',
    });
    const data = await response.json();
    if (!response.ok) throw new AccountError(data.error || 'unavailable', data.latest && checkAccount(data.latest));
    return data;
  } finally { clearTimeout(timer); }
}

export const api = {
  async session() { return checkAccount(await request('session', {})); },
  async authenticate(mode: 'login' | 'register', credentials: Credentials) {
    return checkAccount(await request(mode, credentials));
  },
  async save(userId: string, revision: number, progress: Progress) {
    return checkAccount(await request('progress', { userId, revision, progress, winterChoices: 1 }));
  },
  async resetShop(userId: string, revision: number, requestId: string) {
    return checkAccount(await request('shop/reset', { userId, revision, requestId }));
  },
  async setCosmeticTitle(userId: string, title: CosmeticTitle | null) {
    return checkAccount(await request('profile/cosmetic-title', { userId, title }));
  },
  async logout(userId: string) { await request('logout', { userId }); },
};

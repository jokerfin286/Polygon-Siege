import { sameReset } from '../game/meta.ts';
import { hasProgress, preserveWinter, type Progress } from './progress.ts';

declare const __ACCOUNT_SITE__: string;
export const accountSite = typeof __ACCOUNT_SITE__ === 'string' ? __ACCOUNT_SITE__ : '';
export const pages = new URL('https://jokerfin286.github.io/Polygon-Siege/');
export const transferUrl = pages.href + '?transfer=1';

export function migrationRoute(url: URL, site: string, legacy: () => boolean) {
  if (!site || url.origin !== pages.origin || site === url.origin ||
      ![pages.pathname, pages.pathname + 'index.html'].includes(url.pathname)) return null;
  if (url.searchParams.get('transfer') === '1') return 'transfer';
  if (url.searchParams.get('guest') === '1') return null;
  // Only a hint crosses origins on navigation. No save, name or session in URLs.
  return site + '/' + (legacy() ? '#from-pages' : '');
}

// Purchases and currency come from one chosen save. Keep the highest personal
// scores across both devices, including older rows that predate run IDs.
export function importProgress(current: Progress, chosen: Progress): Progress {
  if (!hasProgress(current)) return chosen;
  if (current.meta.lastReset && !sameReset(current.meta, chosen.meta)) return current;
  const seen = new Set<string>();
  const scores = [...current.scores, ...chosen.scores].sort((a, b) => b.score - a.score).filter(row => {
    const key = row.runId ?? JSON.stringify([row.date, row.score, row.time, row.level, row.shape, row.kills]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 10);
  return preserveWinter({ ...chosen, scores, best: Math.max(chosen.best, current.best) }, current, true);
}

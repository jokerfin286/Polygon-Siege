import { RESET_REWARDS } from '../src/game/meta.ts';
import { isCosmeticTitle, readProgress } from '../src/account/progress.ts';

const UTC_DAY_MS = 86_400_000;
const maxDate = 8_640_000_000_000_000;
const ownerMedals = ['owner-admin', 'owner-creator', 'owner-beta'];

export function awardedCosmeticMedalKinds(ownerEligible, betaEligible) {
  return ownerEligible ? ownerMedals : betaEligible ? ['owner-beta'] : [];
}

function readStoredProgress(json) {
  try { return json ? readProgress(JSON.parse(json)) : null; }
  catch { return null; }
}

export function projectPublicProfile(json, ownerEligible, selectedTitle, betaEligible = false, botEligible = false) {
  const progress = readStoredProgress(json);
  const meta = progress?.meta;
  const title = (ownerEligible && isCosmeticTitle(selectedTitle)) || (betaEligible && selectedTitle === 'beta') ? selectedTitle
    : meta?.winter2026 && meta.winterTitle ? 'winter' : null;
  const medals = awardedCosmeticMedalKinds(ownerEligible, betaEligible).map(kind => ({ kind }));
  if (botEligible) medals.push({ kind: 'bot' });
  if (meta?.winter2026) medals.push({ kind: 'winter' });
  if (meta?.winterTrail2026) medals.push({ kind: 'trail' });
  for (const kind of RESET_REWARDS) {
    if ((meta?.resetRewards?.[kind] ?? 0) > 0) medals.push({ kind });
  }

  const runs = [];
  for (const { score, shape, level, time, date } of progress?.scores ?? []) {
    const ms = Math.round(time * 1000);
    if (!Number.isSafeInteger(ms)) continue;
    // Publish the day, never the underlying time of play.
    const day = date > 0 && date <= maxDate ? Math.floor(date / UTC_DAY_MS) * UTC_DAY_MS : 0;
    runs.push({ score, shape, level, ms, date: day });
    if (runs.length === 3) break;
  }
  return { title, medals, runs };
}

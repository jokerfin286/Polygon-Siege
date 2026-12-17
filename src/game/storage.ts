import { SHAPES } from './defs.ts';
import { guestHistoryGeneration, loadMeta, saveMeta, type Meta } from './meta.ts';

export interface ScoreRow {
  runId?: string;
  name: string;
  score: number;
  level: number;
  time: number;
  shape: string;
  kills: number;
  date: number;
}

export interface RunResult extends ScoreRow {
  runId: string;
  coins: number;
}

const KEY = 'polygon-siege-scores-v1';
const PENDING_KEY = 'polygon-siege-pending-result-v1';
const MUTE_KEY = 'polygon-siege-muted-v1';
const SHAKE_KEY = 'polygon-siege-shake-v1';
const BEST_KEY = 'polygon-siege-best-v1';

function guestKey(key: string, generation = guestHistoryGeneration()) {
  return generation ? key + ':guest:' + generation : key;
}


export function loadScores(): ScoreRow[] {
  try { return readGuestScores(guestHistoryGeneration()); } catch { return []; }
}

function readGuestScores(generation: string | null): ScoreRow[] {
  try {
    const raw = localStorage.getItem(guestKey(KEY, generation));
    if (!raw) return [];
    const rows = JSON.parse(raw);
    if (!Array.isArray(rows)) return [];
    return rows.filter(validScore).slice(0, 10);
  } catch { return []; }
}

function validScore(r: ScoreRow): boolean {
  return !!r &&
    typeof r.shape === 'string' && Object.prototype.hasOwnProperty.call(SHAPES, r.shape) &&
    Number.isFinite(r.time) && r.time >= 0 && r.level > 0 &&
    [r.score, r.kills, r.level].every(n => Number.isSafeInteger(n) && n >= 0);
}

function validResult(r: RunResult): boolean {
  return validScore(r) && typeof r.runId === 'string' && r.runId.length > 0 && r.name === 'YOU' &&
    [r.coins, r.date].every(n => Number.isSafeInteger(n) && n >= 0);
}

// Only the earned result is needed for a payout. The size stays constant even
// in long runs with hundreds of entities on screen.
function pendingKey(owner?: string, accountGeneration?: string | null) {
  return owner ? PENDING_KEY + ':' + owner + (accountGeneration ? ':' + accountGeneration : '') : guestKey(PENDING_KEY);
}

export function savePendingResult(result: RunResult, owner?: string, expectedResetId?: string | null): boolean {
  if (!validResult(result)) return false;
  try {
    const generation = owner ? null : guestHistoryGeneration();
    if (!owner && expectedResetId !== undefined && generation && generation !== expectedResetId) return false;
    const key = owner ? pendingKey(owner, expectedResetId) : guestKey(PENDING_KEY, generation);
    localStorage.setItem(key, JSON.stringify(result));
    return true;
  }
  catch { return false; }
}

export function loadPendingResult(owner?: string, accountGeneration?: string | null): RunResult | null {
  try {
    const raw = localStorage.getItem(pendingKey(owner, accountGeneration));
    if (!raw) return null;
    const result = JSON.parse(raw);
    return validResult(result) ? result : null;
  } catch { return null; }
}

export function clearPendingResult(runId: string, owner?: string, accountGeneration?: string | null) {
  try {
    if (loadPendingResult(owner, accountGeneration)?.runId === runId) localStorage.removeItem(pendingKey(owner, accountGeneration));
  } catch { /* a retry is safe for the same payout */ }
}

// Guest and account results use exactly the same scoring and payout rules.
export function addResult(result: RunResult, profile: Meta, rows: ScoreRow[], previousBest: number) {
  const { coins, ...row } = result;
  const previous = rows.find(s => s.runId === row.runId);
  const scores = rows.filter(s => s.runId !== row.runId);
  scores.push(previous && previous.score > row.score ? previous : row);
  scores.sort((a, b) => b.score - a.score);
  scores.length = Math.min(scores.length, 10);
  const best = Math.max(previousBest, scores[0].score);
  const paid = profile.lastPayout?.runId === row.runId ? profile.lastPayout.coins : 0;
  const credit = Math.max(0, coins - paid);
  const meta = {
    ...profile,
    coins: profile.coins + credit,
    lastPayout: { runId: row.runId, coins: Math.max(paid, coins) },
  };
  return { meta, scores, best, credit };
}

export function settleResult(result: RunResult, profile: Meta = loadMeta()) {
  let generation: string | null;
  try { generation = guestHistoryGeneration(); }
  catch { return { meta: profile, scores: [], best: 0, credit: 0, saved: false }; }
  if (generation && profile.lastReset?.id !== generation) {
    return { meta: loadMeta(), scores: loadScores(), best: loadBest(), credit: 0, saved: false };
  }
  const { meta, scores, best, credit } = addResult(result, profile, readGuestScores(generation), readGuestBest(generation));
  let saved = false;
  try {
    localStorage.setItem(guestKey(KEY, generation), JSON.stringify(scores));
    localStorage.setItem(guestKey(BEST_KEY, generation), String(best));
    saved = saveMeta(meta);
    if (saved) clearPendingResult(result.runId);
  } catch { /* keep the pending result available for retry */ }
  return { meta, scores, best, credit, saved };
}

export function clearScores() {
  try { localStorage.removeItem(guestKey(KEY)); } catch { /* ignore */ }
}

export function importGuest(meta: Meta, scores: ScoreRow[], best: number): boolean {
  try {
    const generation = guestHistoryGeneration();
    const scoresKey = guestKey(KEY, generation), bestKey = guestKey(BEST_KEY, generation);
    const old = [scoresKey, bestKey].map(key => [key, localStorage.getItem(key)] as const);
    try {
      localStorage.setItem(scoresKey, JSON.stringify(scores));
      localStorage.setItem(bestKey, String(best));
      if (saveMeta(meta)) return true;
    } catch { /* restore old records if the import cannot be persisted */ }
    for (const [key, value] of old) {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    }
  } catch { /* storage blocked */ }
  return false;
}

export function loadBest(): number {
  try { return readGuestBest(guestHistoryGeneration()); } catch { return 0; }
}
function readGuestBest(generation: string | null): number {
  try { return parseInt(localStorage.getItem(guestKey(BEST_KEY, generation)) || '0', 10) || 0; } catch { return 0; }
}

export function loadMuted(): boolean {
  try { return localStorage.getItem(MUTE_KEY) === '1'; } catch { return false; }
}

export function saveMuted(m: boolean) {
  try { localStorage.setItem(MUTE_KEY, m ? '1' : '0'); } catch { /* ignore */ }
}

export function loadShakeEnabled(): boolean {
  try { return localStorage.getItem(SHAKE_KEY) !== '0'; } catch { return true; }
}

export function saveShakeEnabled(enabled: boolean) {
  try { localStorage.setItem(SHAKE_KEY, enabled ? '1' : '0'); } catch { /* session only */ }
}

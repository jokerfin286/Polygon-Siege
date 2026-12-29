import { codeOf, request } from '../account/api.ts';
import { CORE_SCORE_MILESTONES } from '../account/progress.ts';
import type { CloudSave } from '../account/sync.ts';
import { PRESTIGE_LOADOUT, type StartConfig } from '../game/meta.ts';
import type { RunResult } from '../game/storage.ts';
import { adminTestRules, buildMainRules, summary, type Proof, type Ticket } from './run.ts';

export type RankStatus = 'pending' | 'worldRecord' | 'best' | 'verified' | 'retry' | 'rejected' | 'limit'
  | 'adminPrivate' | 'adminPublished' | 'adminKept' | 'adminUnverified';

export interface RankedTicket extends Ticket { config: StartConfig }

export async function startRanked(cloud: CloudSave): Promise<RankedTicket> {
  await cloud.flush();
  if (cloud.dirty || !cloud.progress) throw new Error('Pending profile');
  const revision = cloud.snapshotRevision;
  const ticket = await request('runs/start', {
    userId: cloud.user.id, mode: 'main', rules: buildMainRules, revision, loadout: PRESTIGE_LOADOUT,
  });
  if (ticket?.rules !== buildMainRules || !ticket.config || typeof ticket.runId !== 'string' || !ticket.runId || !Number.isInteger(ticket.seed)) {
    throw new Error('Invalid ticket');
  }
  return { runId: ticket.runId, seed: ticket.seed, rules: ticket.rules, config: ticket.config,
    ...(ticket.adminAllowed === true && ticket.adminRules === adminTestRules ? { adminAllowed: true, adminRules: ticket.adminRules } : {}) };
}

export interface RankReceiptContext {
  board: 'build' | 'archive';
  score: number;
  coreMilestones?: readonly number[];
  riftBonusCoins?: number;
  verifiedRunCoins?: number;
}

// Keep action logs outside the save and its payout queue. An unavailable leaderboard
// or a full log must never stop a player from earning their personal rewards.
export class Submissions {
  private readonly userId: string;
  private prefix = '';
  private checkpointKey = '';
  private generation: string | null | undefined;
  private readonly queue = new Map<string, Proof>();
  private sending = false;
  private status: (s: RankStatus, runId: string, context?: RankReceiptContext) => void;

  constructor(userId: string, status: (s: RankStatus, runId: string, context?: RankReceiptContext) => void, generation: string | null = null) {
    this.userId = userId;
    this.status = status;
    this.useGeneration(generation);
  }

  useGeneration(generation: string | null) {
    if (this.generation === generation) return;
    this.generation = generation;
    this.queue.clear();
    const prefix = 'polygon-siege-finish-v1:' + this.userId + ':';
    const suffix = generation ? ':reset:' + generation : '';
    this.prefix = prefix + (generation ? 'reset:' + generation + ':' : '');
    this.checkpointKey = 'polygon-siege-replay-v1:' + this.userId + suffix;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key?.startsWith(this.prefix)) continue;
        const proof = this.read(key);
        if (proof && this.prefix + proof.runId === key) this.queue.set(proof.runId, proof);
      }
    } catch { /* in-memory retry still works */ }
  }

  private read(key: string): Proof | null {
    try { return JSON.parse(localStorage.getItem(key) || 'null'); }
    catch { return null; }
  }

  checkpoint(proof: Proof) {
    try { localStorage.setItem(this.checkpointKey, JSON.stringify(proof)); }
    catch { /* the smaller game checkpoint takes priority */ }
  }

  forgetCheckpoint(runId: string) {
    try {
      if (this.read(this.checkpointKey)?.runId === runId) localStorage.removeItem(this.checkpointKey);
    } catch { /* a blocked store has no recoverable trail */ }
  }

  finish(result: RunResult, current?: Proof | null) {
    const proof = current === undefined ? this.read(this.checkpointKey) : current;
    if (!proof || proof.runId !== result.runId ||
        JSON.stringify(proof.outcome) !== JSON.stringify(summary(result))) return;
    this.queue.set(result.runId, proof);
    try {
      if (this.read(this.checkpointKey)?.runId === result.runId) localStorage.removeItem(this.checkpointKey);
      localStorage.setItem(this.prefix + result.runId, JSON.stringify(proof));
    } catch { /* try sending from memory */ }
    void this.retry();
  }

  async retry() {
    if (this.sending || !this.queue.size) return;
    this.sending = true;
    const generation = this.generation;
    try {
      for (const [runId, proof] of this.queue) {
        this.status('pending', runId);
        try {
          const receipt = await request('runs/finish', { ...proof, mode: 'main', userId: this.userId });
          if (generation !== this.generation) return;
          const milestones = receipt?.coreMilestones;
          if (!receipt || typeof receipt.accepted !== 'boolean' ||
              typeof receipt.worldRecord !== 'boolean' || typeof receipt.personalBest !== 'boolean' ||
              (receipt.board !== undefined && receipt.board !== 'build' && receipt.board !== 'archive') ||
              (!receipt.accepted && (receipt.worldRecord || receipt.personalBest)) ||
              (receipt.verifiedRunCoins !== undefined && (!receipt.accepted || receipt.adminTest || receipt.board !== 'build' ||
                receipt.riftBonusCoins !== undefined || !Number.isSafeInteger(receipt.verifiedRunCoins) || receipt.verifiedRunCoins <= 0)) ||
              (receipt.riftBonusCoins !== undefined && (!receipt.accepted || receipt.adminTest || receipt.board !== 'build' ||
                !Number.isSafeInteger(receipt.riftBonusCoins) || receipt.riftBonusCoins <= 0)) ||
              (milestones !== undefined && (!receipt.accepted || receipt.adminTest || receipt.board !== 'build' ||
                !Array.isArray(milestones) || !milestones.length || milestones.length > CORE_SCORE_MILESTONES.length ||
                milestones.some((value, i) => !CORE_SCORE_MILESTONES.some(n => value === n) ||
                  value > proof.outcome.score || i > 0 && value <= milestones[i - 1]))) ||
              (receipt.adminTest !== undefined && (receipt.adminTest !== true || !receipt.accepted ||
                receipt.worldRecord || receipt.personalBest || typeof receipt.publicTest !== 'boolean' ||
                typeof receipt.visibleTest !== 'boolean' || (receipt.visibleTest && !receipt.publicTest)))) {
            // A partial response is a retry, not a verdict. Keep the saved proof
            // until the server can send an unambiguous receipt.
            this.status('retry', runId);
            return;
          }
          const board = receipt.board === 'build' ? 'build' : 'archive';
          this.status(!receipt.accepted ? 'rejected'
            : board === 'archive' ? 'verified'
            : receipt.adminTest ? !receipt.publicTest ? 'adminPrivate'
              : receipt.visibleTest ? 'adminPublished' : 'adminKept'
            : receipt.worldRecord ? 'worldRecord'
            : receipt.personalBest ? 'best' : 'verified', runId, { board, score: proof.outcome.score,
                ...(receipt.riftBonusCoins ? { riftBonusCoins: receipt.riftBonusCoins } : {}),
                ...(receipt.verifiedRunCoins ? { verifiedRunCoins: receipt.verifiedRunCoins } : {}),
                ...(milestones ? { coreMilestones: milestones } : {}) });
        } catch (error) {
          if (generation !== this.generation) return;
          if (!['invalid', 'badRun'].includes(codeOf(error))) { this.status('retry', runId); return; }
          this.status('rejected', runId);
        }
        this.queue.delete(runId);
        try { localStorage.removeItem(this.prefix + runId); } catch { /* duplicate receipts are safe */ }
      }
    } finally {
      this.sending = false;
      if (generation !== this.generation && this.queue.size) void this.retry();
    }
  }
}

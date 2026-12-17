import { codeOf, request } from '../account/api.ts';
import type { CloudSave } from '../account/sync.ts';
import { buildStartConfig, PRESTIGE_LOADOUT, type StartConfig } from '../game/meta.ts';
import type { RunResult } from '../game/storage.ts';
import { adminTestRules, rules, summary, type Proof, type Ticket } from './run.ts';

export type RankStatus = 'pending' | 'worldRecord' | 'best' | 'verified' | 'retry' | 'rejected' | 'limit'
  | 'adminPrivate' | 'adminPublished' | 'adminKept' | 'adminUnverified';

export interface RankedTicket extends Ticket { config: StartConfig }

export async function startRanked(cloud: CloudSave): Promise<RankedTicket> {
  await cloud.flush();
  if (cloud.dirty || !cloud.progress) throw new Error('Pending profile');
  // Older backends reply with only the seed and ID. Capture the synced profile
  // revision and its config together rather than reading mutable UI state later.
  const revision = cloud.snapshotRevision;
  const fallback = buildStartConfig(cloud.progress.meta, false);
  const ticket = await request('runs/start', {
    userId: cloud.user.id, mode: 'main', rules, revision, loadout: PRESTIGE_LOADOUT,
  });
  if (ticket?.rules !== rules || typeof ticket?.runId !== 'string' || !ticket.runId || !Number.isInteger(ticket.seed)) {
    throw new Error('Invalid ticket');
  }
  return { runId: ticket.runId, seed: ticket.seed, rules: ticket.rules, config: ticket.config ?? fallback,
    ...(ticket.adminAllowed === true && ticket.adminRules === adminTestRules ? { adminAllowed: true, adminRules: ticket.adminRules } : {}) };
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
  private status: (s: RankStatus, runId: string) => void;

  constructor(userId: string, status: (s: RankStatus, runId: string) => void, generation: string | null = null) {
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
          if (!receipt || typeof receipt.accepted !== 'boolean' ||
              typeof receipt.worldRecord !== 'boolean' || typeof receipt.personalBest !== 'boolean' ||
              (!receipt.accepted && (receipt.worldRecord || receipt.personalBest)) ||
              (receipt.adminTest !== undefined && (receipt.adminTest !== true || !receipt.accepted ||
                receipt.worldRecord || receipt.personalBest || typeof receipt.publicTest !== 'boolean' ||
                typeof receipt.visibleTest !== 'boolean' || (receipt.visibleTest && !receipt.publicTest)))) {
            // A partial response is a retry, not a verdict. Keep the saved proof
            // until the server can send an unambiguous receipt.
            this.status('retry', runId);
            return;
          }
          this.status(!receipt.accepted ? 'rejected'
            : receipt.adminTest ? !receipt.publicTest ? 'adminPrivate'
              : receipt.visibleTest ? 'adminPublished' : 'adminKept'
            : receipt.worldRecord ? 'worldRecord'
            : receipt.personalBest ? 'best' : 'verified', runId);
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

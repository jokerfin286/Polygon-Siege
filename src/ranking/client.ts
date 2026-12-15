import { codeOf, request } from '../account/api.ts';
import type { CloudSave } from '../account/sync.ts';
import type { RunResult } from '../game/storage.ts';
import { rules, summary, type Proof, type Ticket } from './run.ts';

export type RankStatus = 'pending' | 'best' | 'verified' | 'retry' | 'rejected' | 'local' | 'limit';

export async function startRanked(cloud: CloudSave): Promise<Ticket> {
  await cloud.flush();
  if (cloud.dirty || !cloud.progress) throw new Error('Pending profile');
  const ticket = await request('runs/start', {
    userId: cloud.user.id, mode: 'main', rules, revision: cloud.snapshotRevision,
  });
  if (!ticket?.runId || !Number.isInteger(ticket.seed)) throw new Error('Invalid ticket');
  return ticket;
}

// Keep action logs outside the save and its payout queue. An unavailable leaderboard
// or a full log must never stop a player from earning their personal rewards.
export class Submissions {
  private readonly userId: string;
  private readonly prefix: string;
  private readonly checkpointKey: string;
  private readonly queue = new Map<string, Proof>();
  private sending = false;
  private status: (s: RankStatus) => void;

  constructor(userId: string, status: (s: RankStatus) => void) {
    this.userId = userId;
    this.status = status;
    this.prefix = 'polygon-siege-finish-v1:' + userId + ':';
    this.checkpointKey = 'polygon-siege-replay-v1:' + userId;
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
    try {
      for (const [runId, proof] of this.queue) {
        this.status('pending');
        try {
          const receipt = await request('runs/finish', { ...proof, mode: 'main', userId: this.userId });
          this.status(receipt.accepted ? receipt.personalBest ? 'best' : 'verified' : 'rejected');
        } catch (error) {
          if (!['invalid', 'badRun'].includes(codeOf(error))) { this.status('retry'); return; }
          this.status('rejected');
        }
        this.queue.delete(runId);
        try { localStorage.removeItem(this.prefix + runId); } catch { /* duplicate receipts are safe */ }
      }
    } finally { this.sending = false; }
  }
}

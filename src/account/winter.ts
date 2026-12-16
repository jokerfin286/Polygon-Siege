import { AccountError, checkAccount, codeOf, request } from './api.ts';
import type { CloudSave } from './sync.ts';
import { WINTER_MODIFIERS, WINTER_REWARDS, WINTER_RULES, type WinterModifier, type WinterReward } from '../game/winterEvent.ts';
import { type Proof, type Ticket } from '../ranking/run.ts';

export interface WinterDaily { day: number; now: number; open: boolean; modifier: WinterModifier }
export interface WinterTicket extends Ticket { day: number; modifier: WinterModifier }
export type WinterNotice = { state: 'pending' | 'confirmed' | 'retry' | 'rejected' | 'local'; reward: WinterReward | null };

const modifierOk = (value: unknown): value is WinterModifier => WINTER_MODIFIERS.some(m => m === value);
const rewardOk = (value: unknown): value is WinterReward => WINTER_REWARDS.some(r => r === value);

export async function readWinterDaily(): Promise<WinterDaily> {
  const data = await request('winter/daily', {});
  if (!data || !Number.isSafeInteger(data.day) || !Number.isFinite(data.now) || typeof data.open !== 'boolean' || !modifierOk(data.modifier)) {
    throw new AccountError('unavailable');
  }
  return { day: data.day, now: data.now, open: data.open, modifier: data.modifier };
}

export async function startWinter(cloud: CloudSave, day: number): Promise<WinterTicket> {
  if (!cloud.progress) throw new AccountError('badSave');
  const data = await request('winter/start', { userId: cloud.user.id, rules: WINTER_RULES, day });
  if (!data || typeof data.runId !== 'string' || !data.runId || !Number.isSafeInteger(data.seed) ||
      data.seed < 0 || data.seed > 0xffffffff || data.day !== day || data.rules !== WINTER_RULES || !modifierOk(data.modifier)) {
    throw new AccountError('unavailable');
  }
  return { runId: data.runId, seed: data.seed, day, modifier: data.modifier };
}

interface PendingWinter { proof: Proof; hadMedal: boolean }

export class WinterClaims {
  private sending = false;
  private readonly queue = new Map<string, PendingWinter>();
  private readonly prefix;

  constructor(private readonly cloud: CloudSave,
    private readonly report: (runId: string, notice: WinterNotice, newlyEarned?: boolean) => void) {
    this.prefix = 'polygon-siege-winter-claim-v1:' + cloud.user.id + ':';
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key?.startsWith(this.prefix)) continue;
        const queued = JSON.parse(localStorage.getItem(key) || 'null') as PendingWinter | null;
        if (!queued?.proof || key !== this.prefix + queued.proof.runId || typeof queued.hadMedal !== 'boolean') continue;
        this.queue.set(queued.proof.runId, queued);
      }
    } catch { /* still retain new pending receipts in memory */ }
  }

  finish(proof: Proof, hadMedal: boolean) {
    const queued = { proof, hadMedal };
    this.queue.set(proof.runId, queued);
    try { localStorage.setItem(this.prefix + proof.runId, JSON.stringify(queued)); }
    catch { /* in-memory retry still works */ }
    void this.retry();
  }

  async retry() {
    if (this.sending || !this.queue.size || this.cloud.snapshot().status === 'expired') return;
    this.sending = true;
    try {
      for (const [runId, { proof, hadMedal }] of this.queue) {
        this.report(runId, { state: 'pending', reward: null });
        try {
          const receipt = await request('winter/finish', { userId: this.cloud.user.id, ...proof });
          if (!receipt || typeof receipt.accepted !== 'boolean' || typeof receipt.won !== 'boolean' ||
              (receipt.reward !== null && !rewardOk(receipt.reward)) ||
              (!receipt.accepted && receipt.won) || (!receipt.won && receipt.reward !== null)) return this.retryLater(runId);
          const account = checkAccount(receipt.account);
          if (account.user.id !== this.cloud.user.id) throw new AccountError('expired');
          await this.cloud.adoptWinterReceipt(account);
          this.report(runId, receipt.accepted && receipt.won ? { state: 'confirmed', reward: receipt.reward } :
            { state: 'rejected', reward: null }, receipt.won && !hadMedal && account.progress?.meta.winter2026 === true);
        } catch (error) {
          const code = codeOf(error);
          if (code === 'expired') this.cloud.expire();
          if (code !== 'badRun') return this.retryLater(runId);
          this.report(runId, { state: 'rejected', reward: null });
        }
        this.queue.delete(runId);
        try { localStorage.removeItem(this.prefix + runId); } catch { /* duplicate receipts are safe */ }
      }
    } finally { this.sending = false; }
  }

  private retryLater(runId: string) { this.report(runId, { state: 'retry', reward: null }); }
}

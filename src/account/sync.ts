import { AccountError, api, codeOf } from './api.ts';
import { preserveWinter, readProgress, type Account, type Progress } from './progress.ts';

type Status = 'synced' | 'saving' | 'offline' | 'expired' | 'conflict' | 'badSave';
export interface SyncView {
  status: Status;
  updatedAt: number;
  conflict?: Account;
}

interface Queued {
  id: string;
  revision: number;
  progress: Progress;
}

// Queue complete snapshots rather than coin deltas. A retry of a lost response
// will compare equal on the server and cannot pay the same reward twice.
export class CloudSave {
  readonly user;
  readonly key;
  private revision: number;
  private view: SyncView;
  private listeners = new Set<() => void>();
  private pending: Queued | null = null;
  private sending: Promise<void> | null = null;
  private transport: Pick<typeof api, 'save'>;
  progress: Progress | null;

  constructor(account: Account, transport: Pick<typeof api, 'save'> = api) {
    this.user = account.user;
    this.key = 'polygon-siege-queue-v1:' + this.user.id;
    this.revision = account.revision;
    this.transport = transport;
    this.progress = account.progress;
    this.view = { status: 'synced', updatedAt: account.updatedAt };
    try {
      const queued = JSON.parse(localStorage.getItem(this.key) || 'null');
      if (!queued) return;
      const parsed = readProgress(queued.progress);
      const progress = parsed && preserveWinter(parsed, account.progress);
      if (!progress || typeof queued.id !== 'string' || !Number.isSafeInteger(queued.revision) || queued.revision < 0) return;
      this.progress = progress;
      this.pending = { id: queued.id, progress, revision: queued.revision };
      this.revision = queued.revision;
      this.view.status = 'offline';
    } catch { /* a server profile remains usable with storage blocked */ }
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  };

  snapshot = () => this.view;
  get snapshotRevision() { return this.revision; }
  expire() { this.notify('expired'); }

  private notify(status: Status, conflict?: Account) {
    this.view = { status, updatedAt: this.view.updatedAt, conflict };
    for (const fn of this.listeners) fn();
  }

  private persist() {
    try {
      localStorage.setItem(this.key, JSON.stringify(this.pending));
      return true;
    } catch { return false; }
  }

  private removeIfCurrent(item: Queued) {
    try {
      const current = JSON.parse(localStorage.getItem(this.key) || 'null');
      if (current?.id === item.id) localStorage.removeItem(this.key);
    } catch { /* server writes are idempotent on reconnect */ }
  }

  change(progress: Progress) {
    progress = preserveWinter(progress, this.progress);
    this.progress = progress;
    const id = globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
    this.pending = { id, progress, revision: this.revision };
    const stored = this.persist();
    if (!this.view.conflict && this.view.status !== 'expired') void this.flush();
    return stored;
  }

  flush() {
    if (!this.pending || this.view.conflict) return Promise.resolve();
    if (!this.sending) {
      this.sending = this.drain().finally(() => { this.sending = null; });
    }
    return this.sending;
  }

  private async drain() {
    this.notify('saving');
    while (this.pending) {
      const item: Queued = this.pending;
      try {
        const saved = await this.transport.save(this.user.id, item.revision, item.progress);
        if (saved.user.id !== this.user.id) throw new AccountError('expired');
        this.revision = saved.revision;
        this.view = { status: 'saving', updatedAt: saved.updatedAt };
        if (this.pending === item) {
          this.progress = saved.progress;
          this.removeIfCurrent(item);
          this.pending = null;
        } else {
          // A purchase or another result arrived while this write was in flight.
          this.pending.revision = this.revision;
          this.pending.progress = preserveWinter(this.pending.progress, saved.progress);
          this.progress = this.pending.progress;
          this.persist();
        }
      } catch (error) {
        const code = codeOf(error);
        if (error instanceof AccountError && error.latest?.user.id === this.user.id) {
          this.notify('conflict', error.latest);
        } else this.notify(code === 'expired' || code === 'badSave' ? code : 'offline');
        return;
      }
    }
    this.notify('synced');
  }

  // A conflict is resolved only by an explicit choice in the profile dialog.
  chooseServer() {
    const latest = this.view.conflict;
    if (!latest || !this.pending) throw new AccountError('unavailable');
    this.removeIfCurrent(this.pending);
    return latest;
  }

  async chooseDevice() {
    const latest = this.view.conflict;
    if (!latest || !this.pending) return;
    this.pending.progress = preserveWinter(this.pending.progress, latest.progress);
    this.progress = this.pending.progress;
    this.pending.revision = this.revision = latest.revision;
    this.persist();
    this.notify('saving');
    await this.flush();
  }

  get dirty() { return this.pending !== null; }
}

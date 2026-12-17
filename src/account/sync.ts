import { canReset, sameReset } from '../game/meta.ts';
import { AccountError, api, codeOf } from './api.ts';
import { preserveWinter, readProgress, type Account, type AccountAdmin, type AccountCosmetics, type CosmeticTitle, type Progress } from './progress.ts';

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
  winterChoices: 2;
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
  private accountCosmetics: AccountCosmetics | undefined;
  private hasBetaMedal: boolean;
  private isProfilePublic: boolean;
  private cosmeticRequest = 0;
  private cosmeticSaving = false;
  private accountAdmin: AccountAdmin | undefined;
  private adminGeneration = 0;
  private adminSaving = false;
  private adminCreditInFlight = false;
  private adminRead: Promise<void> | null = null;
  private adminRetry: { action: string; requestId: string; revision: number } | null = null;

  constructor(account: Account, transport: Pick<typeof api, 'save'> = api) {
    this.user = account.user;
    this.key = 'polygon-siege-queue-v1:' + this.user.id;
    this.revision = account.revision;
    this.transport = transport;
    this.progress = account.progress;
    this.accountAdmin = account.admin;
    this.accountCosmetics = account.cosmetics;
    this.hasBetaMedal = account.betaMedal === true;
    this.isProfilePublic = account.profilePublic === true;
    this.view = { status: 'synced', updatedAt: account.updatedAt };
    try {
      const queued = JSON.parse(localStorage.getItem(this.key) || 'null');
      if (!queued) return;
      const parsed = readProgress(queued.progress);
      const progress = parsed && preserveWinter(parsed, account.progress, queued.winterChoices !== 2);
      if (!progress || typeof queued.id !== 'string' || !Number.isSafeInteger(queued.revision) || queued.revision < 0) return;
      this.progress = progress;
      this.pending = { id: queued.id, progress, revision: queued.revision, winterChoices: 2 };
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
  get cosmetics() { return this.view.status === 'expired' ? undefined : this.accountCosmetics; }

  get betaMedal() { return this.view.status !== 'expired' && this.hasBetaMedal; }

  get profilePublic() { return this.view.status !== 'expired' && this.isProfilePublic; }

  private applyProfileOptions(account: Account, requestId: number) {
    if (account.user.id !== this.user.id) throw new AccountError('expired');
    if (requestId !== this.cosmeticRequest || this.view.status === 'expired') return;
    if (this.isProfilePublic === (account.profilePublic === true) &&
        this.hasBetaMedal === (account.betaMedal === true) &&
        !!this.accountCosmetics === !!account.cosmetics &&
        this.accountCosmetics?.title === account.cosmetics?.title) return;
    this.accountCosmetics = account.cosmetics;
    this.hasBetaMedal = account.betaMedal === true;
    this.isProfilePublic = account.profilePublic === true;
    this.notify(this.view.status, this.view.conflict);
  }

  async refreshProfileOptions() {
    if (this.cosmeticSaving || this.view.status === 'expired') return;
    const requestId = ++this.cosmeticRequest;
    this.applyProfileOptions(await api.session(), requestId);
  }

  async selectCosmeticTitle(title: CosmeticTitle | null) {
    if (!this.cosmetics || (this.betaMedal && title !== null && title !== 'beta')) throw new AccountError('forbidden');
    if (this.cosmeticSaving) throw new AccountError('unavailable');
    const requestId = ++this.cosmeticRequest;
    this.cosmeticSaving = true;
    try {
      const account = await api.setCosmeticTitle(this.user.id, title);
      this.applyProfileOptions(account, requestId);
      if (account.cosmetics?.title !== title) throw new AccountError('unavailable');
    } catch (error) {
      // The write may have succeeded even if its reply was lost.
      this.cosmeticSaving = false;
      if (codeOf(error) !== 'expired') await this.refreshProfileOptions().catch(() => {});
      throw error;
    } finally { this.cosmeticSaving = false; }
  }

  async setProfileVisibility(isPublic: boolean) {
    if (this.view.status === 'expired') throw new AccountError('expired');
    if (this.cosmeticSaving) throw new AccountError('unavailable');
    const requestId = ++this.cosmeticRequest;
    this.cosmeticSaving = true;
    try {
      const account = await api.setProfileVisibility(this.user.id, isPublic);
      this.applyProfileOptions(account, requestId);
      if (account.profilePublic !== isPublic) throw new AccountError('unavailable');
    } catch (error) {
      this.cosmeticSaving = false;
      if (codeOf(error) !== 'expired') await this.refreshProfileOptions().catch(() => {});
      throw error;
    } finally { this.cosmeticSaving = false; }
  }

  get admin() { return this.view.status === 'expired' ? undefined : this.accountAdmin; }

  private applyAdmin(account: Account, generation: number, adoptProgress: boolean) {
    if (account.user.id !== this.user.id) throw new AccountError('expired');
    if (generation !== this.adminGeneration || this.view.status === 'expired') return;
    const updated = JSON.stringify(this.accountAdmin) !== JSON.stringify(account.admin);
    if (updated) this.accountAdmin = account.admin;
    if (adoptProgress && !this.pending && !this.sending && !this.view.conflict && account.revision > this.revision) {
      this.progress = account.progress;
      this.revision = account.revision;
      this.view = { status: 'synced', updatedAt: account.updatedAt };
      this.notify('synced');
    } else if (updated) this.notify(this.view.status, this.view.conflict);
  }

  refreshAdmin() {
    if (!this.admin || this.adminSaving) return Promise.resolve();
    if (!this.adminRead) {
      const generation = ++this.adminGeneration;
      this.adminRead = api.session().then(account => this.applyAdmin(account, generation, true))
        .catch(error => { if (codeOf(error) === 'expired' && generation === this.adminGeneration) this.expire(); })
        .finally(() => { this.adminRead = null; });
    }
    return this.adminRead;
  }

  async setAdminEnabled(enabled: boolean) {
    if (!this.admin || this.adminSaving) throw new AccountError('forbidden');
    const generation = ++this.adminGeneration;
    this.adminSaving = true;
    try {
      const account = await api.setAdminEnabled(this.user.id, enabled);
      this.applyAdmin(account, generation, true);
      if (account.admin?.enabled !== enabled) throw new AccountError('unavailable');
    } catch (error) {
      if (codeOf(error) === 'expired') this.expire();
      throw error;
    } finally { this.adminSaving = false; }
  }

  async adminCredit(amount: number) {
    // Drain ordinary progress before taking the revision for this operation.
    await this.flush();
    if (this.dirty || this.view.status !== 'synced' || !this.progress) throw new AccountError('conflict');
    await this.adminOperation('coins:'+amount, true, (requestId, revision) =>
      api.adminCredit(this.user.id, revision, amount, requestId));
  }

  async adminRemoveTest(testVersion: string) {
    await this.adminOperation('test:'+testVersion, false, requestId =>
      api.adminRemoveTest(this.user.id, testVersion, requestId));
  }

  private async adminOperation(action: string, credit: boolean,
    send: (requestId: string, revision: number) => Promise<Account>) {
    if (!this.admin?.enabled || this.adminSaving) throw new AccountError('adminDisabled');
    const generation = ++this.adminGeneration;
    if (this.adminRetry && this.adminRetry.action !== action) throw new AccountError('pendingAdminAction');
    const request = this.adminRetry ?? {
      action,
      requestId: globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36)+'-'+Math.random().toString(36).slice(2),
      revision: this.revision,
    };
    this.adminRetry = request;
    this.adminSaving = true;
    this.adminCreditInFlight = credit;
    try {
      const submit = () => send(request.requestId, request.revision);
      const account = await submit().catch(error => {
        if (codeOf(error) !== 'unavailable') throw error;
        return submit();
      });
      if (account.user.id !== this.user.id || !account.admin) throw new AccountError('expired');
      this.adminRetry = null;
      this.applyAdmin(account, generation, true);
      // A game/account callback may have queued a different local snapshot
      // while the credit was in flight. Never overwrite that snapshot or save
      // it blindly over the newly credited result.
      if (credit && this.pending && account.revision > this.revision) {
        this.notify('conflict', account);
        throw new AccountError('conflict', account);
      }
    } catch (error) {
      const code = codeOf(error);
      if (code !== 'unavailable') this.adminRetry = null;
      if (code === 'expired') this.expire();
      if (error instanceof AccountError && error.latest?.user.id === this.user.id) {
        this.applyAdmin(error.latest, generation, true);
        if (this.pending && error.latest.revision > this.revision) this.notify('conflict', error.latest);
      }
      throw error;
    } finally {
      this.adminSaving = this.adminCreditInFlight = false;
      if (this.pending && !this.view.conflict && this.view.status !== 'expired') void this.flush();
    }
  }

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
    this.pending = { id, progress, revision: this.revision, winterChoices: 2 };
    const stored = this.persist();
    if (!this.view.conflict && this.view.status !== 'expired') void this.flush();
    return stored;
  }

  flush() {
    if (this.adminCreditInFlight || !this.pending || this.view.conflict) return Promise.resolve();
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

  // Never enqueue a destructive action. Confirm it against the server's
  // revision, then adopt the receipt rather than rolling a second time.
  async resetShop(requestId: string) {
    await this.flush();
    if (this.dirty || this.view.status !== 'synced' || !this.progress || !canReset(this.progress.meta)) return null;
    const revision = this.revision;
    this.notify('saving');
    try {
      const submit = () => api.resetShop(this.user.id, revision, requestId);
      const saved = await submit().catch(error => {
        if (error instanceof AccountError) throw error;
        return submit();
      });
      if (saved.user.id !== this.user.id || saved.progress?.meta.lastReset?.id !== requestId || this.dirty) {
        throw new AccountError('unavailable');
      }
      this.progress = saved.progress;
      this.revision = saved.revision;
      this.view = { status: 'synced', updatedAt: saved.updatedAt };
      this.notify('synced');
      return saved.progress.meta;
    } catch (error) {
      // On an ambiguous response, leave the profile untouched: Sync in the
      // account dialog reloads the actual server state before another attempt.
      this.notify(codeOf(error) === 'expired' ? 'expired' : 'offline');
      return null;
    }
  }

  async adoptWinterReceipt(account: Account) {
    if (account.user.id !== this.user.id) throw new AccountError('expired');
    if (!account.progress) return;
    // Do not swap an in-flight or conflicted shop/progress save out for an old
    // reward receipt. Only reconcile its permanent seasonal rights.
    await this.sending;
    if (this.view.status === 'expired' || account.revision < this.revision) return;
    if (this.pending || this.view.conflict) {
      if (this.pending) {
        this.pending.progress = preserveWinter(this.pending.progress, account.progress);
        this.progress = this.pending.progress;
        this.persist();
      }
      const conflict = this.view.conflict;
      this.notify(this.view.status, conflict && account.revision >= conflict.revision ? account : conflict);
      return;
    }
    this.progress = account.progress;
    this.revision = account.revision;
    this.view = { status: 'synced', updatedAt: account.updatedAt };
    this.notify('synced');
  }

  get staleInventory() {
    const latest = this.view.conflict?.progress?.meta;
    return !!(latest?.lastReset && this.pending && !sameReset(this.pending.progress.meta, latest));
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
    if (this.staleInventory) throw new AccountError('badSave');
    this.pending.progress = preserveWinter(this.pending.progress, latest.progress);
    this.progress = this.pending.progress;
    this.pending.revision = this.revision = latest.revision;
    this.persist();
    this.notify('saving');
    await this.flush();
  }

  get dirty() { return this.pending !== null; }
}

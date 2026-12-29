import type { CoreAction, CoreReward } from '../game/cores.ts';
import type { AdminRankingBoard } from './progress.ts';
import type { AppearanceKind } from '../game/meta.ts';
import { legacySafePrestige, type PrestigeAction } from '../game/prestige.ts';
import { canReset, sameReset } from '../game/meta.ts';
import { AccountError, api, codeOf } from './api.ts';
import { preserveWinter, preserveCoreCollection, readProgress, type Account, type AccountAdmin, type AccountCosmetics, type CosmeticTitle, type Progress } from './progress.ts';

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
  walletBarrier?: number;
  resetEpoch?: string | null;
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
  private resetRead: Promise<void> | null = null;
  private fullResetId: string | null;
  private coreCaseRevision: number;
  private coreMilestoneRevision = 0;
  private availableCoreCases = 0;
  private readonly coreOpenKey: string;
  private transport: Pick<typeof api, 'save'>;
  progress: Progress | null;
  private accountCosmetics: AccountCosmetics | undefined;
  private hasBetaMedal: boolean;
  private hasBotMedal: boolean;
  private isProfilePublic: boolean;
  private cosmeticRequest = 0;
  private cosmeticSaving = false;
  private accountAdmin: AccountAdmin | undefined;
  private managementAllowed = false;
  private adminGeneration = 0;
  private adminSaving = false;
  private adminCreditInFlight = false;
  private arsenalInFlight = false;
  private arsenalReceipt: Account | null = null;
  private adminRead: Promise<void> | null = null;
  private adminRetry: { action: string; requestId: string; revision: number } | null = null;

  constructor(account: Account, transport: Pick<typeof api, 'save'> = api) {
    this.user = account.user;
    this.key = 'polygon-siege-queue-v1:' + this.user.id;
    this.revision = account.revision;
    this.coreOpenKey = this.key + ':open-core';
    this.coreCaseRevision = account.coreCaseRevision ?? 0;
    this.observeCoreMilestones(account);
    this.fullResetId = account.resetEpoch ?? null;
    this.transport = transport;
    this.progress = account.progress;
    this.accountAdmin = account.admin;
    this.managementAllowed = account.playerManagement === true;
    this.accountCosmetics = account.cosmetics;
    this.hasBetaMedal = account.betaMedal === true;
    this.hasBotMedal = account.botMedal === true;
    this.isProfilePublic = account.profilePublic === true;
    this.view = { status: 'synced', updatedAt: account.updatedAt };
    try {
      const queued = JSON.parse(localStorage.getItem(this.key) || 'null');
      if (!queued) return;
      const parsed = readProgress(queued.progress);
      const progress = parsed && preserveCoreCollection(
        preserveWinter(parsed, account.progress, queued.winterChoices !== 2), account.progress);
      if (!progress || typeof queued.id !== 'string' || !Number.isSafeInteger(queued.revision) || queued.revision < 0) return;
      const walletBarrier = Number.isSafeInteger(queued.walletBarrier) && queued.walletBarrier >= 0 &&
        queued.walletBarrier <= queued.revision ? queued.walletBarrier : undefined;
      // A management edit (or a full reset without a reward) supersedes cached
      // saves, even when the previous generation had no lastReset metadata.
      const serverEpoch = account.resetEpoch ?? null;
      if (queued.revision < account.revision && serverEpoch &&
          (serverEpoch.startsWith('admin-') || !account.progress?.meta.lastReset ||
           queued.resetEpoch !== undefined && queued.resetEpoch !== serverEpoch) &&
          queued.resetEpoch !== serverEpoch) {
        localStorage.removeItem(this.key);
        localStorage.removeItem(this.coreOpenKey);
        return;
      }
      this.pending = { id: queued.id, progress, revision: queued.revision, winterChoices: 2, walletBarrier,
        resetEpoch: queued.resetEpoch ?? this.fullResetId };
      const replayCreditMayRebase = walletBarrier !== undefined && account.riftCreditRevision === this.coreCaseRevision;
      if (queued.revision < account.revision && account.progress &&
          (!sameReset(progress.meta, account.progress.meta) || queued.revision < this.coreCaseRevision && !replayCreditMayRebase)) {
        this.view = { status: 'conflict', updatedAt: account.updatedAt, conflict: account };
        return;
      }
      this.progress = progress;
      this.revision = queued.revision;
      if (walletBarrier !== undefined) this.coreCaseRevision = walletBarrier;
      this.view.status = 'offline';
    } catch { /* a server profile remains usable with storage blocked */ }
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  };

  snapshot = () => this.view;
  get snapshotRevision() { return this.revision; }
  get resetGeneration() { return this.fullResetId; }
  get freeCoreCases() { return this.view.status === 'expired' ? 0 : this.availableCoreCases; }
  get earnedCoreCases() {
    // The ledger revision counts earned and redeemed cases; availability is their difference.
    return this.view.status === 'expired' ? 0 : (this.coreMilestoneRevision + this.availableCoreCases) / 2;
  }

  private observeCoreMilestones(account: Account) {
    const revision = account.coreMilestoneRevision ?? 0;
    if (account.user.id !== this.user.id || revision <= this.coreMilestoneRevision) return false;
    this.coreMilestoneRevision = revision;
    this.availableCoreCases = account.freeCoreCases ?? 0;
    return true;
  }
  expire() { this.notify('expired'); }
  get cosmetics() { return this.view.status === 'expired' ? undefined : this.accountCosmetics; }

  get botMedal() { return this.view.status !== 'expired' && this.hasBotMedal; }

  get betaMedal() { return this.view.status !== 'expired' && this.hasBetaMedal; }

  get profilePublic() { return this.view.status !== 'expired' && this.isProfilePublic; }

  private applyProfileOptions(account: Account, requestId: number) {
    if (account.user.id !== this.user.id) throw new AccountError('expired');
    if (requestId !== this.cosmeticRequest || this.view.status === 'expired') return;
    if (!this.observeCoreMilestones(account) && this.isProfilePublic === (account.profilePublic === true) &&
        this.hasBetaMedal === (account.betaMedal === true) &&
        this.hasBotMedal === (account.botMedal === true) &&
        !!this.accountCosmetics === !!account.cosmetics &&
        this.accountCosmetics?.title === account.cosmetics?.title) return;
    this.accountCosmetics = account.cosmetics;
    this.hasBetaMedal = account.betaMedal === true;
    this.hasBotMedal = account.botMedal === true;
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

  get playerManagement() { return this.managementAllowed && this.view.status !== 'expired'; }

  get admin() { return this.view.status === 'expired' ? undefined : this.accountAdmin; }

  private applyAdmin(account: Account, generation: number, adoptProgress: boolean) {
    if (account.user.id !== this.user.id) throw new AccountError('expired');
    if (generation !== this.adminGeneration || this.view.status === 'expired') return;
    const allowed = account.playerManagement === true;
    const updated = this.observeCoreMilestones(account) || this.managementAllowed !== allowed || JSON.stringify(this.accountAdmin) !== JSON.stringify(account.admin);
    this.managementAllowed = allowed;
    if (updated) this.accountAdmin = account.admin;
    if (adoptProgress && !this.arsenalInFlight && this.adoptNewReset(account)) return;
    if (adoptProgress && !this.arsenalInFlight && !this.pending && !this.sending && !this.view.conflict && account.revision > this.revision) {
      this.progress = account.progress;
      this.revision = account.revision;
      this.coreCaseRevision = account.coreCaseRevision ?? this.coreCaseRevision;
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
    if (this.arsenalInFlight || this.dirty || this.view.status !== 'synced' || !this.progress) throw new AccountError('conflict');
    await this.adminOperation('coins:'+amount, true, (requestId, revision) =>
      api.adminCredit(this.user.id, revision, amount, requestId));
  }

  async adminRemoveTest(testVersion: string, board: AdminRankingBoard = 'build') {
    await this.adminOperation('test:' + board + ':' + testVersion, false, requestId =>
      api.adminRemoveTest(this.user.id, testVersion, requestId, board));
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
    if (this.progress?.meta.lastReset && !sameReset(progress.meta, this.progress.meta)) return false;
    progress = preserveCoreCollection(preserveWinter(progress, this.progress), this.progress);
    if (this.progress) progress = { ...progress, meta: legacySafePrestige(progress.meta, this.progress.meta) };
    this.progress = progress;
    const id = globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
    this.pending = { id, progress, revision: this.revision, winterChoices: 2, walletBarrier: this.coreCaseRevision, resetEpoch: this.fullResetId };
    const stored = this.persist();
    if (!this.view.conflict && this.view.status !== 'expired') void this.flush();
    return stored;
  }

  flush() {
    if (this.arsenalInFlight || this.adminCreditInFlight || !this.pending || this.view.conflict) return Promise.resolve();
    if (!this.sending) {
      this.sending = this.drain().finally(() => { this.sending = null; });
    }
    return this.sending;
  }

  private async drain() {
    this.notify('saving');
    while (this.pending) {
      const item: Queued = this.pending;
      const epoch = this.fullResetId;
      try {
        const saved = await this.transport.save(this.user.id, item.revision, item.progress, epoch, item.walletBarrier ?? this.coreCaseRevision);
        if (saved.user.id !== this.user.id) throw new AccountError('expired');
        if (epoch !== this.fullResetId || saved.revision < this.revision || !this.pending) return;
        this.observeCoreMilestones(saved);
        this.revision = saved.revision;
        this.coreCaseRevision = saved.coreCaseRevision ?? this.coreCaseRevision;
        this.view = { status: 'saving', updatedAt: saved.updatedAt };
        if (this.pending === item) {
          this.progress = saved.progress;
          this.removeIfCurrent(item);
          this.pending = null;
        } else {
          // A purchase or another result arrived while this write was in flight.
          this.pending.revision = this.revision;
          this.pending.walletBarrier = this.coreCaseRevision;
          // If the server rebased just-saved progress across an asynchronous
          // replay credit, carry it into the newer queued edit exactly once.
          const credited = saved.progress && saved.riftCreditRevision && saved.riftCreditRevision > item.revision
            ? Math.max(0, saved.progress.meta.coins - item.progress.meta.coins) : 0;
          if (credited) this.pending.progress = { ...this.pending.progress, meta: { ...this.pending.progress.meta,
            coins: Math.min(Number.MAX_SAFE_INTEGER, this.pending.progress.meta.coins + credited) } };
          this.pending.progress = preserveCoreCollection(preserveWinter(this.pending.progress, saved.progress), saved.progress);
          this.progress = this.pending.progress;
          this.persist();
        }
      } catch (error) {
        if (epoch !== this.fullResetId) return;
        const code = codeOf(error);
        if (error instanceof AccountError && error.latest?.user.id === this.user.id) {
          this.observeCoreMilestones(error.latest);
          if (!this.adoptNewReset(error.latest)) this.notify('conflict', error.latest);
        } else this.notify(code === 'expired' || code === 'badSave' ? code : 'offline');
        return;
      }
    }
    this.notify('synced');
  }

  // A newer reset is an explicit decision, not a conflict that an offline
  // device may override. Drop only the superseded progress generation.
  private adoptNewReset(saved: Account) {
    const resetMetadataCleared = !!this.progress?.meta.lastReset && !!saved.progress && !saved.progress.meta.lastReset;
    if (saved.user.id !== this.user.id || this.view.status === 'expired' ||
        saved.revision <= this.revision || !saved.resetEpoch || !saved.progress ||
        (saved.progress.meta.lastReset && saved.progress.meta.lastReset.id !== saved.resetEpoch) ||
        (saved.resetEpoch === this.fullResetId && !resetMetadataCleared)) return false;
    this.observeCoreMilestones(saved);
    if (resetMetadataCleared && saved.resetEpoch === this.fullResetId && this.pending) {
      // A collection-only cleanup does not erase unrelated offline progress.
      // Keep that copy for explicit conflict resolution instead of deleting it.
      this.notify('conflict', saved);
      return true;
    }
    this.fullResetId = saved.resetEpoch;
    if (this.pending) this.removeIfCurrent(this.pending);
    this.pending = null;
    this.progress = saved.progress;
    this.revision = saved.revision;
    this.coreCaseRevision = saved.coreCaseRevision ?? 0;
    this.coreMilestoneRevision = saved.coreMilestoneRevision ?? 0;
    this.availableCoreCases = saved.freeCoreCases ?? 0;
    try { localStorage.removeItem(this.coreOpenKey); } catch { /* optional storage */ }
    this.view = { status: 'synced', updatedAt: saved.updatedAt };
    this.notify('synced');
    return true;
  }

  // Verification can settle while a menu/session read is already in flight.
  // Read after the finish receipt instead of reusing a possibly pre-award
  // snapshot; this only updates the account-scoped case balance.
  async refreshCoreCases() {
    if (this.view.status === 'expired') return;
    try {
      const account = await api.session();
      if (this.snapshot().status !== 'expired' && this.observeCoreMilestones(account)) {
        this.notify(this.view.status, this.view.conflict);
      }
    } catch { /* The next account sync will recover the durable reward. */ }
  }

  private canReplayRebase(account: Account) {
    return this.pending && this.pending.walletBarrier !== undefined && !this.view.conflict &&
      (account.coreCaseRevision ?? 0) > this.coreCaseRevision && account.coreCaseRevision === account.riftCreditRevision;
  }

  // An accepted finish receipt postdates any in-flight menu read. Never reuse
  // resetRead here. Ordinary saves arbitrate concurrent edits on the server:
  // they rebase through confirmed credits only, and stay queued when offline.
  async refreshRiftWallet() {
    if (this.view.status === 'expired') return;
    try {
      await this.flush();
      const saved = await api.session();
      await this.sending;
      if (!saved.progress || saved.user.id !== this.user.id || this.snapshot().status === 'expired' ||
          saved.revision < this.revision) return;
      if (this.observeCoreMilestones(saved)) this.notify(this.view.status, this.view.conflict);
      if (this.adoptNewReset(saved) || (saved.coreCaseRevision ?? 0) <= this.coreCaseRevision) return;
      if (this.arsenalInFlight) {
        if (!this.arsenalReceipt || saved.revision > this.arsenalReceipt.revision) this.arsenalReceipt = saved;
        return;
      }
      if (this.canReplayRebase(saved)) { await this.flush(); return; }
      this.acceptArsenalSnapshot(saved);
    } catch { /* The receipt and any unsent snapshot survive an offline session read. */ }
  }

  refreshAfterExternalReset() {
    if (this.view.status === 'expired' || this.arsenalInFlight || this.resetRead) return this.resetRead;
    this.resetRead = api.session().then(async account => {
      await this.sending;
      if (this.arsenalInFlight || account.user.id !== this.user.id || this.view.status === 'expired') return;
      const rewardChanged = this.observeCoreMilestones(account);
      if (rewardChanged) this.notify(this.view.status, this.view.conflict);
      if (this.adoptNewReset(account) || !account.progress || account.revision < this.revision) return;
      if (this.view.status === 'offline' && !this.pending && this.pendingCoreOpen()) {
        this.acceptArsenalSnapshot(account);
        return;
      }
      if (account.revision === this.revision) return;
      const newerCase = (account.coreCaseRevision ?? 0) > this.coreCaseRevision;
      const equipChanged = JSON.stringify(account.progress.meta.coreCollection) !== JSON.stringify(this.progress?.meta.coreCollection);
      if (newerCase && this.canReplayRebase(account)) { await this.flush(); return; }
      if (newerCase || equipChanged) this.acceptArsenalSnapshot(account);
    }).catch(() => { /* An offline read never replaces the local generation. */ })
      .finally(() => { this.resetRead = null; });
    return this.resetRead;
  }

  private acceptArsenalSnapshot(saved: Account) {
    if (saved.user.id !== this.user.id || !saved.progress || saved.revision < this.revision ||
        this.view.status === 'expired') return false;
    this.observeCoreMilestones(saved);
    if (this.adoptNewReset(saved)) return true;
    if (this.pending) {
      this.notify('conflict', saved);
      return false;
    }
    this.progress = saved.progress;
    this.revision = saved.revision;
    this.coreCaseRevision = saved.coreCaseRevision ?? this.coreCaseRevision;
    this.view = { status: 'synced', updatedAt: saved.updatedAt };
    this.notify('synced');
    return true;
  }

  private async writeArsenal(send: (revision: number) => Promise<Account>, reset = false) {
    await this.flush();
    if (this.arsenalInFlight || this.adminCreditInFlight || this.dirty ||
        this.view.status !== 'synced' || !this.progress || (reset && !canReset(this.progress.meta))) return null;
    this.arsenalInFlight = true;
    const revision = this.revision;
    this.notify('saving');
    try {
      const submit = () => send(revision);
      const saved = await submit().catch(error => {
        if (codeOf(error) !== 'unavailable') throw error;
        return submit();
      });
      return this.acceptArsenalSnapshot(saved) ? saved.progress!.meta : null;
    } catch (error) {
      if (error instanceof AccountError && error.latest?.user.id === this.user.id) {
        if (!this.acceptArsenalSnapshot(error.latest) && !this.pending && this.snapshot().status === 'saving') this.notify('synced');
      } else {
        const code = codeOf(error);
        this.notify(code === 'expired' ? 'expired' : code === 'badSave' ? 'synced' : 'offline');
      }
      return null;
    } finally {
      this.arsenalInFlight = false;
      const receipt = this.arsenalReceipt;
      this.arsenalReceipt = null;
      if (receipt) await this.adoptWinterReceipt(receipt);
      if (this.pending && !this.view.conflict && this.snapshot().status !== 'expired') void this.flush();
    }
  }

  async resetShop(requestId: string) {
    const meta = await this.writeArsenal(revision => api.resetShop(this.user.id, revision, requestId), true);
    return meta?.lastReset?.id === requestId ? meta : null;
  }

  updateAppearance(kind: AppearanceKind, itemId: string) {
    return this.writeArsenal(revision => api.updateAppearance(this.user.id, revision, kind, itemId));
  }

  updatePrestige(itemId: string, action: PrestigeAction) {
    return this.writeArsenal(revision => api.updatePrestige(this.user.id, revision, itemId, action));
  }

  get hasPendingCoreOpen() { return !!this.pendingCoreOpen(); }

  private pendingCoreOpen() {
    try {
      const id = localStorage.getItem(this.coreOpenKey);
      return id && /^[a-z0-9-]{1,80}$/i.test(id) ? id : null;
    } catch { return null; }
  }

  async changeCore(action: CoreAction): Promise<CoreReward | true | null> {
    if (action.kind === 'open' && this.view.status === 'offline' && this.pendingCoreOpen()) {
      await this.refreshAfterExternalReset();
    }
    let reward: CoreReward | undefined;
    const accepted = await this.writeArsenal(async revision => {
      // Retain an ambiguous paid operation across retries and page reloads.
      // This id is account-scoped and the server binds its result to that id.
      if (action.kind === 'open') {
        try {
          const previous = this.pendingCoreOpen();
          if (previous) action = { kind: 'open', requestId: previous };
          localStorage.setItem(this.coreOpenKey, action.requestId);
        } catch { /* Idempotency still applies to the immediate retry. */ }
      }
      const clearOpen = () => {
        if (action.kind !== 'open') return;
        try {
          if (localStorage.getItem(this.coreOpenKey) === action.requestId) localStorage.removeItem(this.coreOpenKey);
        } catch { /* storage disabled */ }
      };
      try {
        const response = await api.changeCore(this.user.id, revision, action);
        const account = response.account;
        if (account.user.id !== this.user.id) throw new AccountError('expired');
        clearOpen();
        reward = response.reward;
        return account;
      } catch (error) {
        if (codeOf(error) !== 'unavailable') clearOpen();
        throw error;
      }
    });
    return accepted ? reward ?? true : null;
  }

  async adoptWinterReceipt(account: Account) {
    if (account.user.id !== this.user.id) throw new AccountError('expired');
    if (!account.progress) return;
    // Do not swap an in-flight or conflicted shop/progress save out for an old
    // reward receipt. Only reconcile its permanent seasonal rights.
    await this.sending;
    if (this.view.status === 'expired' || account.revision < this.revision) return;
    if (this.arsenalInFlight) {
      if (!this.arsenalReceipt || this.arsenalReceipt.revision < account.revision) this.arsenalReceipt = account;
      return;
    }
    this.observeCoreMilestones(account);
    if (this.adoptNewReset(account)) return;
    if (this.pending || this.view.conflict) {
      if (this.pending) {
        this.pending.progress = preserveCoreCollection(preserveWinter(this.pending.progress, account.progress), account.progress);
        this.progress = this.pending.progress;
        this.persist();
      }
      const conflict = this.view.conflict;
      this.notify(this.view.status, conflict && account.revision >= conflict.revision ? account : conflict);
      return;
    }
    this.progress = account.progress;
    this.revision = account.revision;
    this.coreCaseRevision = account.coreCaseRevision ?? this.coreCaseRevision;
    this.view = { status: 'synced', updatedAt: account.updatedAt };
    this.notify('synced');
  }

  get staleInventory() {
    const latest = this.view.conflict?.progress?.meta;
    return !!(this.pending && this.view.conflict && (
      (this.view.conflict.coreCaseRevision ?? 0) > this.pending.revision ||
      !!this.view.conflict.resetEpoch && this.view.conflict.resetEpoch !== this.pending.resetEpoch ||
      latest && (latest.lastReset || this.view.conflict.resetEpoch) && !sameReset(this.pending.progress.meta, latest)
    ));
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
    this.pending.progress = preserveCoreCollection(preserveWinter(this.pending.progress, latest.progress), latest.progress);
    this.progress = this.pending.progress;
    this.pending.revision = this.revision = latest.revision;
    this.pending.walletBarrier = this.coreCaseRevision = latest.coreCaseRevision ?? this.coreCaseRevision;
    this.persist();
    this.notify('saving');
    await this.flush();
  }

  get dirty() { return this.pending !== null; }
}

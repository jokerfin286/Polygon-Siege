import { RiftHud } from './ui/Rift';
import { readCoreCollection, type CoreAction, type CoreReward } from './game/cores';
import { prestigeTrail, type PrestigeAction } from './game/prestige';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Game, type PublicState, setBestCache } from './game/engine';
import { render } from './game/render';
import { CAMPAIGN_BOSS_IDS, ENEMIES } from './game/defs';
import { AdminPausePanel, type AdminPauseState } from './ui/AdminPausePanel';
import { AdminMenu } from './ui/AdminMenu';
import { BuildHud, BuildReplacementDialog } from './ui/BuildMode';
import { MAX_ADMIN_CREDIT } from './account/progress';
import { sfx } from './game/sfx';
import {
  loadScores, loadMuted, saveMuted, loadBest, loadShakeEnabled, saveShakeEnabled,
  addResult, clearPendingResult, loadPendingResult, savePendingResult, settleResult, type RunResult, type ScoreRow,
} from './game/storage';
import { loadMeta, saveMeta, buildStartConfig, buildCoreStartConfig, changeGuestCore, withWinterAppearance, WINTER_COLOR, shopSpent, resetGuest, changeGuestPrestige, changeGuestAppearance, type AppearanceKind, type Meta } from './game/meta';
import { StartScreen, LevelUpScreen, PauseScreen, GameOverScreen, CampaignClearScreen, DashButton } from './ui/Screens';
import {
  WINTER_CRYSTAL_GOAL, WINTER_REWARDS, buildWinterStartConfig, winterDay, winterModifier, winterOpen,
  type WinterModifier, type WinterReward,
} from './game/winterEvent';
import { WinterMenu, WinterResult, WinterTimer } from './ui/WinterEvent';
import { WinterMenuDecor } from './ui/WinterMenuDecor';
import { readWinterDaily, startWinter, WinterClaims, type WinterDaily, type WinterNotice } from './account/winter';
import { ShopModal } from './ui/Shop';
import { useArmoryNews } from './ui/armory-news';
import { FieldGuide } from './ui/FieldGuide';
import { Settings } from './ui/Settings';
import { enemyName, loadLang, saveLang, t, type Lang } from './i18n';
import { api, codeOf } from './account/api';
import { transferUrl } from './account/migration';
import { CloudSave } from './account/sync';
import { copy } from './account/copy';
import { AccountDialog, ProfileButton } from './ui/Account';
import { RunLog, command, type AdminTestAction } from './ranking/run';
import { startRanked, Submissions, type RankedTicket, type RankStatus } from './ranking/client';

function equipRenderMotifs(g: Game, meta: Meta) {
  g.cosmeticSkinId = meta.resetEquipped?.skin ?? (meta.winterColor2026 && meta.winterColorEquipped ? WINTER_COLOR.id : meta.colorId);
  g.cosmeticPrestigeTrailId = meta.resetEquipped?.trail;
  g.cosmeticPrestigeTrail = prestigeTrail(meta);
  g.cosmeticWinterTrail = meta.winterTrail2026 === true && meta.winterTrailEquipped === true;
}

const INITIAL: PublicState = {
  build: null, cursedBeacon: null, rift: null,
  winterCrystals: 0, winterCrystalGoal: WINTER_CRYSTAL_GOAL, winterBossDefeated: false,
  winterBossesDefeated: 0, winterBossIndex: 0, winterBossPhase: 0,
  phase: 'menu', score: 0, best: 0, level: 1, kills: 0, time: 0, hp: 100, maxHp: 100,
  shapeId: 'circle', weapons: ['disc'], choices: [], rerolls: 0, wave: 1, combo: 0, owned: {}, paused: false, coinsEarned: 0, bonusScore: 0, bonusCoins: 0, victory: false, endless: false,
};

const winterRights = { trail: 'winterTrail2026', color: 'winterColor2026', arena: 'winterArena2026' } as const;

const idle = () => () => {};
const noAccountMeta = () => null;

const available = typeof document !== 'undefined' && document.documentElement.dataset.accounts === 'enabled';

export default function App() {
  const [cloud, setCloud] = useState<CloudSave | null>(null);
  const [loading, setLoading] = useState(available);
  const [unreachable, setUnreachable] = useState(false);
  const [generation, setGeneration] = useState(0);
  useEffect(() => {
    if (!available) return;
    let active = true;
    api.session().then(account => {
      if (active) setCloud(new CloudSave(account));
    }).catch(error => {
      if (active && codeOf(error) !== 'expired') setUnreachable(true);
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const switchProfile = useCallback((next: CloudSave | null) => {
    setCloud(next);
    setUnreachable(false);
    setGeneration(n => n + 1);
  }, []);

  if (loading) return <div role="status" className="grid h-full place-items-center text-cyan-200">{copy(loadLang()).loading}</div>;
  return <GameShell key={generation} cloud={cloud} onSwitch={switchProfile} unreachable={unreachable} />;
}

function GameShell({ cloud, onSwitch, unreachable }: {
  cloud: CloudSave | null; onSwitch: (next: CloudSave | null) => void; unreachable: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gameRef = useRef<Game | null>(null);
  const log = useRef<RunLog | null>(null);
  const currentRankedRun = useRef<string | null>(null);
  const runResetId = useRef<string | null>(cloud ? cloud.resetGeneration : loadMeta().lastReset?.id ?? null);
  const [rankStatus, setRankStatus] = useState<RankStatus | null>(null);
  const [adminActionFailed, setAdminActionFailed] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [buildOpen, setBuildOpen] = useState(false);
  const buildOpenRef = useRef(false);
  const buildTrigger = useRef<HTMLButtonElement>(null);
  const buildReturnFocus = useCallback(() => buildTrigger.current, []);
  const [adminMenuOpen, setAdminMenuOpen] = useState(false);
  const [adminPreferenceBusy, setAdminPreferenceBusy] = useState(false);
  const [adminPreferenceError, setAdminPreferenceError] = useState(false);
  const [adminMenuBusy, setAdminMenuBusy] = useState(false);
  const [adminMenuMessage, setAdminMenuMessage] = useState<{ text: string; error?: boolean }>();
  const mainAdminButton = useRef<HTMLButtonElement>(null);
  const mainAdminReturnFocus = useCallback(() => mainAdminButton.current, []);
  const adminAccount = useSyncExternalStore(cloud?.subscribe ?? idle, () => cloud?.admin ?? null, noAccountMeta);
  const adminButton = useRef<HTMLButtonElement>(null);
  const adminUpgradeRun = useRef<string | null>(null);
  const adminResultRun = useRef<string | null>(null);
  const [adminFocusRoll, setAdminFocusRoll] = useState(false);
  const [adminSelectedBoss, setAdminSelectedBoss] = useState<string | null>(null);
  const getAdminButton = useCallback(() => adminButton.current, []);
  const [menuWorldRecord, setMenuWorldRecord] = useState<number>();
  const [boardRevision, setBoardRevision] = useState(0);
  const [coreMilestoneNotice, setCoreMilestoneNotice] = useState<{ runId: string; scores: readonly number[] } | null>(null);
  const freeCoreCases = useSyncExternalStore(cloud?.subscribe ?? idle, () => cloud?.freeCoreCases ?? 0, () => 0);
  const earnedCoreCases = useSyncExternalStore(cloud?.subscribe ?? idle, () => cloud?.earnedCoreCases ?? 0, () => 0);
  const [submissions] = useState(() => cloud ? new Submissions(cloud.user.id, (status, runId, context) => {
    // Background retries may confirm a record after a different run has started.
    // Keep that news on the menu without attributing it to the current result.
    if (status === 'worldRecord' && context?.board === 'build') setMenuWorldRecord(context.score);
    if (status === 'best' || status === 'worldRecord' || status === 'adminPublished' || status === 'verified') setBoardRevision(value => value + 1);
    if (context?.riftBonusCoins || context?.verifiedRunCoins) void cloud.refreshRiftWallet();
    if (context?.coreMilestones?.length) {
      if (currentRankedRun.current === runId) setCoreMilestoneNotice({ runId, scores: context.coreMilestones });
      void cloud.refreshCoreCases();
    }
    if (!currentRankedRun.current || currentRankedRun.current === runId)
      setRankStatus(status === 'rejected' && adminResultRun.current === runId ? 'adminUnverified' : status);
  }, cloud.resetGeneration) : null);
  const [starting, setStarting] = useState<'waiting' | 'failed' | 'rate' | 'restricted' | null>(null);
  const startingWinter = useRef(false);
  const launching = useRef(false);
  const dashRing = useRef<SVGCircleElement | null>(null);
  const dashFill = useRef<HTMLDivElement | null>(null);
  const ptrId = useRef<number | null>(null);

  const [st, setSt] = useState<PublicState>(INITIAL);
  const [choosingMode, setChoosingMode] = useState(false);
  const [winterRun, setWinterRun] = useState(false);
  const [winterWon, setWinterWon] = useState(false);
  const [winterClaim, setWinterClaim] = useState<WinterNotice | null>(null);
  const [winterMedalEarned, setWinterMedalEarned] = useState(false);
  const [runModifier, setRunModifier] = useState<WinterModifier>();
  const currentWinterRun = useRef<string | null>(null);
  const [winterClaims] = useState(() => cloud ? new WinterClaims(cloud, (runId, notice, newlyEarned) => {
    if (runId !== currentWinterRun.current) return;
    setWinterClaim(notice);
    if (newlyEarned) setWinterMedalEarned(true);
  }) : null);
  const accountMeta = useSyncExternalStore(cloud?.subscribe ?? idle, () => cloud?.progress?.meta ?? null, noAccountMeta);
  const publicAppearance = useSyncExternalStore(cloud?.subscribe ?? idle,
    () => cloud?.profilePublic ? cloud.cosmetics?.title ?? 'public' : 'private',
    () => 'private');
  const [winterClock, setWinterClock] = useState(Date.now);
  const [serverWinter, setServerWinter] = useState<WinterDaily | null>(null);
  const [dayChanged, setDayChanged] = useState(false);
  const winterAvailable = cloud && serverWinter ? serverWinter.open : winterOpen(winterClock);
  const shownModifier = serverWinter?.modifier ?? winterModifier(winterClock);
  const shownDay = serverWinter?.day ?? winterDay(winterClock);
  useEffect(() => {
    const refresh = () => setWinterClock(Date.now());
    const timer = window.setInterval(refresh, 1000);
    window.addEventListener('focus', refresh);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, []);
  useEffect(() => {
    if (!cloud) return;
    let active = true;
    const syncDay = () => {
      if (!document.hidden) void readWinterDaily().then(data => {
        if (active) setServerWinter(data);
      }).catch(() => {});
    };
    syncDay();
    const timer = window.setInterval(syncDay, 20_000);
    window.addEventListener('focus', syncDay);
    document.addEventListener('visibilitychange', syncDay);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', syncDay);
      document.removeEventListener('visibilitychange', syncDay);
    };
  }, [cloud]);
  const [scores, setScores] = useState<ScoreRow[]>(() => cloud?.progress?.scores ?? loadScores());
  const [accountOpen, setAccountOpen] = useState((!!cloud && !cloud.progress) || location.href === transferUrl);
  const [legacy, setLegacy] = useState(available && location.hash === '#from-pages');
  const [best, setBest] = useState(() => cloud?.progress?.best ?? loadBest());
  const [recovered, setRecovered] = useState<RunResult | null>(null);
  const [canSave, setCanSave] = useState(true);
  const [interrupted, setInterrupted] = useState(false);
  const [muted, setMuted] = useState<boolean>(() => loadMuted());
  const [shakeEnabled, setShakeEnabled] = useState(loadShakeEnabled);
  const [highlight, setHighlight] = useState(-1);
  const [localMeta, setMeta] = useState<Meta>(() => cloud?.progress?.meta ?? loadMeta());
  const meta = accountMeta ?? localMeta;
  const armoryNews = useArmoryNews(cloud?.user.id ?? null, meta, freeCoreCases, earnedCoreCases, !cloud || !!accountMeta);
  const winterOwned = !!meta.winter2026;
  const winterCollection = WINTER_REWARDS.filter(key => meta[winterRights[key]] === true);
  const [shopOpen, setShopOpen] = useState(false);
  const [shopInitialTab, setShopInitialTab] = useState<'shop' | 'cores'>('shop');
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideInitial, setGuideInitial] = useState<'bosses' | 'event'>('bosses');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const overlayRef = useRef(false);
  overlayRef.current = buildOpen || adminOpen || adminMenuOpen || choosingMode || shopOpen || guideOpen || settingsOpen || accountOpen || !!starting;
  const [lang, setLang] = useState<Lang>(() => loadLang());
  const metaRef = useRef<Meta>(meta);
  metaRef.current = meta;
  const displayedResetId = useRef<string | null>(cloud ? cloud.resetGeneration : meta.lastReset?.id ?? null);
  const showConfirmedReset = useCallback((latest: Meta) => {
    const id = cloud ? cloud.resetGeneration : latest.lastReset?.id ?? null;
    if (displayedResetId.current === id) return;
    displayedResetId.current = id;
    submissions?.useGeneration(id);
    const nextScore = cloud?.progress?.scores ?? loadScores();
    const nextBest = cloud?.progress?.best ?? loadBest();
    setScores(nextScore); setBest(nextBest); setBestCache(nextBest);
    setRecovered(null); setHighlight(-1); setRankStatus(null); setMenuWorldRecord(undefined); setCoreMilestoneNotice(null);
    setBoardRevision(value => value + 1);
    metaRef.current = latest;
    setMeta(latest);
  }, [cloud, submissions]);

  useEffect(() => {
    if (cloud && accountMeta) showConfirmedReset(accountMeta);
  }, [cloud, accountMeta, showConfirmedReset]);

  useEffect(() => {
    const reconcile = () => {
      if (document.hidden) return;
      if (cloud) void cloud.refreshAfterExternalReset();
      else showConfirmedReset(loadMeta());
    };
    const storage = (event: StorageEvent) => {
      if (!cloud && event.key === 'polygon-siege-guest-generation-v1') reconcile();
    };
    window.addEventListener('focus', reconcile);
    document.addEventListener('visibilitychange', reconcile);
    window.addEventListener('storage', storage);
    const timer = cloud ? window.setInterval(reconcile, 20_000) : null;
    return () => {
      window.removeEventListener('focus', reconcile);
      document.removeEventListener('visibilitychange', reconcile);
      window.removeEventListener('storage', storage);
      if (timer !== null) window.clearInterval(timer);
    };
  }, [cloud, showConfirmedReset]);

  useEffect(() => {
    if (!cloud || !adminAccount) return;
    const sync = () => { if (!document.hidden) void cloud.refreshAdmin(); };
    sync();
    const timer = window.setInterval(sync, 5000);
    window.addEventListener('focus', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [cloud, !!adminAccount]);

  const persistMeta = useCallback((next: Meta) => {
    const stored = cloud?.progress ? cloud.change({ ...cloud.progress, meta: next }) : saveMeta(next);
    setCanSave(stored);
    metaRef.current = next;
    setMeta(next);
  }, [cloud]);

  useEffect(() => {
    if (!cloud) return;
    const retry = () => {
      if (cloud.snapshot().status === 'offline') void cloud.flush();
      void submissions?.retry();
      void winterClaims?.retry();
    };
    retry();
    const timer = window.setInterval(retry, 15000);
    window.addEventListener('online', retry);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', retry);
    };
  }, [cloud, submissions, winterClaims]);

  /* ---------------- boot: game + loop + input ---------------- */
  useEffect(() => {
    setBestCache(cloud?.progress?.best ?? loadBest());
    try { document.documentElement.lang = loadLang(); } catch { /* ignore */ }
    const canvas = canvasRef.current!;
    const g = new Game(canvas, setSt);
    gameRef.current = g;
    g.onSaveStatus = setCanSave;
    equipRenderMotifs(g, metaRef.current);
    const owner = cloud?.user.id;
    const activeResetId = () => cloud ? cloud.resetGeneration : loadMeta().lastReset?.id ?? null;
    g.onCheckpoint = result => {
      if (g.usedAdminTest || runResetId.current !== activeResetId()) return true;
      // Recovery copies contain only base coins for signed-in accounts. The
      // additional wallet credit is issued by the server, once per verified run.
      const base = cloud && g.serverPaysFullRun ? { ...result, coins: 0 } : cloud && g.riftBonusCoins > 0 ? { ...result, coins: result.coins - g.riftBonusCoins } : result;
      const saved = savePendingResult(base, owner, runResetId.current);
      const proof = log.current?.proof(result);
      if (saved && proof) submissions?.checkpoint(proof);
      return saved;
    };
    g.onResult = result => {
      adminUpgradeRun.current = null;
      if (g.winterMode) {
        setWinterWon(g.winterWon);
        if (!g.winterWon) return;
        if (cloud) {
          const proof = log.current?.proof(result);
          if (!proof || !winterClaims) {
            setWinterClaim({ state: 'rejected', reward: null });
            return;
          }
          setWinterClaim({ state: 'pending', reward: null });
          winterClaims.finish(proof, cloud.progress?.meta.winter2026 === true);
        } else {
          const previous = loadMeta();
          const unowned = WINTER_REWARDS.filter(key => previous[winterRights[key]] !== true);
          const reward: WinterReward | null = unowned.length ? unowned[Math.floor(Math.random() * unowned.length)] : null;
          const next: Meta = { ...previous, winter2026: true, ...(reward ? { [winterRights[reward]]: true } : {}) };
          const stored = saveMeta(next);
          setCanSave(stored);
          if (stored) {
            metaRef.current = next;
            setMeta(next);
            setWinterMedalEarned(!previous.winter2026);
          }
          setWinterClaim(stored ? { state: 'local', reward } : { state: 'rejected', reward: null });
        }
        return;
      }
      if (runResetId.current !== activeResetId()) {
        // A reset on another tab invalidates this entire ordinary run.
        // finishRun may update its visual cache after invoking onResult.
        queueMicrotask(() => setBestCache(cloud?.progress?.best ?? loadBest()));
        return;
      }
      if (g.usedAdminTest) {
        adminResultRun.current = result.runId;
        setHighlight(-1);
        setRecovered(null);
        if (owner) clearPendingResult(result.runId, owner, runResetId.current);
        submissions?.forgetCheckpoint(result.runId);
        const proof = log.current?.proof(result);
        if (!proof || !submissions) setRankStatus('adminUnverified');
        else submissions.finish(result, proof);
        return;
      }
      const current = cloud?.progress;
      const saved = current
        ? addResult(g.serverPaysFullRun ? { ...result, coins: 0 } : g.riftBonusCoins > 0 ? { ...result, coins: result.coins - g.riftBonusCoins } : result,
            current.meta, current.scores, current.best)
        : settleResult(result, metaRef.current);
      const stored = cloud && current
        ? cloud.change({ version: 1, meta: saved.meta, scores: saved.scores, best: saved.best })
        : 'saved' in saved && saved.saved === true;
      if (log.current?.full) setRankStatus('limit');
      else submissions?.finish(result, log.current?.proof(result));
      if (stored && owner) clearPendingResult(result.runId, owner, runResetId.current);
      setScores(saved.scores);
      setHighlight(saved.scores.findIndex(row => row.runId === result.runId));
      setBestCache(saved.best);
      setBest(saved.best);
      metaRef.current = saved.meta;
      setMeta(saved.meta);
      setCanSave(stored);
    };
    const pending = cloud && !cloud.progress ? null : loadPendingResult(owner, activeResetId());
    if (pending) {
      g.onResult(pending);
      setRecovered(pending);
    }
    g.onSpendReroll = () => {
      if (g.usedAdminTest) return;
      const next = { ...metaRef.current, shopSpent: shopSpent(metaRef.current), rerollStock: Math.max(0, metaRef.current.rerollStock - 1) };
      persistMeta(next);
    };
    g.lang = loadLang();
    g.applyMeta(withWinterAppearance(buildStartConfig(metaRef.current), metaRef.current));
    g.fx.setShakeEnabled(loadShakeEnabled());

    let raf = 0;
    let last = performance.now();
    let failed = false;
    const loop = (t: number) => {
      const dt = (t - last) / 1000;
      last = t;
      // Keep the React controls available if a frame fails. Retry only after
      // the player resumes or leaves the interrupted run.
      if (!failed || g.phase === 'playing' || g.phase === 'menu') {
        try {
          if (!buildOpenRef.current) {
            if (log.current) log.current.frame(g, dt);
            else g.frame(dt);
          }
          render(g, t / 1000);
          if (failed) { failed = false; setInterrupted(false); }
        } catch (error) {
          if (!g.victory || g.phase === 'menu' || g.phase === 'dead') throw error;
          console.error('Polygon Siege frame failed', error);
          failed = true;
          if (g.phase === 'playing') g.pause();
          else g.checkpoint();
          setInterrupted(true);
        }
      }
      // dash UI (direct DOM for 60fps smoothness)
      if (dashRing.current) {
        const cd = g.dashCd;
        const max = 1.5 * (g.stats?.dashCdMul || 1);
        const C = 2 * Math.PI * 26;
        const f = cd > 0 ? 1 - Math.min(1, cd / max) : 1;
        dashRing.current.style.strokeDashoffset = String(C * (1 - f));
        dashRing.current.style.opacity = f >= 1 ? '1' : '0.45';
      }
      if (dashFill.current) {
        const f = g.dashCd > 0 ? 0 : 1;
        dashFill.current.style.transform = `scale(${f})`;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    /* ---- keyboard ---- */
    const kd = (e: KeyboardEvent) => {
      if (overlayRef.current || (e.target instanceof Element && e.target.closest('[data-admin-hud], [data-build-hud]'))) return;
      const physical: Record<string, string> = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', KeyP: 'p', KeyM: 'm' };
      const k = physical[e.code] || e.key.toLowerCase();
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
      if (k === 'escape' || k === 'p') { if (!e.repeat) g.togglePause(); return; }
      if (k === 'm') { if (!e.repeat) setMuted((m) => !m); return; }
      if (k === 'e') { if (!e.repeat) log.current ? log.current.activateBeacon(g) : g.activateCursedBeacon(); return; }
      if (k === ' ') { g.tryDash(); return; }
      if (k === 'shift') { g.tryDash(); return; }
      g.keys.add(k);
    };
    const ku = (e: KeyboardEvent) => {
      const physical: Record<string, string> = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd' };
      g.keys.delete(physical[e.code] || e.key.toLowerCase());
    };
    const blur = () => { g.keys.clear(); g.touchActive = false; ptrId.current = null; };
    window.addEventListener('keydown', kd, { passive: false });
    window.addEventListener('keyup', ku);
    window.addEventListener('blur', blur);

    /* ---- pointer (touch joystick / mouse drag) ---- */
    const local = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const pd = (e: PointerEvent) => {
      if (g.phase !== 'playing' || buildOpenRef.current) return;
      if (ptrId.current !== null) return;
      ptrId.current = e.pointerId;
      const p = local(e);
      g.touchActive = true; g.tOx = p.x; g.tOy = p.y; g.tX = p.x; g.tY = p.y;
      canvas.setPointerCapture(e.pointerId);
    };
    const pm = (e: PointerEvent) => {
      if (ptrId.current !== e.pointerId) return;
      const p = local(e);
      g.tX = p.x; g.tY = p.y;
    };
    const pu = (e: PointerEvent) => {
      if (ptrId.current !== e.pointerId) return;
      ptrId.current = null;
      g.touchActive = false;
    };
    canvas.addEventListener('pointerdown', pd);
    canvas.addEventListener('pointermove', pm);
    canvas.addEventListener('pointerup', pu);
    canvas.addEventListener('pointercancel', pu);

    /* ---- resize ---- */
    const onResize = () => g.resize();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    const ro = new ResizeObserver(onResize);
    ro.observe(canvas);

    const vis = () => { if (document.hidden) g.pause(); };
    const checkpoint = () => g.checkpoint();
    document.addEventListener('visibilitychange', vis);
    window.addEventListener('pagehide', checkpoint);
    window.addEventListener('error', checkpoint);
    window.addEventListener('unhandledrejection', checkpoint);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      window.removeEventListener('blur', blur);
      canvas.removeEventListener('pointerdown', pd);
      canvas.removeEventListener('pointermove', pm);
      canvas.removeEventListener('pointerup', pu);
      canvas.removeEventListener('pointercancel', pu);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      ro.disconnect();
      document.removeEventListener('visibilitychange', vis);
      window.removeEventListener('pagehide', checkpoint);
      window.removeEventListener('error', checkpoint);
      window.removeEventListener('unhandledrejection', checkpoint);
      gameRef.current = null;
    };
  }, [cloud, persistMeta, submissions, winterClaims]);

  useEffect(() => {
    const g = gameRef.current;
    if (g) equipRenderMotifs(g, meta);
  }, [meta]);

  /* ---------------- actions ---------------- */
  const launch = useCallback(async (winter = false) => {
    const g = gameRef.current;
    if (!g || launching.current || (winter && !winterAvailable)) return;
    launching.current = true;
    const launchGeneration = cloud ? cloud.resetGeneration : loadMeta().lastReset?.id ?? null;
    startingWinter.current = winter;
    sfx.resume();
    sfx.select();
    let ticket: RankedTicket | undefined;
    let winterTicket: Awaited<ReturnType<typeof startWinter>> | undefined;
    if (cloud) {
      setStarting('waiting');
      try {
        if (winter) winterTicket = await startWinter(cloud, shownDay);
        else ticket = await startRanked(cloud);
      } catch (error) {
        const code = codeOf(error);
        if (code === 'expired') cloud.expire();
        if (gameRef.current !== g) return;
        if (winter && (code === 'dayChanged' || code === 'closed') && g.phase === 'menu') {
          const latest = await readWinterDaily().catch(() => null);
          if (gameRef.current !== g) return;
          if (latest) setServerWinter(latest);
          setDayChanged(code === 'dayChanged');
          setChoosingMode(true);
          launching.current = false;
          setStarting(null);
        } else setStarting(code === 'rate' ? 'rate' : code === 'competitiveRestricted' ? 'restricted' : 'failed');
        return;
      }
    }
    if (gameRef.current !== g) return;
    if (!winter && launchGeneration !== (cloud ? cloud.resetGeneration : loadMeta().lastReset?.id ?? null)) {
      launching.current = false;
      setStarting(null);
      return;
    }
    if (g.phase === 'paused' && g.endless) g.leaveRun();
    launching.current = false;
    setStarting(null);
    const seed = () => globalThis.crypto?.getRandomValues(new Uint32Array(1))[0] ?? Math.floor(Math.random() * 0x100000000);
    const winterSeed = winter ? winterTicket ?? {
      runId: globalThis.crypto?.randomUUID?.() ?? 'local-winter-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2),
      seed: seed(), day: shownDay, modifier: shownModifier,
    } : undefined;
    const runTicket = winter ? winterSeed : ticket;
    runResetId.current = launchGeneration;
    log.current = runTicket ? new RunLog(runTicket) : null;
    adminUpgradeRun.current = null;
    adminResultRun.current = null;
    setAdminFocusRoll(false);
    setAdminSelectedBoss(null);
    currentWinterRun.current = winterSeed?.runId ?? null;
    setCoreMilestoneNotice(null);
    if (!winter) {
      currentRankedRun.current = ticket?.runId ?? null;
      setRankStatus(null);
      setMenuWorldRecord(undefined);
    }
    setHighlight(-1);
    setRecovered(null);
    setAdminActionFailed(false);
    setAdminOpen(false);
    setWinterRun(winter);
    setWinterWon(false);
    setWinterClaim(null);
    setWinterMedalEarned(false);
    setDayChanged(false);
    setRunModifier(winterSeed?.modifier);
    const loadout = winter ? buildWinterStartConfig() : ticket?.config ?? buildCoreStartConfig(metaRef.current);
    g.applyMeta(withWinterAppearance(loadout, metaRef.current));
    g.reset(runTicket, winter, winterSeed?.modifier, !winter && !runTicket);
    if (document.hidden) g.pause();
  }, [cloud, winterAvailable, shownDay, shownModifier]);
  const chooseMode = useCallback(() => {
    if (!overlayRef.current) setChoosingMode(true);
  }, []);
  const play = useCallback(() => {
    if (!overlayRef.current) void launch();
  }, [launch]);

  const playWinter = useCallback(() => {
    if (!overlayRef.current) void launch(true);
  }, [launch]);

  const updateMeta = useCallback((m: Meta) => {
    persistMeta(m);
    // live-apply cosmetics so the menu reflects the choice immediately
    const g = gameRef.current;
    if (g) { g.applyMeta(withWinterAppearance(buildStartConfig(m), m)); g.push(); }
  }, [persistMeta]);

  const resetShop = useCallback(async () => {
    const id = globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
    const next = cloud ? await cloud.resetShop(id) : await resetGuest(metaRef.current, id);
    if (!next?.lastReset) return null;
    // The guest write / account transaction has already committed.
    setCanSave(true);
    const latest = cloud?.progress?.meta ?? next;
    showConfirmedReset(latest);
    metaRef.current = latest;
    setMeta(latest);
    const g = gameRef.current;
    if (g) { g.applyMeta(withWinterAppearance(buildStartConfig(latest), latest)); g.push(); }
    return next.lastReset.reward;
  }, [cloud, showConfirmedReset]);

  const applyShopAppearance = useCallback((next: Meta | null) => {
    if (!next) return false;
    const latest = cloud?.progress?.meta ?? next;
    setCanSave(true);
    metaRef.current = latest;
    setMeta(latest);
    const g = gameRef.current;
    if (g) {
      equipRenderMotifs(g, latest);
      g.applyMeta(withWinterAppearance(buildStartConfig(latest), latest));
      g.push();
    }
    return true;
  }, [cloud]);

  const updateAppearance = useCallback(async (kind: AppearanceKind, id: string) =>
    applyShopAppearance(cloud ? await cloud.updateAppearance(kind, id) : await changeGuestAppearance(kind, id)),
  [cloud, applyShopAppearance]);

  const updatePrestige = useCallback(async (id: string, action: PrestigeAction) =>
    applyShopAppearance(cloud ? await cloud.updatePrestige(id, action) : await changeGuestPrestige(id, action)),
  [cloud, applyShopAppearance]);

  const [coreBusy, setCoreBusy] = useState(false);
  const [coreError, setCoreError] = useState('');
  const [coreReward, setCoreReward] = useState<CoreReward>();
  const [coreReveal, setCoreReveal] = useState(false);
  const coreLock = useRef(false);
  const openRequest = useRef<string | null>(null);
  const coreCollection = readCoreCollection(meta.coreCollection);
  const changeCore = useCallback(async (id?: string) => {
    if (coreLock.current) return;
    coreLock.current = true;
    setCoreBusy(true); setCoreError('');
    try {
      const action: CoreAction = id ? { kind: 'equip', id } : {
        kind: 'open', requestId: openRequest.current ??= globalThis.crypto?.randomUUID?.() ??
          Date.now().toString(36) + '-' + Math.random().toString(36).slice(2),
      };
      const guest = cloud ? null : await changeGuestCore(action);
      const result = cloud ? await cloud.changeCore(action) : guest ? guest.reward ?? true : null;
      const latest = cloud?.progress?.meta ?? guest?.meta ?? null;
      if (!result || !latest) throw new Error('Core update not confirmed');
      applyShopAppearance(latest);
      if (action.kind === 'open' && typeof result === 'object') {
        openRequest.current = null;
        setCoreReward(result);
        setCoreReveal(true);
      }
    } catch {
      setCoreError(lang === 'ru' ? 'Не удалось сохранить изменение. Попробуй ещё раз.' : 'Could not save the change. Try again.');
    } finally { coreLock.current = false; setCoreBusy(false); }
  }, [cloud, lang, applyShopAppearance]);

  const changeLang = useCallback((l: Lang) => {
    saveLang(l);
    setLang(l);
    try { document.documentElement.lang = l; } catch { /* ignore */ }
    const g = gameRef.current;
    if (g) { g.lang = l; g.push(); }
    sfx.select();
  }, []);

  const openShop = useCallback(() => { sfx.resume(); sfx.select(); setShopInitialTab('shop'); setShopOpen(true); }, []);
  const openCoreShop = useCallback(() => { sfx.resume(); sfx.select(); setShopInitialTab('cores'); setShopOpen(true); }, []);
  const closeShop = useCallback(() => { setShopOpen(false); }, []);
  const openGuide = useCallback((section: 'bosses' | 'event' = 'bosses') => { gameRef.current?.keys.clear(); sfx.select(); setGuideInitial(section); setGuideOpen(true); }, []);
  const openMainGuide = useCallback(() => openGuide(), [openGuide]);
  const closeGuide = useCallback(() => setGuideOpen(false), []);
  const openSettings = useCallback(() => {
    gameRef.current?.keys.clear();
    sfx.select();
    setSettingsOpen(true);
  }, []);
  const changeShake = (enabled: boolean) => {
    gameRef.current?.fx.setShakeEnabled(enabled);
    setShakeEnabled(enabled);
    saveShakeEnabled(enabled);
  };

  const resume = useCallback(() => { sfx.select(); gameRef.current?.resume(); }, []);
  const pause = useCallback(() => { sfx.select(); gameRef.current?.pause(); }, []);
  const quit = useCallback(() => {
    sfx.select();
    const g = gameRef.current;
    const run = log.current;
    adminUpgradeRun.current = null;
    setAdminOpen(false);
    if (g?.usedAdminTest && g.phase !== 'dead' && g.phase !== 'menu' && (g.victory || g.endless)) {
      // The server requires an explicit terminal command for an admin run.
      // Keep this run's log and receipt identity until onResult queues its proof.
      if (!run?.adminAction(g, { kind: 'finish' })) setRankStatus('adminUnverified');
    }
    g?.leaveRun();
    setWinterRun(false);
    log.current = null;
  }, []);

  const continueEndless = useCallback(() => {
    sfx.select();
    if (gameRef.current?.phase === 'clear') log.current?.record(command.endless);
    gameRef.current?.continueEndless();
  }, []);

  const clearAdminInput = useCallback(() => {
    const g = gameRef.current;
    if (g) { g.keys.clear(); g.touchActive = false; g.wantDash = false; }
    const pointer = ptrId.current;
    ptrId.current = null;
    const canvas = canvasRef.current;
    if (pointer !== null && canvas?.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer);
  }, []);

  const afterLevelChoice = useCallback((g: Game) => {
    const run = log.current;
    if (!run || adminUpgradeRun.current !== run.runId) return;
    const nextPhase = g.phase as PublicState['phase'];
    if (nextPhase === 'levelup') return; // Finish a queued chain first.
    adminUpgradeRun.current = null;
    if (nextPhase !== 'playing' || !cloud?.admin?.enabled) return;
    clearAdminInput();
    overlayRef.current = true;
    setAdminFocusRoll(true);
    setAdminOpen(true);
    g.pause(); // No gameplay frame can advance before the admin panel reopens.
  }, [clearAdminInput, cloud]);
  const pick = useCallback((key: string) => {
    const g = gameRef.current;
    if (!g || g.phase !== 'levelup') return;
    const index = g.choices.findIndex(c => c.key === key);
    if (index < 0) return;
    log.current?.record(command.pick + index);
    g.pick(key);
    afterLevelChoice(g);
  }, [afterLevelChoice]);
  const keepCore = useCallback(() => {
    const g = gameRef.current;
    if (!g?.keepCore()) return;
    log.current?.record(command.keepCore);
    afterLevelChoice(g);
  }, [afterLevelChoice]);
  const reroll = useCallback(() => {
    const g = gameRef.current;
    if (g?.phase === 'levelup' && g.rerolls > 0) { log.current?.record(command.reroll); g.reroll(); }
  }, []);
  const dash = useCallback(() => {
    if (!buildOpenRef.current) gameRef.current?.tryDash();
  }, []);

  const openBuild = useCallback(() => {
    const g = gameRef.current;
    if (g?.phase !== 'playing' || !st.build?.canReplace || overlayRef.current || buildOpenRef.current) return;
    clearAdminInput();
    buildOpenRef.current = true;
    overlayRef.current = true;
    setBuildOpen(true);
  }, [clearAdminInput, st.build?.canReplace]);

  const closeBuild = useCallback(() => {
    clearAdminInput();
    buildOpenRef.current = false;
    setBuildOpen(false);
  }, [clearAdminInput]);

  const previewBuild = useCallback((id: string) => {
    return buildOpenRef.current ? gameRef.current?.buildReplacementChoices(id) ?? [] : [];
  }, []);

  const replaceBuild = useCallback((id: string, choice: number) => {
    const g = gameRef.current;
    if (!buildOpenRef.current || g?.phase !== 'playing') return false;
    const run = log.current;
    const changed = run ? run.replaceBuild(g, id, choice) : g.replaceBuildCard(id, choice);
    if (changed) closeBuild();
    return changed;
  }, [closeBuild]);

  useEffect(() => {
    if (buildOpen && (st.phase !== 'playing' || !st.build?.token)) closeBuild();
  }, [buildOpen, st.phase, st.build?.token, closeBuild]);

  const openAdmin = useCallback(() => {
    const g = gameRef.current;
    if (!g?.adminAllowed || g.winterMode || g.phase !== 'playing' || !cloud?.admin?.enabled || !log.current || overlayRef.current) return;
    clearAdminInput();
    overlayRef.current = true;
    setAdminActionFailed(false);
    setAdminFocusRoll(false);
    setAdminOpen(true);
    g.pause();
  }, [clearAdminInput, cloud]);

  const closeAdmin = useCallback(() => {
    clearAdminInput();
    setAdminOpen(false);
    const g = gameRef.current;
    if (g?.phase === 'paused' && !document.hidden) g.resume();
  }, [clearAdminInput]);

  const runAdminAction = useCallback((action: AdminTestAction) => {
    const g = gameRef.current;
    const run = log.current;
    if (!adminOpen || !g?.adminAllowed || !run || g.phase !== 'paused' || g.winterMode || !cloud?.admin?.enabled) return;
    const wasTest = g.usedAdminTest;
    const ok = run.adminAction(g, action);
    if (ok && !wasTest && g.usedAdminTest) {
      // A campaign checkpoint may predate the first admin action. A test run
      // must no longer recover or pay out that checkpoint under this run ID.
      clearPendingResult(run.runId, cloud.user.id, runResetId.current);
      submissions?.forgetCheckpoint(run.runId);
    }
    setAdminActionFailed(!ok);
    if (ok && (g.phase as PublicState['phase']) !== 'paused') {
      adminUpgradeRun.current = action.kind === 'upgrade' && (g.phase as PublicState['phase']) === 'levelup' ? run.runId : null;
      setAdminOpen(false);
    }
  }, [adminOpen, cloud, submissions]);

  useEffect(() => {
    if (adminAccount?.enabled) return;
    adminUpgradeRun.current = null;
    setAdminMenuOpen(false);
    if (adminOpen) closeAdmin();
  }, [adminAccount?.enabled, adminOpen, closeAdmin]);

  const openAdminMenu = useCallback(() => {
    if (!cloud?.admin?.enabled || gameRef.current?.phase !== 'menu' || overlayRef.current) return;
    overlayRef.current = true;
    setAdminMenuMessage(undefined);
    setAdminMenuOpen(true);
    void cloud.refreshAdmin();
  }, [cloud]);

  const changeAdminPreference = useCallback(async (enabled: boolean) => {
    if (!cloud?.admin || adminPreferenceBusy) return;
    setAdminPreferenceBusy(true);
    setAdminPreferenceError(false);
    try { await cloud.setAdminEnabled(enabled); }
    catch {
      setAdminPreferenceError(true);
      await cloud.refreshAdmin();
    } finally { setAdminPreferenceBusy(false); }
  }, [cloud, adminPreferenceBusy]);

  const performAdminMenuAction = async (value: number | string) => {
    if (!cloud?.admin?.enabled || adminMenuBusy) return;
    const credit = typeof value === 'number';
    setAdminMenuBusy(true);
    setAdminMenuMessage(undefined);
    try {
      if (credit) await cloud.adminCredit(value);
      else {
        await cloud.adminRemoveTest(value);
        setBoardRevision(n => n + 1);
      }
      setAdminMenuMessage({ text: lang === 'ru'
        ? credit ? 'Монеты начислены.' : 'Тестовый результат удалён.'
        : credit ? 'Coins credited.' : 'Test score removed.' });
    } catch (error) {
      const code = codeOf(error);
      const ru = lang === 'ru';
      const text = code === 'conflict'
        ? credit ? (ru ? 'Сохранение изменилось. Синхронизируй профиль и попробуй снова.' : 'Your save changed. Sync the profile and try again.')
          : (ru ? 'Результат изменился. Открой подтверждение снова.' : 'The score changed. Open the confirmation again.')
        : code === 'pendingAdminAction' ? (ru ? 'Сначала повтори прежнее действие с той же суммой или результатом.' : 'Retry the previous action with the same amount or score first.')
          : (ru ? 'Не удалось подтвердить действие. Проверь журнал; повтор того же запроса не удвоит операцию.'
            : 'Could not confirm the action. Check the journal; retrying the same request will not duplicate it.');
      setAdminMenuMessage({ text, error: true });
      void cloud.refreshAdmin();
    } finally { setAdminMenuBusy(false); }
  };

  const changeAdminState = (patch: Partial<Omit<AdminPauseState, 'usedAdmin'>>) => {
    if (patch.immortal !== undefined) runAdminAction({ kind: 'immortality', enabled: patch.immortal });
    else if (patch.oneHit !== undefined) runAdminAction({ kind: 'oneHit', enabled: patch.oneHit });
    else if (patch.multiplier !== undefined) runAdminAction({ kind: 'multiplier', value: patch.multiplier });
    else if (patch.publishTest !== undefined) runAdminAction({ kind: 'publish', enabled: patch.publishTest });
  };

  const toggleMute = useCallback(() => setMuted((m) => !m), []);
  useEffect(() => {
    sfx.setMuted(muted);
    saveMuted(muted);
  }, [muted]);

  const inGame = st.phase !== 'menu';
  const adminGame = gameRef.current;
  const adminTestResult = adminGame?.usedAdminTest === true;
  const adminHud = st.phase === 'playing' && !winterRun && adminAccount?.enabled === true && adminGame?.adminAllowed === true;
  const adminPanel = adminOpen && st.phase === 'paused' && !winterRun && adminAccount?.enabled === true && adminGame?.adminAllowed && log.current
    ? <AdminPausePanel lang={lang} eligible onClose={closeAdmin} returnFocus={getAdminButton}
      focusRoll={adminFocusRoll} selectedBoss={adminSelectedBoss} onSelectedBossChange={setAdminSelectedBoss} state={{
        immortal: adminGame.adminImmortality, oneHit: adminGame.adminOneHit, multiplier: adminGame.adminScoreMultiplier,
        publishTest: adminGame.publicAdminTest, usedAdmin: adminGame.usedAdminTest,
      }} bosses={adminGame.adminBossAvailable ? adminGame.campaignBossIds.map(id => ({ id, label: enemyName(lang, id, ENEMIES[id].name) })) : []}
      onChange={changeAdminState}
      onSpawnBoss={id => runAdminAction({ kind: 'boss', index: id === null ? 'random' : CAMPAIGN_BOSS_IDS.indexOf(id) })}
      onRollUpgrade={() => runAdminAction({ kind: 'upgrade' })}
      onFinishTest={() => runAdminAction({ kind: 'finish' })}
      finishDisabled={!log.current.canFinishAdminTest(adminGame)}
      message={adminActionFailed ? (lang === 'ru'
        ? 'Сейчас действие недоступно. Босс уже может быть на арене или может быть побеждён.'
        : 'This action is unavailable now. The boss may already be active or defeated.') : undefined} />
    : undefined;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#05070f]">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

      {/* top-right controls */}
      {inGame && st.phase !== 'dead' && (
        <div className="absolute right-3 top-3 z-20 flex gap-2">
          <button
            onClick={toggleMute}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/12 bg-black/45 text-sm text-slate-300 backdrop-blur-sm active:scale-95"
            aria-label={t(lang, 'sound')}
            aria-pressed={!muted}
          >
            {muted ? '🔇' : '🔊'}
          </button>
          {(adminHud || (adminOpen && adminAccount?.enabled && st.phase === 'paused')) && <button
            type="button" ref={adminButton} data-admin-hud onClick={openAdmin}
            className="flex h-11 min-w-11 items-center gap-1.5 rounded-xl border border-cyan-300/40 bg-slate-950/85 px-2.5 text-xs font-bold text-cyan-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300"
            aria-label={lang === 'ru' ? 'Панель тестирования' : 'Testing controls'}
            aria-haspopup="dialog" aria-expanded={adminOpen}
          >
            <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
              <path d="M4 6h16M4 12h16M4 18h16M8 3v6m8 0v6m-6 0v6" />
            </svg>
            <span>{lang === 'ru' ? 'Админ' : 'Admin'}</span>
          </button>}
          {st.phase === 'playing' && <button
            onClick={pause}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/12 bg-black/45 text-sm text-slate-300 backdrop-blur-sm active:scale-95"
            aria-label={t(lang, 'pause')}
          >
            ❚❚
          </button>}
        </div>
      )}

      {winterRun && st.phase === 'playing' && <div className="pointer-events-none absolute inset-x-0 top-2 z-20 text-center"><WinterTimer lang={lang} elapsed={st.time} crystals={st.winterCrystals} goal={st.winterCrystalGoal}
        modifier={runModifier} bossesDefeated={st.winterBossesDefeated} bossIndex={st.winterBossIndex} phase={st.winterBossPhase} /></div>}
      {!winterRun && <RiftHud lang={lang} rift={st.rift} playing={st.phase === 'playing'} />}
      {st.phase === 'playing' && st.cursedBeacon && <div className="curse-hud" data-build-hud>
        {st.cursedBeacon.active ? <span>{lang === 'ru' ? 'Выживи' : 'Survive'} · {st.cursedBeacon.seconds} {lang === 'ru' ? 'с' : 's'}</span>
          : <button type="button" disabled={!st.cursedBeacon.canActivate} onClick={() => {
            const game = gameRef.current;
            if (!game || overlayRef.current) return;
            if (log.current) log.current.activateBeacon(game);
            else game.activateCursedBeacon();
          }} title={lang === 'ru' ? 'Выживи 20 секунд и получи жетон замены' : 'Survive 20 seconds to earn a replacement token'}>
            {st.cursedBeacon.canActivate ? (lang === 'ru' ? 'Активировать маяк' : 'Activate beacon') : (lang === 'ru' ? 'Подойди к маяку' : 'Approach the beacon')}
            <small>{st.cursedBeacon.seconds} {lang === 'ru' ? 'с' : 's'}</small>
          </button>}
      </div>}
      {st.phase === 'playing' && st.build && <BuildHud lang={lang} build={st.build} open={buildOpen}
        triggerRef={buildTrigger} onOpen={openBuild} />}
      {buildOpen && st.phase === 'playing' && st.build && <BuildReplacementDialog lang={lang} build={st.build}
        onClose={closeBuild} onPreview={previewBuild} onReplace={replaceBuild} returnFocus={buildReturnFocus}
        renderChoices={replacement => <LevelUpScreen lang={lang} st={st} onPick={replacement.onPick} replacement={replacement} />} />}
      {st.phase === 'playing' && !!st.owned.dash && <DashButton onPress={dash} ringRef={dashRing} fillRef={dashFill} />}

      {st.phase === 'menu' && !shopOpen && (
        <StartScreen lang={lang} muted={muted} onMute={toggleMute} freeCoreCases={freeCoreCases} onCoreShop={openCoreShop} arsenalHasNews={armoryNews.unread.length > 0}
          coreMilestones={coreMilestoneNotice && coreMilestoneNotice.runId === currentRankedRun.current ? coreMilestoneNotice.scores : undefined} best={best} scores={scores} coins={meta.coins} recovered={recovered}
          online={available} signedIn={!!cloud} publicAppearance={publicAppearance} boardRevision={boardRevision} status={rankStatus} worldRecordScore={menuWorldRecord}
          adminControl={adminAccount?.enabled && <button type="button" ref={mainAdminButton} onClick={openAdminMenu}
            className="min-h-11 rounded-xl border border-cyan-300/40 bg-cyan-300/10 px-4 py-2.5 text-xs font-bold text-cyan-100 focus-visible:outline focus-visible:outline-cyan-300"
            aria-haspopup="dialog" aria-expanded={adminMenuOpen}>
            {lang === 'ru' ? 'Админ' : 'Admin'}
          </button>}
          menuDecor={<WinterMenuDecor active={winterAvailable} lowGraphics={!shakeEnabled} />}
          eventCard={<WinterMenu lang={lang} now={winterClock} available={winterAvailable} choosing={choosingMode} dayChanged={dayChanged} onDetails={() => openGuide('event')}
            onBack={() => setChoosingMode(false)}
            onStart={winter => { setChoosingMode(false); void launch(winter); }} />}
          profile={<>
            {legacy && <div className="flex w-full items-center justify-center gap-2 text-sm text-amber-200">
              <button className="rounded-xl border border-amber-300/30 bg-amber-300/10 px-4 py-2" onClick={() => setAccountOpen(true)}>
                {lang === 'ru' ? 'Перенести прогресс с GitHub Pages' : 'Transfer my GitHub Pages save'}
              </button>
              <button className="p-2" aria-label={copy(lang).close} onClick={() => {
                history.replaceState(null, '', location.pathname);
                setLegacy(false);
              }}>×</button>
            </div>}
            <ProfileButton lang={lang} cloud={cloud} open={() => setAccountOpen(true)} />
            {unreachable && <span className="w-full text-center text-xs text-amber-200">{copy(lang).sessionFailed}</span>}
          </>}
          onPlay={chooseMode} onShop={openShop} onLang={changeLang} onGuide={openMainGuide} onSettings={openSettings} />
      )}
      {accountOpen && <AccountDialog lang={lang} cloud={cloud} available={available}
        guest={{ version: 1, meta, scores, best }} onSwitch={onSwitch} onProfileChange={updateMeta} onClose={() => setAccountOpen(false)} />}
      {st.phase === 'menu' && shopOpen && (
        <ShopModal lang={lang} meta={meta} unreadTabs={armoryNews.unread} onTabViewed={armoryNews.markSeen} initialTab={shopInitialTab} freeCoreCases={freeCoreCases} coreCollection={coreCollection} coreBusy={coreBusy} coreRetry={cloud?.hasPendingCoreOpen} coreError={coreError} coreReward={coreReward}
          coreReveal={coreReveal} onDismissCoreReveal={() => setCoreReveal(false)}
          onOpenCoreCase={() => { void changeCore(); }} onEquipCore={id => { void changeCore(id); }} signedIn={!!cloud} onReset={resetShop} onPrestige={updatePrestige} onAppearance={updateAppearance} onChange={updateMeta} onClose={closeShop} onLang={changeLang} />
      )}
      {st.phase === 'clear' && <CampaignClearScreen lang={lang} st={st} onContinue={continueEndless} onQuit={quit} />}
      {st.phase === 'levelup' && <LevelUpScreen lang={lang} st={st} onPick={pick} onKeepCore={keepCore} onReroll={reroll} onQuit={quit} />}
      {adminPanel}
      {st.phase === 'paused' && !adminOpen && <PauseScreen lang={lang} st={st} onResume={resume} onRestart={winterRun ? playWinter : play} restartDisabled={winterRun && !winterAvailable} onQuit={quit} onGuide={openMainGuide} onSettings={openSettings} />}
      {adminMenuOpen && st.phase === 'menu' && adminAccount?.enabled && <AdminMenu lang={lang} eligible balance={meta.coins}
        maxCredit={cloud?.progress ? Math.min(MAX_ADMIN_CREDIT, Number.MAX_SAFE_INTEGER - meta.coins) : 0}
        testScore={adminAccount.testScore} restoredScore={adminAccount.officialScore} testVersion={adminAccount.testVersion}
        journal={adminAccount.recent} busy={adminMenuBusy} message={adminMenuMessage}
        manager={cloud?.playerManagement ? { actorId: cloud.user.id, onChanged: target => {
          setBoardRevision(n => n + 1);
          if (target === cloud.user.id) void cloud.refreshAdmin();
        } } : undefined}
        onCredit={amount => { void performAdminMenuAction(amount); }}
        onRemoveTest={version => { void performAdminMenuAction(version); }}
        returnFocus={mainAdminReturnFocus} onClose={() => setAdminMenuOpen(false)} />}
      {settingsOpen && <Settings lang={lang} muted={muted} shakeEnabled={shakeEnabled} cloud={available ? cloud : null} onMute={toggleMute}
        adminPanel={adminAccount ? { enabled: adminAccount.enabled, pending: adminPreferenceBusy, error: adminPreferenceError,
          nextRun: inGame && !winterRun && adminGame?.adminAllowed === false,
          onChange: enabled => { void changeAdminPreference(enabled); } } : undefined}
        onShake={changeShake} onLang={changeLang} onClose={() => setSettingsOpen(false)} />}
      {guideOpen && <FieldGuide lang={lang} initialTab={guideInitial} equippedCore={coreCollection.equipped} onClose={closeGuide}
        event={{ owned: winterOwned, collection: winterCollection, goal: WINTER_CRYSTAL_GOAL, signedIn: !!cloud,
          modifier: shownModifier, now: winterClock, dayChanged, serverOpen: serverWinter?.open }} />}
      {st.phase === 'dead' && (winterRun
        ? <WinterResult lang={lang} won={winterWon} owned={winterOwned} newlyEarned={winterMedalEarned}
            claim={winterClaim} onRetryClaim={cloud ? () => { void winterClaims?.retry(); } : undefined}
            crystals={st.winterCrystals} goal={st.winterCrystalGoal}
            bossesDefeated={st.winterBossesDefeated} bossIndex={st.winterBossIndex} phase={st.winterBossPhase}
            open={winterAvailable} onRetry={playWinter} onQuit={quit} />
        : <GameOverScreen lang={lang} st={st} ranked={!!cloud}
            coreMilestones={coreMilestoneNotice && coreMilestoneNotice.runId === currentRankedRun.current ? coreMilestoneNotice.scores : undefined} adminTest={adminTestResult} scores={scores} onRestart={play} onQuit={quit} highlight={highlight} status={rankStatus} />
      )}
      {starting && <div className="absolute inset-0 z-50 grid place-items-center bg-slate-950/85 p-4">
        <div role="status" className="glass max-w-sm space-y-4 rounded-2xl border border-cyan-400/25 p-6 text-center text-sm text-cyan-100">
          {starting === 'waiting' ? (startingWinter.current
            ? (lang === 'ru' ? 'Готовим забег события…' : 'Starting an event run…')
            : (lang === 'ru' ? 'Подключаемся к рейтингу…' : 'Starting ranked run…')) : <>
            <p>{starting === 'rate'
              ? (lang === 'ru' ? 'Слишком много запусков подряд. Подожди немного и попробуй снова.' : 'Too many starts in a row. Wait a moment and try again.')
              : starting === 'restricted'
              ? (lang === 'ru' ? 'Новые рейтинговые забеги и забеги события временно недоступны для этого аккаунта.' : 'New ranked and event runs are temporarily unavailable for this account.')
              : startingWinter.current
              ? (lang === 'ru' ? 'Не удалось начать забег события. Проверь связь и вход в аккаунт.' : 'Could not start the event run. Check your connection and account.')
              : (lang === 'ru' ? 'Рейтинговый старт недоступен. Проверь связь и синхронизацию профиля.' : 'Ranked start unavailable. Check your connection and profile sync.')}</p>
            {starting !== 'restricted' && <button className="block w-full rounded-xl bg-cyan-400/15 py-3 font-bold" onClick={() => { launching.current = false; void launch(startingWinter.current); }}>
              {lang === 'ru' ? 'Повторить подключение' : 'Retry connection'}
            </button>}
            <button className="py-1" onClick={() => { launching.current = false; setStarting(null); }}>{lang === 'ru' ? 'Назад' : 'Back'}</button>
          </>}
        </div>
      </div>}
      {(!canSave || interrupted) && (
        <div role="alert" className="pointer-events-none absolute inset-x-3 top-2 z-50 mx-auto max-w-md rounded-xl border border-amber-400/40 bg-slate-950/95 px-3 py-2 text-center text-sm text-amber-200">
          {!canSave ? t(lang, 'saveUnavailable') : t(lang, 'runInterrupted')}
        </div>
      )}
    </div>
  );
}

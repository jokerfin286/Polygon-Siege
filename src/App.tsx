import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Game, type PublicState, setBestCache } from './game/engine';
import { render } from './game/render';
import { sfx } from './game/sfx';
import {
  loadScores, loadMuted, saveMuted, loadBest, loadShakeEnabled, saveShakeEnabled,
  addResult, clearPendingResult, loadPendingResult, savePendingResult, settleResult, type RunResult, type ScoreRow,
} from './game/storage';
import { loadMeta, saveMeta, buildStartConfig, THEMES, shopSpent, resetGuest, type Meta } from './game/meta';
import { StartScreen, LevelUpScreen, PauseScreen, GameOverScreen, CampaignClearScreen, DashButton } from './ui/Screens';
import { WINTER_CRYSTAL_GOAL, winterOpen } from './game/winterEvent';
import { WinterMenu, WinterResult, WinterTimer } from './ui/WinterEvent';
import { ShopModal } from './ui/Shop';
import { FieldGuide } from './ui/FieldGuide';
import { Settings } from './ui/Settings';
import { loadLang, saveLang, t, type Lang } from './i18n';
import { api, codeOf } from './account/api';
import { transferUrl } from './account/migration';
import { CloudSave } from './account/sync';
import { copy } from './account/copy';
import { AccountDialog, ProfileButton } from './ui/Account';
import { RunLog, command } from './ranking/run';
import { startRanked, Submissions, type RankedTicket, type RankStatus } from './ranking/client';

const INITIAL: PublicState = {
  winterCrystals: 0, winterCrystalGoal: WINTER_CRYSTAL_GOAL, winterBossDefeated: false,
  phase: 'menu', score: 0, best: 0, level: 1, kills: 0, time: 0, hp: 100, maxHp: 100,
  shapeId: 'circle', weapons: ['disc'], choices: [], rerolls: 0, wave: 1, combo: 0, owned: {}, paused: false, coinsEarned: 0, bonusScore: 0, bonusCoins: 0, victory: false, endless: false,
};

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
  const [rankStatus, setRankStatus] = useState<RankStatus | null>(null);
  const [menuWorldRecord, setMenuWorldRecord] = useState(false);
  const [submissions] = useState(() => cloud ? new Submissions(cloud.user.id, (status, runId) => {
    // Background retries may confirm a record after a different run has started.
    // Keep that news on the menu without attributing it to the current result.
    if (status === 'worldRecord') setMenuWorldRecord(true);
    if (!currentRankedRun.current || currentRankedRun.current === runId) setRankStatus(status);
  }) : null);
  const [starting, setStarting] = useState<'waiting' | 'failed' | null>(null);
  const launching = useRef(false);
  const dashRing = useRef<SVGCircleElement | null>(null);
  const dashFill = useRef<HTMLDivElement | null>(null);
  const ptrId = useRef<number | null>(null);

  const [st, setSt] = useState<PublicState>(INITIAL);
  const [choosingMode, setChoosingMode] = useState(false);
  const [winterRun, setWinterRun] = useState(false);
  const [winterWon, setWinterWon] = useState(false);
  const [newWinterRewards, setNewWinterRewards] = useState({ legacy: false, trail: false });
  const accountMeta = useSyncExternalStore(cloud?.subscribe ?? idle, () => cloud?.progress?.meta ?? null, noAccountMeta);
  const publicAppearance = useSyncExternalStore(cloud?.subscribe ?? idle,
    () => cloud?.profilePublic ? cloud.cosmetics?.title ?? 'public' : 'private',
    () => 'private');
  const [winterAvailable, setWinterAvailable] = useState(() => winterOpen());
  useEffect(() => {
    const refresh = () => setWinterAvailable(winterOpen());
    const timer = window.setInterval(refresh, 1000);
    window.addEventListener('focus', refresh);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, []);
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
  const winterOwned = !!meta.winter2026;
  const trailOwned = !!meta.winterTrail2026;
  const [shopOpen, setShopOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const overlayRef = useRef(false);
  overlayRef.current = choosingMode || shopOpen || guideOpen || settingsOpen || accountOpen || !!starting;
  const [lang, setLang] = useState<Lang>(() => loadLang());
  const metaRef = useRef<Meta>(meta);
  metaRef.current = meta;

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
    };
    retry();
    const timer = window.setInterval(retry, 15000);
    window.addEventListener('online', retry);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', retry);
    };
  }, [cloud, submissions]);

  /* ---------------- boot: game + loop + input ---------------- */
  useEffect(() => {
    setBestCache(cloud?.progress?.best ?? loadBest());
    try { document.documentElement.lang = loadLang(); } catch { /* ignore */ }
    const canvas = canvasRef.current!;
    const g = new Game(canvas, setSt);
    gameRef.current = g;
    g.onSaveStatus = setCanSave;
    g.cosmeticWinterTrail = metaRef.current.winterTrail2026 === true && metaRef.current.winterTrailEquipped === true;
    const owner = cloud?.user.id;
    g.onCheckpoint = result => {
      const saved = savePendingResult(result, owner);
      const proof = log.current?.proof(result);
      if (saved && proof) submissions?.checkpoint(proof);
      return saved;
    };
    g.onResult = result => {
      if (g.winterMode) {
        setWinterWon(g.winterWon);
        if (g.winterWon && (!cloud || cloud.progress)) {
          const progress = cloud?.progress;
          const current = progress?.meta ?? metaRef.current;
          const earned = { legacy: !current.winter2026, trail: !current.winterTrail2026 };
          if (earned.legacy || earned.trail) {
            const next: Meta = { ...current, winter2026: true, winterTrail2026: true };
            const stored = progress && cloud ? cloud.change({ ...progress, meta: next }) : saveMeta(next);
            setCanSave(stored);
            if (stored || (progress && cloud)) {
              metaRef.current = next;
              setMeta(next);
              setNewWinterRewards(earned);
            }
          }
        }
        return;
      }
      const current = cloud?.progress;
      const saved = current
        ? addResult(result, current.meta, current.scores, current.best)
        : settleResult(result, metaRef.current);
      const stored = cloud && current
        ? cloud.change({ version: 1, meta: saved.meta, scores: saved.scores, best: saved.best })
        : 'saved' in saved && saved.saved === true;
      if (log.current?.full) setRankStatus('limit');
      else submissions?.finish(result, log.current?.proof(result));
      if (stored && owner) clearPendingResult(result.runId, owner);
      setScores(saved.scores);
      setHighlight(saved.scores.findIndex(row => row.runId === result.runId));
      setBestCache(saved.best);
      setBest(saved.best);
      metaRef.current = saved.meta;
      setMeta(saved.meta);
      setCanSave(stored);
    };
    const pending = cloud && !cloud.progress ? null : loadPendingResult(owner);
    if (pending) {
      g.onResult(pending);
      setRecovered(pending);
    }
    g.onSpendReroll = () => {
      const next = { ...metaRef.current, shopSpent: shopSpent(metaRef.current), rerollStock: Math.max(0, metaRef.current.rerollStock - 1) };
      persistMeta(next);
    };
    g.lang = loadLang();
    g.applyMeta(buildStartConfig(metaRef.current));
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
          if (log.current) log.current.frame(g, dt);
          else g.frame(dt);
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
      if (overlayRef.current) return;
      const physical: Record<string, string> = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', KeyP: 'p', KeyM: 'm' };
      const k = physical[e.code] || e.key.toLowerCase();
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
      if (k === 'escape' || k === 'p') { if (!e.repeat) g.togglePause(); return; }
      if (k === 'm') { if (!e.repeat) setMuted((m) => !m); return; }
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
      if (g.phase !== 'playing') return;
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
  }, [cloud, persistMeta, submissions]);

  useEffect(() => {
    const g = gameRef.current;
    if (g) g.cosmeticWinterTrail = trailOwned && !!meta.winterTrailEquipped;
  }, [trailOwned, meta.winterTrailEquipped]);

  /* ---------------- actions ---------------- */
  const launch = useCallback(async (winter = false) => {
    const g = gameRef.current;
    if (!g || launching.current || (winter && !winterOpen())) return;
    launching.current = true;
    sfx.resume();
    sfx.select();
    let ticket: RankedTicket | undefined;
    if (!winter && cloud) {
      setStarting('waiting');
      try { ticket = await startRanked(cloud); }
      catch (error) {
        if (codeOf(error) === 'expired') cloud.expire();
        if (gameRef.current === g) setStarting('failed');
        return;
      }
    }
    if (gameRef.current !== g) return;
    if (g.phase === 'paused' && g.endless) g.leaveRun();
    launching.current = false;
    setStarting(null);
    log.current = ticket ? new RunLog(ticket) : null;
    if (!winter) {
      currentRankedRun.current = ticket?.runId ?? null;
      setRankStatus(null);
      setMenuWorldRecord(false);
    }
    setHighlight(-1);
    setRecovered(null);
    setWinterRun(winter);
    setWinterWon(false);
    setNewWinterRewards({ legacy: false, trail: false });
    g.applyMeta(winter
      ? { mods: {}, rerollTokens: 0, coinMul: 1, color: '#bfe8ff', theme: THEMES.find(theme => theme.id === 'ice') ?? THEMES[0] }
      : ticket?.config ?? buildStartConfig(metaRef.current));
    g.reset(ticket, winter);
    if (document.hidden) g.pause();
  }, [cloud]);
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
    if (g) { g.applyMeta(buildStartConfig(m)); g.push(); }
  }, [persistMeta]);

  const resetShop = useCallback(async () => {
    const id = globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
    const next = cloud ? await cloud.resetShop(id) : await resetGuest(metaRef.current, id);
    if (!next?.lastReset) return null;
    // The guest write / account transaction has already committed.
    setCanSave(true);
    metaRef.current = next;
    setMeta(next);
    const g = gameRef.current;
    if (g) { g.applyMeta(buildStartConfig(next)); g.push(); }
    return next.lastReset.reward;
  }, [cloud]);

  const changeLang = useCallback((l: Lang) => {
    saveLang(l);
    setLang(l);
    try { document.documentElement.lang = l; } catch { /* ignore */ }
    const g = gameRef.current;
    if (g) { g.lang = l; g.push(); }
    sfx.select();
  }, []);

  const openShop = useCallback(() => { sfx.resume(); sfx.select(); setShopOpen(true); }, []);
  const closeShop = useCallback(() => { setShopOpen(false); }, []);
  const openGuide = useCallback(() => { gameRef.current?.keys.clear(); sfx.select(); setGuideOpen(true); }, []);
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
    gameRef.current?.leaveRun();
    setWinterRun(false);
    log.current = null;
  }, []);

  const continueEndless = useCallback(() => {
    sfx.select();
    if (gameRef.current?.phase === 'clear') log.current?.record(command.endless);
    gameRef.current?.continueEndless();
  }, []);

  const pick = useCallback((k: string) => {
    const g = gameRef.current;
    if (!g || g.phase !== 'levelup') return;
    const index = g.choices.findIndex(c => c.key === k);
    if (index >= 0) { log.current?.record(command.pick + index); g.pick(k); }
  }, []);
  const reroll = useCallback(() => {
    const g = gameRef.current;
    if (g?.phase === 'levelup' && g.rerolls > 0) { log.current?.record(command.reroll); g.reroll(); }
  }, []);
  const dash = useCallback(() => { gameRef.current?.tryDash(); }, []);

  const toggleMute = useCallback(() => setMuted((m) => !m), []);
  useEffect(() => {
    sfx.setMuted(muted);
    saveMuted(muted);
  }, [muted]);

  const inGame = st.phase !== 'menu';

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
          {st.phase === 'playing' && <button
            onClick={pause}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/12 bg-black/45 text-sm text-slate-300 backdrop-blur-sm active:scale-95"
            aria-label={t(lang, 'pause')}
          >
            ❚❚
          </button>}
        </div>
      )}

      {!inGame && (
        <button
          onClick={toggleMute}
          className="absolute right-3 top-3 z-20 flex h-9 w-9 items-center justify-center rounded-xl border border-white/12 bg-black/45 text-sm text-slate-300 backdrop-blur-sm active:scale-95"
          aria-label={t(lang, 'sound')}
          aria-pressed={!muted}
        >
          {muted ? '🔇' : '🔊'}
        </button>
      )}

      {winterRun && st.phase === 'playing' && <div className="pointer-events-none absolute inset-x-0 top-2 z-20 text-center"><WinterTimer lang={lang} elapsed={st.time} crystals={st.winterCrystals} goal={st.winterCrystalGoal} bossDefeated={st.winterBossDefeated} /></div>}
      {st.phase === 'playing' && <DashButton onPress={dash} ringRef={dashRing} fillRef={dashFill} />}

      {st.phase === 'menu' && !shopOpen && !guideOpen && (
        <StartScreen lang={lang} best={best} scores={scores} coins={meta.coins} recovered={recovered}
          online={available} signedIn={!!cloud} publicAppearance={publicAppearance} status={menuWorldRecord ? 'worldRecord' : rankStatus}
          eventCard={<WinterMenu lang={lang} owned={winterOwned} trailOwned={trailOwned} goal={WINTER_CRYSTAL_GOAL} signedIn={!!cloud} choosing={choosingMode}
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
          onPlay={chooseMode} onShop={openShop} onLang={changeLang} onGuide={openGuide} onSettings={openSettings} />
      )}
      {accountOpen && <AccountDialog lang={lang} cloud={cloud} available={available}
        guest={{ version: 1, meta, scores, best }} onSwitch={onSwitch} onProfileChange={updateMeta} onClose={() => setAccountOpen(false)} />}
      {st.phase === 'menu' && shopOpen && (
        <ShopModal lang={lang} meta={meta} signedIn={!!cloud} onReset={resetShop} onChange={updateMeta} onClose={closeShop} onLang={changeLang} />
      )}
      {st.phase === 'clear' && <CampaignClearScreen lang={lang} st={st} onContinue={continueEndless} onQuit={quit} />}
      {st.phase === 'levelup' && <LevelUpScreen lang={lang} st={st} onPick={pick} onReroll={reroll} onQuit={quit} />}
      {st.phase === 'paused' && !guideOpen && <PauseScreen lang={lang} st={st} onResume={resume} onRestart={winterRun ? playWinter : play} restartDisabled={winterRun && !winterAvailable} onQuit={quit} onGuide={openGuide} onSettings={openSettings} />}
      {settingsOpen && <Settings lang={lang} muted={muted} shakeEnabled={shakeEnabled} cloud={available ? cloud : null} onMute={toggleMute}
        onShake={changeShake} onLang={changeLang} onClose={() => setSettingsOpen(false)} />}
      {guideOpen && <FieldGuide lang={lang} onClose={closeGuide} />}
      {st.phase === 'dead' && (winterRun
        ? <WinterResult lang={lang} won={winterWon} owned={winterOwned} trailOwned={trailOwned}
            newlyEarned={newWinterRewards.legacy} newlyEarnedTrail={newWinterRewards.trail}
            crystals={st.winterCrystals} goal={st.winterCrystalGoal} bossDefeated={st.winterBossDefeated}
            open={winterAvailable} onRetry={playWinter} onQuit={quit} />
        : <GameOverScreen lang={lang} st={st} scores={scores} onRestart={play} onQuit={quit} highlight={highlight} status={rankStatus} />
      )}
      {starting && <div className="absolute inset-0 z-50 grid place-items-center bg-slate-950/85 p-4">
        <div role="status" className="glass max-w-sm space-y-4 rounded-2xl border border-cyan-400/25 p-6 text-center text-sm text-cyan-100">
          {starting === 'waiting' ? (lang === 'ru' ? 'Подключаемся к рейтингу…' : 'Starting ranked run…') : <>
            <p>{lang === 'ru' ? 'Рейтинговый старт недоступен. Проверь связь и синхронизацию профиля.' : 'Ranked start unavailable. Check your connection and profile sync.'}</p>
            <button className="block w-full rounded-xl bg-cyan-400/15 py-3 font-bold" onClick={() => { launching.current = false; void launch(); }}>
              {lang === 'ru' ? 'Повторить подключение' : 'Retry connection'}
            </button>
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

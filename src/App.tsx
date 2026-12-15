import { useCallback, useEffect, useRef, useState } from 'react';
import { Game, type PublicState, setBestCache } from './game/engine';
import { render } from './game/render';
import { sfx } from './game/sfx';
import {
  loadScores, loadMuted, saveMuted, loadBest, loadShakeEnabled, saveShakeEnabled,
  addResult, clearPendingResult, loadPendingResult, savePendingResult, settleResult, type RunResult, type ScoreRow,
} from './game/storage';
import { loadMeta, saveMeta, buildStartConfig, type Meta } from './game/meta';
import { StartScreen, LevelUpScreen, PauseScreen, GameOverScreen, CampaignClearScreen, DashButton } from './ui/Screens';
import { ShopModal } from './ui/Shop';
import { FieldGuide } from './ui/FieldGuide';
import { Settings } from './ui/Settings';
import { loadLang, saveLang, t, type Lang } from './i18n';
import { api, codeOf } from './account/api';
import { CloudSave } from './account/sync';
import { copy } from './account/copy';
import { AccountDialog, ProfileButton } from './ui/Account';

const INITIAL: PublicState = {
  phase: 'menu', score: 0, best: 0, level: 1, kills: 0, time: 0, hp: 100, maxHp: 100,
  shapeId: 'circle', weapons: ['disc'], choices: [], rerolls: 0, wave: 1, combo: 0, owned: {}, paused: false, coinsEarned: 0, bonusScore: 0, bonusCoins: 0, victory: false, endless: false,
};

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
  const dashRing = useRef<SVGCircleElement | null>(null);
  const dashFill = useRef<HTMLDivElement | null>(null);
  const ptrId = useRef<number | null>(null);

  const [st, setSt] = useState<PublicState>(INITIAL);
  const [scores, setScores] = useState<ScoreRow[]>(() => cloud?.progress?.scores ?? loadScores());
  const [accountOpen, setAccountOpen] = useState(!!cloud && !cloud.progress);
  const [best, setBest] = useState(() => cloud?.progress?.best ?? loadBest());
  const [recovered, setRecovered] = useState<RunResult | null>(null);
  const [canSave, setCanSave] = useState(true);
  const [interrupted, setInterrupted] = useState(false);
  const [muted, setMuted] = useState<boolean>(() => loadMuted());
  const [shakeEnabled, setShakeEnabled] = useState(loadShakeEnabled);
  const [highlight, setHighlight] = useState(-1);
  const [meta, setMeta] = useState<Meta>(() => cloud?.progress?.meta ?? loadMeta());
  const [shopOpen, setShopOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const overlayRef = useRef(false);
  overlayRef.current = shopOpen || guideOpen || settingsOpen || accountOpen;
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
    };
    retry();
    const timer = window.setInterval(retry, 15000);
    window.addEventListener('online', retry);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', retry);
    };
  }, [cloud]);

  /* ---------------- boot: game + loop + input ---------------- */
  useEffect(() => {
    setBestCache(cloud?.progress?.best ?? loadBest());
    try { document.documentElement.lang = loadLang(); } catch { /* ignore */ }
    const canvas = canvasRef.current!;
    const g = new Game(canvas, setSt);
    gameRef.current = g;
    g.onSaveStatus = setCanSave;
    const owner = cloud?.user.id;
    g.onCheckpoint = result => savePendingResult(result, owner);
    g.onResult = result => {
      const current = cloud?.progress;
      const saved = current
        ? addResult(result, current.meta, current.scores, current.best)
        : settleResult(result, metaRef.current);
      const stored = cloud && current
        ? cloud.change({ version: 1, meta: saved.meta, scores: saved.scores, best: saved.best })
        : 'saved' in saved && saved.saved === true;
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
      const next = { ...metaRef.current, rerollStock: Math.max(0, metaRef.current.rerollStock - 1) };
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
          g.frame(dt);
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
  }, [cloud, persistMeta]);

  /* ---------------- actions ---------------- */
  const play = useCallback(() => {
    sfx.resume();
    sfx.select();
    setHighlight(-1);
    setRecovered(null);
    const g = gameRef.current;
    if (g) { g.applyMeta(buildStartConfig(metaRef.current)); g.reset(); }
  }, []);

  const updateMeta = useCallback((m: Meta) => {
    persistMeta(m);
    // live-apply cosmetics so the menu reflects the choice immediately
    const g = gameRef.current;
    if (g) { g.applyMeta(buildStartConfig(m)); g.push(); }
  }, [persistMeta]);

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
  }, []);

  const continueEndless = useCallback(() => {
    sfx.select();
    gameRef.current?.continueEndless();
  }, []);

  const pick = useCallback((k: string) => { gameRef.current?.pick(k); }, []);
  const reroll = useCallback(() => { gameRef.current?.reroll(); }, []);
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

      {st.phase === 'playing' && <DashButton onPress={dash} ringRef={dashRing} fillRef={dashFill} />}

      {st.phase === 'menu' && !shopOpen && !guideOpen && (
        <StartScreen lang={lang} best={best} scores={scores} coins={meta.coins} recovered={recovered}
          profile={<>
            <ProfileButton lang={lang} cloud={cloud} open={() => setAccountOpen(true)} />
            {unreachable && <span className="w-full text-center text-xs text-amber-200">{copy(lang).sessionFailed}</span>}
          </>}
          onPlay={play} onShop={openShop} onLang={changeLang} onGuide={openGuide} onSettings={openSettings} />
      )}
      {accountOpen && <AccountDialog lang={lang} cloud={cloud} available={available}
        guest={{ version: 1, meta, scores, best }} onSwitch={onSwitch} onClose={() => setAccountOpen(false)} />}
      {st.phase === 'menu' && shopOpen && (
        <ShopModal lang={lang} meta={meta} onChange={updateMeta} onClose={closeShop} onLang={changeLang} />
      )}
      {st.phase === 'clear' && <CampaignClearScreen lang={lang} st={st} onContinue={continueEndless} onQuit={quit} />}
      {st.phase === 'levelup' && <LevelUpScreen lang={lang} st={st} onPick={pick} onReroll={reroll} onQuit={quit} />}
      {st.phase === 'paused' && !guideOpen && <PauseScreen lang={lang} st={st} onResume={resume} onRestart={play} onQuit={quit} onGuide={openGuide} onSettings={openSettings} />}
      {settingsOpen && <Settings lang={lang} muted={muted} shakeEnabled={shakeEnabled} onMute={toggleMute}
        onShake={changeShake} onLang={changeLang} onClose={() => setSettingsOpen(false)} />}
      {guideOpen && <FieldGuide lang={lang} onClose={closeGuide} />}
      {st.phase === 'dead' && (
        <GameOverScreen lang={lang} st={st} scores={scores} onRestart={play} onQuit={quit} highlight={highlight} />
      )}
      {(!canSave || interrupted) && (
        <div role="alert" className="pointer-events-none absolute inset-x-3 top-2 z-50 mx-auto max-w-md rounded-xl border border-amber-400/40 bg-slate-950/95 px-3 py-2 text-center text-sm text-amber-200">
          {!canSave ? t(lang, 'saveUnavailable') : t(lang, 'runInterrupted')}
        </div>
      )}
    </div>
  );
}

import { QuestGlyph } from './QuestBoard';
import { offeredElementalPair } from '../game/elementalPairs';
import { BuildSummary, buildUpgradeDescription, type ReplacementScreenProps } from './BuildMode';
import { useEffect, type ReactNode } from 'react';
import { Leaderboard, RankNotice } from './Leaderboard';
import type { RankStatus } from '../ranking/client';
import { CAMPAIGN_BOSS_IDS, SHAPES, WEAPONS, SHAPE_ORDER, ENEMIES, TOTAL_TIERS, UPGRADES, shapeVertices, canKeepCore, type UpgDef, type ShapeDef } from '../game/defs';
import type { PublicState } from '../game/engine';
import type { CoreCollection } from '../game/cores';
import type { RunResult, ScoreRow } from '../game/storage';
import {
  t, type Lang, shapeName, shapeBlurb, enemyName, weaponName, upgName, upgDesc,
} from '../i18n';

type OwnedEntry = { def: UpgDef; lv: number };

export const RARITY = [
  { text: 'text-slate-200', border: 'border-slate-500/50', bg: 'from-slate-500/12', glow: 'shadow-slate-900/40', dot: 'bg-slate-400' },
  { text: 'text-cyan-300', border: 'border-cyan-400/50', bg: 'from-cyan-400/14', glow: 'shadow-cyan-500/20', dot: 'bg-cyan-400' },
  { text: 'text-violet-300', border: 'border-violet-400/60', bg: 'from-violet-500/16', glow: 'shadow-violet-500/25', dot: 'bg-violet-400' },
  { text: 'text-amber-300', border: 'border-amber-400/70', bg: 'from-amber-400/18', glow: 'shadow-amber-500/30', dot: 'bg-amber-400' },
];

function ShapeIcon({ sides, color, size = 26, outline }: { sides: number; color: string; size?: number; outline?: ShapeDef['outline'] }) {
  const c = size / 2;
  if (sides <= 0) {
    return (
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={c} cy={c} r={c - 2} fill={color + '33'} stroke={color} strokeWidth="2" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <polygon points={shapeVertices(c, c, c - 2, sides, -Math.PI / 2, outline).join(' ')} fill={color + '33'} stroke={color} strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

function ShapeGlyph({ id, size = 22 }: { id: string; size?: number }) {
  const s = SHAPES[id];
  return <ShapeIcon sides={s.sides} color={s.color} outline={s.outline} size={size} />;
}

export function LangToggle({ lang, onChange, className = '' }: { lang: Lang; onChange: (l: Lang) => void; className?: string }) {
  return (
    <div className={`flex overflow-hidden rounded-xl border border-white/12 bg-black/45 backdrop-blur-sm ${className}`}>
      {(['en', 'ru'] as Lang[]).map((l) => (
        <button
          key={l}
          onClick={() => onChange(l)}
          className={`px-2.5 py-1.5 font-display text-[11px] font-bold tracking-wider transition ${
            lang === l ? 'bg-cyan-400/25 text-cyan-100' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          {l === 'en' ? 'EN' : 'RU'}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------- */

function CoreMilestoneNotice({ lang, scores }: { lang: Lang; scores?: readonly number[] }) {
  if (!scores?.length) return null;
  return <div role="status" data-core-milestone-notice
    className="mt-3 rounded-xl border border-emerald-300/40 bg-emerald-300/10 px-3 py-2 text-center text-emerald-100">
    <p className="text-sm font-bold">{lang === 'ru' ? 'Бесплатные кейсы' : 'Free core cases earned'}: +{scores.length}</p>
    <p className="mt-1 text-xs">{lang === 'ru' ? 'Пороги: ' : 'Milestones: '}{scores.map(score => score.toLocaleString(lang)).join(' · ')}</p>
    <p className="mt-1 text-xs text-emerald-100/80">{lang === 'ru' ? 'Открой их в Арсенале → Ядра.' : 'Open them in Armory → Cores.'}</p>
  </div>;
}

export function StartScreen({ lang, best, scores, coins, recovered, profile, online, signedIn, publicAppearance, boardRevision, worldRecordScore, status, eventCard, menuDecor, adminControl, coreCollection, coreMilestones, freeCoreCases = 0, onCoreShop, arsenalHasNews, onPlay, onShop, onLang, onGuide, onQuests, onSettings }: {
  online: boolean; signedIn: boolean; publicAppearance: string; boardRevision: number; worldRecordScore?: number; status: RankStatus | null; eventCard?: ReactNode; menuDecor?: ReactNode; adminControl?: ReactNode; coreCollection?: CoreCollection; coreMilestones?: readonly number[]; freeCoreCases?: number; onCoreShop?: () => void; arsenalHasNews?: boolean;
  profile: ReactNode;
  lang: Lang; best: number; scores: ScoreRow[]; coins: number; recovered: RunResult | null;
  onPlay: () => void; onShop: () => void; onLang: (l: Lang) => void; onGuide: () => void; onQuests: () => void; onSettings: () => void;
}) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.repeat || (e.target instanceof HTMLElement && e.target.closest('button, input, select'))) return;
      if (document.querySelector('dialog[open]')) return;
      if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); onPlay(); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onPlay]);

  return (
    <div className="absolute inset-0 flex items-center justify-center overflow-hidden px-3 py-4">
      {menuDecor}
      <div className="glass scroll-thin anim-in max-h-full w-full max-w-4xl overflow-y-auto rounded-3xl border border-cyan-400/20 p-5 shadow-[0_0_80px_rgba(56,245,224,0.12)] sm:p-8">
        {eventCard}
        <div className="text-center">
          <div className="mb-1 font-display text-[10px] tracking-[0.35em] text-cyan-300/70">
            {t(lang, 'tagline', { n: TOTAL_TIERS })}
          </div>
          <h1 className="font-display title-shine text-4xl font-black leading-none sm:text-6xl">{t(lang, 'title1')}</h1>
          <h1 className="font-display title-shine -mt-1 text-4xl font-black leading-none sm:text-6xl">{t(lang, 'title2')}</h1>
          <p className="mx-auto mt-3 max-w-md text-sm text-slate-300/80 sm:text-base">{lang === 'ru' ? 'Выбери ядро, ставь оружие и нанимай помощников. Красные наступают.' : 'Equip a core, mount weapons and recruit helpers. The red ones are coming.'}</p>
        </div>

        <div className="mt-5 flex flex-col items-center gap-3">
          {recovered && (
            <div role="status" className="rounded-2xl border border-emerald-300/30 bg-emerald-400/10 px-5 py-3 text-center text-sm text-emerald-100">
              <p className="font-semibold">{t(lang, 'recoveredRun')}</p>
              <p className="tnum mt-1 text-xs tracking-wide">
                {t(lang, 'score')} {recovered.score.toLocaleString()} · {t(lang, 'coinsEarned', { n: recovered.coins.toLocaleString() })}
              </p>
            </div>
          )}
          <button
            onClick={onPlay}
            className="anim-pulse group relative w-full max-w-xs rounded-2xl border border-cyan-300/60 bg-gradient-to-b from-cyan-400/25 to-cyan-600/10 px-8 py-4 font-display text-xl font-black tracking-widest text-cyan-100 transition active:scale-[0.97] hover:from-cyan-300/35"
          >
            {t(lang, 'play')}
            <span className="mt-0.5 block text-[10px] font-semibold tracking-[0.3em] text-cyan-200/60">
              {best > 0 ? t(lang, 'best', { n: best.toLocaleString() }) : t(lang, 'firstRun')}
            </span>
          </button>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              onClick={onShop}
              className="flex items-center gap-2 rounded-2xl border border-amber-400/40 bg-amber-400/10 px-5 py-2.5 font-display text-sm font-bold tracking-widest text-amber-200 transition active:scale-95 hover:bg-amber-400/20"
            >
              {t(lang, 'armory')}
              {arsenalHasNews && <><span className="arsenal-new-dot" aria-hidden="true" /><span className="sr-only">
                {lang === 'ru' ? 'Есть новое' : 'New items available'}
              </span></>}
            </button>
            <div className="flex items-center gap-1.5 rounded-2xl border border-white/10 bg-black/30 px-4 py-2.5">
              <span className="text-base">🪙</span>
              <span className="tnum font-display text-sm font-bold text-amber-300">{coins.toLocaleString()}</span>
            </div>
            <LangToggle lang={lang} onChange={onLang} />
          </div>
          {freeCoreCases > 0 && onCoreShop && <button type="button" onClick={onCoreShop}
            className="min-h-11 rounded-xl border border-emerald-300/35 bg-emerald-300/10 px-4 py-2 text-sm font-bold text-emerald-100 hover:bg-emerald-300/20">
            {lang === 'ru' ? 'Бесплатные кейсы' : 'Free core cases'} · {freeCoreCases.toLocaleString(lang)}
          </button>}
          <div className="flex flex-wrap justify-center gap-2">
            {profile}
            {adminControl}
            <button type="button" onClick={onQuests} aria-haspopup="dialog" className="min-h-11 rounded-xl border border-emerald-300/30 bg-emerald-300/5 px-4 py-2.5 font-display text-[11px] tracking-wider text-emerald-100 hover:bg-emerald-300/10">
              <span className="quest-menu-label"><QuestGlyph />{lang === 'ru' ? 'Квесты' : 'Quests'}</span>
            </button>
            <button onClick={onGuide} className="rounded-xl border border-cyan-300/25 bg-cyan-300/5 px-4 py-2.5 font-display text-[11px] tracking-wider text-cyan-200 hover:bg-cyan-300/10">
              {t(lang, 'fieldGuide')}
            </button>
            <button onClick={onSettings} className="rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 font-display text-[11px] tracking-wider text-slate-200 hover:bg-white/10">
              {t(lang, 'settings')}
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
            <span><kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-cyan-200">WASD</kbd> / <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-cyan-200">↑↓←→</kbd> {t(lang, 'move')}</span>
            <span><kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-cyan-200">SPACE</kbd> {t(lang, 'dash')}</span>
            <span><kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-cyan-200">ESC</kbd> {t(lang, 'pause')}</span>
            <span className="text-cyan-300/80">{t(lang, 'touchHint')}</span>
          </div>
        </div>

        {status !== 'worldRecord' && <RankNotice lang={lang} status={status} />}
        <CoreMilestoneNotice lang={lang} scores={coreMilestones} />
        <Leaderboard lang={lang} scores={scores} online={online} signedIn={signedIn} publicAppearance={publicAppearance} boardRevision={boardRevision} worldRecordScore={worldRecordScore} />
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
            <h3 className="font-display text-xs tracking-[0.25em] text-cyan-300/80">{t(lang, 'yourCores')}</h3>
            <p className="mt-2 text-xs leading-snug text-slate-400">{lang === 'ru' ? 'Выбирай фигуру в Арсенале перед обычным забегом. Новые ядра выпадают из кейса.' : 'Equip a shape in the Armory before a Normal run. Discover new cores in the Core Case.'}</p>
            <div className="mt-3 space-y-1.5">
              {SHAPE_ORDER.map((id) => {
                const s = SHAPES[id];
                return (
                  <div key={id} className="flex items-center gap-2.5 rounded-lg bg-white/[0.03] px-2 py-1.5">
                    <ShapeGlyph id={id} size={22} />
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-bold leading-tight" style={{ color: s.color }}>{shapeName(lang, id, s.name)}{coreCollection?.equipped === id && <span className="ml-1 text-[10px] text-slate-300">{lang === 'ru' ? '· Выбрано' : '· Equipped'}</span>}</div>
                      <div className="text-[11px] leading-tight text-slate-400">{shapeBlurb(lang, id, s.blurb)}</div>
                    </div>
                    <div className="shrink-0 text-right text-[9.5px] leading-tight text-slate-500">
                      <div>{t(lang, 'hp')} {s.hp}</div>
                      <div>{s.speed.toFixed(0)} {t(lang, 'spd')}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-4">
            <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
              <h3 className="font-display text-xs tracking-[0.25em] text-rose-300/80">{t(lang, 'theRedSiege')}</h3>
              <div className="mt-3 grid grid-cols-2 gap-1.5">
                {Object.values(ENEMIES).slice(0, 8).map((e) => (
                  <div key={e.id} className="flex items-center gap-2 rounded-lg bg-white/[0.03] px-2 py-1.5">
                    <ShapeIcon sides={e.sides} color={e.color} size={20} />
                    <div className="min-w-0">
                      <div className="truncate text-[11.5px] font-bold leading-tight" style={{ color: e.color }}>{enemyName(lang, e.id, e.name)}</div>
                      <div className="text-[9.5px] leading-tight text-slate-500">{t(lang, 'atk_' + e.atk)}</div>
                      <div className="flex items-center gap-0.5 text-[9.5px] font-bold leading-tight text-emerald-400">
                        <span className="inline-block h-1.5 w-1.5 rotate-45 bg-emerald-400" />
                        {e.xp} {t(lang, 'xpShort')}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <button onClick={onGuide} className="mt-3 w-full border-t border-white/10 pt-3 text-left text-xs text-rose-200 hover:text-white">
                {t(lang, 'guideEnemies')} / {t(lang, 'guideBosses')} &gt;
              </button>
            </div>
          </div>
        </div>
        <p className="mt-4 text-center text-[11px] text-slate-400">{t(lang, 'footer', { n: CAMPAIGN_BOSS_IDS.length })}</p>
      </div>
    </div>
  );
}

export function HighScores({ lang, scores, highlight = -1 }: { lang: Lang; scores: ScoreRow[]; highlight?: number }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
      <div className="flex items-baseline justify-between">
        <h3 className="font-display text-xs tracking-[0.25em] text-amber-300/80">{t(lang, 'highScores')}</h3>
        <span className="text-[10px] text-slate-500">{t(lang, 'local')}</span>
      </div>
      {scores.length === 0 ? (
        <p className="mt-3 text-center text-xs text-slate-500">{t(lang, 'noRuns')}</p>
      ) : (
        <div className="scroll-thin mt-2 max-h-44 overflow-y-auto pr-1">
          <table className="w-full text-[11.5px]">
            <tbody>
              {scores.slice(0, 8).map((s, i) => (
                <tr key={i} className={`border-b border-white/5 last:border-0 ${i === highlight ? 'text-amber-300' : 'text-slate-300'}`}>
                  <td className="w-6 py-1 font-mono text-slate-500">{i + 1}</td>
                  <td className="py-1"><span className="tnum font-bold">{s.score.toLocaleString()}</span></td>
                  <td className="py-1 text-right text-slate-400">{t(lang, 'lv')}{s.level}</td>
                  <td className="py-1 pl-2 text-right text-slate-500">{SHAPES[s.shape] ? shapeName(lang, s.shape, SHAPES[s.shape].name) : s.shape}</td>
                  <td className="py-1 pl-2 text-right font-mono text-slate-500">{Math.floor(s.time / 60)}:{String(Math.floor(s.time % 60)).padStart(2, '0')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------- */

export function LevelUpScreen({ lang, st, onPick, onKeepCore, onReroll, onQuit, replacement }: {
  lang: Lang; st: PublicState; onPick: (k: string) => void; onKeepCore?: () => void; onReroll?: () => void; onQuit?: () => void; replacement?: ReplacementScreenProps;
}) {
  const choices = replacement?.choices ?? st.choices;
  useEffect(() => {
    if (replacement) return;
    const h = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.key >= '1' && e.key <= '3') {
        const i = parseInt(e.key, 10) - 1;
        if (st.choices[i]) onPick(st.choices[i].key);
      }
      if ((e.code === 'KeyR' || e.key.toLowerCase() === 'r') && st.rerolls > 0) onReroll?.();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [st.choices, st.rerolls, onPick, onReroll, replacement]);

  return (
    <div data-level-up-screen className="skills-screen scroll-thin absolute inset-0 flex flex-col items-center overflow-y-auto bg-[#04070f]/90 px-3 py-4 backdrop-blur-[3px] sm:justify-center-safe">
      <div className="anim-slam text-center">
        <div className={`font-display text-[10px] text-cyan-300/70 ${replacement ? 'tracking-[0.24em]' : 'tracking-[0.5em]'}`}>{replacement ? replacement.label + ': ' + replacement.target : t(lang, 'levelN', { n: st.level })}</div>
        <h2 id={replacement?.headingId} tabIndex={replacement ? -1 : undefined} data-level-up-heading
          className="font-display title-shine text-3xl font-black sm:text-4xl">{t(lang, 'evolve')}</h2>
        {replacement && <p id={replacement.noteId} className="mt-1 text-[13px] text-slate-300">{replacement.hint}</p>}
      </div>
      {st.build && <div className="build-summary-inline"><BuildSummary lang={lang} build={st.build} /></div>}
      <div className="mt-4 grid w-full max-w-3xl grid-cols-1 gap-3 sm:grid-cols-3" key={choices.map((c) => c.key).join('|')}>
        {choices.map((c, i) => {
          const r = RARITY[c.def.rarity];
          const pair = st.elementalPairs && offeredElementalPair(c.def.id, st.owned, replacement?.targetId);
          const glyphShape = c.def.forShape || (c.def.kind === 'shape' ? c.def.shape : undefined);
          const w = c.def.weapon ? WEAPONS[c.def.weapon] : null;
          return (
            <button
              key={c.key}
              type="button"
              data-build-offer={replacement ? c.def.id : undefined}
              onClick={() => onPick(c.key)}
              style={{ animationDelay: `${i * 60}ms` }}
              className={`anim-card group relative flex flex-col overflow-hidden rounded-2xl border ${r.border} bg-gradient-to-b ${r.bg} to-black/60 p-4 text-left shadow-lg ${r.glow} transition active:scale-[0.97] hover:brightness-125`}
            >
              <div className="flex items-start justify-between">
                <div className={`flex h-12 w-12 items-center justify-center rounded-xl border ${r.border} bg-black/40 text-2xl`}>
                  {glyphShape
                    ? <ShapeGlyph id={glyphShape} size={30} />
                    : w
                      ? <span style={{ color: w.color }}>{w.icon}</span>
                      : <span>{c.def.icon}</span>}
                </div>
                <div className="text-right">
                  <div className={`font-display text-[9px] tracking-[0.2em] ${r.text}`}>{t(lang, 'rarity_' + c.def.rarity)}</div>
                  <div className="mt-1 flex justify-end gap-0.5">
                    {Array.from({ length: c.def.max }).map((_, k) => (
                      <span key={k} className={`h-1.5 w-1.5 rounded-full ${k < c.level ? r.dot : 'bg-white/15'}`} />
                    ))}
                  </div>
                </div>
              </div>
              <div className="mt-2.5 font-display text-[9px] tracking-[0.16em] text-slate-400">{t(lang, c.def.forShape ? 'kind_mastery' : 'kind_' + c.def.kind)}</div>
              <h3 className="font-display text-lg font-bold leading-tight text-white">{upgName(lang, c.def.id, c.def.name)}</h3>
              <p className="mt-1 flex-1 text-[13px] leading-snug text-slate-300/90">
                {st.build ? buildUpgradeDescription(lang, c.def.id, c.def.desc) : upgDesc(lang, c.def.id, c.def.desc)}
              </p>
              {pair && <span data-elemental-pair={pair} className={`mt-2 block rounded-lg border px-2 py-1 text-[11px] leading-snug ${pair === 'ice-lightning'
                ? 'border-sky-300/30 bg-sky-300/10 text-sky-100'
                : 'border-lime-300/30 bg-lime-300/10 text-lime-100'}`}>
                {pair === 'ice-lightning'
                  ? (lang === 'ru' ? 'Лёд + молния: разряд с замороженной цели прыгает дальше.' : 'Ice + lightning: jumps reach farther from frozen targets.')
                  : (lang === 'ru' ? 'Огонь + яд: горящая отравленная цель при гибели оставляет ядовитое облако.' : 'Fire + poison: burning, poisoned targets leave a toxic cloud on death.')}
              </span>}
              <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2 text-[10px] text-slate-500">
                <span>{t(lang, 'lv')} {c.level}/{c.def.max}</span>
                <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-slate-300">[{i + 1}]</span>
              </div>
            </button>
          );
        })}
      </div>
      {replacement ? <>
        {replacement.error && <p className="mt-3 text-sm text-rose-200" role="alert">{replacement.error}</p>}
        <div className="mt-4 flex shrink-0 gap-2">
          <button type="button" onClick={replacement.onBack} className="min-h-11 rounded-xl border border-violet-400/40 bg-violet-500/15 px-5 text-sm font-bold text-violet-100 hover:bg-violet-500/25">{replacement.back}</button>
          <button type="button" onClick={replacement.onCancel} className="min-h-11 rounded-xl border border-white/15 bg-white/5 px-5 text-sm text-slate-200 hover:bg-white/10">{replacement.cancel}</button>
        </div>
      </> : <>
      {canKeepCore(st.choices) && (
        <button
          type="button"
          onClick={onKeepCore}
          className="mt-4 min-h-11 shrink-0 rounded-xl border border-cyan-300/35 bg-cyan-400/10 px-5 py-2 text-sm font-bold text-cyan-100 transition hover:bg-cyan-400/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
        >
          {t(lang, 'keepCore')}
        </button>
      )}
      <button
        onClick={onReroll}
        disabled={st.rerolls <= 0}
        className="mt-4 flex items-center gap-2 rounded-xl border border-violet-400/40 bg-violet-500/15 px-5 py-2 text-xs font-bold tracking-widest text-violet-200 transition enabled:hover:bg-violet-500/25 disabled:border-white/10 disabled:bg-white/5 disabled:text-slate-500"
      >
        {st.rerolls > 0 ? (
          <>
            {t(lang, 'reroll')}
            <span className="flex gap-0.5">
              {Array.from({ length: st.rerolls }).map((_, k) => (
                <span key={k} className="h-2 w-2 rounded-full bg-violet-300" />
              ))}
            </span>
          </>
        ) : t(lang, 'rerollEmpty')}
      </button>
      {st.endless && <button onClick={onQuit} className="mt-2 rounded-xl border border-white/15 px-5 py-2 text-sm text-cyan-100 hover:bg-white/10">{t(lang, 'cashOut')}</button>}
      </>}
    </div>
  );
}

/* ------------------------------------------------------- */

const UPG_BY_ID = new Map(UPGRADES.map((u) => [u.id, u]));

const KIND_ORDER: { kind: string; color: string }[] = [
  { kind: 'mastery', color: 'text-cyan-200' },
  { kind: 'stat', color: 'text-slate-200' },
  { kind: 'weapon', color: 'text-cyan-300' },
  { kind: 'shape', color: 'text-violet-300' },
  { kind: 'helper', color: 'text-emerald-300' },
  { kind: 'special', color: 'text-amber-300' },
];

export function UpgradeList({ lang, owned, maxRows, shapeId }: { lang: Lang; owned: Record<string, number>; maxRows?: number; shapeId?: string }) {
  const entries: OwnedEntry[] = Object.entries(owned)
    .map(([id, lv]) => ({ def: UPG_BY_ID.get(id) as UpgDef, lv }))
    .filter((e) => e.def && e.lv > 0)
    .sort((a, b) => (b.def.rarity - a.def.rarity) || a.def.name.localeCompare(b.def.name));

  if (entries.length === 0) {
    return <p className="py-3 text-center text-xs text-slate-500">{t(lang, 'noUpgradesYet')}</p>;
  }

  let shown = entries;
  if (maxRows && entries.length > maxRows) shown = entries.slice(0, maxRows);

  return (
    <div className="space-y-2.5">
      {KIND_ORDER.map(({ kind, color }) => {
        const group = shown.filter((e) => kind === 'mastery' ? Boolean(e.def.forShape) : !e.def.forShape && e.def.kind === kind);
        if (group.length === 0) return null;
        return (
          <div key={kind}>
            <div className={`font-display text-[9.5px] tracking-[0.22em] ${color}`}>{t(lang, 'grp_' + kind)}</div>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {group.map(({ def, lv }) => (
                <div
                  key={def.id}
                  title={upgDesc(lang, def.id, def.desc) + (def.forShape && def.forShape !== shapeId ? ` (${t(lang, 'masteryInactive', { name: shapeName(lang, def.forShape, SHAPES[def.forShape].name) })})` : '')}
                  className={`flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.05] px-2 py-1 ${def.forShape && shapeId && def.forShape !== shapeId ? 'opacity-45' : ''}`}
                >
                  {def.forShape || (def.kind === 'shape' && def.shape)
                    ? <ShapeGlyph id={def.forShape || def.shape!} size={15} />
                    : def.weapon
                      ? <span style={{ color: WEAPONS[def.weapon].color }} className="text-[13px] leading-none">{WEAPONS[def.weapon].icon}</span>
                      : <span className="text-[12px] leading-none">{def.icon}</span>}
                  <span className="text-[11.5px] font-bold leading-none text-slate-100">{upgName(lang, def.id, def.name)}</span>
                  {def.max > 1 && (
                    <span className="rounded bg-white/10 px-1 font-mono text-[9.5px] leading-tight text-slate-300">{lv}/{def.max}</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })}
      {entries.length > shown.length && (
        <div className="text-center text-[10px] text-slate-500">{t(lang, 'more', { n: entries.length - shown.length })}</div>
      )}
    </div>
  );
}

function Row({ label, value, color }: { label: string; value: string | number; color?: string }) {
  return (
    <div className="rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2">
      <div className="text-[9.5px] tracking-[0.18em] text-slate-500">{label}</div>
      <div className="font-display text-lg font-bold tnum" style={{ color: color || '#e8f4ff' }}>{value}</div>
    </div>
  );
}

export function PauseScreen({ lang, st, onResume, onRestart, restartDisabled, onQuit, onGuide, onSettings }: {
  lang: Lang; st: PublicState; onResume: () => void; onRestart: () => void; restartDisabled?: boolean; onQuit: () => void; onGuide: () => void; onSettings: () => void;
}) {
  const totalTiers = Object.values(st.owned).reduce((a, b) => a + b, 0);
  return (
    <div className="game-pause absolute inset-0 flex items-center justify-center overflow-hidden bg-[#04070f]/85 px-3 py-4 backdrop-blur-[3px]">
      <div className="game-pause-panel anim-in glass scroll-thin max-h-full w-full max-w-md overflow-y-auto rounded-3xl border border-cyan-400/25 p-5">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display text-2xl font-black tracking-widest text-cyan-100">{t(lang, 'paused')}</h2>
          <span className="game-pause-key font-mono text-[10px] tracking-widest text-slate-500">{t(lang, 'escResume')}</span>
        </div>

        <div className="mt-3 grid grid-cols-4 gap-2">
          <Row label={t(lang, 'score')} value={st.score.toLocaleString()} />
          <Row label={t(lang, 'level')} value={st.level} />
          <Row label={t(lang, 'kills')} value={st.kills} />
          <Row label={t(lang, 'tiers')} value={totalTiers} />
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2">
          <span className="text-[9.5px] tracking-[0.18em] text-slate-500">{t(lang, 'shape')}</span>
          <ShapeGlyph id={st.shapeId} size={18} />
          <span className="font-display text-sm font-bold" style={{ color: SHAPES[st.shapeId].color }}>
            {shapeName(lang, st.shapeId, SHAPES[st.shapeId].name)}
          </span>
          <span className="ml-auto text-[10px] text-slate-500">{t(lang, 'hp')} {Math.ceil(st.hp)}/{Math.round(st.maxHp)}</span>
        </div>

        {st.rerolls > 0 && (
          <div className="mt-2 flex items-center gap-2 rounded-xl border border-violet-400/25 bg-violet-500/10 px-3 py-1.5">
            <span className="text-[13px]">⟳</span>
            <span className="text-[11px] font-bold text-violet-200">{t(lang, 'rerollStock')}: {st.rerolls}</span>
          </div>
        )}

        {st.build && <div className="build-summary-paused">
          <BuildSummary lang={lang} build={st.build} />
        </div>}

        <div className="mt-4">
          <div className="flex items-baseline justify-between border-b border-white/10 pb-1">
            <h3 className="font-display text-xs tracking-[0.25em] text-cyan-300/80">{t(lang, 'yourBuild')}</h3>
            <span className="text-[10px] text-slate-500">{t(lang, 'picked', { n: Object.keys(st.owned).length })}</span>
          </div>
          <div className="mt-2.5">
            <UpgradeList lang={lang} owned={st.owned} shapeId={st.shapeId} />
          </div>
        </div>

        <div className="mt-5 space-y-2">
          <button onClick={onResume} className="w-full rounded-xl border border-cyan-300/50 bg-cyan-400/20 py-3 font-display font-bold tracking-widest text-cyan-100 active:scale-[0.98]">{t(lang, 'resume')}</button>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={onGuide} className="rounded-xl border border-white/15 py-2.5 text-xs tracking-wider text-cyan-200 hover:bg-white/5">{t(lang, 'fieldGuide')}</button>
            <button onClick={onSettings} className="rounded-xl border border-white/15 py-2.5 text-xs tracking-wider text-slate-200 hover:bg-white/5">{t(lang, 'settings')}</button>
          </div>
          {st.endless ? (
            <button onClick={onQuit} className="w-full rounded-xl border border-amber-400/40 bg-amber-400/10 py-2.5 text-sm font-bold text-amber-200">{t(lang, 'cashOut')}</button>
          ) : <div className="grid grid-cols-2 gap-2">
            <button onClick={onRestart} disabled={restartDisabled} className="w-full rounded-xl border border-white/15 bg-white/5 py-2.5 text-sm font-bold tracking-wider text-slate-200 active:scale-[0.98] disabled:opacity-50">{t(lang, 'restart')}</button>
            <button onClick={onQuit} className="w-full rounded-xl border border-white/10 py-2.5 text-sm font-semibold tracking-wider text-slate-400 active:scale-[0.98]">{t(lang, 'menu')}</button>
          </div>}
        </div>
      </div>
    </div>
  );
}

export function CampaignClearScreen({ lang, st, onContinue, onQuit }: {
  lang: Lang; st: PublicState; onContinue: () => void; onQuit: () => void;
}) {
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-[#07100a]/90 p-4 backdrop-blur-sm">
      <section className="glass anim-in max-h-full w-full max-w-md overflow-y-auto rounded-3xl border border-amber-400/40 p-6 text-center">
        <h2 className="font-display text-2xl font-black text-amber-300">{t(lang, 'victorySubtitle')}</h2>
        <div className="mt-4 font-display text-4xl font-black text-white">{st.score.toLocaleString()}</div>
        <p className="mt-1 text-xs text-amber-200">
          {t(lang, 'bonusScore', { n: st.bonusScore.toLocaleString() })} · {t(lang, 'bonusCoins', { n: st.bonusCoins.toLocaleString() })}
        </p>
        <p className="mt-4 text-sm leading-relaxed text-slate-300">{t(lang, 'endlessHelp')}</p>
        <div className="mt-5 space-y-2">
          <button onClick={onContinue} className="w-full rounded-xl border border-cyan-300/50 bg-cyan-400/20 py-3 font-bold text-cyan-100 hover:bg-cyan-400/30">{t(lang, 'endlessMode')}</button>
          <button onClick={onQuit} className="w-full rounded-xl border border-amber-400/35 bg-amber-400/10 py-3 text-sm font-bold text-amber-200">{t(lang, 'cashOut')}</button>
        </div>
      </section>
    </div>
  );
}

export function GameOverScreen({ lang, st, scores, onRestart, onQuit, highlight, status, coreMilestones, adminTest = false }: {
  adminTest?: boolean; coreMilestones?: readonly number[];
  status: RankStatus | null;
  lang: Lang; st: PublicState; scores: ScoreRow[]; onRestart: () => void; onQuit: () => void; highlight: number;
}) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.repeat || (e.target instanceof HTMLElement && e.target.closest('button, input, select'))) return;
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyR') { e.preventDefault(); onRestart(); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onRestart]);

  const isRecord = highlight === 0;
  const victory = st.victory;
  const finalTitle = st.endless ? 'endlessMode' : victory ? 'victoryTitle' : 'runTerminated';
  return (
    <div className={`absolute inset-0 flex items-center justify-center overflow-hidden px-3 py-4 backdrop-blur-[3px] ${victory ? 'bg-[#07100a]/88' : 'bg-[#0a0410]/82'}`}>
      <div className={`glass scroll-thin anim-in max-h-full w-full max-w-md overflow-y-auto rounded-3xl border p-6 ${victory ? 'border-amber-400/40 shadow-[0_0_90px_rgba(250,204,21,0.14)]' : 'border-rose-500/30 shadow-[0_0_80px_rgba(255,45,85,0.15)]'}`}> 
        <div className="text-center">
          <div className={`font-display text-[10px] tracking-[0.45em] ${victory ? 'text-amber-300/80' : 'text-rose-300/70'}`}>{t(lang, finalTitle)}</div>
          <h2 className={`font-display anim-slam mt-1 text-3xl font-black sm:text-4xl ${victory ? 'text-amber-300' : 'text-rose-400'}`}>{adminTest ? (lang === 'ru' ? 'Тестовый забег окончен' : 'Test run finished') : t(lang, victory && !st.endless ? 'victorySubtitle' : 'shattered')}</h2>
          <div className="mt-4 font-display text-5xl font-black tnum text-white">{st.score.toLocaleString()}</div>
          <div className="text-[10px] tracking-[0.3em] text-slate-500">{t(lang, 'finalScore')}</div>
          {isRecord && (
            <div className="mt-2 inline-block rounded-full border border-amber-400/50 bg-amber-400/15 px-3 py-1 font-display text-[10px] tracking-[0.25em] text-amber-300">
              {t(lang, 'newBest')}
            </div>
          )}
          {adminTest && <p className="mt-2 text-xs text-amber-200">{lang === 'ru'
            ? 'Тестовый забег не даёт монет и не меняет личную историю.'
            : 'Test runs grant no coins and do not change your personal history.'}</p>}
          {adminTest && (status === 'rejected' || status === 'limit')
            ? <p role="status" className="mt-2 text-xs text-amber-200">{lang === 'ru'
                ? 'Тестовый результат не подтверждён и не опубликован.'
                : 'The test result was not verified or published.'}</p>
            : <RankNotice lang={lang} status={status} />}
          {!adminTest && <CoreMilestoneNotice lang={lang} scores={coreMilestones} />}
          {victory && !adminTest && (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-cyan-300/25 bg-cyan-300/10 px-3 py-2 text-center">
                <div className="font-display text-[9px] tracking-[0.2em] text-cyan-200/70">{t(lang, 'bonusScore', { n: st.bonusScore.toLocaleString() })}</div>
              </div>
              <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-center">
                <div className="font-display text-[9px] tracking-[0.2em] text-amber-200/80">{t(lang, 'bonusCoins', { n: st.bonusCoins.toLocaleString() })}</div>
              </div>
            </div>
          )}
          {st.coinsEarned > 0 && (
            <div className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-1">
              <span className="text-sm">🪙</span>
              <span className="tnum font-display text-sm font-bold text-amber-300">{t(lang, 'coinsEarned', { n: st.coinsEarned.toLocaleString() })}</span>
            </div>
          )}
        </div>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <Row label={t(lang, 'level')} value={st.level} />
          <Row label={t(lang, 'kills')} value={st.kills} />
          <Row label={t(lang, 'wave')} value={st.wave} />
          <Row label={t(lang, 'time')} value={`${Math.floor(st.time / 60)}:${String(Math.floor(st.time % 60)).padStart(2, '0')}`} />
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-xs">
          <span className="text-slate-400">{t(lang, 'fellAs')}</span>
          <ShapeGlyph id={st.shapeId} size={18} />
          <span className="font-bold" style={{ color: SHAPES[st.shapeId].color }}>{shapeName(lang, st.shapeId, SHAPES[st.shapeId].name)}</span>
          <span className="text-slate-500">· {st.weapons.map((w) => weaponName(lang, w, WEAPONS[w].name)).join(' + ')}</span>
        </div>
        <div className="mt-3 rounded-2xl border border-white/10 bg-black/25 p-3">
          <h3 className="font-display text-[10px] tracking-[0.25em] text-cyan-300/80">{t(lang, 'finalBuild')}</h3>
          <div className="mt-2">
            <UpgradeList lang={lang} owned={st.owned} maxRows={14} shapeId={st.shapeId} />
          </div>
        </div>
        <div className="mt-4">
          <HighScores lang={lang} scores={scores} highlight={highlight} />
        </div>
        <div className="mt-4 space-y-2">
          <button onClick={onRestart} className="w-full rounded-xl border border-cyan-300/50 bg-gradient-to-b from-cyan-400/25 to-cyan-600/10 py-3.5 font-display text-lg font-black tracking-widest text-cyan-100 active:scale-[0.98]">
            {t(lang, 'retry')} <span className="text-[10px] font-semibold tracking-normal text-cyan-300/60">{t(lang, 'spaceKey')}</span>
          </button>
          <button onClick={onQuit} className="w-full rounded-xl border border-white/10 py-2 text-xs font-semibold tracking-wider text-slate-400 active:scale-[0.98]">{t(lang, 'mainMenu')}</button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------- */

export function DashButton({ onPress, ringRef, fillRef }: {
  onPress: () => void; ringRef: React.RefObject<SVGCircleElement | null>; fillRef: React.RefObject<HTMLDivElement | null>;
}) {
  const R = 26;
  const C = 2 * Math.PI * R;
  return (
    <button
      onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); onPress(); }}
      className="game-dash absolute bottom-[92px] right-4 z-20 flex h-16 w-16 items-center justify-center rounded-full border border-cyan-300/40 bg-black/45 backdrop-blur-sm active:scale-95"
      aria-label="Dash"
    >
      <div ref={fillRef} className="absolute inset-0 rounded-full bg-cyan-400/15" style={{ transform: 'scale(0)', transition: 'transform 120ms linear' }} />
      <svg className="absolute inset-0 -rotate-90" viewBox="0 0 64 64">
        <circle cx="32" cy="32" r={R} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="4" />
        <circle ref={ringRef} cx="32" cy="32" r={R} fill="none" stroke="#7dd3fc" strokeWidth="4" strokeLinecap="round"
          strokeDasharray={C} strokeDashoffset={C} />
      </svg>
      <span className="relative font-display text-2xl font-black text-cyan-200">»</span>
    </button>
  );
}

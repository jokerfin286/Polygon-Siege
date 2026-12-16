import { useEffect, useId, useRef, useState } from 'react';
import { request } from '../account/api';
import { isCosmeticTitle, type CosmeticTitle } from '../account/progress';
import { usePublicProfileDetails } from '../account/public-profile';
import { SHAPES } from '../game/defs';
import type { ScoreRow } from '../game/storage';
import { shapeName, t, type Lang } from '../i18n';
import type { RankStatus } from '../ranking/client';
import { PublicProfile, type PublicProfileEntry } from './PublicProfile';
import { TitleText } from '../TitleText';

type Entry = PublicProfileEntry & { titleTone?: CosmeticTitle };
type Board = { top: Entry[]; mine: Entry | null };

// Project only public board fields and an optional server-approved style.
function readEntry(value: unknown): Entry {
  if (!value || typeof value !== 'object') throw new Error('Invalid leaderboard row');
  const { rank, name, score, shape, level, ms, titleTone } = value as Partial<Entry>;
  if (typeof name !== 'string' || name.length < 1 || name.length > 40 ||
      typeof shape !== 'string' || !Object.prototype.hasOwnProperty.call(SHAPES, shape) ||
      ![rank, score, level, ms].every(n => Number.isSafeInteger(n) && Number(n) >= 0) ||
      !rank || !level) throw new Error('Invalid leaderboard row');
  return { rank, name, score: score!, shape, level, ms: ms!,
    ...(isCosmeticTitle(titleTone) ? { titleTone } : {}) };
}

function readBoard(value: unknown): Board {
  if (!value || typeof value !== 'object') throw new Error('Invalid leaderboard');
  const { top, mine } = value as Partial<Board>;
  if (!Array.isArray(top) || top.length > 100) throw new Error('Invalid leaderboard');
  return { top: top.map(readEntry), mine: mine === null ? null : readEntry(mine) };
}

const labels = {
  ru: {
    worldRecord: 'Новый мировой рекорд!', recordConfirmed: 'Результат подтверждён сервером',
    pending: 'Сервер проверяет забег…', best: 'Личный рекорд в мировом рейтинге!',
    verified: 'Забег проверен. Предыдущий рекорд сохранён.',
    retry: 'Нет связи с рейтингом. Отправим результат повторно.',
    rejected: 'Сервер не подтвердил забег. Результат остался в личной истории.',
    limit: 'Достигнут лимит журнала. Этот результат останется в личной истории.',
  },
  en: {
    worldRecord: 'New world record!', recordConfirmed: 'Verified by the server',
    pending: 'Verifying run…', best: 'New personal best on the world leaderboard!',
    verified: 'Verified. Your previous record stands.',
    retry: 'Leaderboard offline. Will retry automatically.',
    rejected: 'Run could not be verified. Your personal history is unchanged by verification.',
    limit: 'Replay limit reached. This run counts towards personal history only.',
  },
};

export function RankNotice({ lang, status }: { lang: Lang; status: RankStatus | null }) {
  return <div role="status" aria-atomic="true">
    {status === 'worldRecord' ? (
      <div className="mx-auto my-2 flex w-fit max-w-full items-center gap-3 rounded-2xl border border-violet-300/50 bg-violet-950/80 px-4 py-2.5 text-left text-violet-100">
        <svg aria-hidden="true" className="size-7 shrink-0 text-amber-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 3h8v6a4 4 0 0 1-8 0V3ZM8 5H3v2a4 4 0 0 0 5 4m8-6h5v2a4 4 0 0 1-5 4m-4 2v5m-4 3h8m-7 0v-3h6v3"/>
        </svg>
        <div>
          <p className="font-display text-sm font-bold">{labels[lang].worldRecord}</p>
          <p className="mt-0.5 text-xs text-violet-200">{labels[lang].recordConfirmed}</p>
        </div>
      </div>
    ) : status && <p className={'mt-2 text-center text-xs ' +
      (status === 'best' || status === 'verified' ? 'text-emerald-300' : 'text-amber-200')}>{labels[lang][status]}</p>}
  </div>;
}

function duration(ms: number) {
  const s = Math.floor(ms / 1000);
  const two = (x: number) => String(x).padStart(2, '0');
  return (s >= 3600 ? Math.floor(s / 3600) + ':' : '') + two(Math.floor(s / 60) % 60) + ':' + two(s % 60);
}

const grid = 'grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-x-2 px-2.5 sm:grid-cols-[3rem_minmax(0,1fr)_8.75rem_7.5rem_3rem_5.25rem] sm:px-4';

function Row({ row, lang, mine = false, onOpen }: {
  row: Entry; lang: Lang; mine?: boolean; onOpen?: (name: string, opener: HTMLButtonElement) => void;
}) {
  const detailsId = useId();
  const core = SHAPES[row.shape];
  const shape = shapeName(lang, row.shape, core.name);
  const css = grid + ' tnum gap-y-0.5 py-2 text-xs sm:text-sm ' +
    (mine ? 'border-t border-cyan-300/30 bg-cyan-400/10' : 'border-t border-white/5 even:bg-white/[0.025]');
  const fields = <>
    <span className={'row-span-2 font-mono font-bold sm:row-span-1 ' +
      (row.rank === 1 ? 'text-amber-300' : row.rank <= 3 ? 'text-cyan-200' : 'text-slate-400')}>{row.rank}</span>
    <span className="min-w-0">
      {mine && <span className="block text-[10px] font-bold uppercase tracking-wider text-cyan-300">{lang === 'ru' ? 'Моё место' : 'My rank'}</span>}
      <span className={'block truncate font-semibold ' + (onOpen ? 'text-cyan-100 group-hover:underline group-focus-visible:underline' : 'text-slate-100')} title={row.name}><TitleText variant={onOpen ? row.titleTone : undefined}>{row.name}</TitleText></span>
    </span>
    <span className="text-right font-bold text-amber-200">{row.score.toLocaleString(lang)}</span>
    <span className="col-span-2 flex items-center justify-between gap-1 text-[11px] text-slate-400 sm:contents">
      <span className="truncate sm:pl-3 sm:text-xs" style={{ color: core.color }}>{shape}</span>
      <span className="sm:text-right"><span className="sm:hidden">{t(lang, 'lv')} </span>{row.level}</span>
      <span className="font-mono sm:text-right">{duration(row.ms)}</span>
    </span>
  </>;
  return onOpen ? <button type="button" className={css + ' group box-border min-h-11 w-full cursor-pointer text-left hover:bg-cyan-200/10 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-200'}
    aria-haspopup="dialog" aria-describedby={detailsId}
    aria-label={(lang === 'ru' ? 'Открыть публичный профиль: ' : 'Open public profile: ') + row.name}
    onKeyDown={event => { if (event.key === ' ') event.stopPropagation(); }}
    onClick={event => onOpen(row.name, event.currentTarget)}>{fields}
    <span className="sr-only" id={detailsId}>{lang === 'ru'
      ? `Место ${row.rank}. Очки ${row.score.toLocaleString(lang)}. ${shape}. Уровень ${row.level}. ${duration(row.ms)}`
      : `Rank ${row.rank}. Score ${row.score.toLocaleString(lang)}. ${shape}. Level ${row.level}. ${duration(row.ms)}`}</span>
  </button> :
    <div className={css}>{fields}</div>;
}

interface Props {
  lang: Lang;
  scores: ScoreRow[];
  online: boolean;
  signedIn: boolean;
  publicAppearance: string;
  status: RankStatus | null;
}

export function Leaderboard({ lang, scores, online, signedIn, publicAppearance, status }: Props) {
  const ru = lang === 'ru';
  const [world, setWorld] = useState(false);
  const [board, setBoard] = useState<Board | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [reload, setReload] = useState(0);
  const [selection, setSelection] = useState<{ name: string; opener: HTMLButtonElement } | null>(null);
  const refreshButton = useRef<HTMLButtonElement>(null);
  const worldButton = useRef<HTMLButtonElement>(null);
  const refresh = () => setReload(x => x + 1);
  const openPublic = (name: string, opener: HTMLButtonElement) => setSelection({ name, opener });
  const switchBoard = (next: boolean) => {
    if (world === next) return;
    setWorld(next);
    setBoard(null);
    setSelection(null);
    setFailed(false);
  };
  useEffect(() => {
    if (!world || !online) return;
    let active = true;
    let current = 0;
    let tones = false;
    let signal: AbortController | undefined;
    let expiry: number | undefined;

    function clearTones() {
      const strip = (row: Entry): Entry => {
        const { titleTone, ...rest } = row;
        return titleTone ? rest : row;
      };
      setBoard(board => board && (board.mine?.titleTone || board.top.some(row => row.titleTone))
        ? { top: board.top.map(strip), mine: board.mine ? strip(board.mine) : null } : board);
    }
    function cancel() {
      ++current;
      signal?.abort();
      signal = undefined;
      window.clearTimeout(expiry);
    }
    async function check(visibleFeedback = false) {
      if (document.hidden || signal || !active) return;
      const sequence = ++current;
      const controller = new AbortController();
      signal = controller;
      if (visibleFeedback) {
        setRefreshing(true);
        setFailed(false);
      }
      try {
        const value = await request('leaderboard', {}, controller.signal);
        const snapshot = readBoard(value);
        if (!active || sequence !== current || document.hidden) return;
        window.clearTimeout(expiry);
        setBoard(snapshot);
        setFailed(false);
        tones = snapshot.top.some(row => !!row.titleTone);
        if (tones) expiry = window.setTimeout(clearTones, 8000);
      } catch {
        if (active && sequence === current) {
          window.clearTimeout(expiry);
          clearTones();
          setFailed(true);
        }
      } finally {
        if (sequence === current) {
          signal = undefined;
          setRefreshing(false);
        }
      }
    }
    function revalidate() { cancel(); clearTones(); if (!document.hidden) void check(true); }
    function disconnected() { cancel(); clearTones(); setFailed(true); setRefreshing(false); }

    revalidate();
    const timer = window.setInterval(() => { if (tones) void check(); }, 5000);
    document.addEventListener('visibilitychange', revalidate);
    window.addEventListener('focus', revalidate);
    window.addEventListener('offline', disconnected);
    window.addEventListener('online', revalidate);
    return () => {
      active = false;
      cancel();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', revalidate);
      window.removeEventListener('focus', revalidate);
      window.removeEventListener('offline', disconnected);
      window.removeEventListener('online', revalidate);
    };
  }, [world, online, reload, status, publicAppearance]);

  const entries = world ? board?.top : scores.map((s, i) => ({
    ...s, name: new Date(s.date).toLocaleDateString(lang), rank: i + 1, ms: Math.round(s.time * 1000),
  }));
  const mine = world ? board?.mine : null;
  const selectedEntry = board?.top.find(row => row.name === selection?.name) ?? null;
  const profile = usePublicProfileDetails(world && online && !failed ? selection : null, selectedEntry?.name ?? null, reload);
  const message = !world ? t(lang, 'noRuns')
    : !online ? (ru ? 'Мировой рейтинг доступен в онлайн-версии игры.' : 'Open the online game for world rankings.')
    : failed && !board ? (ru ? 'Не удалось загрузить рейтинг. Попробуй обновить.' : 'Could not load scores. Try refreshing.')
    : !board ? (ru ? 'Загрузка…' : 'Loading…')
    : (ru ? 'В основной игре пока нет подтверждённых рекордов.' : 'No verified main game runs yet.');

  return <section aria-label={t(lang, 'highScores')} className="mt-5 overflow-hidden rounded-2xl border border-cyan-300/20 bg-[#050b18]/75">
    <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 sm:px-4">
      <div className="flex items-center rounded-xl border border-white/10 bg-black/30 p-1">
        {[false, true].map(w => <button key={String(w)} ref={w ? worldButton : undefined} aria-pressed={world === w} onClick={() => switchBoard(w)}
          className={'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition sm:px-5 sm:text-sm ' +
            (world === w ? 'bg-cyan-300/15 text-cyan-200 ring-1 ring-cyan-300/25' : 'text-slate-400 hover:text-white')}>
          {w && <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
            <circle cx="10" cy="10" r="8.5"/><ellipse cx="10" cy="10" rx="4" ry="8.5"/><path d="M1 10h18"/>
          </svg>}
          {w ? (ru ? 'Мир' : 'World') : (ru ? 'Локально' : 'Local')}
        </button>)}
      </div>
      {world ? <div className="flex items-center gap-2 text-xs font-bold text-amber-200">
        <span className="hidden sm:inline">{ru ? 'Основная игра' : 'Main game'} · </span>{ru ? 'Топ-100' : 'Top 100'}
        {online && <button type="button" ref={refreshButton} aria-label={ru ? 'Обновить' : 'Refresh'} className="h-8 w-8 rounded-lg border border-white/10 text-lg text-cyan-200 hover:bg-white/10" onClick={refresh}>↻</button>}
      </div> : <h3 className="text-xs font-bold text-amber-200">{t(lang, 'highScores')}</h3>}
    </div>
    {world && !!board?.top.length && <p className="px-4 pb-2 text-xs text-slate-300">
      {ru ? 'Нажми на строку игрока, чтобы открыть его публичную карточку.' : 'Select a row to open the player’s public profile.'}
    </p>}
    {world && failed && board && <p role="status" className="px-4 pb-2 text-xs text-amber-200">
      {ru ? 'Не удалось обновить рейтинг. Показаны последние загруженные данные.' : 'Could not refresh the leaderboard. Showing the last loaded data.'}
    </p>}
    {entries?.length ? <div className="scroll-thin max-h-[min(42dvh,22rem)] overflow-y-auto">
      <div className={grid + ' sticky top-0 z-10 hidden bg-[#111c2c] py-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 sm:grid'}>
        <span>#</span><span>{world ? (ru ? 'Игрок' : 'Player') : (ru ? 'Дата' : 'Date')}</span>
        <span className="text-right">{ru ? 'Очки' : 'Score'}</span><span className="pl-3">{ru ? 'Форма' : 'Shape'}</span>
        <span className="text-right">{ru ? 'Ур.' : 'Lvl'}</span><span className="text-right">{ru ? 'Время' : 'Time'}</span>
      </div>
      {entries.map((row, i) => <Row key={world ? row.name : i} row={row} lang={lang} mine={mine?.name === row.name} onOpen={world ? openPublic : undefined} />)}
    </div> : <p role="status" className="px-4 pb-4 pt-2 text-center text-xs text-slate-400">{message}</p>}
    {world && board && (mine
      ? !board.top.some(row => row.name === mine.name) && <Row row={mine} lang={lang} mine />
      :
      <p className="border-t border-cyan-300/15 bg-cyan-300/5 px-4 py-3 text-xs text-slate-300">
        <b className="text-cyan-200">{ru ? 'Моё место' : 'My rank'} · </b>
        {signedIn ? (ru ? 'Заверши забег в обычном режиме.' : 'Finish a run in normal mode.')
          : (ru ? 'Войди в аккаунт для участия в рейтинге основной игры.' : 'Sign in to rank in the main game.')}
      </p>)}
    {world && online && selection && <PublicProfile lang={lang} entry={selectedEntry}
      returnFocus={selection.opener} fallbackFocus={refreshButton.current ?? worldButton.current}
      stale={failed} refreshing={refreshing} {...profile} onRefresh={refresh} onClose={() => setSelection(null)} />}
  </section>;
}

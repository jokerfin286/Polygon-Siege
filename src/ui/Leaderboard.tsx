import { watchLeaderboard } from './leaderboard-refresh';
import { useEffect, useId, useRef, useState } from 'react';
import { request } from '../account/api';
import { isCosmeticTitle, type CosmeticTitle } from '../account/progress';
import { usePublicProfileDetails, type PublicBoard } from '../account/public-profile';
import { SHAPES } from '../game/defs';
import type { ScoreRow } from '../game/storage';
import { shapeName, t, type Lang } from '../i18n';
import type { RankStatus } from '../ranking/client';
import { PublicProfile, type PublicProfileEntry } from './PublicProfile';
import { TitleText } from '../TitleText';

type Entry = PublicProfileEntry & { titleTone?: CosmeticTitle };
type Board = { top: Entry[]; mine: Entry | null };
type Tab = 'local' | PublicBoard;
const tabs = ['local', 'build', 'archive'] as const;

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
    adminUnverified: 'Тестовый результат не подтверждён и не опубликован.',
    adminPrivate: 'Тест подтверждён. Не опубликован.',
    adminPublished: 'Сервер подтвердил результат. Он виден в мировом рейтинге.',
    adminKept: 'Тест подтверждён. В таблице остался лучший результат.',
    pending: 'Сервер проверяет забег…', best: 'Личный рекорд в мировом рейтинге!',
    verified: 'Забег проверен. Предыдущий рекорд сохранён.',
    retry: 'Нет связи с рейтингом. Отправим результат повторно.',
    rejected: 'Сервер не подтвердил забег. Результат остался в личной истории.',
    limit: 'Достигнут лимит журнала. Этот результат останется в личной истории.',
  },
  en: {
    worldRecord: 'New world record!', recordConfirmed: 'Verified by the server',
    adminUnverified: 'The test result was not verified or published.',
    adminPrivate: 'Test verified. Not published.',
    adminPublished: 'Server verified. The result is visible on the World leaderboard.',
    adminKept: 'Test verified. The better result remains on the leaderboard.',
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
      (status === 'best' || status === 'verified' || status === 'adminPrivate' || status === 'adminPublished' || status === 'adminKept' ? 'text-emerald-300' : 'text-amber-200')}>{labels[lang][status]}</p>}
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
  boardRevision: number;
  worldRecordScore?: number;
}

export function Leaderboard({ lang, scores, online, signedIn, publicAppearance, boardRevision, worldRecordScore }: Props) {
  const ru = lang === 'ru';
  const [tab, setTab] = useState<Tab>('local');
  const publicBoard = tab !== 'local' ? tab : null;
  const [loaded, setLoaded] = useState<{ scope: PublicBoard; revision: number; data: Board } | null>(null);
  const board = loaded?.scope === publicBoard ? loaded.data : null;
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [reload, setReload] = useState(0);
  const [choice, setChoice] = useState<{ scope: PublicBoard; name: string; opener: HTMLButtonElement } | null>(null);
  const selection = choice?.scope === publicBoard ? choice : null;
  const refreshButton = useRef<HTMLButtonElement>(null);
  const activeBoardButton = useRef<HTMLButtonElement>(null);
  const refresh = () => setReload(x => x + 1);
  const openPublic = (name: string, opener: HTMLButtonElement) => {
    if (publicBoard) setChoice({ scope: publicBoard, name, opener });
  };
  const switchBoard = (next: Tab) => {
    if (tab === next) return;
    setTab(next);
    setLoaded(null);
    setChoice(null);
    setFailed(false);
    setRefreshing(false);
  };
  const worldRevision = publicBoard === 'build' ? boardRevision : 0;
  useEffect(() => {
    if (!publicBoard || !online) { setRefreshing(false); return; }
    const scope = publicBoard;
    function clearTones() {
      const strip = (row: Entry): Entry => {
        const { titleTone, ...rest } = row;
        return titleTone ? rest : row;
      };
      setLoaded(prior => {
        if (!prior || prior.scope !== scope) return prior;
        const { top, mine } = prior.data;
        return mine?.titleTone || top.some(row => row.titleTone)
          ? { ...prior, data: { top: top.map(strip), mine: mine ? strip(mine) : null } } : prior;
      });
    }
    return watchLeaderboard(async signal => readBoard(await request('leaderboard', { board: scope }, signal)), {
      loading: setRefreshing,
      loaded: snapshot => {
        const next = signedIn ? snapshot : { top: snapshot.top, mine: null };
        setLoaded({ scope, revision: worldRevision, data: next });
        setFailed(false);
        return !!next.mine?.titleTone || next.top.some(row => !!row.titleTone);
      },
      failed: () => setFailed(true),
      clearTones,
    });
  }, [publicBoard, online, reload, worldRevision, publicAppearance, signedIn]);

  const entries = publicBoard ? board?.top : scores.map((s, i) => ({
    ...s, name: new Date(s.date).toLocaleDateString(lang), rank: i + 1, ms: Math.round(s.time * 1000),
  }));
  const mine = publicBoard && signedIn ? board?.mine : null;
  const showWorldRecord = publicBoard === 'build' && online && !failed && !refreshing && loaded?.revision === worldRevision &&
    worldRecordScore !== undefined && mine?.rank === 1 && mine.score === worldRecordScore && board?.top[0]?.score === worldRecordScore;
  // Do not open or keep extended info for a row outside the active public board.
  const selectedEntry = board?.top.find(row => row.name === selection?.name) ?? null;
  const profile = usePublicProfileDetails(publicBoard && online && !failed ? selection : null, selectedEntry?.name ?? null, reload, publicBoard);
  const tabLabels = ru ? { local: 'Локально', build: 'Мир', archive: 'Архив' }
    : { local: 'Local', build: 'World', archive: 'Archive' };
  const message = !publicBoard ? t(lang, 'noRuns')
    : !online ? (ru ? 'Рейтинг доступен в онлайн-версии игры.' : 'Open the online game to see rankings.')
    : failed && !board ? (ru ? 'Не удалось загрузить рейтинг. Попробуй обновить.' : 'Could not load scores. Try refreshing.')
    : !board ? (ru ? 'Загрузка…' : 'Loading…')
    : publicBoard === 'archive' ? (ru ? 'В архиве пока нет подтверждённых рекордов.' : 'No verified records in the archive yet.')
    : (ru ? 'В мировом рейтинге пока нет подтверждённых рекордов.' : 'No verified World records yet.');

  return <section data-leaderboard-board={tab} aria-label={t(lang, 'highScores')} className="mt-5 overflow-hidden rounded-2xl border border-cyan-300/20 bg-[#050b18]/75">
    <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 sm:px-4">
      <div className="flex items-center rounded-xl border border-white/10 bg-black/30 p-1">
        {tabs.map(id => <button key={id} type="button" ref={tab === id ? activeBoardButton : undefined} aria-pressed={tab === id} onClick={() => switchBoard(id)}
          className={'flex min-h-11 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition focus-visible:outline focus-visible:outline-cyan-200 sm:px-5 sm:text-sm ' +
            (tab === id ? 'bg-cyan-300/15 text-cyan-200 ring-1 ring-cyan-300/25' : 'text-slate-400 hover:text-white')}>
          {id === 'build' && <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" className="shrink-0">
            <circle cx="10" cy="10" r="8.5"/><ellipse cx="10" cy="10" rx="4" ry="8.5"/><path d="M1 10h18"/>
          </svg>}
          {tabLabels[id]}
        </button>)}
      </div>
      {publicBoard ? <div className="ml-auto flex items-center gap-2 text-xs font-bold text-amber-200">
        {publicBoard === 'build' && <span className="hidden sm:inline">{ru ? 'Основная игра' : 'Main game'} · </span>}{ru ? 'Топ-100' : 'Top 100'}
        {online && <button type="button" ref={refreshButton} aria-busy={refreshing || undefined} aria-label={ru ? 'Обновить' : 'Refresh'} className="h-11 w-11 rounded-lg border border-white/10 text-lg text-cyan-200 hover:bg-white/10" onClick={refresh}>↻</button>}
      </div> : <h3 className="text-xs font-bold text-amber-200">{t(lang, 'highScores')}</h3>}
    </div>
    {showWorldRecord && <RankNotice lang={lang} status="worldRecord" />}
    {publicBoard === 'archive' && <p className="px-4 pb-2 text-xs font-bold text-violet-200">
      {ru ? 'Рекорды прежних правил' : 'Records from the previous rules'}
    </p>}
    {publicBoard && !!board?.top.length && <p className="px-4 pb-2 text-xs text-slate-300">
      {ru ? 'Нажми на строку игрока, чтобы открыть его публичную карточку.' : 'Select a row to open the player’s public profile.'}
    </p>}
    {publicBoard && failed && board && <p role="status" className="px-4 pb-2 text-xs text-amber-200">
      {ru ? 'Не удалось обновить рейтинг. Показаны последние загруженные данные.' : 'Could not refresh the leaderboard. Showing the last loaded data.'}
    </p>}
    {entries?.length ? <div className="scroll-thin max-h-[min(42dvh,22rem)] overflow-y-auto">
      <div className={grid + ' sticky top-0 z-10 hidden bg-[#111c2c] py-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 sm:grid'}>
        <span>#</span><span>{publicBoard ? (ru ? 'Игрок' : 'Player') : (ru ? 'Дата' : 'Date')}</span>
        <span className="text-right">{ru ? 'Очки' : 'Score'}</span><span className="pl-3">{ru ? 'Форма' : 'Shape'}</span>
        <span className="text-right">{ru ? 'Ур.' : 'Lvl'}</span><span className="text-right">{ru ? 'Время' : 'Time'}</span>
      </div>
      {entries.map((row, i) => <Row key={publicBoard ? publicBoard + ':' + row.name : i} row={row} lang={lang} mine={mine?.name === row.name} onOpen={publicBoard ? openPublic : undefined} />)}
    </div> : <p role="status" className="px-4 pb-4 pt-2 text-center text-xs text-slate-400">{message}</p>}
    {publicBoard && board && (mine
      ? !board.top.some(row => row.name === mine.name) && <Row row={mine} lang={lang} mine />
      :
      <p className="border-t border-cyan-300/15 bg-cyan-300/5 px-4 py-3 text-xs text-slate-300">
        <b className="text-cyan-200">{ru ? 'Моё место' : 'My rank'} · </b>
        {publicBoard === 'archive' ? (ru ? 'Нет записи в архиве.' : 'No archived record.')
          : signedIn ? (ru ? 'Заверши забег в обычном режиме.' : 'Finish a run in normal mode.')
          : (ru ? 'Войди в аккаунт для участия в рейтинге основной игры.' : 'Sign in to rank in the main game.')}
      </p>)}
    {publicBoard && online && selection && <PublicProfile lang={lang} entry={selectedEntry} board={publicBoard}
      returnFocus={selection.opener} fallbackFocus={refreshButton.current ?? activeBoardButton.current}
      stale={failed} refreshing={refreshing} {...profile} onRefresh={refresh} onClose={() => setChoice(null)} />}
  </section>;
}

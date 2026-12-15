import { useEffect, useState } from 'react';
import { request } from '../account/api';
import { SHAPES } from '../game/defs';
import type { ScoreRow } from '../game/storage';
import { shapeName, t, type Lang } from '../i18n';
import type { RankStatus } from '../ranking/client';

type Entry = { rank: number; name: string; score: number; shape: string; level: number; ms: number };
type Board = { top: Entry[]; mine: Entry | null };

const labels = {
  ru: {
    pending: 'Сервер проверяет забег…', best: 'Личный рекорд в мировом рейтинге!',
    verified: 'Забег проверен. Предыдущий рекорд сохранён.',
    retry: 'Нет связи с рейтингом. Отправим результат повторно.',
    rejected: 'Сервер не подтвердил забег. Результат остался в личной истории.',
    local: 'Этот забег учитывается только в личной истории.',
    limit: 'Достигнут лимит журнала. Этот результат останется в личной истории.',
  },
  en: {
    pending: 'Verifying run…', best: 'New personal best on the world leaderboard!',
    verified: 'Verified. Your previous record stands.',
    retry: 'Leaderboard offline. Will retry automatically.',
    rejected: 'Run could not be verified. Your personal history is unchanged by verification.',
    local: 'This run counts towards your personal history only.',
    limit: 'Replay limit reached. This run counts towards personal history only.',
  },
};

export function RankNotice({ lang, status }: { lang: Lang; status: RankStatus | null }) {
  if (!status) return null;
  return <p role="status" className={'mt-2 text-center text-xs ' +
    (status === 'best' || status === 'verified' ? 'text-emerald-300' : 'text-amber-200')}>{labels[lang][status]}</p>;
}

function duration(ms: number) {
  const s = Math.floor(ms / 1000);
  const two = (x: number) => String(x).padStart(2, '0');
  return (s >= 3600 ? Math.floor(s / 3600) + ':' : '') + two(Math.floor(s / 60) % 60) + ':' + two(s % 60);
}

const grid = 'grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-x-2 px-2.5 sm:grid-cols-[3rem_minmax(0,1fr)_8.75rem_7.5rem_3rem_5.25rem] sm:px-4';

function Row({ row, lang, mine = false }: { row: Entry; lang: Lang; mine?: boolean }) {
  const core = SHAPES[row.shape];
  const shape = shapeName(lang, row.shape, core.name);
  return <div className={grid + ' tnum gap-y-0.5 py-2 text-xs sm:text-sm ' +
    (mine ? 'border-t border-cyan-300/30 bg-cyan-400/10' : 'border-t border-white/5 even:bg-white/[0.025]')}>
    <span className={'row-span-2 font-mono font-bold sm:row-span-1 ' +
      (row.rank === 1 ? 'text-amber-300' : row.rank <= 3 ? 'text-cyan-200' : 'text-slate-400')}>{row.rank}</span>
    <div className="min-w-0">
      {mine && <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">{lang === 'ru' ? 'Моё место' : 'My rank'}</div>}
      <div className="truncate font-semibold text-slate-100" title={row.name}>{row.name}</div>
    </div>
    <span className="text-right font-bold text-amber-200">{row.score.toLocaleString(lang)}</span>
    <div className="col-span-2 flex items-center justify-between gap-1 text-[11px] text-slate-400 sm:contents">
      <span className="truncate sm:pl-3 sm:text-xs" style={{ color: core.color }}>{shape}</span>
      <span className="sm:text-right"><span className="sm:hidden">{t(lang, 'lv')} </span>{row.level}</span>
      <span className="font-mono sm:text-right">{duration(row.ms)}</span>
    </div>
  </div>;
}

interface Props {
  lang: Lang;
  scores: ScoreRow[];
  online: boolean;
  signedIn: boolean;
  status: RankStatus | null;
}

export function Leaderboard({ lang, scores, online, signedIn, status }: Props) {
  const ru = lang === 'ru';
  const [world, setWorld] = useState(false);
  const [board, setBoard] = useState<Board | null>(null);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!world || !online) return;
    let active = true;
    setFailed(false);
    setBoard(null);
    request('leaderboard', {}).then(data => {
      if (active) setBoard(data);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [world, online, reload, status]);

  const entries = world ? board?.top : scores.map((s, i) => ({
    ...s, name: new Date(s.date).toLocaleDateString(lang), rank: i + 1, ms: Math.round(s.time * 1000),
  }));
  const message = !world ? t(lang, 'noRuns')
    : !online ? (ru ? 'Мировой рейтинг доступен в онлайн-версии игры.' : 'Open the online game for world rankings.')
    : failed ? (ru ? 'Не удалось загрузить рейтинг. Попробуй обновить.' : 'Could not load scores. Try refreshing.')
    : !board ? (ru ? 'Загрузка…' : 'Loading…')
    : (ru ? 'В основной игре пока нет подтверждённых рекордов.' : 'No verified main game runs yet.');

  return <section aria-label={t(lang, 'highScores')} className="mt-5 overflow-hidden rounded-2xl border border-cyan-300/20 bg-[#050b18]/75">
    <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 sm:px-4">
      <div className="flex items-center rounded-xl border border-white/10 bg-black/30 p-1">
        {[false, true].map(w => <button key={String(w)} aria-pressed={world === w} onClick={() => setWorld(w)}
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
        {online && <button aria-label={ru ? 'Обновить' : 'Refresh'} className="h-8 w-8 rounded-lg border border-white/10 text-lg text-cyan-200 hover:bg-white/10" onClick={() => setReload(x => x + 1)}>↻</button>}
      </div> : <h3 className="text-xs font-bold text-amber-200">{t(lang, 'highScores')}</h3>}
    </div>
    {entries?.length ? <div className="scroll-thin max-h-[min(42dvh,22rem)] overflow-y-auto">
      <div className={grid + ' sticky top-0 z-10 hidden bg-[#111c2c] py-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 sm:grid'}>
        <span>#</span><span>{world ? (ru ? 'Игрок' : 'Player') : (ru ? 'Дата' : 'Date')}</span>
        <span className="text-right">{ru ? 'Очки' : 'Score'}</span><span className="pl-3">{ru ? 'Форма' : 'Shape'}</span>
        <span className="text-right">{ru ? 'Ур.' : 'Lvl'}</span><span className="text-right">{ru ? 'Время' : 'Time'}</span>
      </div>
      {entries.map((row, i) => <Row key={world ? row.name : i} row={row} lang={lang} />)}
    </div> : <p role="status" className="px-4 pb-4 pt-2 text-center text-xs text-slate-400">{message}</p>}
    {world && board && (board.mine ? <Row row={board.mine} lang={lang} mine /> :
      <p className="border-t border-cyan-300/15 bg-cyan-300/5 px-4 py-3 text-xs text-slate-300">
        <b className="text-cyan-200">{ru ? 'Моё место' : 'My rank'} · </b>
        {signedIn ? (ru ? 'Заверши рейтинговый забег основной игры.' : 'Finish a ranked main game run.')
          : (ru ? 'Войди в аккаунт для участия в рейтинге основной игры.' : 'Sign in to rank in the main game.')}
      </p>)}
  </section>;
}

import { useId, useLayoutEffect, useRef } from 'react';
import type { PublicProfileDetails } from '../account/public-profile';
import { ProfileAwards } from '../ProfileAwards';
import { TitleText } from '../TitleText';
import { SHAPES, WEAPONS } from '../game/defs';
import { rankedBuildCard, type RankedBuild } from '../ranking/public-build';
import { shapeName, upgName, weaponName, type Lang } from '../i18n';
import './public-profile.css';

export type PublicProfileEntry = {
  rank: number;
  name: string;
  score: number;
  shape: string;
  level: number;
  ms: number;
};

type Props = {
  lang: Lang;
  entry: PublicProfileEntry | null;
  onClose: () => void;
  returnFocus?: HTMLElement | null;
  fallbackFocus?: HTMLElement | null;
  stale?: boolean;
  onRefresh?: () => void;
  refreshing?: boolean;
  details?: PublicProfileDetails | null;
  loadingDetails?: boolean;
  detailsError?: boolean;
};

const copy = {
  ru: {
    title: 'Публичный профиль', close: 'Закрыть публичный профиль', done: 'Готово',
    missing: 'Запись больше недоступна в рейтинге.', stale: 'Показаны данные последней успешной загрузки.',
    refresh: 'Обновить', refreshing: 'Обновляется…',
    detailsLoading: 'Загрузка дополнительных сведений…', detailsError: 'Не удалось загрузить дополнительные сведения.',
    runs: 'Лучшие опубликованные забеги', runsNote: 'Из личной истории игрока, не подтверждение рейтинга.',
    build: 'Сборка рекорда', buildNote: 'Снаряжение на момент окончания подтверждённого забега.',
    weapons: 'Оружие', cards: 'Улучшения', noCards: 'Без улучшений', rankShort: 'Ранг',
    runsEmpty: 'Нет опубликованных забегов.', columns: ['Дата', 'Очки', 'Форма', 'Ур.', 'Время'],
    admin: 'Админ', creator: 'Создатель', beta: 'Beta', winter: 'Хранитель зимы',
    rank: 'Место в мире', score: 'Очки в рейтинге', shape: 'Форма', level: 'Уровень', duration: 'Время забега',
  },
  en: {
    title: 'Public profile', close: 'Close public profile', done: 'Done',
    missing: 'This entry is no longer available on the leaderboard.', stale: 'Showing the last successfully loaded results.',
    refresh: 'Refresh', refreshing: 'Refreshing…',
    detailsLoading: 'Loading additional details…', detailsError: 'Could not load additional details.',
    runs: 'Best shared runs', runsNote: 'From the player’s personal history, not verified leaderboard results.',
    build: 'Record build', buildNote: 'Loadout at the end of the verified run.',
    weapons: 'Weapons', cards: 'Upgrades', noCards: 'No upgrades', rankShort: 'Rank',
    runsEmpty: 'No shared runs.', columns: ['Date', 'Score', 'Shape', 'Lv.', 'Time'],
    admin: 'Admin', creator: 'Creator', beta: 'Beta', winter: 'Winter Guardian',
    rank: 'World rank', score: 'Leaderboard score', shape: 'Shape', level: 'Level', duration: 'Run time',
  },
} as const;

function formatDuration(ms: number) {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  const s = Math.floor(ms / 1000);
  const two = (n: number) => String(n).padStart(2, '0');
  return (s >= 3_600 ? Math.floor(s / 3_600) + ':' : '') + two(Math.floor(s / 60) % 60) + ':' + two(s % 60);
}

function sharedDate(timestamp: number, lang: Lang) {
  if (!Number.isInteger(timestamp) || timestamp <= 0) return '—';
  const date = new Date(timestamp);
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString(lang === 'ru' ? 'ru-RU' : 'en-GB', {
    day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC',
  }) : '—';
}

function sharedShape(shape: string) {
  return Object.prototype.hasOwnProperty.call(SHAPES, shape) ? SHAPES[shape] : null;
}

function SharedRuns({ lang, runs, format }: {
  lang: Lang; runs: PublicProfileDetails['runs']; format: (n: number) => string;
}) {
  const c = copy[lang];
  const id = useId();
  return <section className="ps-public-profile-history" aria-labelledby={id}>
    <h3 id={id}>{c.runs}</h3>
    <p className="ps-public-profile-empty-history" id={id + '-note'}>{c.runsNote}</p>
    {runs.length ? <div className="ps-public-profile-table">
      <table role="table" aria-labelledby={id} aria-describedby={id + '-note'}>
        <thead role="rowgroup">
          <tr role="row">{c.columns.map(column => <th key={column} scope="col" role="columnheader">{column}</th>)}</tr>
        </thead>
        <tbody role="rowgroup">
          {runs.slice(0, 3).map((run, i) => {
            const shape = sharedShape(run.shape);
            return <tr key={i} role="row">
              <td role="cell"><span aria-hidden="true">{c.columns[0]}</span>{sharedDate(run.date, lang)}</td>
              <td role="cell"><span aria-hidden="true">{c.columns[1]}</span>{format(run.score)}</td>
              <td role="cell" style={{ color: shape?.color }}><span aria-hidden="true">{c.columns[2]}</span>{shape ? shapeName(lang, run.shape, shape.name) : '—'}</td>
              <td role="cell"><span aria-hidden="true">{c.columns[3]}</span>{format(run.level)}</td>
              <td role="cell"><span aria-hidden="true">{c.columns[4]}</span>{formatDuration(run.ms)}</td>
            </tr>;
          })}
        </tbody>
      </table>
    </div> : <p className="ps-public-profile-empty-history">{c.runsEmpty}</p>}
  </section>;
}

function SharedBuild({ lang, build }: { lang: Lang; build: RankedBuild }) {
  const c = copy[lang];
  const id = useId();
  return <section className="ps-public-profile-build" aria-labelledby={id} data-public-ranked-build>
    <h3 id={id}>{c.build}</h3>
    <p>{c.buildNote}</p>
    <h4>{c.weapons}</h4>
    <ul className="ps-public-profile-weapon-list">
      {build.weapons.map(id => <li key={id}><span aria-hidden="true" style={{ color: WEAPONS[id].color }}>{WEAPONS[id].icon}</span>
        {weaponName(lang, id, WEAPONS[id].name)}
      </li>)}
    </ul>
    <h4>{c.cards}</h4>
    {build.cards.length ? <ul className="ps-public-profile-card-list">
      {build.cards.map(({ id, rank }) => {
        const def = rankedBuildCard(id);
        if (!def) return null;
        return <li key={id}><span aria-hidden="true">{def.icon}</span>
          <strong>{upgName(lang, id, def.name)}</strong>
          <small>{c.rankShort} {rank}/{def.max}</small>
        </li>;
      })}
    </ul> : <p>{c.noCards}</p>}
  </section>;
}

export function PublicProfile({
  lang, entry, onClose, returnFocus, fallbackFocus, stale, onRefresh, refreshing,
  details, loadingDetails, detailsError,
}: Props) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const focusTargets = useRef({ returnFocus, fallbackFocus });
  useLayoutEffect(() => {
    focusTargets.current = { returnFocus, fallbackFocus };
  }, [returnFocus, fallbackFocus]);
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const active = document.activeElement;
    const opener = returnFocus ?? (active instanceof HTMLElement ? active : null);
    if (!dialog) return;
    dialog.showModal();
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      dialog.close();
      const preferred = focusTargets.current.returnFocus ?? opener;
      for (const target of [preferred, focusTargets.current.fallbackFocus]) {
        if (!target?.isConnected || !target.getClientRects().length) continue;
        target.focus({ preventScroll: true });
        if (document.activeElement === target) break;
      }
    };
  }, []);

  const c = copy[lang];
  const format = (n: number) => Number.isFinite(n) ? n.toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US') : '—';
  const form = entry ? sharedShape(entry.shape) : null;
  const shared = entry && !detailsError ? details : null;
  const title = shared?.title;
  const rankedBuild = shared?.rankedBuild;
  const matchingBuild = entry && rankedBuild && entry.score === rankedBuild.score &&
    entry.shape === rankedBuild.shape && entry.level === rankedBuild.level && entry.ms === rankedBuild.ms
    ? rankedBuild : null;
  const nameVariant = !loadingDetails && (title === 'admin' || title === 'creator' || title === 'beta') ? title : undefined;
  const detailsStatus = entry ? detailsError ? c.detailsError : loadingDetails && !shared ? c.detailsLoading : null : null;

  return <dialog ref={dialogRef} className="ps-public-profile" data-board="build" data-expanded={!!shared} data-has-title={!!title} aria-labelledby={titleId} aria-modal="true"
    onKeyDown={event => {
      if (event.key === ' ' || event.key === 'Escape') event.stopPropagation();
    }}
    onCancel={event => {
      if (event.target !== event.currentTarget) return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }}>
    <header className="ps-public-profile-head">
      <svg aria-hidden="true" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round">
        <path d="M16 2 28 9v14l-12 7-12-7V9Z" />
        <circle cx="16" cy="12.5" r="3.5" />
        <path d="M9.5 22a6.5 6.5 0 0 1 13 0" />
      </svg>
      <h2 id={titleId}>{c.title}</h2>
      <button ref={closeRef} type="button" className="ps-public-profile-close" aria-label={c.close} onClick={onClose}>×</button>
    </header>

    <div className="ps-public-profile-status" role="status">
      {refreshing ? c.refreshing : entry && stale ? c.stale : null}
    </div>

    {entry ? <>
      <h3 className="ps-public-profile-name"><TitleText variant={nameVariant}><bdi>{entry.name}</bdi></TitleText></h3>
      {title && <p className="ps-public-profile-title">
        {title === 'winter' ? <>
          <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10 2v16M3.1 6l13.8 8M3.1 14l13.8-8M7.8 3.8 10 6l2.2-2.2M7.8 16.2 10 14l2.2 2.2M3.3 8.8l3-.8-.8-3M14.5 15l-.8-3 3-.8M5.5 15l.8-3-3-.8M16.7 8.8l-3-.8.8-3" />
          </svg>{c.winter}
        </> : <TitleText variant={title}>{c[title]}</TitleText>}
      </p>}
      <dl className="ps-public-profile-metrics">
        <div><dt>{c.rank}</dt><dd>{Number.isFinite(entry.rank) ? '#' + format(entry.rank) : '—'}</dd></div>
        <div><dt>{c.score}</dt><dd>{format(entry.score)}</dd></div>
      </dl>
      <dl className="ps-public-profile-run">
        <div><dt>{c.shape}</dt><dd style={{ color: form?.color }}>{form ? shapeName(lang, entry.shape, form.name) : '—'}</dd></div>
        <div><dt>{c.level}</dt><dd>{format(entry.level)}</dd></div>
        <div><dt>{c.duration}</dt><dd>{formatDuration(entry.ms)}</dd></div>
      </dl>
    </> : <p className="ps-public-profile-missing" role="status">{c.missing}</p>}

    <div className="ps-public-profile-status" role="status">{detailsStatus}</div>
    {shared && <div className="ps-public-profile-details">
      {matchingBuild && <SharedBuild lang={lang} build={matchingBuild} />}
      <ProfileAwards lang={lang} publicMedals={shared.medals} />
      <SharedRuns lang={lang} runs={shared.runs} format={format} />
    </div>}

    <footer className="ps-public-profile-foot">
      {onRefresh && <button type="button" className="ps-public-profile-refresh"
        aria-disabled={refreshing || undefined} onClick={() => { if (!refreshing) onRefresh(); }}>{c.refresh}</button>}
      <button type="button" className="ps-public-profile-done" onClick={onClose}>{c.done}</button>
    </footer>
  </dialog>;
}

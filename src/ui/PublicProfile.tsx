import { useId, useLayoutEffect, useRef } from 'react';
import { SHAPES } from '../game/defs';
import { shapeName, type Lang } from '../i18n';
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
};

const copy = {
  ru: {
    title: 'Публичный профиль', close: 'Закрыть публичный профиль', done: 'Готово',
    missing: 'Запись больше недоступна в рейтинге.', stale: 'Показаны данные последней успешной загрузки.',
    refresh: 'Обновить', refreshing: 'Обновляется…',
    rank: 'Место в мире', score: 'Подтверждённый рекорд', shape: 'Форма', level: 'Уровень', duration: 'Время забега',
  },
  en: {
    title: 'Public profile', close: 'Close public profile', done: 'Done',
    missing: 'This entry is no longer available on the leaderboard.', stale: 'Showing the last successfully loaded results.',
    refresh: 'Refresh', refreshing: 'Refreshing…',
    rank: 'World rank', score: 'Verified best score', shape: 'Shape', level: 'Level', duration: 'Run time',
  },
} as const;

function formatDuration(ms: number) {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  const s = Math.floor(ms / 1000);
  const two = (n: number) => String(n).padStart(2, '0');
  return (s >= 3_600 ? Math.floor(s / 3_600) + ':' : '') + two(Math.floor(s / 60) % 60) + ':' + two(s % 60);
}

export function PublicProfile({ lang, entry, onClose, returnFocus, fallbackFocus, stale, onRefresh, refreshing }: Props) {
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
  const form = entry && Object.prototype.hasOwnProperty.call(SHAPES, entry.shape) ? SHAPES[entry.shape] : null;

  return <dialog ref={dialogRef} className="ps-public-profile" aria-labelledby={titleId} aria-modal="true"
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
      <h3 className="ps-public-profile-name"><bdi>{entry.name}</bdi></h3>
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

    <footer className="ps-public-profile-foot">
      {onRefresh && <button type="button" className="ps-public-profile-refresh"
        aria-disabled={refreshing || undefined} onClick={() => { if (!refreshing) onRefresh(); }}>{c.refresh}</button>}
      <button type="button" className="ps-public-profile-done" onClick={onClose}>{c.done}</button>
    </footer>
  </dialog>;
}

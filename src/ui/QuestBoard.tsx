import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { Lang } from '../i18n';
import { accountSite } from '../account/migration';
import './quest-board.css';

const tabs = ['daily', 'weekly', 'world'] as const;
type Scope = typeof tabs[number];
type Copy = { ru: string; en: string };
type Quest = { id: string; title: Copy; description: Copy; target: number; progress: number; completed: boolean };
type Rotation = { endsAt: number; quests: Quest[] };
type QuestSnapshot = {
  authenticated: boolean;
  daily: Rotation;
  weekly: Rotation;
  world: { quest: Quest | null; nextAt: number | null };
  serverTime: number;
};
type Received = { snapshot: QuestSnapshot; receivedAt: number };
type Network = 'loading' | 'ready' | 'unavailable' | 'offline';
const maximumDate = 8.64e15;

const copy = {
  ru: {
    title: 'Квесты', daily: 'Сегодня', weekly: 'Неделя', world: 'Мир',
    heading: { daily: 'Задание дня', weekly: 'Задания недели', world: 'Общая цель игроков' },
    close: 'Закрыть квесты', refresh: 'Обновить', updating: 'Обновляем…', loading: 'Загружаем квесты…',
    unavailable: 'Не удалось загрузить квесты. Попробуй обновить.',
    offline: 'Нет связи с сервером. Квесты обновятся, когда она вернётся.',
    stale: 'Показаны данные последней успешной загрузки.',
    onlineOnly: 'Квесты доступны в онлайн-версии Polygon Siege.', onlineLink: 'Открыть онлайн-версию',
    signIn: 'Войди в аккаунт, чтобы видеть личные задания и продвигать общую цель.',
    source: 'Прогресс начисляется за подтверждённые обычные забеги с аккаунтом. Админские, гостевые и другие режимы не учитываются.',
    changesIn: 'Обновление через', nextIn: 'Следующая цель через', waiting: 'Ждём обновления на сервере',
    day: 'д', hours: 'ч', minutes: 'мин', seconds: 'с',
    done: 'Выполнено', inProgress: 'В процессе', shared: 'Прогресс всех игроков',
    noQuests: 'В этом разделе пока нет заданий.', noWorld: 'Сейчас нет активной мировой цели.',
  },
  en: {
    title: 'Quests', daily: 'Today', weekly: 'Week', world: 'World',
    heading: { daily: 'Daily quest', weekly: 'Weekly quests', world: 'Community goal' },
    close: 'Close quests', refresh: 'Refresh', updating: 'Refreshing…', loading: 'Loading quests…',
    unavailable: 'Could not load quests. Try refreshing.',
    offline: 'No connection to the server. Quests update when it returns.',
    stale: 'Showing the last successfully loaded data.',
    onlineOnly: 'Quests are available in the online version of Polygon Siege.', onlineLink: 'Open the online version',
    signIn: 'Sign in to see personal quests and contribute to the community goal.',
    source: 'Only verified Normal runs played on an account count. Admin runs, guest runs and other modes are excluded.',
    changesIn: 'Refreshes in', nextIn: 'Next goal in', waiting: 'Waiting for the server to update',
    day: 'd', hours: 'h', minutes: 'min', seconds: 's',
    done: 'Completed', inProgress: 'In progress', shared: 'All players’ progress',
    noQuests: 'There are no quests in this section yet.', noWorld: 'There is no active World goal right now.',
  },
} as const;

export function QuestGlyph() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M8 5H5v16h14V5h-3M9 3h6v4H9zM8 11l1 1 2-2m2 2h3m-8 3 1 1 2-2m2 2h3" />
  </svg>;
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid quest response');
  return value as Record<string, unknown>;
}
function asNatural(value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) throw new Error('Invalid quest number');
  return value;
}
function asText(value: unknown, limit: number): string {
  if (typeof value !== 'string' || value.length > limit || value.trim().length === 0) throw new Error('Invalid quest text');
  return value;
}
function asCopy(input: unknown, max: number): Copy {
  const { ru, en } = object(input);
  return { ru: asText(ru, max), en: asText(en, max) };
}
function asQuest(input: unknown): Quest {
  const { id, title, description, target, progress, completed } = object(input);
  const max = asNatural(target, 1);
  if (typeof completed !== 'boolean') throw new Error('Invalid quest status');
  return {
    id: asText(id, 120), title: asCopy(title, 240), description: asCopy(description, 640),
    target: max, progress: Math.min(max, asNatural(progress)), completed,
  };
}
function asRotation(input: unknown, max: number): Rotation {
  const { endsAt, quests } = object(input);
  if (!Array.isArray(quests) || quests.length > max) throw new Error('Invalid quest rotation');
  const parsed = quests.map(asQuest);
  if (new Set(parsed.map(quest => quest.id)).size !== parsed.length) throw new Error('Invalid duplicate quests');
  return { endsAt: asNatural(endsAt, 0, maximumDate), quests: parsed };
}
function readSnapshot(input: unknown): QuestSnapshot {
  const { authenticated, daily, weekly, world, serverTime } = object(input);
  if (typeof authenticated !== 'boolean') throw new Error('Invalid quest session');
  const { quest, nextAt } = object(world);
  return {
    authenticated,
    daily: asRotation(daily, 1), weekly: asRotation(weekly, 3),
    world: { quest: quest === null ? null : asQuest(quest), nextAt: nextAt === null ? null : asNatural(nextAt, 0, maximumDate) },
    serverTime: asNatural(serverTime, 0, maximumDate),
  };
}

function useQuests(online: boolean) {
  const [data, setData] = useState<Received | null>(null);
  const [network, setNetwork] = useState<Network>('loading');
  const [refreshing, setRefreshing] = useState(false);
  const refresh = useRef<() => void>(() => {});
  useEffect(() => {
    if (!online) return;
    let active = true;
    let current: AbortController | null = null;
    let rollover = 0;
    let attemptedAt = 0;
    function later(ms: number, boundary = 0) {
      window.clearTimeout(rollover);
      rollover = boundary ? window.setTimeout(() => { attemptedAt = boundary; void load(false); }, ms) : 0;
    }
    async function load(showSpinner: boolean) {
      if (!active || current || (document.hidden && !showSpinner)) return;
      if (!navigator.onLine) { setNetwork('offline'); return; }
      const ctrl = new AbortController();
      current = ctrl;
      if (showSpinner) setRefreshing(true);
      const timeout = window.setTimeout(() => ctrl.abort(), 9000);
      try {
        const response = await fetch('/api/quests', {
          credentials: 'same-origin', cache: 'no-store', redirect: 'error',
          headers: { Accept: 'application/json' }, signal: ctrl.signal,
        });
        if (!response.ok) throw new Error('Quests unavailable');
        const snapshot = readSnapshot(await response.json());
        if (!active || current !== ctrl || ctrl.signal.aborted) return;
        setData({ snapshot, receivedAt: performance.now() });
        setNetwork('ready');
        const next = [snapshot.daily.endsAt, snapshot.weekly.endsAt, snapshot.world.nextAt ?? 0]
          .filter(boundary => boundary > snapshot.serverTime && boundary !== attemptedAt)
          .reduce((first, boundary) => Math.min(first, boundary), Infinity);
        later(next !== Infinity ? Math.min(2_147_000_000, next - snapshot.serverTime + 250) : 0, next === Infinity ? 0 : next);
      } catch {
        if (active && current === ctrl) setNetwork(navigator.onLine ? 'unavailable' : 'offline');
      } finally {
        window.clearTimeout(timeout);
        if (current === ctrl) {
          current = null;
          if (active) setRefreshing(false);
        }
      }
    }
    const resume = () => { if (!document.hidden) void load(false); };
    const noConnection = () => {
      current?.abort();
      current = null;
      setNetwork('offline');
      setRefreshing(false);
    };
    refresh.current = () => void load(true);
    void load(true);
    const poll = window.setInterval(resume, 30_000);
    window.addEventListener('focus', resume);
    window.addEventListener('online', resume);
    window.addEventListener('offline', noConnection);
    document.addEventListener('visibilitychange', resume);
    return () => {
      active = false;
      current?.abort();
      window.clearTimeout(rollover);
      window.clearInterval(poll);
      window.removeEventListener('focus', resume);
      window.removeEventListener('online', resume);
      window.removeEventListener('offline', noConnection);
      document.removeEventListener('visibilitychange', resume);
      refresh.current = () => {};
    };
  }, [online]);
  return { data, network, refreshing, reload: () => refresh.current() };
}

function Countdown({ lang, date, data, world }: { lang: Lang; date: number; data: Received; world: boolean }) {
  const c = copy[lang];
  const [clock, setClock] = useState(() => performance.now());
  useEffect(() => {
    const sync = () => setClock(performance.now());
    sync();
    const timer = window.setInterval(sync, 1000);
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [data]);
  const remaining = Math.max(0, Math.ceil((date - data.snapshot.serverTime - Math.max(0, clock - data.receivedAt)) / 1000));
  const day = Math.floor(remaining / 86400), hour = Math.floor(remaining / 3600) % 24, minute = Math.floor(remaining / 60) % 60;
  const unit = remaining === 0 ? c.waiting : [
    day > 0 ? day + ' ' + c.day : '',
    day > 0 || hour > 0 ? hour + ' ' + c.hours : '',
    day === 0 ? minute + ' ' + c.minutes : '',
    day === 0 && hour === 0 && minute < 3 ? (remaining % 60) + ' ' + c.seconds : '',
  ].filter(Boolean).join(' ');
  const boundary = new Date(date).toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-GB', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Etc/GMT-3',
  });
  return <span className="quest-countdown" role="timer" title={boundary + ' UTC+3'}>{remaining > 0 ? (world ? c.nextIn : c.changesIn) + ' ' : ''}{unit}</span>;
}

function progressText(value: number, max: number, lang: Lang) {
  return value.toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US') + ' / ' + max.toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US');
}

function QuestCard({ quest, lang, world }: { quest: Quest; lang: Lang; world: boolean }) {
  const c = copy[lang];
  const id = useId();
  return <article className="quest-card" data-complete={quest.completed} aria-labelledby={id}>
    <div className="quest-card-top">
      <h4 id={id}>{quest.title[lang]}</h4>
      <span className="quest-status">{quest.completed && <span aria-hidden="true">✓ </span>}{quest.completed ? c.done : c.inProgress}</span>
    </div>
    <p>{quest.description[lang]}</p>
    <div className="quest-progress-meta">
      {world && <span>{c.shared}</span>}
      <strong>{progressText(quest.progress, quest.target, lang)}</strong>
    </div>
    <progress max={quest.target} value={quest.progress} aria-labelledby={id} aria-valuetext={progressText(quest.progress, quest.target, lang)} />
  </article>;
}

export function QuestBoard({ lang, online, signedIn, onClose }: { lang: Lang; online: boolean; signedIn: boolean; onClose: () => void }) {
  const c = copy[lang];
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const [scope, setScope] = useState<Scope>(signedIn ? 'daily' : 'world');
  const { data, network, refreshing, reload } = useQuests(online);
  useLayoutEffect(() => {
    const panel = dialog.current;
    const returnTo = document.activeElement;
    if (!panel) return;
    panel.showModal();
    close.current?.focus({ preventScroll: true });
    return () => {
      panel.close();
      if (returnTo instanceof HTMLElement && returnTo.isConnected) returnTo.focus({ preventScroll: true });
    };
  }, []);

  function key(event: KeyboardEvent<HTMLButtonElement>, current: Scope) {
    const index = tabs.indexOf(current);
    const next = event.key === 'ArrowRight' ? tabs[(index + 1) % tabs.length] :
      event.key === 'ArrowLeft' ? tabs[(index + tabs.length - 1) % tabs.length] :
      event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs[tabs.length - 1] : null;
    if (!next) return;
    event.preventDefault();
    setScope(next);
    document.getElementById(id + '-' + next)?.focus();
  }

  const world = scope === 'world';
  const canSeePersonal = signedIn && (data?.snapshot.authenticated ?? true);
  const selected = world ? (data?.snapshot.world.quest ? [data.snapshot.world.quest] : [])
    : canSeePersonal ? data?.snapshot[scope].quests ?? [] : [];
  const reset = data ? (scope === 'world' ? data.snapshot.world.nextAt : data.snapshot[scope].endsAt) : null;
  const error = !online ? c.onlineOnly : network === 'offline' ? c.offline : network === 'unavailable' ? c.unavailable : null;
  return <dialog ref={dialog} className="quest-dialog" data-quest-board aria-labelledby={id + '-title'}
    onCancel={event => { if (event.target === event.currentTarget) { event.preventDefault(); event.stopPropagation(); onClose(); } }}
    onPointerDown={event => {
      if (event.target !== event.currentTarget) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onClose();
    }}>
    <div className="quest-shell">
      <header className="quest-heading">
        <span className="quest-emblem"><QuestGlyph /></span>
        <div><small>POLYGON SIEGE</small><h2 id={id + '-title'}>{c.title}</h2></div>
        <button ref={close} className="quest-close" type="button" aria-label={c.close} onClick={onClose}>×</button>
      </header>
      <div className="quest-tabs" role="tablist" aria-label={c.title}>
        {tabs.map(tab => <button key={tab} type="button" id={id + '-' + tab} role="tab" tabIndex={scope === tab ? 0 : -1}
          aria-selected={scope === tab} aria-controls={id + '-panel'} onClick={() => setScope(tab)} onKeyDown={event => key(event, tab)}>{c[tab]}</button>)}
      </div>
      <div className="quest-content scroll-thin" id={id + '-panel'} role="tabpanel" aria-labelledby={id + '-' + scope} tabIndex={0}>
        <div className="quest-scope-heading"><h3>{c.heading[scope]}</h3>
          {reset && data && (world || canSeePersonal) ? <Countdown lang={lang} date={reset} data={data} world={world} /> : null}
        </div>
        {error && <p className="quest-note" role="status">{error}{data && ' ' + c.stale}
          {!online && accountSite && <><br /><a className="quest-site" href={accountSite} target="_blank" rel="noopener noreferrer">{c.onlineLink}</a></>}
        </p>}
        {!data && !error && <p className="quest-note" role="status">{c.loading}</p>}
        {!world && !canSeePersonal && !error && <p className="quest-note">{c.signIn}</p>}
        {data && (world || canSeePersonal) && !selected.length && <p className="quest-note">{world ? c.noWorld : c.noQuests}</p>}
        <div className="quest-list">{selected.map(quest => <QuestCard key={quest.id} quest={quest} lang={lang} world={world} />)}</div>
        {world && !canSeePersonal && !error && <p className="quest-note">{c.signIn}</p>}
      </div>
      <footer className="quest-footer"><p>{c.source}</p>
        <button type="button" onClick={reload} className="quest-refresh" disabled={!online || refreshing}>
          {refreshing ? c.updating : c.refresh}
        </button>
      </footer>
    </div>
  </dialog>;
}

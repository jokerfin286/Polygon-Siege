import { useEffect, useId, useState } from 'react';
import { accountSite } from '../account/migration';
import type { Lang } from '../i18n';
import './quest-text.css';

type Copy = { ru: string; en: string };
type Quest = { id: string; title: Copy; objective: Copy; summary?: Copy; target: number; progress: number; completed: boolean; unit?: 'seconds' };
type Rotation = { endsAt: number; quests: Quest[] };
type Scope = 'daily' | 'weekly' | 'world';
type QuestSnapshot = {
  authenticated: boolean;
  daily: Rotation;
  weekly: Rotation;
  world: { quest: Quest | null; nextAt: number | null };
  serverTime: number;
};
type Network = 'loading' | 'ready' | 'unavailable' | 'offline';
const maximumDate = 8.64e15;

const copy = {
  ru: { title: 'Квесты', daily: 'Сегодня', weekly: 'На неделю', world: 'Мировой квест',
    signedOut: 'Войди, чтобы выполнять квесты.', loading: 'Загрузка…', unavailable: 'Квесты пока недоступны.',
    stale: 'Прогресс на момент последней загрузки.', done: 'Выполнено', next: 'Следующая цель:',
    onlineLink: 'Квесты в онлайн-версии', all: 'Все', collapse: 'Свернуть', details: 'Подробности', hide: 'Скрыть подробности' },
  en: { title: 'Quests', daily: 'Today', weekly: 'This week', world: 'World quest',
    signedOut: 'Sign in to complete quests.', loading: 'Loading…', unavailable: 'Quests are unavailable right now.',
    stale: 'Progress as of the last update.', done: 'Completed', next: 'Next goal:',
    onlineLink: 'Quests in the online game', all: 'All', collapse: 'Collapse', details: 'Details', hide: 'Hide details' },
} as const;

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
  const { id, title, objective, summary, description, target, progress, completed, unit } = object(input);
  const max = asNatural(target, 1);
  if (typeof completed !== 'boolean') throw new Error('Invalid quest status');
  const condition = asCopy(objective ?? description, 640);
  return {
    id: asText(id, 120), title: title === undefined ? condition : asCopy(title, 240), objective: condition,
    summary: summary === undefined ? undefined : asCopy(summary, 160), unit: unit === 'seconds' ? 'seconds' : undefined,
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

function useQuests(online: boolean, signedIn: boolean, boardRevision: number) {
  const [data, setData] = useState<QuestSnapshot | null>(null);
  const [network, setNetwork] = useState<Network>('loading');
  useEffect(() => {
    if (!online) return;
    let active = true;
    let current: AbortController | null = null;
    let rollover = 0;
    let attemptedAt = 0;
    function later(ms: number, boundary = 0) {
      window.clearTimeout(rollover);
      rollover = boundary ? window.setTimeout(() => { attemptedAt = boundary; void load(); }, ms) : 0;
    }
    async function load() {
      if (!active || current || document.hidden) return;
      if (!navigator.onLine) { setNetwork('offline'); return; }
      const ctrl = new AbortController();
      current = ctrl;
      const timeout = window.setTimeout(() => ctrl.abort(), 9000);
      try {
        const response = await fetch('/api/quests', {
          credentials: signedIn ? 'same-origin' : 'omit', cache: 'no-store', redirect: 'error',
          headers: { Accept: 'application/json' }, signal: ctrl.signal,
        });
        if (!response.ok) throw new Error('Quests unavailable');
        const snapshot = readSnapshot(await response.json());
        if (!active || current !== ctrl || ctrl.signal.aborted) return;
        setData(snapshot);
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
        }
      }
    }
    const resume = () => { if (!document.hidden) void load(); };
    const noConnection = () => {
      current?.abort();
      current = null;
      setNetwork('offline');
    };
    void load();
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
    };
  }, [online, signedIn, boardRevision]);
  return { data, network };
}


function amount(value: number, quest: Quest, lang: Lang) {
  if (quest.unit === 'seconds') {
    return Math.floor(value / 60) + ':' + String(value % 60).padStart(2, '0');
  }
  return value.toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US');
}

function compactTitle(quest: Quest, lang: Lang, scope: Scope) {
  if (quest.summary) return quest.summary[lang];
  const full = quest.title[lang];
  const parts = full.split(' · ');
  // The backend's series title includes a location. Keep the distinguishing
  // weekly task kind visible, with the full name and conditions on disclosure.
  return parts.length >= 3 && scope === 'weekly'
    ? [parts[0], ...parts.slice(2)].join(' · ')
    : scope === 'daily' && parts.length === 2 ? parts[0] : full;
}

function QuestLines({ quests, lang, scope, expanded, id }: {
  quests: Quest[]; lang: Lang; scope: Scope; expanded: boolean; id: string;
}) {
  const c = copy[lang];
  return <ul className="quest-lines" id={id}>
    {quests.map((quest, index) => {
      const title = compactTitle(quest, lang, scope);
      const full = quest.title[lang];
      const count = amount(quest.progress, quest, lang) + ' / ' + amount(quest.target, quest, lang);
      const progressId = `${id}-${index}-name`;
      return <li key={quest.id} className="quest-line" data-complete={quest.completed}>
        <div className="quest-line-head">
          <span className="quest-objective" id={progressId} title={full}>{title}</span>
          <span className="quest-count">
            {quest.completed && <><span aria-hidden="true">✓&nbsp; </span><span className="sr-only">{c.done}: </span></>}
            {count}
          </span>
        </div>
        {!quest.completed && <div className="quest-progress-line">
          <progress value={quest.progress} max={quest.target} aria-labelledby={progressId} aria-valuetext={count} />
          <span className="quest-percent" aria-hidden="true">{Math.min(99, Math.floor(quest.progress / quest.target * 100))}%</span>
        </div>}
        {expanded && <div className="quest-condition">
          {title !== full && <strong>{full}</strong>}
          {quest.objective[lang] !== title && <p>{quest.objective[lang]}</p>}
        </div>}
      </li>;
    })}
  </ul>;
}

function nextDate(value: number, lang: Lang) {
  return new Date(value).toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-GB', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Etc/GMT-3',
  }) + ' (UTC+3)';
}

export function QuestText({ lang, online, signedIn, boardRevision }: {
  lang: Lang; online: boolean; signedIn: boolean; boardRevision: number;
}) {
  const c = copy[lang];
  const { data, network } = useQuests(online, signedIn, boardRevision);
  const personal = signedIn && data?.authenticated ? data : null;
  const world = data?.world.quest;
  const incomplete = network === 'offline' || network === 'unavailable';
  const id = useId();
  const [detail, setDetail] = useState<Partial<Record<Scope, boolean>>>({});
  const groups = [
    { scope: 'daily', quests: personal?.daily.quests ?? [] },
    { scope: 'weekly', quests: personal?.weekly.quests ?? [] },
    { scope: 'world', quests: world ? [world] : [] },
  ] as const;
  const visible = groups.filter(group => group.quests.length);
  const expandedAll = visible.length > 0 && visible.every(group => detail[group.scope]);
  const toggleAll = () => setDetail({ daily: !expandedAll, weekly: !expandedAll, world: !expandedAll });
  const chevron = (expanded: boolean) => <svg className="quest-chevron" data-expanded={expanded} viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 4 4 4-4 4" /></svg>;

  return <section aria-label={c.title} data-quest-text className="quest-text">
    {!online ? <a href={accountSite} className="quest-online">{c.onlineLink}</a> : <>
      <header className="quest-header">
        <h2 className="quest-title">
          <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.25" aria-hidden="true">
            <path d="M8 1.75 14.25 8 8 14.25 1.75 8 1.75Z"/><circle cx="8" cy="8" r="1.4" fill="currentColor" stroke="none"/>
          </svg>
          {c.title}
        </h2>
        {!!visible.length && <button className="quest-all" type="button" aria-expanded={expandedAll} aria-controls={id + '-groups'} onClick={toggleAll}>
          {expandedAll ? c.collapse : c.all}{chevron(expandedAll)}
        </button>}
      </header>
      {!data && <p className="quest-note">{incomplete ? c.unavailable : c.loading}</p>}
      <div id={id + '-groups'} className="quest-groups">
        {visible.map(({ scope, quests }) => {
          const key = id + '-' + scope;
          const expanded = !!detail[scope];
          return <div key={scope} className="quest-group" data-expanded={expanded} aria-labelledby={key + '-title'}>
            <div className="quest-group-head">
              <h3 id={key + '-title'}>{c[scope]}</h3>
              <button type="button" className="quest-reveal" aria-expanded={expanded} aria-controls={key + '-list'}
                aria-label={(expanded ? c.hide : c.details) + ': ' + c[scope]}
                onClick={() => setDetail(prev => ({ ...prev, [scope]: !prev[scope] }))}>
                {scope === 'weekly' && quests.length > 1 && <span aria-hidden="true">{quests.length}</span>}{chevron(expanded)}
              </button>
            </div>
            <div className="quest-group-body">
              <QuestLines quests={quests} lang={lang} scope={scope} expanded={expanded} id={key + '-list'} />
              {scope === 'world' && data?.world.nextAt != null && <p className="quest-note">{c.next} {nextDate(data.world.nextAt, lang)}</p>}
            </div>
          </div>;
        })}
      </div>
      {data && incomplete && <p className="quest-note">{c.stale}</p>}
      {data && !personal && <p className="quest-note">{c.signedOut}</p>}
    </>}
  </section>;
}

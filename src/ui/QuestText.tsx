import { useEffect, useState } from 'react';
import { accountSite } from '../account/migration';
import type { Lang } from '../i18n';

type Copy = { ru: string; en: string };
type Quest = { id: string; objective: Copy; target: number; progress: number; completed: boolean; unit?: 'seconds' };
type Rotation = { endsAt: number; quests: Quest[] };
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
    onlineLink: 'Квесты в онлайн-версии' },
  en: { title: 'Quests', daily: 'Today', weekly: 'This week', world: 'World quest',
    signedOut: 'Sign in to complete quests.', loading: 'Loading…', unavailable: 'Quests are unavailable right now.',
    stale: 'Progress as of the last update.', done: 'Completed', next: 'Next goal:',
    onlineLink: 'Quests in the online game' },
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
  const { id, objective, description, target, progress, completed, unit } = object(input);
  const max = asNatural(target, 1);
  if (typeof completed !== 'boolean') throw new Error('Invalid quest status');
  return {
    id: asText(id, 120), objective: asCopy(objective ?? description, 640), unit: unit === 'seconds' ? 'seconds' : undefined,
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

function QuestLines({ quests, lang }: { quests: Quest[]; lang: Lang }) {
  return <ul className="space-y-1">
    {quests.map(quest => <li key={quest.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3">
      <span className="break-words text-slate-300">{quest.objective[lang]}</span>
      <span className="whitespace-nowrap text-right tabular-nums text-cyan-100/90">
        {quest.completed && <><span aria-hidden="true">✓ </span><span className="sr-only">{copy[lang].done}: </span></>}
        {amount(quest.progress, quest, lang)} / {amount(quest.target, quest, lang)}
      </span>
    </li>)}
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

  return <section aria-label={c.title} data-quest-text className="mx-auto my-2 w-full min-w-0 max-w-lg border-t border-white/10 pt-2 text-left text-xs leading-relaxed">
    {!online ? <a href={accountSite} className="text-cyan-200 underline underline-offset-2">{c.onlineLink}</a> : <>
      <h3 className="font-semibold text-slate-100">{c.title}</h3>
      {!data && <p className="mt-1 text-slate-400">{incomplete ? c.unavailable : c.loading}</p>}
      {personal && <>
        <h4 className="mt-1.5 font-semibold text-slate-400">{c.daily}</h4>
        <QuestLines quests={personal.daily.quests} lang={lang} />
        <h4 className="mt-1.5 font-semibold text-slate-400">{c.weekly}</h4>
        <QuestLines quests={personal.weekly.quests} lang={lang} />
      </>}
      {world && <>
        <h4 className="mt-1.5 font-semibold text-slate-400">{c.world}</h4>
        <QuestLines quests={[world]} lang={lang} />
        {data.world.nextAt !== null && <p className="mt-1 text-slate-400">{c.next} {nextDate(data.world.nextAt, lang)}</p>}
      </>}
      {data && incomplete && <p className="mt-1 text-slate-400">{c.stale}</p>}
      {data && !personal && <p className="mt-1 text-slate-400">{c.signedOut}</p>}
    </>}
  </section>;
}

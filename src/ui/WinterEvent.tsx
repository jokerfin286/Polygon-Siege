import { useEffect, useRef, useState } from 'react';
import type { Lang } from '../i18n';
import {
  WINTER_SECONDS, WINTER_CLOSES, winterOpen, winterCountdown, type WinterModifier, type WinterReward,
} from '../game/winterEvent';
import './winter-event.css';

const text = {
  ru: {
    earned: 'Уже получено', locked: 'За выполнение обеих целей', objectives: 'Цели события', crystals: 'Кристаллы', bosses: 'Боссы', phase: 'Фаза', title: 'Новогодняя осада', choose: 'Выберите режим', normal: 'Обычный режим',
    goal: 'Победите всех {bosses} боссов и соберите {goal} кристаллов за один забег. Кристаллы выпадают из обычных врагов и боссов.',
    date: '16 декабря, 10:00 – 11 января, 03:00 (UTC+3)',
    until: 'До старта', left: 'До конца', days: 'дн.', play: 'Играть в событие', closed: 'Событие завершено',
    guest: 'В гостевом режиме награды хранятся только в этом браузере. Для синхронизации войдите в аккаунт до игры.',
    badge: 'Медаль «Полярная звезда» и титул «Хранитель зимы»', unlocked: 'Награды получены',
    win: 'Испытание пройдено!', lose: 'Попробуйте ещё раз', menu: 'В меню', retry: 'Повторить',
    pool: 'Коллекция косметики', random: 'За успешный забег выпадает одна ещё не собранная награда.',
    notEarned: 'Не получено', daily: 'Дневное условие',
    rewardPending: 'Проверяем забег и награду…', rewardRetry: 'Не удалось получить подтверждение награды. Можно повторить запрос.',
    rewardRejected: 'Сервер не подтвердил забег. Награда не выдана.', rewardNone: 'Награда не выдана.',
    rewardComplete: 'Коллекция уже собрана полностью.', retryClaim: 'Проверить награду ещё раз',
    localReward: 'Гостевая награда сохранена в этом браузере.',
    unmetCrystal: 'Не хватило кристаллов: {n}.', unmetBoss: 'Осталось боссов: {n}.',
    bossRoster: 'Боссы события', maxPhases: 'Фаз: {n}', dayChanged: 'Условие дня обновилось. Проверьте его перед стартом.', serverClosed: 'Событие сейчас недоступно на сервере.',
  },
  en: {
    earned: 'Already earned', locked: 'Complete both objectives to unlock', objectives: 'Event objectives', crystals: 'Crystals', bosses: 'Bosses', phase: 'Phase', title: 'New Year Siege', choose: 'Choose a mode', normal: 'Normal mode',
    goal: 'Defeat all {bosses} bosses and collect {goal} crystals in one run. Regular enemies and bosses drop crystals.',
    date: 'December 16, 07:00 UTC through January 10 UTC',
    until: 'Starts in', left: 'Ends in', days: 'd', play: 'Play event', closed: 'Event ended',
    guest: 'Guest rewards stay in this browser. Sign in before playing to sync across devices.',
    badge: 'Polar Star Medal and Winter Guardian title', unlocked: 'Rewards unlocked',
    win: 'Challenge complete!', lose: 'Try again', menu: 'Back to menu', retry: 'Play again',
    pool: 'Cosmetic collection', random: 'A successful run grants one cosmetic you do not already own.',
    notEarned: 'Not earned', daily: 'Daily condition',
    rewardPending: 'Verifying your run and reward…', rewardRetry: 'Could not confirm your reward. You can try the check again.',
    rewardRejected: 'The server did not verify this run. No reward was granted.', rewardNone: 'No reward was granted.',
    rewardComplete: 'Your collection is already complete.', retryClaim: 'Check reward again',
    localReward: 'Your guest reward was saved in this browser.',
    unmetCrystal: 'Crystals still needed: {n}.', unmetBoss: 'Bosses remaining: {n}.',
    bossRoster: 'Event bosses', maxPhases: 'Phases: {n}', dayChanged: 'The daily condition changed. Check it before starting.', serverClosed: 'The event is currently unavailable on the server.',
  },
} as const;

const button = 'min-h-11 rounded-xl border border-sky-300/50 bg-sky-400/15 px-4 font-bold text-sky-100 hover:bg-sky-400/25 focus-visible:outline-2 focus-visible:outline-sky-300 disabled:opacity-50';

export type WinterClaim = {
  state: 'pending' | 'confirmed' | 'retry' | 'rejected' | 'local';
  reward: WinterReward | null;
};

const conditions = {
  ru: {
    'close-crystals': ['Хрупкие кристаллы', 'Для подбора кристаллов нужно приблизиться сильнее.'],
    'winter-patrol': ['Зимний патруль', 'Обычные враги приходят чаще.'],
    'wider-frost': ['Широкий мороз', 'Ледяные зоны после предупреждения шире.'],
  },
  en: {
    'close-crystals': ['Fragile crystals', 'Move closer to collect crystals.'],
    'winter-patrol': ['Winter patrol', 'Regular enemies arrive more often.'],
    'wider-frost': ['Wider frost', 'Telegraphed frost zones are wider.'],
  },
} as const;

const conditionPaths = {
  'close-crystals': 'm12 2 7 6-7 14L5 8Zm-7 6h14m-7 14L9 8l3-6 3 6Z',
  'winter-patrol': 'm12 2 4 5-4 5-4-5Zm-7 11 4 4-4 5-4-5Zm14 0 4 4-4 5-4-5Z',
  'wider-frost': 'M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4.5l3 2 3-2m-6 15 3-2 3 2M4 10l3-1-.4-3m13 8-3 1 .4 3M4 14l3 1-.4 3m13-8-3-1 .4-3',
} as const;

function DailyCondition({ lang, modifier }: { lang: Lang; modifier: WinterModifier }) {
  const [name, description] = conditions[lang][modifier];
  return <section className="winter-quest" aria-label={text[lang].daily}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={conditionPaths[modifier]} />
    </svg>
    <div><h4>{text[lang].daily} · {name}</h4><p>{description}</p></div>
  </section>;
}

const rewardIds: readonly WinterReward[] = ['trail', 'color', 'arena'];
const rewardLabels = {
  ru: {
    trail: ['Северное сияние', 'След'],
    color: ['Морозное свечение', 'Цвет'],
    arena: ['Полярная ночь', 'Арена'],
  },
  en: {
    trail: ['Northern Lights', 'Trail'],
    color: ['Frostglow', 'Color'],
    arena: ['Polar Night', 'Arena'],
  },
} as const;

function RewardGlyph({ reward }: { reward: WinterReward }) {
  const shape = reward === 'trail'
    ? 'M2 16c3-4 6 3 10-1 3-3 5-2 9-5M4 20c4-5 7 0 11-2 2-1 4-3 7-3m-6-12v6m-3-3h6'
    : reward === 'color'
      ? 'M8 3h8l5 5v8l-5 5H8l-5-5V8Z M10 7h4l3 3v4l-3 3h-4l-3-3v-4Z'
      : 'M3 4h18v16H3ZM3 15l5-4 3 3 4-6 6 7m-13-7h.1';
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={shape} />
  </svg>;
}

function RewardPool({ lang, collected }: { lang: Lang; collected: readonly WinterReward[] }) {
  const x = text[lang];
  const count = rewardIds.filter(id => collected.includes(id)).length;
  return <section className="winter-reward-panel" aria-label={x.pool}>
    <h4>{x.pool} · <span className="tnum">{count}/{rewardIds.length}</span></h4>
    <p>{x.random}</p>
    <ul className="winter-reward-pool">
      {rewardIds.map(reward => {
        const [name, type] = rewardLabels[lang][reward];
        const owns = collected.includes(reward);
        return <li key={reward} data-collected={owns}>
          <RewardGlyph reward={reward} />
          <div><strong>{name}</strong><small>{type} · {owns ? x.earned : x.notEarned}</small></div>
        </li>;
      })}
    </ul>
  </section>;
}

const winterBosses = [
  { ru: 'Ледяной страж', en: 'Frost Sentinel', phases: 2 },
  { ru: 'Полярный кузнец', en: 'Polar Smith', phases: 2 },
  { ru: 'Злой Санта', en: 'Evil Santa', phases: 3 },
] as const;

type Goals = {
  crystals: number;
  goal: number;
  bossesDefeated?: number;
  bossIndex?: number;
  phase?: number;
  bossDefeated?: boolean;
  bossPhaseTwo?: boolean;
};

function defeatedBosses({ bossesDefeated, bossDefeated }: Goals) {
  return Math.max(0, Math.min(winterBosses.length, bossesDefeated ?? (bossDefeated ? 1 : 0)));
}

function WinterObjectives({ lang, ...goals }: Goals & { lang: Lang }) {
  const x = text[lang];
  const { crystals, goal, bossIndex, phase, bossPhaseTwo } = goals;
  const count = defeatedBosses(goals);
  const completed = count >= winterBosses.length;
  const currentIndex = bossIndex ?? (bossPhaseTwo ? 0 : -1);
  const currentPhase = phase ?? (bossPhaseTwo ? 2 : 0);
  const boss = !completed && currentPhase >= 1 ? winterBosses[currentIndex] : undefined;

  return <div role="group" aria-label={x.objectives} className="winter-objectives text-xs leading-tight">
    <div className="winter-objectives-count">
      <span className={'winter-crystal-progress ' + (crystals >= goal ? 'text-emerald-200' : 'text-sky-100')}>
        <span aria-hidden="true">{crystals >= goal ? '✓ ' : '◇ '}</span>{x.crystals}: <strong className="tnum">{crystals}/{goal}</strong>
      </span>
      <span className={'winter-boss-progress ' + (completed ? 'text-emerald-200' : 'text-sky-100')}
        data-defeated={count} data-total={winterBosses.length}>
        <span aria-hidden="true">{completed ? '✓ ' : '○ '}</span>{x.bosses}: <strong className="tnum">{count}/{winterBosses.length}</strong>
      </span>
    </div>
    {boss && <p className="winter-boss-active" data-boss-index={currentIndex} data-phase={currentPhase} data-phase-total={boss.phases}>
      <strong>{boss[lang]}</strong><span> · {x.phase} <strong className="tnum">{currentPhase}/{boss.phases}</strong></span>
    </p>}
  </div>;
}

export function WinterMenu({ lang, owned, collection, modifier, goal, signedIn, choosing, onBack, onStart, dayChanged, serverOpen }: {
  lang: Lang; owned: boolean; collection: readonly WinterReward[]; modifier: WinterModifier; goal: number; signedIn: boolean; choosing: boolean;
  onBack: () => void; onStart: (winter: boolean) => void; dayChanged?: boolean; serverOpen?: boolean;
}) {
  const x = text[lang];
  const [now, setNow] = useState(Date.now);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    // Read wall time on every tick: background tabs may skip seconds or the launch itself.
    let timer: number;
    const refresh = () => {
      window.clearTimeout(timer);
      const time = Date.now();
      setNow(time);
      if (time < WINTER_CLOSES) timer = window.setTimeout(refresh, 1000 - time % 1000);
    };
    refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  useEffect(() => {
    const dialog = ref.current;
    if (!choosing || !dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [choosing]);

  const open = winterOpen(now);
  const ended = now >= WINTER_CLOSES;
  const { days, clock } = winterCountdown(now);
  const countdown = ended ? x.closed : <span role="timer" className="tnum whitespace-nowrap">
    {open ? x.left : x.until} · {days > 0 && days + ' ' + x.days + ' '}{clock}
  </span>;

  return <>
    {!ended && <div className="winter-event-banner mx-auto mb-4 flex max-w-lg flex-wrap items-center justify-center gap-x-4 gap-y-1 rounded-xl border border-sky-300/30 bg-sky-400/10 px-4 py-2 text-center text-sm text-sky-100">
      <strong>❄ {x.title}</strong>
      {!ended && countdown}
    </div>}
    {choosing && <dialog ref={ref} aria-labelledby="mode-title" onCancel={e => { e.preventDefault(); onBack(); }}
      className="glass anim-in m-auto max-h-[92dvh] w-[min(33rem,92vw)] space-y-4 overflow-auto rounded-3xl border border-cyan-300/30 p-5 text-center text-slate-100 backdrop:bg-[#030813]/85">
      <h2 id="mode-title" className="font-display text-xl font-bold text-cyan-100">{x.choose}</h2>
      <button type="button" className={button + ' w-full'} onClick={() => onStart(false)}>{x.normal}</button>
      <section className="winter-event-panel space-y-3 rounded-2xl p-3 sm:p-4">
        <h3 className="font-display font-bold">❄ {x.title}</h3>
        <div className="text-sm text-cyan-200">{countdown}</div>
        <p className="text-xs text-slate-300">{x.date}</p>
        <p className="text-sm font-bold">{x.goal.replace('{goal}', String(goal)).replace('{bosses}', String(winterBosses.length))}</p>
        <ol className="winter-boss-roster" aria-label={x.bossRoster}>
          {winterBosses.map((boss, i) => <li key={boss.en}>
            <span className="winter-boss-roster-index" aria-hidden="true">{i + 1}</span>
            <strong>{boss[lang]}</strong>
            <small>{x.maxPhases.replace('{n}', String(boss.phases))}</small>
          </li>)}
        </ol>
        {open && <DailyCondition lang={lang} modifier={modifier} />}
        {dayChanged && <p role="status" className="text-xs text-amber-200">{x.dayChanged}</p>}
        {open && serverOpen === false && <p role="status" className="text-xs text-slate-200">{x.serverClosed}</p>}
        <p className="text-xs text-slate-200">
          <strong className="block text-amber-200">{x.badge}</strong>{owned ? x.earned : x.locked}
        </p>
        <RewardPool lang={lang} collected={collection} />
        {!signedIn && !ended && <p className="text-xs text-slate-300">{x.guest}</p>}
        <button type="button" className={button + ' w-full'} disabled={!open || serverOpen === false} onClick={() => onStart(true)}>{x.play}</button>
      </section>
      <button type="button" className="min-h-11 w-full rounded-xl border border-white/15 text-sm hover:bg-white/10" onClick={onBack}>{x.menu}</button>
    </dialog>}
  </>;
}

export function WinterResult({ lang, won, owned, newlyEarned, claim, onRetryClaim, open, onRetry, onQuit, ...goals }: Goals & {
  lang: Lang; won: boolean; owned: boolean; newlyEarned?: boolean;
  claim: WinterClaim | null; onRetryClaim?: () => void;
  open: boolean; onRetry: () => void; onQuit: () => void;
}) {
  const x = text[lang];
  const remaining = winterBosses.length - defeatedBosses(goals);
  const settled = claim?.state === 'confirmed' || claim?.state === 'local';
  const display = !won ? { kind: 'none', message: x.rewardNone }
    : claim?.state === 'rejected' ? { kind: 'error', message: x.rewardRejected }
    : claim?.state === 'retry' ? { kind: 'error', message: x.rewardRetry }
    : settled && claim.reward ? { kind: 'awarded', message: x.unlocked + ': ' + rewardLabels[lang][claim.reward][0] }
    : settled ? { kind: 'complete', message: x.rewardComplete }
    : { kind: 'pending', message: x.rewardPending };
  return <div className="absolute inset-0 z-30 grid place-items-center overflow-auto bg-slate-950/85 p-4">
    <section className="winter-event-panel w-full max-w-sm space-y-4 rounded-2xl p-4 text-center sm:p-6" aria-label={x.title}>
      <h2 className="font-display text-xl font-bold">{won ? x.win : x.lose}</h2>
      <WinterObjectives lang={lang} {...goals} />
      {!won && <div className="space-y-1 text-sm text-slate-200">
        {remaining > 0 && <p>{x.unmetBoss.replace('{n}', String(remaining))}</p>}
        {goals.crystals < goals.goal && <p>{x.unmetCrystal.replace('{n}', String(goals.goal - goals.crystals))}</p>}
      </div>}
      <div role="status" className="winter-result-status" data-kind={display.kind}>
        <strong>{display.message}</strong>
        {won && settled && owned && newlyEarned && <p className="mt-1 text-amber-200">{x.badge}</p>}
        {won && claim?.state === 'local' && claim.reward && <p className="mt-1 text-xs">{x.localReward}</p>}
      </div>
      {won && claim?.state === 'retry' && onRetryClaim &&
        <button type="button" className={button + ' w-full'} onClick={onRetryClaim}>{x.retryClaim}</button>}
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" className={button} onClick={onRetry} disabled={!open}>{open ? x.retry : x.closed}</button>
        <button type="button" className={button} onClick={onQuit}>{x.menu}</button>
      </div>
    </section>
  </div>;
}

export function WinterTimer({ lang, elapsed, modifier, ...goals }: Goals & { lang: Lang; elapsed: number; modifier?: WinterModifier }) {
  const seconds = Math.max(0, Math.ceil(WINTER_SECONDS - elapsed));
  const time = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  return <div className="mx-auto w-fit max-w-full rounded-xl border border-sky-300/35 bg-slate-950/85 px-2 py-1 text-center text-sky-100">
    <strong role="timer" aria-label={text[lang].title} className="tnum block font-mono text-xl leading-6 sm:text-2xl">{time}</strong>
    <WinterObjectives lang={lang} {...goals} />
    {modifier && <div className="mt-1 text-[10px] leading-tight text-slate-200">{conditions[lang][modifier][0]}</div>}
  </div>;
}

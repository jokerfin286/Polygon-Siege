import { GuideEnemyAttack } from './GuideAttack';
import { useLayoutEffect, useRef, useState } from 'react';
import type { Lang } from '../i18n';
import {
  WINTER_SECONDS, WINTER_CRYSTAL_GOAL, WINTER_CLOSES, WINTER_PHASES, winterOpen, winterCountdown, type WinterModifier, type WinterReward,
} from '../game/winterEvent';
import { WINTER_BOSS } from '../game/winterEvent';
import { EVIL_SANTA, POLAR_FORGER } from '../game/winterBosses';
import { CAMPAIGN_BOSS_IDS, shapeVertices } from '../game/defs';
import './winter-event.css';
import { MenuIcon } from './MenuIcon';
import { ModeArt } from './ModeArt';
import './mode-picker.css';

const text = {
  ru: {
    earned: 'Уже получено', locked: 'За выполнение обеих целей', objectives: 'Цели события', crystals: 'Кристаллы', bosses: 'Боссы', phase: 'Фаза', title: 'Новогодняя осада', choose: 'Выберите режим', normal: 'Обычный режим', playNormal: 'Играть', normalPreview: 'Победи {n} боссов и открой бесконечный режим.', winterPreview: 'За {min} минут победи {n} боссов и собери {goal} кристаллов.',
    goal: 'Победите всех {bosses} боссов и соберите {goal} кристаллов за один забег. Кристаллы выпадают из обычных врагов и боссов.',
    date: '16 декабря, 10:00 – 11 января, 03:00 (UTC+3)',
    until: 'До старта', left: 'До конца', days: 'дн.', play: 'Играть в событие', closed: 'Событие завершено',
    guest: 'В гостевом режиме награды хранятся только в этом браузере. Для синхронизации войдите в аккаунт до игры.',
    badge: 'Медаль «Полярная звезда» и титул «Хранитель зимы»', unlocked: 'Награды получены',
    win: 'Испытание пройдено!', lose: 'Попробуйте ещё раз', menu: 'В меню', retry: 'Повторить',
    runLimit: 'Лимит забега: {n} мин.', pool: 'Коллекция косметики', random: 'За успешный забег выпадает одна ещё не собранная награда.',
    notEarned: 'Не получено', daily: 'Дневное условие',
    rewardPending: 'Проверяем забег и награду…', rewardRetry: 'Не удалось получить подтверждение награды. Можно повторить запрос.',
    rewardRejected: 'Сервер не подтвердил забег. Награда не выдана.', rewardNone: 'Награда не выдана.',
    rewardComplete: 'Коллекция уже собрана полностью.', retryClaim: 'Проверить награду ещё раз',
    localReward: 'Гостевая награда сохранена в этом браузере.',
    unmetCrystal: 'Не хватило кристаллов: {n}.', unmetBoss: 'Осталось боссов: {n}.',
    bossRoster: 'Боссы события', maxPhases: 'Фаз: {n}', dayChanged: 'Условие дня обновилось. Проверьте его перед стартом.', serverClosed: 'Событие сейчас недоступно на сервере.',
  },
  en: {
    earned: 'Already earned', locked: 'Complete both objectives to unlock', objectives: 'Event objectives', crystals: 'Crystals', bosses: 'Bosses', phase: 'Phase', title: 'New Year Siege', choose: 'Choose a mode', normal: 'Normal mode', playNormal: 'Play', normalPreview: 'Defeat {n} bosses to unlock Endless mode.', winterPreview: 'Defeat {n} bosses and collect {goal} crystals in {min} minutes.',
    goal: 'Defeat all {bosses} bosses and collect {goal} crystals in one run. Regular enemies and bosses drop crystals.',
    date: 'December 16, 07:00 – January 11, 00:00 (UTC)',
    until: 'Starts in', left: 'Ends in', days: 'd', play: 'Play event', closed: 'Event ended',
    guest: 'Guest rewards stay in this browser. Sign in before playing to sync across devices.',
    badge: 'Polar Star Medal and Winter Guardian title', unlocked: 'Rewards unlocked',
    win: 'Challenge complete!', lose: 'Try again', menu: 'Back to menu', retry: 'Play again',
    runLimit: 'Run time limit: {n} min.', pool: 'Cosmetic collection', random: 'A successful run grants one cosmetic you do not already own.',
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
    color: ['Морозное свечение', 'Скин'],
    arena: ['Полярная ночь', 'Арена'],
  },
  en: {
    trail: ['Northern Lights', 'Trail'],
    color: ['Frostglow', 'Skin'],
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
  { ru: 'Ледяной страж', en: 'Frost Sentinel', phases: WINTER_PHASES[0], def: WINTER_BOSS },
  { ru: 'Полярный кузнец', en: 'Polar Smith', phases: WINTER_PHASES[1], def: POLAR_FORGER },
  { ru: 'Злой Санта', en: 'Evil Santa', phases: WINTER_PHASES[2], def: EVIL_SANTA },
] as const;

const bossAdvice = {
  ru: [
    'Уходи из подсвеченных ледяных кругов; во второй фазе оставляй больше места для манёвра.',
    'Выходи поперёк линии удара. Во второй фазе ищи проход между рядами.',
    'В первой фазе обходи подарки, во второй ищи разрыв в кольце, в третьей меняй направление между залпами. В каждой фазе появляются разные прислужники.',
  ],
  en: [
    'Leave the marked frost circles. Give yourself more space to move in phase two.',
    'Step sideways out of the strike line. In phase two, use the channel between rows.',
    'Dodge the gifts in phase one, look for the gap in the ring in phase two, and change direction between volleys in phase three. Each phase summons different minions.',
  ],
} as const;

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

export function WinterMenu({ lang, available, now, choosing, onDetails, onBack, onStart, dayChanged }: {
  lang: Lang; available: boolean; now: number; choosing: boolean;
  onBack: () => void; onDetails: () => void; onStart: (winter: boolean) => void; dayChanged?: boolean;
}) {
  const x = text[lang];
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!choosing || !dialog) return;
    const active = document.activeElement;
    const opener = active === document.body ? document.querySelector<HTMLElement>('.dash-play') : active;
    dialog.showModal();
    heading.current?.focus({ preventScroll: true });
    return () => {
      dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [choosing]);

  const { days, clock } = winterCountdown(now);
  return <>
    {now < WINTER_CLOSES && <button type="button" className="winter-event-banner dash-event" aria-haspopup="dialog" onClick={onDetails}>
      <strong><MenuIcon name="snow" />{x.title}</strong>
      <span role="timer" className="tnum"><span className="sr-only">{winterOpen(now) ? x.left : x.until}: </span>{days > 0 && days + ' ' + x.days + ' '}{clock}</span>
      <span className="dash-event-arrow"><MenuIcon name="chevron" /></span>
    </button>}
    {choosing && <dialog ref={ref} aria-labelledby="mode-title" onCancel={e => { e.preventDefault(); onBack(); }}
      className="mode-picker anim-in scroll-thin">
      <h2 id="mode-title" ref={heading} tabIndex={-1}>{x.choose}</h2>
      <div className="mode-picker-choices">
        <section className="mode-card" aria-labelledby="mode-normal-title">
          <ModeArt />
          <div className="mode-card-body">
            <h3 id="mode-normal-title">{x.normal}</h3>
            <p id="mode-normal-detail">{x.normalPreview.replace('{n}', String(CAMPAIGN_BOSS_IDS.length))}</p>
            <button type="button" className="mode-start" onClick={() => onStart(false)} aria-describedby="mode-normal-detail">
              <MenuIcon name="play" />{x.playNormal}
            </button>
          </div>
        </section>
        <section className="mode-card" data-seasonal aria-labelledby="mode-winter-title">
          <ModeArt winter />
          <div className="mode-card-body">
            <h3 id="mode-winter-title">{x.title}</h3>
            <p id="mode-winter-detail">{x.winterPreview.replace('{min}', String(WINTER_SECONDS / 60))
              .replace('{n}', String(winterBosses.length)).replace('{goal}', String(WINTER_CRYSTAL_GOAL))}</p>
            <button type="button" className="mode-start" onClick={() => onStart(true)} disabled={!available}
              aria-describedby={available || now >= WINTER_CLOSES ? 'mode-winter-detail' : 'mode-winter-detail mode-winter-disabled'}>
              <MenuIcon name="snow" />{now >= WINTER_CLOSES ? x.closed : x.play}
            </button>
            {!available && now < WINTER_CLOSES && <small id="mode-winter-disabled">
              {winterOpen(now) ? x.serverClosed : x.until + ' · ' + (days > 0 ? days + ' ' + x.days + ' ' : '') + clock}
            </small>}
          </div>
        </section>
      </div>
      {dayChanged && <p role="status" className="sr-only">{x.dayChanged}</p>}
      <button type="button" className="mode-back" onClick={onBack}><MenuIcon name="back" />{x.menu}</button>
    </dialog>}
  </>;
}

export type WinterGuideState = {
  owned: boolean; collection: readonly WinterReward[]; modifier: WinterModifier; goal: number; signedIn: boolean;
  now: number; dayChanged?: boolean; serverOpen?: boolean;
};

export function WinterGuide({ lang, event }: { lang: Lang; event: WinterGuideState }) {
  const [demo, setDemo] = useState<string | null>(null);
  const { owned, collection, modifier, goal, signedIn, now, dayChanged, serverOpen } = event;
  const x = text[lang];
  const open = winterOpen(now);
  const ended = now >= WINTER_CLOSES;
  const { days, clock } = winterCountdown(now);
  return <div className="winter-guide">
    <section className="winter-guide-hero">
      <svg viewBox="0 0 96 96" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
        <circle cx="48" cy="48" r="44" opacity=".34" strokeDasharray="3 5" />
        <path d="M48 13v70M18 30l60 36M18 66l60-36M39 18l9 9 9-9M39 78l9-9 9 9M24 24l2 12-11 3M72 72l-2-12 11-3M15 57l11 3-2 12M81 39l-11-3 2-12" />
      </svg>
      <div>
        <h3>{x.title}</h3>
        <p>{x.date}</p>
        <p className="winter-guide-clock tnum" role={ended ? undefined : 'timer'}>
          {ended ? x.closed : <>{open ? x.left : x.until} · {days > 0 && days + ' ' + x.days + ' '}{clock}</>}
        </p>
        {open && serverOpen === false && <p role="status">{x.serverClosed}</p>}
      </div>
    </section>
    <section className="winter-guide-block">
      <h4>{x.objectives}</h4>
      <p>{x.goal.replace('{goal}', String(goal)).replace('{bosses}', String(winterBosses.length))}</p>
      <strong className="winter-guide-tag">{x.runLimit.replace('{n}', String(WINTER_SECONDS / 60))}</strong>
    </section>
    <section className="winter-guide-block">
      <h4>{x.bossRoster}</h4>
      <ol className="winter-guide-bosses" aria-label={x.bossRoster}>
        {winterBosses.map((boss, i) => <li key={boss.def.id} style={{ borderColor: boss.def.color + '55' }}>
          <div className="winter-guide-boss-art" style={{ color: boss.def.color }}>
            <svg viewBox="0 0 72 72" fill="none" stroke="currentColor" aria-hidden="true">
              <circle cx="36" cy="36" r="32" opacity=".3" strokeDasharray="2.5 4" />
              <polygon points={shapeVertices(36, 36, 26, boss.def.sides, -Math.PI / 2).join(' ')}
                fill="currentColor" fillOpacity=".18" strokeWidth="1.65" />
              <path d={['M36 22v28M24 29l24 14M24 43l24-14','M24 27h24v7l-6 7h-5v7h-6v-8l-7-6Z','M24 31l9 2m6 0 9-2m-23 13 5 4 6-4 6 4 5-4'][i]}
                strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
            </svg>
          </div>
          <div><strong>{boss[lang]}</strong><small>{x.maxPhases.replace('{n}', String(boss.phases))}</small>
            <p>{bossAdvice[lang][i]}</p>
            <button type="button" className="ps-guide-demo-toggle" aria-expanded={demo === boss.def.id} onClick={() => setDemo(v => v === boss.def.id ? null : boss.def.id)}>{demo === boss.def.id ? (lang === 'ru' ? 'Скрыть атаки' : 'Hide attacks') : (lang === 'ru' ? 'Посмотреть атаки' : 'View attacks')}</button></div>
        </li>)}
      </ol>
      {demo && <GuideEnemyAttack key={demo} lang={lang} core="circle" id={demo} winter phases={winterBosses.find(b => b.def.id === demo)!.phases} />}
    </section>
    {open && <DailyCondition lang={lang} modifier={modifier} />}
    {dayChanged && <p role="status">{x.dayChanged}</p>}
    <section className="winter-guide-block winter-guide-medal">
      <span aria-hidden="true">✦</span><div><h4>{x.badge}</h4><p>{owned ? x.earned : x.locked}</p></div>
    </section>
    <div className="winter-guide-block"><RewardPool lang={lang} collected={collection} /></div>
    {!signedIn && <p className="winter-guide-guest">{x.guest}</p>}
  </div>;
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

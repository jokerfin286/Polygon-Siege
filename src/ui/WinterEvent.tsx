import { useEffect, useRef, useState } from 'react';
import type { Lang } from '../i18n';
import { WINTER_SECONDS, WINTER_CLOSES, winterOpen, winterCountdown } from '../game/winterEvent';

const text = {
  ru: {
    trail: 'След «Северное сияние»', earned: 'Уже получено', locked: 'За выполнение обеих целей', objectives: 'Цели события', crystals: 'Кристаллы', boss: 'Босс', defeated: 'Побеждён', pending: 'Не побеждён', title: 'Новогодняя осада', choose: 'Выберите режим', normal: 'Обычный режим',
    goal: 'Победите Морозного стража и подберите {goal} кристаллов за один забег. Кристаллы оставляют обычные враги и босс.',
    date: '16 декабря, 10:00 – 11 января, 03:00 (UTC+3)',
    until: 'До старта', left: 'До конца', days: 'дн.', play: 'Играть в событие', closed: 'Событие завершено',
    guest: 'В гостевом режиме награды хранятся только в этом браузере. Для синхронизации войдите в аккаунт до игры.',
    badge: 'Медаль «Полярная звезда» и титул «Хранитель зимы»', unlocked: 'Награды получены',
    win: 'Испытание пройдено!', lose: 'Попробуйте ещё раз', menu: 'В меню', retry: 'Повторить',
  },
  en: {
    trail: 'Northern Lights trail', earned: 'Already earned', locked: 'Complete both objectives to unlock', objectives: 'Event objectives', crystals: 'Crystals', boss: 'Boss', defeated: 'Defeated', pending: 'Not defeated', title: 'New Year Siege', choose: 'Choose a mode', normal: 'Normal mode',
    goal: 'Defeat the Frost Sentinel and pick up {goal} crystals in one run. Enemies and the boss drop crystals.',
    date: 'December 16, 07:00 UTC through January 10 UTC',
    until: 'Starts in', left: 'Ends in', days: 'd', play: 'Play event', closed: 'Event ended',
    guest: 'Guest rewards stay in this browser. Sign in before playing to sync across devices.',
    badge: 'Polar Star Medal and Winter Guardian title', unlocked: 'Rewards unlocked',
    win: 'Challenge complete!', lose: 'Try again', menu: 'Back to menu', retry: 'Play again',
  },
} as const;

const button = 'min-h-11 rounded-xl border border-sky-300/50 bg-sky-400/15 px-4 font-bold text-sky-100 hover:bg-sky-400/25 focus-visible:outline-2 focus-visible:outline-sky-300 disabled:opacity-50';

type Goals = { crystals: number; goal: number; bossDefeated: boolean };

function WinterObjectives({ lang, crystals, goal, bossDefeated }: Goals & { lang: Lang }) {
  const x = text[lang];
  return <div role="group" aria-label={x.objectives} className="flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs leading-tight">
    <span className={crystals >= goal ? 'text-emerald-200' : 'text-sky-100'}>
      <span aria-hidden="true">{crystals >= goal ? '✓ ' : '◇ '}</span>{x.crystals}: <strong className="tnum">{crystals}/{goal}</strong>
    </span>
    <span className={bossDefeated ? 'text-emerald-200' : 'text-sky-100'}>
      <span aria-hidden="true">{bossDefeated ? '✓ ' : '○ '}</span>{x.boss}: <strong>{bossDefeated ? x.defeated : x.pending}</strong>
    </span>
  </div>;
}

export function WinterMenu({ lang, owned, trailOwned, goal, signedIn, choosing, onBack, onStart }: {
  lang: Lang; owned: boolean; trailOwned: boolean; goal: number; signedIn: boolean; choosing: boolean;
  onBack: () => void; onStart: (winter: boolean) => void;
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
    {!ended && <div className="mx-auto mb-4 flex max-w-lg flex-wrap items-center justify-center gap-x-4 gap-y-1 rounded-xl border border-sky-300/30 bg-sky-400/10 px-4 py-2 text-center text-sm text-sky-100">
      <strong>❄ {x.title}</strong>
      {!ended && countdown}
    </div>}
    {choosing && <dialog ref={ref} aria-labelledby="mode-title" onCancel={e => { e.preventDefault(); onBack(); }}
      className="glass anim-in m-auto max-h-[92dvh] w-[min(26rem,92vw)] space-y-4 overflow-auto rounded-3xl border border-cyan-300/30 p-5 text-center text-slate-100 backdrop:bg-[#030813]/85">
      <h2 id="mode-title" className="font-display text-xl font-bold text-cyan-100">{x.choose}</h2>
      <button type="button" className={button + ' w-full'} onClick={() => onStart(false)}>{x.normal}</button>
      <section className="space-y-2 rounded-2xl border border-sky-300/30 bg-sky-950/70 p-4 text-sky-100">
        <h3 className="font-display font-bold">❄ {x.title}</h3>
        <div className="text-sm text-cyan-200">{countdown}</div>
        <p className="text-xs text-slate-300">{x.date}</p>
        <p className="text-sm font-bold">{x.goal.replace('{goal}', String(goal))}</p>
        <ul className="space-y-1 rounded-xl bg-slate-950/45 p-2 text-xs">
          <li><span className="font-bold text-amber-200">{x.badge}</span><br />{owned ? x.earned : x.locked}</li>
          <li><span className="font-bold text-amber-200">{x.trail}</span><br />{trailOwned ? x.earned : x.locked}</li>
        </ul>
        {!signedIn && !ended && <p className="text-xs text-slate-300">{x.guest}</p>}
        <button type="button" className={button + ' w-full'} disabled={!open} onClick={() => onStart(true)}>{x.play}</button>
      </section>
      <button type="button" className="min-h-11 w-full rounded-xl border border-white/15 text-sm hover:bg-white/10" onClick={onBack}>{x.menu}</button>
    </dialog>}
  </>;
}

export function WinterResult({ lang, won, owned, trailOwned, newlyEarned, newlyEarnedTrail, open, onRetry, onQuit, ...goals }: Goals & {
  lang: Lang; won: boolean; owned: boolean; trailOwned: boolean; newlyEarned?: boolean; newlyEarnedTrail?: boolean;
  open: boolean; onRetry: () => void; onQuit: () => void;
}) {
  const x = text[lang];
  return <div className="absolute inset-0 z-30 grid place-items-center overflow-auto bg-slate-950/85 p-4">
    <section className="glass w-full max-w-sm space-y-4 rounded-2xl border border-sky-300/35 p-6 text-center text-sky-100" aria-label={x.title}>
      <div role="status"><h2 className="font-display text-xl font-bold">{won ? x.win : x.lose}</h2>
        {(owned || trailOwned) && <ul className="mt-2 space-y-1 text-sm text-amber-200">
          {owned && <li>{newlyEarned ? x.unlocked : x.earned}: {x.badge}</li>}
          {trailOwned && <li>{newlyEarnedTrail ? x.unlocked : x.earned}: {x.trail}</li>}
        </ul>}
      </div>
      <WinterObjectives lang={lang} {...goals} />
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" className={button} onClick={onRetry} disabled={!open}>{open ? x.retry : x.closed}</button>
        <button type="button" className={button} onClick={onQuit}>{x.menu}</button>
      </div>
    </section>
  </div>;
}

export function WinterTimer({ lang, elapsed, ...goals }: Goals & { lang: Lang; elapsed: number }) {
  const seconds = Math.max(0, Math.ceil(WINTER_SECONDS - elapsed));
  const time = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  return <div className="mx-auto w-fit max-w-full rounded-xl border border-sky-300/35 bg-slate-950/85 px-2 py-1 text-center text-sky-100">
    <strong role="timer" aria-label={text[lang].title} className="tnum block font-mono text-xl leading-6 sm:text-2xl">{time}</strong>
    <WinterObjectives lang={lang} {...goals} />
  </div>;
}

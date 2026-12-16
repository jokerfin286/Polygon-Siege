import type { Lang } from '../i18n';
import { WINTER_SECONDS } from '../game/winterEvent';

const text = {
  ru: { title: 'Новогодняя осада', goal: 'Продержитесь 3 минуты на ледяной арене. Результат не влияет на мировой рейтинг.', date: '20 декабря – 10 января (UTC)', play: 'Играть в событие', closed: 'Событие закрыто', badge: '❄ Медаль «Полярная звезда» и титул «Хранитель зимы»', unlocked: 'Награды получены', win: 'Испытание пройдено!', lose: 'Попробуйте ещё раз', menu: 'В меню', retry: 'Повторить' },
  en: { title: 'New Year Siege', goal: 'Survive 3 minutes in the frozen arena. This run does not count toward the world ranking.', date: 'December 20 – January 10 (UTC)', play: 'Play event', closed: 'Event closed', badge: '❄ Polar Star Medal and Winter Guardian title', unlocked: 'Rewards unlocked', win: 'Challenge complete!', lose: 'Try again', menu: 'Back to menu', retry: 'Play again' },
} as const;

const button = 'min-h-11 rounded-xl border border-sky-300/50 bg-sky-400/15 px-4 font-bold text-sky-100 hover:bg-sky-400/25 focus-visible:outline-2 focus-visible:outline-sky-300 disabled:opacity-50';

export function WinterCard({ lang, open, owned, onPlay }: { lang: Lang; open: boolean; owned: boolean; onPlay: () => void }) {
  const x = text[lang];
  return <section aria-labelledby="winter-title" className="w-full max-w-xs space-y-2 rounded-2xl border border-sky-300/35 bg-sky-950/70 p-3 text-center text-sky-100">
    <h2 id="winter-title" className="font-display font-bold">{x.title}</h2>
    <p className="text-sm">{x.goal}</p>
    <p className="text-xs">{x.date}</p>
    {owned && <p className="text-sm font-bold text-amber-200">{x.badge}</p>}
    <button type="button" className={button} disabled={!open} onClick={onPlay}>{open ? x.play : x.closed}</button>
  </section>;
}

export function WinterResult({ lang, won, owned, open, onRetry, onQuit }: { lang: Lang; won: boolean; owned: boolean; open: boolean; onRetry: () => void; onQuit: () => void }) {
  const x = text[lang];
  return <div className="absolute inset-0 z-30 grid place-items-center overflow-auto bg-slate-950/85 p-4">
    <section className="glass w-full max-w-sm space-y-4 rounded-2xl border border-sky-300/35 p-6 text-center text-sky-100" aria-label={x.title}>
      <div role="status"><h2 className="font-display text-xl font-bold">{won ? x.win : x.lose}</h2>
        {won && owned && <p className="mt-2 text-amber-200">{x.unlocked}: {x.badge}</p>}
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" className={button} onClick={onRetry} disabled={!open}>{open ? x.retry : x.closed}</button>
        <button type="button" className={button} onClick={onQuit}>{x.menu}</button>
      </div>
    </section>
  </div>;
}

export function WinterTimer({ lang, elapsed }: { lang: Lang; elapsed: number }) {
  const seconds = Math.max(0, Math.ceil(WINTER_SECONDS - elapsed));
  const time = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  return <span className="rounded-full border border-sky-300/35 bg-slate-950/90 px-2 py-2 text-sm text-sky-100">{text[lang].title} · {time}</span>;
}

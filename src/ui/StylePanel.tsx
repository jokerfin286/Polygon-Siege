import { useId } from 'react';
import { sfx } from '../game/sfx';
import { WINTER_CRYSTAL_GOAL } from '../game/winterEvent';
import type { Meta } from '../game/meta';
import type { Lang } from '../i18n';

const copy = {
  ru: {
    title: 'Северное сияние',
    category: 'Косметический след',
    about: 'Цветной след при движении. Не меняет характеристики и не влияет на рейтинг.',
    locked: 'Не получено',
    unlock: 'Победите Морозного стража и подберите {n} кристаллов за один забег «Новогодней осады».',
    toggle: 'Показывать след',
    on: 'Включён',
    off: 'Выключен',
    reduced: 'При включённом в системе уменьшении движения след не отображается.',
  },
  en: {
    title: 'Northern Lights',
    category: 'Cosmetic trail',
    about: 'Leaves a colorful trail as you move. No stat changes or effect on rankings.',
    locked: 'Not earned',
    unlock: 'Defeat the Frost Sentinel and collect {n} crystals in a single New Year Siege run.',
    toggle: 'Show trail',
    on: 'On',
    off: 'Off',
    reduced: 'The trail is hidden when your system is set to reduce motion.',
  },
} as const;

export function StylePanel({ lang, meta, onChange }: { lang: Lang; meta: Meta; onChange: (meta: Meta) => void }) {
  const x = copy[lang];
  const gradient = useId();
  const owned = meta.winterTrail2026 === true;
  const equipped = owned && meta.winterTrailEquipped === true;

  return (
    <section className="mx-auto max-w-md space-y-3 rounded-2xl border border-teal-300/25 bg-teal-950/25 p-4 text-slate-200">
      <svg viewBox="0 0 280 84" preserveAspectRatio="xMidYMid slice" aria-hidden="true"
        className="h-20 w-full rounded-xl border border-teal-300/20 bg-[#091721]">
        <defs>
          <linearGradient id={gradient} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#a78bfa" stopOpacity=".12" />
            <stop offset="55%" stopColor="#7dd3fc" />
            <stop offset="100%" stopColor="#6ee7b7" />
          </linearGradient>
        </defs>
        <path d="M22 18h235M22 42h235M22 66h235M44 5v74M76 5v74M108 5v74M140 5v74M172 5v74M204 5v74M236 5v74"
          stroke="#97e8da" strokeOpacity=".10" />
        <path d="M45 51c36-14 66 29 99 10 16-9 31-23 64-24" fill="none" stroke={'url(#' + gradient + ')'}
          strokeWidth="15" opacity=".27" strokeLinecap="round" />
        <path d="M45 51c36-14 66 29 99 10 16-9 31-23 64-24" fill="none" stroke={'url(#' + gradient + ')'}
          strokeWidth="3" strokeLinecap="round" />
        <path d="m219 21 15 9v17l-15 9-15-9V30Z" fill="#163a3c" stroke="#99f6e4" strokeWidth="2" />
        <circle cx="219" cy="38" r="4" fill="#d2fff5" />
      </svg>
      <div>
        <p className="text-xs font-bold uppercase tracking-wider text-teal-200">{x.category}</p>
        <h3 className="mt-1 font-display text-base font-bold text-white">{x.title}</h3>
        <p className="mt-1 text-sm leading-snug">{x.about}</p>
      </div>
      {owned ? <>
        <button type="button" aria-label={x.toggle} aria-pressed={equipped}
          onClick={() => { sfx.select(); onChange({ ...meta, winterTrailEquipped: equipped ? undefined : true }); }}
          className="flex min-h-11 w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-300/40 bg-teal-400/10 px-3 py-2 text-sm font-bold text-teal-50 hover:bg-teal-400/20">
          <span>{x.toggle}</span>
          <span aria-hidden="true" className={'rounded-md px-2 py-1 text-xs ' + (equipped ? 'bg-teal-300/25 text-teal-100' : 'bg-white/10 text-slate-200')}>
            {equipped ? x.on : x.off}
          </span>
        </button>
        <p className="text-xs text-slate-400">{x.reduced}</p>
      </> : <div className="rounded-xl border border-white/10 bg-black/20 p-3 text-sm">
        <p className="font-bold text-slate-100">{x.locked}</p>
        <p className="mt-0.5 leading-snug text-slate-300">{x.unlock.replace('{n}', String(WINTER_CRYSTAL_GOAL))}</p>
      </div>}
    </section>
  );
}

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
  const overridden = !!meta.resetEquipped?.trail;
  const equipped = !overridden && owned && meta.winterTrailEquipped === true;

  return (
    <section className="shop-style">
      <header className="shop-style-heading">
        <svg viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M32 2v60M6 17l52 30M6 47l52-30M24 9l8 7 8-7m-16 46 8-7 8 7M7 25l11-3-3-11m42 28-11 3 3 11M7 39l11 3-3 11m42-28-11-3 3-11" />
        </svg>
        <div><h3>{x.title}</h3><p>{x.category}</p></div>
      </header>
      <svg viewBox="0 0 740 200" preserveAspectRatio="xMidYMid meet" aria-hidden="true" className="shop-card shop-style-preview">
        <defs>
          <linearGradient id={gradient} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#15e7f2" stopOpacity="0" />
            <stop offset="32%" stopColor="#22d6eb" />
            <stop offset="63%" stopColor="#985bff" />
            <stop offset="100%" stopColor="#46f4ff" />
          </linearGradient>
          <filter id={gradient + '-glow'} x="-20%" y="-70%" width="140%" height="250%">
            <feGaussianBlur stdDeviation="6" />
          </filter>
        </defs>
        <path d="M45 115C153 107 164 61 264 86S389 156 499 128 558 112 619 96" fill="none" stroke={'url(#' + gradient + ')'}
          strokeWidth="13" opacity=".8" filter={'url(#' + gradient + '-glow)'} strokeLinecap="round" />
        <path d="M45 115C153 107 164 61 264 86S389 156 499 128 558 112 619 96" fill="none" stroke={'url(#' + gradient + ')'}
          strokeWidth="3" strokeLinecap="round" />
        <path d="M64 113c104-27 139-45 215-16s118 52 224 28 59-15 116-29" fill="none" stroke={'url(#' + gradient + ')'}
          strokeWidth="1.5" opacity=".65" />
        <polygon points="632,73 652,73 665,86 665,106 652,119 632,119 619,106 619,86"
          fill="#133b4b" stroke="#52f1fa" strokeWidth="2" />
      </svg>
      <p>{x.about}</p>
      {owned ? <>
        <button type="button" disabled={overridden} aria-label={x.toggle} aria-pressed={equipped}
          onClick={() => { sfx.select(); onChange({ ...meta, winterTrailEquipped: equipped ? undefined : true }); }}
          className="shop-card shop-style-toggle">
          <span>{x.toggle}</span>
          <span aria-hidden="true" className="shop-switch-state">{equipped ? x.on : x.off}</span>
        </button>
        <p className="shop-reset-note">{x.reduced}</p>
      </> : <div className="shop-card shop-style-lock">
        <strong>{x.locked}</strong>
        <p>{x.unlock.replace('{n}', String(WINTER_CRYSTAL_GOAL))}</p>
      </div>}
    </section>
  );
}

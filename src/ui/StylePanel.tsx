import { sfx } from '../game/sfx';
import { WINTER_CRYSTAL_GOAL } from '../game/winterEvent';
import type { Meta } from '../game/meta';
import type { Lang } from '../i18n';
import { TrailPreview } from './PrestigePanel';

const copy = {
  ru: {
    title: 'Северное сияние', source: 'За ивент', choose: 'Выбрать', active: 'Активно', remove: 'Снять', locked: 'Не получено',
    unlock: 'Победите всех боссов и соберите {n} кристаллов за один забег «Новогодней осады».',
  },
  en: {
    title: 'Northern Lights', source: 'Event reward', choose: 'Select', active: 'Active', remove: 'Unequip', locked: 'Not earned',
    unlock: 'Defeat all bosses and collect {n} crystals in a single New Year Siege run.',
  },
} as const;

export function StylePanel({ lang, meta, onChange }: { lang: Lang; meta: Meta; onChange: (meta: Meta) => void }) {
  const x = copy[lang];
  const owned = meta.winterTrail2026 === true;
  const overridden = !!meta.resetEquipped?.trail;
  const equipped = !overridden && owned && meta.winterTrailEquipped === true;
  const name = (equipped ? x.remove : x.choose) + ' ' + x.title;

  return <article className="shop-card shop-color" data-active={equipped}>
    <TrailPreview id="winter-trail" tint="#54dff4" />
    <div className="shop-item-name"><strong>{x.title}</strong><span className="shop-source" data-event>{x.source}</span></div>
    {owned ? <button type="button" className="shop-price" disabled={overridden} aria-label={name}
      aria-pressed={equipped} data-state={equipped ? 'active' : 'select'}
      onClick={() => { sfx.select(); onChange({ ...meta, winterTrailEquipped: equipped ? undefined : true }); }}>
      {equipped ? '✓ ' + x.remove : x.choose}
    </button> : <span className="shop-price" data-state="locked" title={x.unlock.replace('{n}', String(WINTER_CRYSTAL_GOAL))}>{x.locked}</span>}
  </article>;
}

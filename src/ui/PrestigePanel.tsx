import { useRef, useState } from 'react';
import { PRESTIGE, type PrestigeAction, type PrestigeKind } from '../game/prestige';
import type { Meta } from '../game/meta';
import type { Lang } from '../i18n';
import { sfx } from '../game/sfx';

const copy = {
  ru: { title: 'Открывается после сброса', rules: 'Сброс открывает один случайный предмет из оставшихся в каждой категории. Открытия сохраняются, а предметы покупаются за монеты.', override: 'Это оформление отображается вместо обычного или сезонного. Чтобы вернуться к прежнему, сними активный предмет ниже.', empty: 'Пока ничего не открыто', full: 'Вся коллекция открыта', locked: 'Не открыто', buy: 'Купить', equip: 'Надеть', pick: 'Выбрать', remove: 'Снять', owned: 'Куплено', active: 'Активно', funds: 'Не хватает монет', fail: 'Не удалось сохранить. Проверьте синхронизацию.', kinds: {skin:'Скины', arena:'Арены', trail:'Следы', upgrade:'Улучшения'}, stats: {rate:'+4% к скорострельности', hp:'+12 к здоровью', dmg:'+4% к урону'} },
  en: { title: 'Unlocked by resets', rules: 'A reset unlocks one random remaining item in each category. Unlocks are permanent; items cost coins.', override: 'This replaces the regular or seasonal look. Unequip the active item below to return to the previous look.', empty: 'Nothing unlocked yet', full: 'Collection fully unlocked', locked: 'Locked', buy: 'Buy', equip: 'Equip', pick: 'Select', remove: 'Unequip', owned: 'Purchased', active: 'Active', funds: 'Not enough coins', fail: 'Could not save. Check account sync.', kinds: {skin:'Skins', arena:'Arenas', trail:'Trails', upgrade:'Upgrades'}, stats: {rate:'+4% fire rate', hp:'+12 max health', dmg:'+4% damage'} },
} as const;

export function PrestigePanel({ lang, meta, kind, onAction }: { lang: Lang; meta: Meta; kind: PrestigeKind; onAction: (id: string, action: PrestigeAction) => Promise<boolean> }) {
  const x = copy[lang];
  const items = PRESTIGE.filter(item => item.kind === kind);
  const opened = items.filter(item => meta.resetUnlocks?.includes(item.id)).length;
  const activeId = kind === 'upgrade' ? undefined : meta.resetEquipped?.[kind];
  const inFlight = useRef(false);
  const [busy, setBusy] = useState('');
  const [failed, setFailed] = useState(false);
  async function act(id: string, action: PrestigeAction) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(id); setFailed(false);
    try {
      if (!await onAction(id, action)) setFailed(true);
      else if (action === 'buy') sfx.buy();
      else sfx.select();
    } catch { setFailed(true); }
    finally { inFlight.current = false; setBusy(''); }
  }
  return <section className="shop-reset prestige-panel" aria-label={x.title} aria-busy={!!busy}>
    <div>
      <h3>{x.title}</h3>
      <p className="shop-hint">{x.rules}</p>
      {activeId && <p className="prestige-count">{x.override}</p>}
    </div>
    <p className="prestige-count" aria-live="polite">
      {!opened ? x.empty : opened === items.length ? x.full : `${opened} / ${items.length}`}
    </p>
    {failed && <p role="alert">{x.fail}</p>}
    <div className="prestige-grid">
        {items.map(item => {
          const canBuy = !!meta.resetUnlocks?.includes(item.id);
          const owned = !!meta.resetOwned?.includes(item.id);
          const active = activeId === item.id;
          const name = canBuy ? item[lang] : x.locked;
          return <article className="shop-card prestige-card" data-prestige-item={item.id} data-locked={!canBuy} data-active={active} key={item.id}>
            <svg aria-hidden="true" viewBox="0 0 96 48" className="prestige-preview" fill="none" style={{ color: canBuy ? item.tint : '#5c6e8d' }}>
              {kind === 'skin' ? <path d="M37 5h22l14 12v15L59 43H37L23 32V17Z M48 12l14 12-14 12-14-12Z" /> :
                kind === 'arena' ? <path d="M3 32 48 7l45 25-45 12ZM14 26l45 15m-22-29 44 14M15 37 61 14m-32 26 45-19M27 21l45 15" /> :
                kind === 'trail' ? <path d="M5 34c34-3 19-25 43-21 15 2 18 27 37 10m-75 15c33-8 22-24 39-20 11 2 19 24 33 11m3-12 8 5-6 7Z" /> :
                <path d="M48 4 25 31h17l-3 13 27-27H50l4-13Z" />}
            </svg>
            <strong>{name}</strong>
            {canBuy && item.stat && <span>{x.stats[item.stat as keyof typeof x.stats]}</span>}
            {canBuy && (!owned ? <button type="button" className="shop-price" disabled={!!busy || meta.coins < item.cost}
              title={meta.coins < item.cost ? x.funds : undefined} aria-label={x.buy + ' ' + item[lang] + ' · ' + item.cost.toLocaleString(lang)} onClick={() => void act(item.id, 'buy')}>
              {x.buy} · {item.cost.toLocaleString(lang)}
            </button> : kind === 'upgrade' ? <span>{x.owned}</span> :
              <button type="button" className="shop-price" disabled={!!busy} aria-pressed={active} onClick={() => void act(item.id, active ? 'unequip' : 'equip')}>
                {active ? x.remove : kind === 'arena' ? x.pick : x.equip}
              </button>)}
          </article>;
        })}
    </div>
  </section>;
}

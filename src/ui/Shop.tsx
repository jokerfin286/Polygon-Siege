import type { PrestigeAction } from '../game/prestige';
import { PrestigeCards, SkinPreview } from './PrestigePanel';
import { useEffect, useRef, useState } from 'react';
import { SHOP, COLORS, THEMES, WINTER_COLOR, WINTER_ARENA, shopCost, rerollCost, REROLL_MAX, shopSpent, type Meta, type ResetReward } from '../game/meta';
import { sfx } from '../game/sfx';
import { t, type Lang, shopName, shopDesc, themeName, colorName } from '../i18n';
import { LangToggle } from './Screens';
import { ResetPanel } from './ResetPanel';
import { StylePanel } from './StylePanel';
import type { CoreCollection } from '../game/cores';
import { CoreCollectionPanel, type CoreCaseReward } from './CoreCollectionPanel';
import type { ArmoryNewsTab } from './armory-news';
import { CoreCaseReveal } from './CoreCaseReveal';
import './shop.css';

const tabs = ['shop', 'cores', 'reroll', 'color', 'location', 'style', 'reset'] as const;
const copy = {
  ru: { title: 'Арсенал', tabs: ['Улучшения', 'Ядра', 'Перебросы', 'Скин', 'Арена', 'След', 'Сброс'], close: 'Закрыть арсенал', done: 'Готово', balance: 'Монеты', upgrades: 'Постоянные бонусы с начала забега', color: 'Оформление твоей фигуры', trails: 'Косметические эффекты движения. При уменьшении движения следы скрыты.', arena: 'Выбери поле боя', active: 'Активно', select: 'Выбрать', reroll: 'Жетоны переброса', info: 'При повышении уровня жетон заменяет все три карты.', stock: 'В запасе', appearanceError: 'Не удалось выбрать оформление. Проверьте синхронизацию профиля и попробуйте ещё раз.', buy: 'Купить жетон', note: 'Жетон расходуется при использовании.' },
  en: { title: 'Armory', tabs: ['Upgrades', 'Cores', 'Rerolls', 'Skin', 'Arena', 'Trails', 'Reset'], close: 'Close armory', done: 'Done', balance: 'Coins', upgrades: 'Permanent bonuses from the start of each run', color: 'Choose a look for your shape', trails: 'Cosmetic movement effects. Trails are hidden when reduced motion is enabled.', arena: 'Choose your battleground', active: 'Active', select: 'Select', reroll: 'Reroll tokens', info: 'At level-up, a token redraws all three cards.', stock: 'In stock', appearanceError: 'Could not change your look. Check your profile sync and try again.', buy: 'Buy token', note: 'A token is consumed when used.' },
} as const;

const winterCopy = {
  ru: { color: 'Морозное свечение', arena: 'Полярная ночь', locked: 'За ивент' },
  en: { color: 'Frostglow', arena: 'Polar Night', locked: 'Event reward' },
} as const;

const octagon = '16,4 32,4 44,16 44,32 32,44 16,44 4,32 4,16';

function Coin({ className = '' }: { className?: string }) {
  return <svg className={'shop-coin ' + className} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor">
    <circle cx="12" cy="12" r="10" strokeWidth="1.5" /><circle cx="12" cy="12" r="7" strokeWidth="1" opacity=".65" />
  </svg>;
}

const upgradeIcons: Record<string, [string, string]> = {
  s_dmg: ['#ff96c5','M24 2l4 15 13-9-8 13 13 3-13 4 8 13-13-8-4 13-4-13-13 8 8-13-13-4 13-3-8-13 13 9Z'],
  s_hp: ['#86afff','M24 3c6 4 11 5 19 5v10c0 12-8 21-19 27C13 39 5 30 5 18V8c8 0 13-1 19-5Z'],
  s_regen: ['#6ff9db','M17 5h14v12h12v14H31v12H17V31H5V17h12Z'],
  s_spd: ['#ffb16b','M4 5l19 19L4 43M24 5l19 19-19 19'],
  s_crit: ['#ce9bff','M24 7a17 17 0 1 0 0 34 17 17 0 0 0 0-34Zm0-6v10m0 26v10M1 24h10m26 0h10m-13 0a2 2 0 1 0-4 0 2 2 0 0 0 4 0Z'],
  s_rate: ['#69f6fb','M33 2 9 25l14 3-7 18 23-25-13-3Z'],
  s_pickup: ['#fca5a5','M5 8h10v20a9 9 0 0 0 18 0V8h10v20a19 19 0 0 1-38 0ZM5 16h10m18 0h10'],
  s_xp: ['#93c5fd','M24 13v29M24 13C17 8 9 8 4 10v29c7-2 14-1 20 3 6-4 13-5 20-3V10c-5-2-13-2-20 3Z'],
  s_armor: ['#fdb698','M4 9h40v30H4ZM4 24h40M17 9v15m14 0v15'],
  s_luck: ['#a7f3a5','M24 23C2 23 5 3 15 7c5-7 13-2 9 16Zm0 0C24 0 44 5 41 15c7 5 1 13-17 8Zm0 0c23-1 20 18 9 16-5 7-14 3-9-16Zm0 0C1 25 6 43 15 39c6 6 13-2 9-16Zm0 0c0 7 0 14-5 22'],
};

function UpgradeIcon({ id }: { id: string }) {
  const [color, path] = upgradeIcons[id] ?? ['#6ff9db', 'M24 3v42M3 24h42'];
  return <svg className="shop-upgrade-icon" aria-hidden="true" viewBox="0 0 48 48" fill="none" stroke={color} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round"><path d={path} /></svg>;
}

function RerollIcon({ token }: { token?: boolean }) {
  return <svg aria-hidden="true" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {token && <polygon points={octagon} fill="currentColor" fillOpacity=".08" />}
    <path transform={token ? 'translate(9.6 9.6) scale(.6)' : undefined} d="M4 20a20 20 0 0 1 36-9l2 3m-9-2 9 2-1-9m3 23a20 20 0 0 1-36 9l-2-3m9 2-9-2 1 9" />
  </svg>;
}

/** Miniature preview of an arena's style, drawn with plain CSS/SVG. */
function ArenaPreview({ id, accent, bg }: { id: string; accent: string; bg: [string, string, string] }) {
  const dots = (n: number, seed: number) =>
    Array.from({ length: n }).map((_, i) => {
      const x = ((i * 37 + seed * 13) % 100);
      const y = ((i * 61 + seed * 29) % 100);
      return <circle key={i} cx={x} cy={y} r={0.9 + ((i + seed) % 3) * 0.5} fill={accent} opacity={0.5} />;
    });

  let motif: React.ReactNode = null;
  switch (id) {
    case 'nebula':
      motif = <>{dots(32, 1)}<g fill="none" stroke={accent} strokeWidth=".45" opacity=".8">
        {[8, 12, 18].map(r => <circle key={r} cx="11" cy="61" r={r} />)}
        {[4, 8, 13].map(r => <circle key={r} cx="87" cy="35" r={r} />)}
      </g></>;
      break;
    case 'void':
      motif = <>{dots(22, 3)}<path d="m7 53 13-9 5 13Zm28 1 4-6 7 3ZM59 36l17 1-15 13Zm26 15 4-5 7 8Z" fill={accent} fillOpacity=".18" stroke={accent} strokeWidth=".5" strokeOpacity=".7" /></>;
      break;
    case 'sunset':
      motif = <g fill={accent}>{[12, 26, 31, 48, 61, 70, 87, 94].map((x, i) => <rect key={x}
        x={x} y={41 + i * 7 % 17} width={i % 3 === 1 ? 4 : 2} height={i % 3 === 1 ? 4 : 2}
        rx=".5" transform={`rotate(35 ${x} ${41 + i * 7 % 17})`} opacity={i % 3 === 1 ? '.9' : '.55'} />)}
      </g>;
      break;
    case 'toxic':
      motif = <g fill={accent} fillOpacity=".08" stroke={accent} strokeWidth=".45">{[0, 1, 2].map(r => [0, 1, 2, 3, 4, 5, 6, 7].map(c =>
        <polygon key={`${r}-${c}`} points={hexPts(c * 15 + (r % 2 ? 7.5 : 0), 39 + r * 13, 8.7)}
          opacity={(r + c) % 4 === 1 ? '.72' : '.3'} />
      ))}</g>;
      break;
    case 'ice':
      motif = <>{dots(20, 5)}<path d="m4 56 7-14 3 12Zm15 3 12-15 9 15Zm24-3 8-11 5 10 5 3Zm26 2 7-9 6 9Zm9-3 14-17 8 18Z" fill={accent} fillOpacity=".17" stroke={accent} strokeWidth=".5" strokeOpacity=".65" /></>;
      break;
    case WINTER_ARENA.id:
      motif = <>{dots(18, 8)}
        <g fill="none" stroke="#a9a2ff" strokeWidth=".8" opacity=".8">
          <path d="M-5 52Q26 34 49 44T105 40M-5 55Q26 40 49 49T105 44" />
          <ellipse cx="57" cy="67" rx="45" ry="15" /><ellipse cx="57" cy="67" rx="33" ry="11" />
        </g>
      </>;
      break;
    case 'crimson':
      motif = <>{dots(10, 4)}<g stroke={accent} strokeWidth=".36" opacity=".65">
        {[42, 44, 47, 51, 57, 64].map(y => <path key={y} d={`M0 ${y}h100`} />)}
        {Array.from({ length: 13 }, (_, i) => <path key={i} d={`M${i * 8} 42l${(i - 6) * 7} 23`} />)}
      </g></>;
      break;
    case 'gold':
      motif = <>{dots(12, 7)}<g fill="none" stroke={accent} strokeWidth=".45">
        {[9, 17, 26, 36, 46].map((r, i) => <circle key={r} cx="51" cy="65" r={r} opacity={.8 - i * .12} />)}
      </g></>;
      break;
  }

  return (
    <svg viewBox="0 26 100 48" className="shop-arena-preview" aria-hidden="true" preserveAspectRatio="xMidYMid meet"
      style={{ background: `linear-gradient(135deg, ${bg[0]}, ${bg[2]})` }}>
      {motif}
    </svg>
  );
}

function hexPts(cx: number, cy: number, r: number) {
  const p: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    p.push(`${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`);
  }
  return p.join(' ');
}

type AppearanceKind = 'skin' | 'arena' | 'trail';

export function ShopModal({ lang, meta, onChange, onClose, onLang, signedIn, onReset, onPrestige, onAppearance, unreadTabs, onTabViewed, coreCollection, coreBusy, coreRetry, freeCoreCases, initialTab, coreError, coreReward, coreReveal, onDismissCoreReveal, onOpenCoreCase, onEquipCore }: {
  onPrestige: (id: string, action: PrestigeAction) => Promise<boolean>;
  unreadTabs?: readonly ArmoryNewsTab[]; onTabViewed?: (tab: string) => void;
  coreReveal?: boolean; onDismissCoreReveal?: () => void;
  initialTab?: 'shop' | 'cores'; freeCoreCases?: number;
  coreCollection?: CoreCollection; coreBusy?: boolean; coreRetry?: boolean; coreError?: string; coreReward?: CoreCaseReward;
  onOpenCoreCase?: () => void; onEquipCore?: (id: string) => void;
  onAppearance: (kind: AppearanceKind, id: string) => Promise<boolean>;
  signedIn: boolean; onReset: () => Promise<ResetReward | null>;
  lang: Lang; meta: Meta; onChange: (m: Meta) => void; onClose: () => void; onLang: (l: Lang) => void;
}) {
  const [tab, setTab] = useState<typeof tabs[number]>(initialTab === 'cores' && coreCollection ? 'cores' : 'shop');
  const [flash, setFlash] = useState('');
  const [footerActions, setFooterActions] = useState<HTMLDivElement | null>(null);
  const pending = useRef(false);
  const [savingAppearance, setSavingAppearance] = useState(false);
  const [appearanceError, setAppearanceError] = useState(false);
  async function saveItem(action: () => Promise<boolean>) {
    if (pending.current || coreBusy) return false;
    pending.current = true;
    setSavingAppearance(true);
    setAppearanceError(false);
    try { return await action(); }
    catch { return false; }
    finally { pending.current = false; setSavingAppearance(false); }
  }
  async function changeAppearance(kind: AppearanceKind, id: string, purchased = false) {
    if (pending.current || coreBusy) return;
    if (!await saveItem(() => onAppearance(kind, id))) setAppearanceError(true);
    else if (purchased) sfx.buy();
    else sfx.select();
  }
  const prestige = (id: string, action: PrestigeAction) => saveItem(() => onPrestige(id, action));

  const deny = (id: string) => { sfx.select(); setFlash(id); setTimeout(() => setFlash(''), 320); };

  const buyUpgrade = (id: string) => {
    if (pending.current || coreBusy) return;
    const def = SHOP.find((s) => s.id === id)!;
    const lv = meta.upgrades[id] || 0;
    if (lv >= def.max) return;
    const cost = shopCost(def, lv);
    if (meta.coins < cost) return deny(id);
    sfx.buy();
    onChange({ ...meta, coins: meta.coins - cost, shopSpent: shopSpent(meta) + cost, upgrades: { ...meta.upgrades, [id]: lv + 1 } });
  };

  const buyReroll = () => {
    if (pending.current || coreBusy) return;
    const stock = meta.rerollStock || 0;
    if (stock >= REROLL_MAX) return;
    const cost = rerollCost(stock);
    if (meta.coins < cost) return deny('reroll');
    sfx.buy();
    onChange({ ...meta, coins: meta.coins - cost, shopSpent: shopSpent(meta) + cost, rerollStock: stock + 1 });
  };

  const selectColor = (id: string, cost: number, owned: boolean) => {
    if (!owned && meta.coins < cost) return deny(id);
    return changeAppearance('skin', id, !owned);
  };

  const selectTheme = (id: string, cost: number, owned: boolean) => {
    if (!owned && meta.coins < cost) return deny(id);
    return changeAppearance('arena', id, !owned);
  };

  const stock = meta.rerollStock || 0;
  const nextCost = rerollCost(stock);
  const full = stock >= REROLL_MAX;

  const x = copy[lang];
  const winter = winterCopy[lang];
  const hasWinterColor = meta.winterColor2026 === true;
  const hasWinterArena = meta.winterArena2026 === true;
  const skinOverride = !!meta.resetEquipped?.skin;
  const winterColorActive = !skinOverride && hasWinterColor && meta.winterColorEquipped === true;
  const arenaOverride = !!meta.resetEquipped?.arena;
  const winterArenaActive = !arenaOverride && hasWinterArena && meta.winterArenaEquipped === true;
  const modal = useRef<HTMLDialogElement>(null);
  const closeReveal = () => {
    onDismissCoreReveal?.();
    // If the last paid case consumed the balance, its trigger is now disabled.
    requestAnimationFrame(() => {
      const shop = modal.current;
      if (!shop?.open) return;
      const opener = shop.querySelector<HTMLButtonElement>('[data-open-core-case]:not(:disabled)');
      (opener ?? shop.querySelector<HTMLButtonElement>('.shop-tabs [aria-pressed="true"]'))?.focus({ preventScroll: true });
    });
  };
  useEffect(() => {
    const dialog = modal.current;
    dialog?.showModal();
    return () => { dialog?.close(); };
  }, []);
  useEffect(() => {
    if (!onTabViewed || coreReveal) return;
    const seen = () => {
      if (!document.hidden && modal.current?.open) onTabViewed(tab);
    };
    seen();
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  }, [tab, onTabViewed, coreReveal]);
  const close = () => { sfx.select(); onClose(); };
  const formatted = (n: number) => n.toLocaleString(lang);
  const price = (n: number) => <><Coin />{formatted(n)}</>;

  return (
    <dialog ref={modal} className="shop-modal" aria-labelledby="shop-heading"
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        close();
      }}>
      <div className="shop-shell">
        <header className="shop-head">
          <svg aria-hidden="true" viewBox="0 0 44 44" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 6h5l6 24h21l4-17H10" /><circle cx="16" cy="37" r="2.5" /><circle cx="32" cy="37" r="2.5" />
          </svg>
          <h2 id="shop-heading">{x.title}</h2>
          <div className="shop-balance" aria-live="polite" aria-label={x.balance + ': ' + formatted(meta.coins)}>{price(meta.coins)}</div>
          <button type="button" className="shop-close" onClick={close} aria-label={x.close}>×</button>
        </header>

        <nav className="shop-tabs" data-core-tab={!!coreCollection} aria-label={x.title}>
          {tabs.map((id, i) => (id !== 'cores' || coreCollection) && <button key={id} type="button" aria-pressed={tab === id}
            onClick={() => { sfx.select(); setTab(id); }}>{x.tabs[i]}
            {unreadTabs?.some(unread => unread === id) && <><span className="arsenal-new-dot" aria-hidden="true" /><span className="sr-only">
              {lang === 'ru' ? 'Есть новое' : 'New items available'}
            </span></>}
          </button>)}
        </nav>

        <div key={tab} className="shop-content" aria-busy={savingAppearance || !!coreBusy}>
          {appearanceError && <p className="shop-hint shop-action-error" role="alert">{x.appearanceError}</p>}
          {tab === 'cores' && coreCollection && <CoreCollectionPanel lang={lang} collection={coreCollection} coins={meta.coins}
            signedIn={signedIn} freeCases={freeCoreCases}
            busy={savingAppearance || !!coreBusy} retry={coreRetry} error={coreError} reward={coreReveal ? undefined : coreReward} price={price}
            onOpen={onOpenCoreCase} onEquip={onEquipCore} />}
          {tab === 'style' && <>
            <p className="shop-hint">{x.trails}</p>
            <div className="shop-colors">
              <StylePanel lang={lang} meta={meta} disabled={savingAppearance || !!coreBusy} onSelect={id => void changeAppearance('trail', id)} />
              <PrestigeCards kind="trail" lang={lang} meta={meta} onAction={prestige} disabled={savingAppearance || !!coreBusy} price={price} />
            </div>
          </>}
          {tab === 'reset' && <ResetPanel lang={lang} meta={meta} signedIn={signedIn} onReset={onReset} actionTarget={footerActions} blocked={savingAppearance || !!coreBusy} />}
          {tab === 'shop' && <>
            <p className="shop-hint">{x.upgrades}</p>
            <div className="shop-upgrades">
              {SHOP.map((s) => {
                const lv = meta.upgrades[s.id] || 0;
                const maxed = lv >= s.max;
                const cost = shopCost(s, lv);
                return <article key={s.id} className="shop-card shop-upgrade" data-denied={flash === s.id}>
                  <div className="shop-upgrade-info">
                    <UpgradeIcon id={s.id} />
                    <div><h3>{shopName(lang, s.id, s.name)}</h3><p>{shopDesc(lang, s.id, s.desc)}</p></div>
                  </div>
                  <div className="shop-upgrade-actions">
                    <span className="tnum">{lv} / {s.max}</span>
                    <button type="button" disabled={maxed || savingAppearance || !!coreBusy} className="shop-price" data-unaffordable={meta.coins < cost && !maxed}
                      aria-label={maxed ? t(lang, 'maxed') : shopName(lang, s.id, s.name) + ': ' + formatted(cost)}
                      onClick={() => buyUpgrade(s.id)}>{maxed ? t(lang, 'maxed') : price(cost)}</button>
                  </div>
                </article>;
              })}
              <PrestigeCards kind="upgrade" lang={lang} meta={meta} onAction={prestige} disabled={savingAppearance || !!coreBusy} price={price} />
            </div>
          </>}

          {tab === 'reroll' && <section className="shop-card shop-reroll" data-denied={flash === 'reroll'}>
            <div className="shop-reroll-icon"><RerollIcon /></div>
            <h3>{x.reroll}</h3>
            <p>{x.info}</p>
            <div className="shop-tokens" aria-hidden="true">
              {Array.from({ length: REROLL_MAX }, (_, k) => <span key={k} data-owned={k < stock}>
                {k < stock ? <RerollIcon token /> :
                  <svg viewBox="0 0 48 48" fill="currentColor" fillOpacity=".08" stroke="currentColor" strokeWidth="1.5"><polygon points={octagon} /></svg>}
              </span>)}
            </div>
            <p className="tnum">{x.stock} {stock} / {REROLL_MAX}</p>
            <button type="button" onClick={buyReroll} disabled={full || savingAppearance || !!coreBusy} className="shop-price" data-unaffordable={meta.coins < nextCost && !full}>
              {full ? t(lang, 'rerollFull') : <>{price(nextCost)} <span>· {x.buy}</span></>}
            </button>
            <p>{x.note}</p>
          </section>}

          {tab === 'color' && <>
            <p className="shop-hint">{x.color}</p>
            <div className="shop-colors">
              {COLORS.map((c) => {
                const unlocked = meta.unlockedColors.includes(c.id);
                const selected = !skinOverride && !winterColorActive && meta.colorId === c.id;
                return <button type="button" key={c.id} disabled={savingAppearance || !!coreBusy} onClick={() => void selectColor(c.id, c.cost, unlocked)} aria-pressed={selected}
                  className="shop-card shop-color" data-denied={flash === c.id}>
                  <SkinPreview id={c.id} tint={c.hex} />
                  <strong>{colorName(lang, c.id, c.name)}</strong>
                  <span className="shop-price" data-state={selected ? 'active' : undefined}>
                    {selected ? '✓ ' + x.active : unlocked ? x.select : price(c.cost)}
                  </span>
                </button>;
              })}
              <button type="button" disabled={!hasWinterColor || savingAppearance || !!coreBusy} aria-pressed={winterColorActive} className="shop-card shop-color"
                onClick={() => void changeAppearance('skin', WINTER_COLOR.id)}>
                <svg className="shop-swatch" aria-hidden="true" viewBox="0 0 48 48" style={{ color: WINTER_COLOR.hex }}>
                  <polygon points={octagon} fill="currentColor" fillOpacity=".08" stroke="currentColor" strokeWidth="1.2" />
                  <path d="M24 10v28M12 17l24 14M12 31l24-14M20 12l4 4 4-4m-8 24 4-4 4 4"
                    stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" fill="none" />
                </svg>
                <strong>{winter.color}</strong>
                <span className="shop-price" data-state={winterColorActive ? 'active' : undefined}>
                  {winterColorActive ? '✓ ' + x.active : hasWinterColor ? x.select : winter.locked}
                </span>
              </button>
              <PrestigeCards kind="skin" lang={lang} meta={meta} onAction={prestige} disabled={savingAppearance || !!coreBusy} price={price} />
            </div>
          </>}

          {tab === 'location' && <>
            <p className="shop-hint">{x.arena}</p>
            <div className="shop-arenas">
              {THEMES.map((th) => {
                const unlocked = meta.unlockedThemes.includes(th.id);
                const selected = !arenaOverride && !winterArenaActive && meta.themeId === th.id;
                return <button type="button" key={th.id} disabled={savingAppearance || !!coreBusy} onClick={() => void selectTheme(th.id, th.cost, unlocked)} aria-pressed={selected}
                  className="shop-card shop-arena" data-denied={flash === th.id}>
                  <ArenaPreview id={th.id} accent={th.accent} bg={th.bg} />
                  <strong>{themeName(lang, th.id, th.name)}</strong>
                  <span className="shop-price" data-state={selected ? 'active' : unlocked ? 'select' : undefined}>
                    {selected ? '✓ ' + x.active : unlocked ? x.select : price(th.cost)}
                  </span>
                </button>;
              })}
              <button type="button" disabled={!hasWinterArena || savingAppearance || !!coreBusy} aria-pressed={winterArenaActive} className="shop-card shop-arena"
                onClick={() => void changeAppearance('arena', WINTER_ARENA.id)}>
                <ArenaPreview id={WINTER_ARENA.id} accent={WINTER_ARENA.accent} bg={WINTER_ARENA.bg} />
                <strong>{winter.arena}</strong>
                <span className="shop-price" data-state={winterArenaActive ? 'active' : hasWinterArena ? 'select' : undefined}>
                  {winterArenaActive ? '✓ ' + x.active : hasWinterArena ? x.select : winter.locked}
                </span>
              </button>
              <PrestigeCards kind="arena" lang={lang} meta={meta} onAction={prestige} disabled={savingAppearance || !!coreBusy} price={price} />
            </div>
          </>}
        </div>

        <footer className="shop-footer">
          <div className="shop-footer-actions"><div ref={setFooterActions} /><LangToggle lang={lang} onChange={onLang} /></div>
          <button className="shop-done" type="button" onClick={close}>{x.done}</button>
        </footer>
      </div>
      {coreReveal && coreReward && <CoreCaseReveal lang={lang} reward={coreReward} onClose={closeReveal} />}
    </dialog>
  );
}

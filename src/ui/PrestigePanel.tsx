import { useId, useRef, useState } from 'react';
import { PRESTIGE, type PrestigeAction, type PrestigeKind } from '../game/prestige';
import { skinArt } from '../game/cosmeticArt';
import type { Meta } from '../game/meta';
import type { Lang } from '../i18n';
import { sfx } from '../game/sfx';

const copy = {
  ru: { source: 'За сброс', override: 'Чтобы выбрать обычное или сезонное оформление, сначала сними активный предмет за сброс.', buy: 'Купить', equip: 'Выбрать', remove: 'Снять', owned: 'Куплено', active: 'Активно', funds: 'Не хватает монет', fail: 'Не удалось сохранить. Проверьте синхронизацию.', stats: {rate:'+4% к скорострельности', hp:'+12 к здоровью', dmg:'+4% к урону'} },
  en: { source: 'Reset reward', override: 'Unequip the active reset item before selecting a regular or seasonal look.', buy: 'Buy', equip: 'Select', remove: 'Unequip', owned: 'Purchased', active: 'Active', funds: 'Not enough coins', fail: 'Could not save. Check account sync.', stats: {rate:'+4% fire rate', hp:'+12 max health', dmg:'+4% damage'} },
} as const;

const octagon = '16,4 32,4 44,16 44,32 32,44 16,44 4,32 4,16';

export function SkinPreview({ id, tint }: { id: string; tint: string }) {
  const gradient = useId();
  const art = skinArt(id);
  const c = art?.ink ?? tint;
  return <svg className="shop-swatch" aria-hidden="true" viewBox="0 0 48 48" style={{ color: c }}>
    {!art ? <>
      <polygon points={octagon} fill="currentColor" fillOpacity=".12" />
      <polygon points={octagon} transform="translate(6 6) scale(.75)" fill="currentColor" fillOpacity=".06" stroke="currentColor" strokeWidth="1.3" />
    </> : <>
      <defs>
        <linearGradient id={gradient} x2="1" y2="1">
          <stop stopColor={art.aura} />
          <stop offset={art.motif === 'chrome' ? '.48' : '.75'} stopColor={art.ink} stopOpacity=".4" />
          <stop offset="1" stopColor={art.light} stopOpacity=".78" />
        </linearGradient>
      </defs>
      <polygon points={octagon} transform="translate(9 9) scale(.625)" fill={'url(#' + gradient + ')'} stroke={art.ink} strokeWidth="2" />
      {art.motif === 'pearl' && <>
        <circle cx="24" cy="24" r="20" stroke={art.light} fill="none" strokeOpacity=".64" />
        {[['24', '4'], ['44', '24'], ['24', '44'], ['4', '24']].map(([cx, cy]) => <circle key={cx + cy} cx={cx} cy={cy} r="2" fill={art.light} />)}
        <path d="M17 25q0-9 9-9" fill="none" stroke={art.light} strokeWidth="3" strokeLinecap="round" />
      </>}
      {art.motif === 'jade' && <>
        <path d="M5 19 18 5m13 38 12-14M10 28l5 8 10-13 12 4" fill="none" stroke={art.light} strokeWidth="1.6" />
        <path d="M8 3l4 4-4 4-4-4Zm31 1 4 4-4 4-4-4Zm1 32 4 4-4 4-4-4Z" fill={art.ink} />
      </>}
      {art.motif === 'quartz' && <>
        <path d="M3 32V16l9-10m23 0 9 10v16M11 40l13 6 13-6" fill="none" stroke={art.light} strokeWidth="1.6" />
        <path d="M7 6l1 3 3 1-3 1-1 3-1-3-3-1 3-1Zm33 1 1 3 3 1-3 1-1 3-1-3-3-1 3-1Zm-33 29 1 3 3 1-3 1-1 3-1-3-3-1 3-1Zm33 0 1 3 3 1-3 1-1 3-1-3-3-1 3-1Z" fill={art.ink} />
      </>}
      {art.motif === 'chrome' && <>
        <polygon points={octagon} transform="translate(15 15) scale(.375)" fill={art.aura} stroke={art.light} strokeWidth="3" />
        <path d="M39 13A19 19 0 0 1 13 40" fill="none" stroke={art.light} strokeWidth="2.5" strokeLinecap="round" />
        <path d="M5 8h6v6H5zm33 25h5v5h-5z" fill={art.light} stroke={art.ink} />
      </>}
    </>}
  </svg>;
}

function RewardArenaPreview({ id, tint }: { id: string; tint: string }) {
  const base = id === 'pr-tide' ? '#082733' : id === 'pr-eclipse' ? '#281824' : '#221638';
  return <svg aria-hidden="true" viewBox="0 0 100 48" preserveAspectRatio="xMidYMid meet" className="shop-arena-preview"
    style={{ background: 'linear-gradient(135deg,' + base + ',#090e18)', color: tint }} fill="none" stroke="currentColor">
    {id === 'pr-tide' && <>
      <path d="M-5 17Q7 7 22 17T50 17 78 17 108 17M-3 27Q10 19 25 27T54 27 82 27 106 26M-8 39Q8 31 22 39T52 39 80 39 106 39" strokeOpacity=".75" />
      <path d="m8 43 7-11 5 11m53-2 7-13 8 13 7-8 6 11" fill="currentColor" fillOpacity=".16" />
    </>}
    {id === 'pr-eclipse' && <>
      <g transform="rotate(-16 50 24)"><ellipse cx="50" cy="24" rx="39" ry="7" strokeOpacity=".9" /><ellipse cx="50" cy="24" rx="46" ry="10" strokeOpacity=".35" /></g>
      <circle cx="50" cy="24" r="12" fill="#141019" />
      <path d="M50 12a12 12 0 0 1 0 24 11 11 0 0 0 0-24Z" fill="currentColor" />
    </>}
    {id === 'pr-archive' && <>
      <path d="M2 32 22 12l18 13 18-13 18 13 23-16M3 42l19-20 18 13 18-13 18 13 23-16M22 6v32m18-22v27m18-38v33m18-22v26" strokeDasharray="4 2" strokeOpacity=".65" />
      <path d="m28 22 5 5-5 5-5-5Zm40-4 7 7-7 7-7-7Z" fill="currentColor" fillOpacity=".35" />
    </>}
  </svg>;
}

export function TrailPreview({ id, tint }: { id: string; tint: string }) {
  const gradient = useId();
  const ion = id === 'pr-ion', comet = id === 'pr-ember', echo = id === 'pr-echo';
  return <svg aria-hidden="true" viewBox="0 0 48 48" className="shop-swatch" fill="none" strokeLinecap="round" style={{ color: tint }}>
    <defs><linearGradient id={gradient}>
      <stop stopColor={tint} stopOpacity=".15" /><stop offset="1" stopColor={comet ? '#fff0a8' : echo ? '#ffd4ff' : '#bbfaff'} />
    </linearGradient></defs>
    <path d={ion ? 'M4 35l8-5 4-9 7 3 5-5' : comet ? 'M3 31q9-14 26-9' : echo ? 'M7 12q-10 12 0 24m7-22q-9 10 0 20m8-18q-8 8 0 16' : 'M3 35c12 5 12-26 27-12m-27 4c10 5 13-21 27-7'} stroke={'url(#' + gradient + ')'} strokeWidth={comet ? 3 : 1.8} />
    {ion && <path d="M4 19l4-3m4 20 4-2m4-21 3-2" stroke={tint} />}
    {comet && <path d="M8 33h.1m3-18h.1m4 6h.1m2 12h.1m6-4h.1" stroke={tint} strokeWidth="2.5" />}
    <polygon points="34,16 41,16 46,21 46,28 41,33 34,33 29,28 29,21"
      fill={tint} fillOpacity=".16" stroke={tint} strokeWidth="1.3" />
  </svg>;
}

function RewardUpgradeIcon({ id, tint }: { id: string; tint: string }) {
  return <svg className="shop-upgrade-icon" aria-hidden="true" viewBox="0 0 48 48" fill="none" stroke={tint} style={{ color: tint }} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
    {id === 'pr-coil' ? <path d="M8 37h32M8 11h32M12 12v4l24 7-24 4 24 6v4M18 7h12m-12 34h12" /> :
      id === 'pr-shell' ? <path d="m24 3 17 8v17l-17 17L7 28V11Zm0 8 10 5v10L24 36 14 26V16Z" /> :
      <path d="m24 3 11 11 10 10-10 10-11 11-11-11L3 24l10-10Zm0 10 11 11-11 11-11-11Zm0 7 4 4-4 4-4-4Z" />}
  </svg>;
}

export function PrestigeOverride({ lang, enabled }: { lang: Lang; enabled: boolean }) {
  return enabled ? <p className="shop-hint">{copy[lang].override}</p> : null;
}

export function PrestigeCards({ lang, meta, kind, onAction, price }: {
  lang: Lang; meta: Meta; kind: PrestigeKind;
  onAction: (id: string, action: PrestigeAction) => Promise<boolean>;
  price: (n: number) => React.ReactNode;
}) {
  const x = copy[lang];
  const items = PRESTIGE.filter(item => item.kind === kind && meta.resetUnlocks?.includes(item.id));
  const activeId = kind === 'upgrade' ? undefined : meta.resetEquipped?.[kind];
  const inFlight = useRef(false);
  const [busy, setBusy] = useState('');
  const [failed, setFailed] = useState('');
  async function act(id: string, action: PrestigeAction) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(id); setFailed('');
    try {
      if (!await onAction(id, action)) setFailed(id);
      else if (action === 'buy') sfx.buy();
      else sfx.select();
    } catch { setFailed(id); }
    finally { inFlight.current = false; setBusy(''); }
  }

  return <>{items.map(item => {
    const owned = !!meta.resetOwned?.includes(item.id);
    const active = activeId === item.id;
    const variant = kind === 'arena' ? 'shop-arena' : kind === 'upgrade' ? 'shop-upgrade' : 'shop-color';
    const action = !owned ? 'buy' : active ? 'unequip' : 'equip';
    const actionLabel = action === 'buy' ? x.buy + ' ' + item[lang] + ' · ' + item.cost.toLocaleString(lang)
      : (action === 'equip' ? x.equip : x.remove) + ' ' + item[lang];
    const controls = owned && kind === 'upgrade' ? <span className="shop-price" data-state="active">{x.owned}</span> :
      <button type="button" className="shop-price" data-state={active ? 'active' : owned ? 'select' : undefined}
        disabled={!!busy || (!owned && meta.coins < item.cost)} aria-pressed={owned ? active : undefined}
        title={!owned && meta.coins < item.cost ? x.funds : active ? x.active : undefined} aria-label={actionLabel} onClick={() => void act(item.id, action)}>
        {active ? '✓ ' + x.remove : owned ? x.equip : price(item.cost)}
      </button>;

    return <article className={'shop-card ' + variant} data-prestige-item={item.id} data-locked={false}
      data-active={active} aria-busy={busy === item.id} key={item.id}>
      {kind === 'upgrade' ? <>
        <div className="shop-upgrade-info">
          <RewardUpgradeIcon tint={item.tint} id={item.id} />
          <div><h3>{item[lang]}</h3><p>{x.stats[item.stat as keyof typeof x.stats]}</p></div>
        </div>
        <div className="shop-upgrade-actions"><span className="shop-source">{x.source}</span>{controls}</div>
      </> : <>
        {kind === 'arena' ? <RewardArenaPreview id={item.id} tint={item.tint} />
          : kind === 'trail' ? <TrailPreview id={item.id} tint={item.tint} /> : <SkinPreview id={item.id} tint={item.tint} />}
        <div className="shop-item-name"><strong>{item[lang]}</strong><span className="shop-source">{x.source}</span></div>
        {controls}
      </>}
      {failed === item.id && <p role="alert" className="shop-action-error">{x.fail}</p>}
    </article>;
  })}</>;
}

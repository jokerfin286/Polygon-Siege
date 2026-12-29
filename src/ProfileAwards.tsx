import { useId, useRef, useState, type CSSProperties } from 'react';
import { copy } from './account/copy';
import { RESET_REWARDS, type Meta, type ResetReward } from './game/meta';
import type { Lang } from './i18n';
import './profile-awards.css';

type Kind = 'winter' | 'trail' | 'owner-admin' | 'owner-creator' | 'owner-beta' | 'bot' | ResetReward;
const MEDAL_KINDS = ['owner-admin', 'owner-creator', 'owner-beta', 'bot', 'winter', 'trail', 'common', 'rare', 'epic', 'legendary'] as const satisfies readonly Kind[];
export type PublicProfileMedal = { kind: (typeof MEDAL_KINDS)[number]; count?: number };
type Props = { lang: Lang } & (
  | { publicMedals: readonly PublicProfileMedal[]; meta?: never; cosmetics?: never; betaMedal?: never; botMedal?: never }
  | { publicMedals?: never; meta: Meta; cosmetics?: boolean; betaMedal?: boolean; botMedal?: boolean }
);
type Award = { kind: Kind; name: string; detail: string };
const labels = {
  ru: { common: 'Искра', rare: 'Орбита', epic: 'Пульсар', legendary: 'Сверхновая' },
  en: { common: 'Spark', rare: 'Orbit', epic: 'Pulsar', legendary: 'Supernova' },
};

function Insignia({ kind }: { kind: Kind }) {
  return <svg viewBox="0 0 56 56" fill="none" stroke="currentColor" strokeWidth="1.7"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {kind === 'winter' && <>
      <path d="M28 2 50 15v26L28 54 6 41V15Z" />
      {[0, 60, 120, 180, 240, 300].map(angle =>
        <path key={angle} d="M28 28V12m-4 4 4 4 4-4" transform={'rotate(' + angle + ' 28 28)'} />)}
    </>}
    {kind === 'trail' && <>
      <path d="M4 29c12-17 26 15 44-10M6 38c14-19 26 12 45-10" />
      <path stroke="#bca6ff" d="M8 45c14-17 27 9 40-7M26 6l2 7 7 2-7 2-2 7-2-7-7-2 7-2Z"/>
    </>}
    {kind === 'owner-admin' && <>
      <path d="M28 3c6 4 14 7 21 8v13c0 12-6 21-21 29C13 45 7 36 7 24V11c7-1 15-4 21-8Z" fill="currentColor" fillOpacity=".08"/>
      <path d="M28 10c5 3 10 5 15 6v8c0 9-5 16-15 22-10-6-15-13-15-22v-8c5-1 10-3 15-6Z"/>
      <path d="m20 27 5 5 11-11" strokeWidth="2.6"/>
    </>}
    {kind === 'owner-creator' && <>
      <path d="m28 3 20 9 5 20-12 16H15L3 32l5-20 20-9Z" fill="currentColor" fillOpacity=".08"/>
      <path d="m14 21 8 5 6-9 6 9 8-5-4 14H18Zm6 19h16" strokeWidth="2"/>
      <path d="M28 10v4m-2-2h4M10 28l-3 4 5 2m34-6 3 4-5 2" />
    </>}
    {kind === 'owner-beta' && <>
      <path d="M18 5h20l13 13v20L38 51H18L5 38V18L18 5Z" fill="currentColor" fillOpacity=".08"/>
      <path d="M22 14h12m-9 0v9L15 38a3 3 0 0 0 2.5 4.5h21a3 3 0 0 0 2.5-4.5L31 23v-9M20 33h16" strokeWidth="2"/>
      <path d="M41 14v8m-4-4h8"/>
      <circle cx="27" cy="37" r="1" fill="currentColor" stroke="none"/>
      <circle cx="32" cy="39" r="1" fill="currentColor" stroke="none"/>
    </>}
    {kind === 'bot' && <>
      <path d="M28 3 49 15v26L28 53 7 41V15Z" fill="currentColor" fillOpacity=".09"/>
      <path d="M28 12v7m-3-7h6M16 20h24v20H16zM12 25v10m32-10v10M23 35h10" strokeWidth="2.2"/>
      <rect x="20" y="25" width="5" height="5" rx="1" fill="currentColor" stroke="none"/><rect x="31" y="25" width="5" height="5" rx="1" fill="currentColor" stroke="none"/>
      <path d="M19 46h18"/>
    </>}
    {kind === 'common' && <path d="M28 4 52 28 28 52 4 28Zm4 11L19 30h8l-3 11 13-16h-8Z"/>}
    {kind === 'rare' && <>
      <circle cx="28" cy="28" r="22"/><circle cx="28" cy="28" r="14"/><circle cx="28" cy="28" r="6"/>
    </>}
    {kind === 'epic' && <path d="M28 5 51 22 42 49H14L5 22Zm0 12 3.5 8 8.5 1-6.5 6 2 8-7.5-4-7.5 4 2-8-6.5-6 8.5-1Z"/>}
    {kind === 'legendary' && <>
      <path d="m28 10 4 13 13 5-13 5-4 13-4-13-13-5 13-5Z"/>
      {[0, 90, 180, 270].map(angle =>
        <path key={angle} d="M16 8 8 16m12 0-8-4 4 8" transform={'rotate(' + angle + ' 28 28)'} />)}
    </>}
  </svg>;
}

export function ProfileAwards(props: Props) {
  const { lang } = props;
  const ru = lang === 'ru';
  const c = copy(lang);
  const id = useId();
  const row = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<{ kind: Kind; x: number; y: number; arrow: number } | null>(null);
  const awards: Award[] = [];
  const owners: Award[] = [
    { kind: 'owner-admin', name: ru ? 'Админ' : 'Admin',
      detail: ru ? 'Данная медаль выдается администраторам игры' : 'This medal is awarded to game administrators' },
    { kind: 'owner-creator', name: ru ? 'Создатель' : 'Creator',
      detail: ru ? 'Особая медаль создателя Polygon Siege.' : 'Special medal for the creator of Polygon Siege.' },
    { kind: 'owner-beta', name: 'Beta Tester',
      detail: ru ? 'Особая медаль за тестирование бета-версий Polygon Siege.' : 'Special medal for testing Polygon Siege beta builds.' },
  ];
  const bot: Award = { kind: 'bot', name: ru ? 'БОТ' : 'BOT', detail: ru ? 'На этом аккаунте играет бот.' : 'This account is operated by a bot.' };
  const winter: Award = { kind: 'winter', name: c.winterMedal, detail: c.winterAchievement };
  const trail: Award = {
    kind: 'trail', name: ru ? 'Северное сияние' : 'Northern Lights',
    detail: ru ? 'След за победу в «Новогодней осаде». Арсенал → Стиль.' : 'Trail earned in New Year Siege. Armory → Style.',
  };
  if (props.publicMedals !== undefined) {
    // Public view only accepts server-projected IDs, never local progress or entitlements.
    const kinds = new Set(props.publicMedals.map(medal => medal?.kind));
    const catalog: Award[] = [...owners, bot, winter, trail, ...RESET_REWARDS.map(kind => ({
      kind, name: labels[lang][kind], detail: ru ? 'Знак за сброс покупок.' : 'Shop reset badge.',
    }))];
    for (const kind of MEDAL_KINDS) {
      if (!kinds.has(kind)) continue;
      const award = catalog.find(entry => entry.kind === kind);
      if (award) awards.push(award);
    }
  } else {
    const { meta, cosmetics, betaMedal, botMedal } = props;
    if (cosmetics === true) awards.push(...owners);
    else if (betaMedal === true) awards.push(owners[2]);
    if (botMedal) awards.push(bot);
    if (meta.winter2026) awards.push(winter);
    if (meta.winterTrail2026) awards.push(trail);
    for (const kind of RESET_REWARDS) {
      const count = meta.resetRewards?.[kind] ?? 0;
      if (count > 0) awards.push({ kind, name: labels[lang][kind],
        detail: ru ? 'Знак за сброс покупок. Получено: ' + count : 'Shop reset badge. Owned: ' + count });
    }
  }
  const active = awards.find(a => a.kind === shown?.kind);
  function show(kind: Kind, el: HTMLButtonElement) {
    if (!row.current) return;
    const rect = el.getBoundingClientRect();
    const bounds = row.current.getBoundingClientRect();
    const x = rect.left + rect.width / 2 - bounds.left;
    const half = Math.min(184, bounds.width / 2);
    const left = Math.max(0, Math.min(x - half, bounds.width - 2 * half));
    setShown({ kind, x, arrow: x - left, y: rect.top - bounds.top });
  }

  return <section className="profile-awards" aria-labelledby={id}>
    <h3 id={id}>{ru ? 'Награды' : 'Awards'}</h3>
    {awards.length === 0 ? <p>{ru ? 'Пока нет наград.' : 'No awards yet.'}</p> :
      <div className="profile-award-row" ref={row}
        onPointerLeave={e => { if (e.pointerType === 'mouse') setShown(null); }}
        onKeyDown={e => { if (e.key === 'Escape' && shown) { e.preventDefault(); e.stopPropagation(); setShown(null); } }}>
        {awards.map(a => <button key={a.kind} type="button" className={'profile-award profile-award-' + a.kind}
          aria-label={a.name} aria-describedby={id + '-' + a.kind}
          onPointerEnter={e => { if (e.pointerType === 'mouse') show(a.kind, e.currentTarget); }}
          onFocus={e => show(a.kind, e.currentTarget)}
          onBlur={() => setShown(null)}
          onClick={e => { e.currentTarget.focus({ preventScroll: true }); show(a.kind, e.currentTarget); }}>
          <Insignia kind={a.kind} />
          <span hidden id={id + '-' + a.kind}>{a.detail}</span>
        </button>)}
        {active && shown && <div role="tooltip" className="profile-award-tip"
          style={{ '--award-x': shown.x + 'px', '--arrow-x': shown.arrow + 'px', bottom: 'calc(100% - ' + shown.y + 'px)' } as CSSProperties}>
          <strong>{active.name}</strong>{active.detail}
        </div>}
      </div>}
  </section>;
}

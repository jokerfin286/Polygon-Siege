import { useId, useRef, useState, type CSSProperties } from 'react';
import { copy } from './account/copy';
import { RESET_REWARDS, type Meta, type ResetReward } from './game/meta';
import type { Lang } from './i18n';
import './profile-awards.css';

type Kind = 'winter' | 'trail' | ResetReward;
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

export function ProfileAwards({ lang, meta }: { lang: Lang; meta: Meta }) {
  const ru = lang === 'ru';
  const c = copy(lang);
  const id = useId();
  const row = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<{ kind: Kind; x: number; y: number; arrow: number } | null>(null);
  const awards: Award[] = [];
  if (meta.winter2026) awards.push({ kind: 'winter', name: c.winterMedal, detail: c.winterAchievement });
  if (meta.winterTrail2026) awards.push({
    kind: 'trail', name: ru ? 'Северное сияние' : 'Northern Lights',
    detail: ru ? 'След за победу в «Новогодней осаде». Арсенал → Стиль.' : 'Trail earned in New Year Siege. Armory → Style.',
  });
  for (const kind of RESET_REWARDS) {
    const count = meta.resetRewards?.[kind] ?? 0;
    if (count > 0) awards.push({ kind, name: labels[lang][kind],
      detail: ru ? 'Знак за сброс покупок. Получено: ' + count : 'Shop reset badge. Owned: ' + count });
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

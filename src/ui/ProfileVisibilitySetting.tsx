import { useId } from 'react';
import type { Lang } from '../i18n';

type Props = {
  lang: Lang;
  mode: 'registration' | 'settings';
  enabled: boolean;
  onChange: (enabled: boolean) => void;
  disabled?: boolean;
};

const copy = {
  ru: {
    title: 'Публичный профиль', on: 'Вкл.', off: 'Выкл.',
    description: 'Когда профиль публичный, титул, награды и лучшие забеги видны другим.',
  },
  en: {
    title: 'Public profile', on: 'On', off: 'Off',
    description: 'When your profile is public, other players can see your title, awards, and best runs.',
  },
} as const;

export function ProfileVisibilitySetting({ lang, mode, enabled, onChange, disabled }: Props) {
  const hintId = useId();
  const c = copy[lang];
  const registration = mode === 'registration';

  return <div className={registration ? 'rounded-xl border border-cyan-300/25 bg-cyan-300/5 px-3 py-1.5' : 'border-b border-white/10'}>
    <button type="button" role="switch" aria-checked={enabled} aria-describedby={registration ? hintId : undefined}
      disabled={disabled}
      onKeyDown={event => { if (event.key === ' ') event.stopPropagation(); }}
      onClick={() => onChange(!enabled)}
      className={'flex min-h-11 w-full items-center justify-between gap-2 rounded-lg text-left text-sm font-semibold text-slate-100 enabled:hover:text-cyan-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200 disabled:opacity-65 ' + (registration ? 'py-1.5' : 'py-4')}>
      <span>{c.title}</span>
      <span className="flex shrink-0 items-center gap-2" aria-hidden="true">
        <span className={'text-xs ' + (enabled ? 'text-cyan-200' : 'text-slate-300')}>{enabled ? c.on : c.off}</span>
        <span className={'flex h-6 w-11 items-center rounded-full border p-0.5 ' + (enabled ? 'border-cyan-300/60 bg-cyan-300/25' : 'border-slate-500 bg-slate-800')}>
          <span className={'h-4 w-4 rounded-full motion-safe:transition-transform ' + (enabled ? 'translate-x-5 bg-cyan-200' : 'bg-slate-400')} />
        </span>
      </span>
    </button>
    {registration && <p id={hintId} className="mb-1 text-xs leading-snug text-slate-300">{c.description}</p>}
  </div>;
}

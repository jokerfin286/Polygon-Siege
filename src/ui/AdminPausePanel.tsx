import { useId, useLayoutEffect, useRef } from 'react';
import type { Lang } from '../i18n';
import './admin-pause.css';

export type AdminPauseState = { immortal: boolean; oneHit: boolean; multiplier: number; publishTest: boolean; usedAdmin: boolean };
export const defaultAdminPauseState: AdminPauseState = { immortal: false, oneHit: false, multiplier: 1, publishTest: false, usedAdmin: false };

type Props = {
  lang: Lang;
  eligible: boolean;
  state: AdminPauseState;
  bosses: readonly { id: string; label: string }[];
  onChange: (patch: Partial<Omit<AdminPauseState, 'usedAdmin'>>) => void;
  onSpawnBoss: (id: string | null) => void;
  onRollUpgrade: () => void;
  busy?: boolean;
  onFinishTest: () => void;
  finishDisabled?: boolean;
  message?: string;
  onClose: () => void;
  returnFocus?: HTMLElement | null | (() => HTMLElement | null);
  selectedBoss: string | null;
  onSelectedBossChange: (id: string | null) => void;
  focusRoll?: boolean;
};

const copy = {
  ru: { header: 'Панель тестирования', close: 'Закрыть панель тестирования',
    notice: 'Настройки действуют в текущем забеге. Публикацию можно изменить до завершения.',
    active: 'Тестовый забег', immortal: 'Бессмертие', oneHit: 'Убивать с одного удара',
    multiplier: 'Множитель очков', boss: 'Босс', random: 'Случайный босс', spawn: 'Вызвать босса',
    roll: 'Случайное улучшение бесплатно', visibility: 'Публикация тестового забега',
    private: 'Админский · не публикуется', public: 'Обычный · публикуется', finish: 'Завершить тестовый забег',
    separate: 'По умолчанию результат не публикуется.' },
  en: { header: 'Testing controls', close: 'Close testing controls',
    notice: 'Settings apply to this run. You can change visibility until the run ends.',
    active: 'Test run', immortal: 'Invulnerability', oneHit: 'One-hit defeat',
    multiplier: 'Score multiplier', boss: 'Boss', random: 'Random boss', spawn: 'Spawn boss',
    roll: 'Roll a free upgrade', visibility: 'Test run visibility',
    private: 'Admin · private', public: 'Normal · published', finish: 'Finish test run',
    separate: 'This run is private by default.' },
} as const;

export function AdminPausePanel({ lang, eligible, state, bosses, onChange, onSpawnBoss, onRollUpgrade, onFinishTest, finishDisabled, message, busy, onClose, returnFocus,
  selectedBoss, onSelectedBossChange, focusRoll }: Props) {
  const x = copy[lang];
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const rollRef = useRef<HTMLButtonElement>(null);
  const focusOptions = useRef({ returnFocus, focusRoll });
  useLayoutEffect(() => { focusOptions.current = { returnFocus, focusRoll }; }, [returnFocus, focusRoll]);
  const boss = bosses.some(entry => entry.id === selectedBoss) ? selectedBoss ?? '' : '';
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!eligible || !dialog) return;
    const previouslyFocused = document.activeElement;
    if (!dialog.open) dialog.showModal();
    const roll = focusOptions.current.focusRoll ? rollRef.current : null;
    (roll && !roll.matches(':disabled') ? roll : closeRef.current)?.focus({ preventScroll: true });
    return () => {
      if (dialog.open) dialog.close();
      const candidate = focusOptions.current.returnFocus;
      const target = (typeof candidate === 'function' ? candidate() : candidate) ?? previouslyFocused;
      if (target instanceof HTMLElement && target.isConnected) target.focus({ preventScroll: true });
    };
  }, [eligible]);
  if (!eligible) return null;
  return <dialog ref={dialogRef} className="ps-admin-pause" aria-labelledby={id + '-title'}
    onCancel={event => { event.preventDefault(); event.stopPropagation(); onClose(); }}
    onKeyDown={event => {
      event.stopPropagation();
      if (event.key === 'Escape' && !(event.target instanceof HTMLSelectElement)) {
        event.preventDefault();
        onClose();
      }
    }}
    onKeyUp={event => event.stopPropagation()}
    onPointerDown={event => event.stopPropagation()}
    onPointerUp={event => event.stopPropagation()}
    onClick={event => event.stopPropagation()}>
    <header className="ps-admin-pause-head">
      <h2 id={id + '-title'}>{x.header}</h2>
      <button ref={closeRef} type="button" className="ps-admin-pause-close" aria-label={x.close} onClick={onClose}>×</button>
    </header>
    {state.usedAdmin && <span className="ps-admin-pause-tag" role="status">{x.active}</span>}
    <p>{x.notice}</p>
    <fieldset disabled={busy}>
      <legend className="sr-only">{x.header}</legend>
      <label className="ps-admin-pause-toggle">
        <input type="checkbox" checked={state.immortal} onChange={event => onChange({ immortal: event.currentTarget.checked })} />
        {x.immortal}
      </label>
      <label className="ps-admin-pause-toggle">
        <input type="checkbox" checked={state.oneHit} onChange={event => onChange({ oneHit: event.currentTarget.checked })} />
        {x.oneHit}
      </label>
      <label className="ps-admin-pause-field">{x.multiplier}
        <select value={state.multiplier} onChange={event => onChange({ multiplier: Number(event.currentTarget.value) })}>
          {Array.from({ length: 10 }, (_, index) => index + 1).map(value => <option key={value} value={value}>×{value}</option>)}
        </select>
      </label>
      <div className="ps-admin-pause-boss">
        <label className="ps-admin-pause-field">{x.boss}
          <select value={boss} disabled={!bosses.length} onChange={event => onSelectedBossChange(event.currentTarget.value || null)}>
            <option value="">{x.random}</option>
            {bosses.map(entry => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
          </select>
        </label>
        <button type="button" disabled={!bosses.length} onClick={() => onSpawnBoss(boss || null)}>{x.spawn}</button>
      </div>
      <button ref={rollRef} type="button" className="ps-admin-pause-roll" onClick={onRollUpgrade}>{x.roll}</button>
      <fieldset className="ps-admin-pause-visibility" aria-describedby={id} disabled={!state.usedAdmin}>
        <legend>{x.visibility}</legend>
        <label className="ps-admin-pause-toggle">
          <input type="radio" name={id} checked={!state.publishTest} onChange={() => onChange({ publishTest: false })} />
          {x.private}
        </label>
        <label className="ps-admin-pause-toggle">
          <input type="radio" name={id} checked={state.publishTest} onChange={() => onChange({ publishTest: true })} />
          {x.public}
        </label>
      </fieldset>
      <p className="ps-admin-pause-note" id={id}>{x.separate}</p>
      {state.usedAdmin && <button type="button" className="ps-admin-pause-roll" disabled={finishDisabled} onClick={onFinishTest}>{x.finish}</button>}
    </fieldset>
    <p role="status" className="ps-admin-pause-feedback">{message}</p>
  </dialog>;
}

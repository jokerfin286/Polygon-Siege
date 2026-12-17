import { useId, useState } from 'react';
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
};

const copy = {
  ru: { header: 'Панель тестирования', notice: 'Использование тестовых настроек исключает забег из обычного мирового рейтинга.',
    active: 'Тестовый забег', immortal: 'Бессмертие', oneHit: 'Убивать с одного удара',
    multiplier: 'Множитель очков', boss: 'Босс', random: 'Случайный босс', spawn: 'Вызвать босса',
    roll: 'Случайное улучшение бесплатно', visibility: 'Публикация тестового забега',
    private: 'Админский · не публикуется', public: 'Обычный · с пометкой «Тест»', finish: 'Завершить тестовый забег',
    separate: 'По умолчанию не публикуется. Тестовый результат не заменяет подтверждённый рекорд.' },
  en: { header: 'Testing controls', notice: 'Using testing controls excludes this run from the regular world leaderboard.',
    active: 'Test run', immortal: 'Invulnerability', oneHit: 'One-hit defeat',
    multiplier: 'Score multiplier', boss: 'Boss', random: 'Random boss', spawn: 'Spawn boss',
    roll: 'Roll a free upgrade', visibility: 'Test run visibility',
    private: 'Admin · private', public: 'Normal · marked as test', finish: 'Finish test run',
    separate: 'Private by default. Test results never replace verified records.' },
} as const;

export function AdminPausePanel({ lang, eligible, state, bosses, onChange, onSpawnBoss, onRollUpgrade, onFinishTest, finishDisabled, message, busy }: Props) {
  const x = copy[lang];
  const id = useId();
  const [selected, setSelected] = useState('');
  const boss = bosses.some(entry => entry.id === selected) ? selected : '';
  if (!eligible) return null;
  return <details className="ps-admin-pause">
    <summary>{x.header}{state.usedAdmin && <span className="ps-admin-pause-tag" role="status">{x.active}</span>}</summary>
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
          <select value={boss} disabled={!bosses.length} onChange={event => setSelected(event.currentTarget.value)}>
            <option value="">{x.random}</option>
            {bosses.map(entry => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
          </select>
        </label>
        <button type="button" disabled={!bosses.length} onClick={() => onSpawnBoss(boss || null)}>{x.spawn}</button>
      </div>
      <button type="button" className="ps-admin-pause-roll" onClick={onRollUpgrade}>{x.roll}</button>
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
  </details>;
}

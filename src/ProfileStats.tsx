import type { Progress } from './account/progress';
import { SHAPES } from './game/defs';
import { type Lang, shapeName } from './i18n';
import './profile-stats.css';

type Props = { data: Progress; lang: Lang };

function numberText(value: number, lang: Lang) {
  return Number.isFinite(value) ? value.toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US') : '—';
}

function runDate(timestamp: number, lang: Lang) {
  const date = new Date(timestamp);
  if (!(timestamp > 0) || !Number.isFinite(date.getTime())) return '—';
  return date.toLocaleDateString(lang === 'ru' ? 'ru-RU' : 'en-GB',
    { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function duration(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  return [Math.floor(seconds / 60), Math.floor(seconds % 60)]
    .map(part => String(part).padStart(2, '0')).join(':');
}

export function ProfileStats({ data, lang }: Props) {
  const ru = lang === 'ru';
  const level = data.scores.reduce((best, row) => Math.max(best, row.level), 0);
  return (
    <dl className="ps-metrics">
      <div><dt>{ru ? 'Личный рекорд' : 'Personal best'}</dt><dd>{numberText(data.best, lang)}</dd></div>
      <div title={ru ? 'Среди сохранённых забегов' : 'Among saved runs'}>
        <dt>{ru ? 'Лучший уровень' : 'Best level'}</dt><dd>{level ? numberText(level, lang) : '—'}</dd>
      </div>
      <div><dt>{ru ? 'Монеты' : 'Coins'}</dt><dd>{numberText(data.meta.coins, lang)}</dd></div>
    </dl>
  );
}

export function ProfileRuns({ data, lang }: Props) {
  const ru = lang === 'ru';
  const heading = ru ? 'Лучшие забеги' : 'Best runs';
  const columns = ru ? ['Дата', 'Очки', 'Форма', 'Ур.', 'Время'] : ['Date', 'Score', 'Shape', 'Lv.', 'Time'];
  const top = [...data.scores].sort((a, b) => b.score - a.score).slice(0, 3);
  return (
    <section className="ps-runs">
      <h3>{heading}</h3>
      {top.length === 0 ? (
        <p>{ru ? 'Здесь появятся ваши лучшие забеги.' : 'Your best runs will appear here.'}</p>
      ) : (
        <div className="ps-runs-box">
          <table role="table" aria-label={heading}>
            <thead role="rowgroup"><tr role="row">{columns.map(label => <th key={label} scope="col" role="columnheader">{label}</th>)}</tr></thead>
            <tbody role="rowgroup">{top.map((row, i) => {
              const shape = Object.prototype.hasOwnProperty.call(SHAPES, row.shape) ? SHAPES[row.shape] : null;
              return (
                <tr key={row.runId ?? i} role="row">
                  <td role="cell">{runDate(row.date, lang)}</td>
                  <td role="cell">{numberText(row.score, lang)}</td>
                  <td role="cell" style={{ color: shape?.color }}>{shape ? shapeName(lang, row.shape, shape.name) : '—'}</td>
                  <td role="cell"><span className="ps-runs-level-label" aria-hidden="true">{columns[3]} </span>{numberText(row.level, lang)}</td>
                  <td role="cell">{duration(row.time)}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}

import type { CSSProperties, ReactNode } from 'react';
import { CORE_SCORE_MILESTONES } from '../account/progress';
import { CORE_BONUS, CORE_CASE_PRICE, CORE_CASE_TABLE, coreRank, type CoreCollection } from '../game/cores';
import { SHAPES, shapeVertices } from '../game/defs';
import { shapeName, type Lang } from '../i18n';

export type CoreCaseReward = { id: string; rank: number; duplicate: boolean };

const copy = {
  ru: {
    title: 'Кейс ядер', description: 'Внутри одна случайная фигура. Первое выпадение открывает её. Ранг 2 — за 2 копии, ранг 3 — за 4. Круг уже открыт и тоже может выпасть.',
    freeOpen: 'Открыть бесплатно', freeLeft: 'Бесплатных кейсов', milestones: 'Кейсы за очки',
    signedMilestones: 'По одному бесплатному кейсу за каждый порог. Нужен подтверждённый забег в обычном режиме.',
    guestMilestones: 'Войди в аккаунт, чтобы получать бесплатные кейсы за подтверждённые забеги в обычном режиме.',
    open: 'Открыть кейс', retry: 'Проверить открытие', working: 'Открываем…', low: 'Не хватает монет', figures: 'Коллекция и шансы',
    figure: 'Фигура', probability: 'Шанс', rank: 'Ранг', locked: 'Не открыто', active: 'Выбрано', select: 'Выбрать',
    new: 'Новое ядро', duplicate: 'Повторное ядро', copies: 'Копии', max: 'Макс. ранг',
    next: 'След. ранг', stats: { hp: 'ХП', dmg: 'к урону', rate: 'к скорострельности', spd: 'к скорости', aoe: 'к радиусу' },
    note: 'Выбранная фигура действует в обычном режиме с начала до конца забега.',
  },
  en: {
    title: 'Core Case', description: 'Contains one random shape. The first drop unlocks it. Rank 2 takes 2 copies and rank 3 takes 4. Circle starts unlocked and can still drop.',
    freeOpen: 'Open for free', freeLeft: 'Free cases', milestones: 'Score milestones',
    signedMilestones: 'One free case per milestone, earned in a verified Normal run.',
    guestMilestones: 'Sign in to earn free cases from verified Normal runs.',
    open: 'Open case', retry: 'Check opening', working: 'Opening…', low: 'Not enough coins', figures: 'Collection and odds',
    figure: 'Shape', probability: 'Chance', rank: 'Rank', locked: 'Locked', active: 'Equipped', select: 'Equip',
    new: 'New core', duplicate: 'Duplicate core', copies: 'Copies', max: 'Max rank',
    next: 'Next rank', stats: { hp: 'HP', dmg: 'damage', rate: 'fire rate', spd: 'speed', aoe: 'area' },
    note: 'Your equipped shape stays with you from start to finish in Normal mode.',
  },
} as const;

const totalWeight = CORE_CASE_TABLE.reduce((sum, item) => sum + item.weight, 0);

export function CoreGlyph({ id }: { id: string }) {
  const shape = SHAPES[id];
  if (!shape) return null;
  return <svg className="shop-core-glyph" aria-hidden="true" viewBox="0 0 42 42" stroke="currentColor"
    fill="currentColor" fillOpacity=".15" strokeWidth="2" strokeLinejoin="round" style={{ color: shape.color }}>
    {shape.sides <= 0
      ? <circle cx="21" cy="21" r="15" />
      : <polygon points={shapeVertices(21, 21, 16, shape.sides, -Math.PI / 2, shape.outline).join(' ')} />}
  </svg>;
}

function CaseGlyph() {
  return <svg className="shop-core-case-art" aria-hidden="true" viewBox="0 0 120 98" fill="none" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 64h12m72 0h12M60 4v7M16 27l5 4m83-4-5 4M10 80l6-3m94 3-6-3" stroke="#81def5" opacity=".65" />
    <path d="M23 41 36 23h48l13 18v41l-7 7H30l-7-7z" fill="#192d52" stroke="#90cfff" strokeWidth="2" />
    <path d="M24 42h72L83 25H37L25 42zm3 6h66v30H27z" fill="#4465a2" opacity=".33" />
    <path d="M23 55h74m-63 2v29m52-29v29m-49-58-7 12m53-12 7 12" stroke="#91bdf2" opacity=".65" />
    <path d="m60 36 14 8v16l-14 8-14-8V44z" fill="#184a61" stroke="#77fcf4" strokeWidth="2" />
    <path d="m60 44 7 4v8l-7 4-7-4v-8z" fill="#97fff4" />
    <circle cx="18" cy="43" r="2" fill="#77fcf4" /><circle cx="104" cy="49" r="1.5" fill="#77fcf4" />
  </svg>;
}

export function CoreCollectionPanel({ lang, collection, coins, signedIn, freeCases = 0, busy, retry, error, reward, onOpen, onEquip, price }: {
  lang: Lang; collection: CoreCollection; coins: number; signedIn: boolean; freeCases?: number; busy: boolean; retry?: boolean; error?: string; reward?: CoreCaseReward;
  onOpen?: () => void; onEquip?: (id: string) => void; price: (n: number) => ReactNode;
}) {
  const x = copy[lang];
  const chance = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 2 });
  const won = reward && SHAPES[reward.id];
  const free = freeCases > 0;
  const affordable = free || coins >= CORE_CASE_PRICE;
  return <section className="shop-core-panel" aria-label={x.title}>
    <article className="shop-card shop-core-case">
      <CaseGlyph />
      <div>
        <h3>{x.title}</h3>
        <p>{x.description}</p>
        <button type="button" className="shop-price" data-open-core-case disabled={busy || (!affordable && !retry) || !onOpen} onClick={onOpen}>
          <span>{busy ? x.working : retry ? x.retry : free ? x.freeOpen : x.open}</span>{!retry && !free && <span className="shop-core-cost">{price(CORE_CASE_PRICE)}</span>}
        </button>
        {free && <small className="shop-core-free" role="status">{x.freeLeft}: {freeCases.toLocaleString(lang)}</small>}
        {!affordable && !retry && <small className="shop-core-unaffordable">{x.low}</small>}
      </div>
    </article>
    <section className="shop-card shop-core-milestones" aria-label={x.milestones}>
      <h3>{x.milestones}</h3>
      <p>{signedIn ? x.signedMilestones : x.guestMilestones}</p>
      <ul>{CORE_SCORE_MILESTONES.map(score => <li key={score}>{score.toLocaleString(lang)}</li>)}</ul>
    </section>
    {error && <p className="shop-action-error" role="alert">{error}</p>}
    <div role="status" aria-atomic="true" className="shop-core-result">
      {reward && won && <div className="shop-card shop-core-reward">
        <CoreGlyph id={reward.id} />
        <div><small>{reward.duplicate ? x.duplicate : x.new}</small>
          <strong>{shapeName(lang, reward.id, won.name)}</strong></div>
        <span>{x.rank} {reward.rank}</span>
      </div>}
    </div>
    <div className="shop-core-heading"><h3>{x.figures}</h3><span>{x.probability}</span></div>
    <p className="shop-core-note">{x.note}</p>
    <ul className="shop-core-list">
      {CORE_CASE_TABLE.map(({ id, weight }) => {
        const shape = SHAPES[id];
        const title = shapeName(lang, id, shape.name);
        const copies = collection.copies[id] ?? 0;
        const rank = coreRank(copies);
        const active = collection.equipped === id;
        const percent = chance.format(weight / totalWeight);
        const bonus = CORE_BONUS[id];
        const bonusValue = bonus && (bonus.stat === 'hp'
          ? (bonus.step * Math.max(1, rank - 1)).toLocaleString(lang)
          : chance.format(bonus.step * Math.max(1, rank - 1)));
        return <li key={id} className="shop-card shop-core-row" data-active={active}
          style={{ '--core-tint': shape.color } as CSSProperties}>
          <CoreGlyph id={id} />
          <div className="shop-core-row-info">
            <strong>{title}</strong>
            <small>{rank ? rank >= 3 ? `${x.rank} ${rank} · ${x.max}` : `${x.rank} ${rank} · ${x.copies} ${copies}/4` : x.locked}</small>
            {!!rank && bonus && <small className="shop-core-bonus">{rank === 1 ? x.next + ': ' : ''}+{bonusValue} {x.stats[bonus.stat]}</small>}
          </div>
          <span className="shop-core-probability" title={x.probability + ': ' + percent}>{percent}</span>
          {rank > 0
            ? <button type="button" aria-label={`${title}: ${active ? x.active : x.select}`} aria-pressed={active}
                className="shop-price" data-state={active ? 'active' : 'select'}
                disabled={active || busy || !onEquip} onClick={() => onEquip?.(id)}>{active ? '✓ ' + x.active : x.select}</button>
            : <span className="shop-core-locked" aria-hidden="true">—</span>}
        </li>;
      })}
    </ul>
  </section>;
}

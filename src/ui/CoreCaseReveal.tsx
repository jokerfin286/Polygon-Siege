import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { CORE_CASE_TABLE } from '../game/cores';
import { SHAPES } from '../game/defs';
import { shapeName, type Lang } from '../i18n';
import { CoreGlyph, type CoreCaseReward } from './CoreCollectionPanel';
import './core-case-reveal.css';

const translations = {
  ru: {
    title: 'Кейс ядер', sequence: 'Ядро на орбите', skip: 'Пропустить', close: 'К коллекции',
    fresh: 'Новое ядро', again: 'Повторное ядро', rank: 'Ранг',
    rarities: ['Обычное', 'Редкое', 'Эпическое', 'Легендарное'],
  },
  en: {
    title: 'Core Case', sequence: 'Core incoming', skip: 'Skip', close: 'Back to collection',
    fresh: 'New core', again: 'Duplicate core', rank: 'Rank',
    rarities: ['Common', 'Rare', 'Epic', 'Legendary'],
  },
} as const;

// Presentation only. The server/guest receipt is the sole source of the prize.
const tiers = [
  { tint: '#72e9ff', glow: '#178fc9', time: 1600 },
  { tint: '#c4a4ff', glow: '#7942e9', time: 1740 },
  { tint: '#ffdc89', glow: '#d78529', time: 1880 },
  { tint: '#ffe8ad', glow: '#e65e43', time: 2070 },
] as const;
const radiation = Array.from({ length: 20 }, (_, i) => {
  const phi = i * (Math.PI * 2 / 20) + (i % 3) * .19;
  const r = 76 + (i * 43) % 121;
  return { x: Math.cos(phi) * r, y: Math.sin(phi) * r * .64, delay: (i * 31) % 235, scale: i % 4 === 0 ? 1.35 : .65 };
});

export function CoreCaseReveal({ lang, reward, onClose }: {
  lang: Lang; reward: CoreCaseReward; onClose: () => void;
}) {
  const x = translations[lang];
  const weight = CORE_CASE_TABLE.find(item => item.id === reward.id)?.weight ?? 1000;
  const rarity = weight <= 15 ? 3 : weight <= 48 ? 2 : weight <= 110 ? 1 : 0;
  const tier = tiers[rarity];
  const dialog = useRef<HTMLDialogElement>(null);
  const action = useRef<HTMLButtonElement>(null);
  const [revealed, setRevealed] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    action.current?.focus({ preventScroll: true });
    return () => { node?.close(); };
  }, []);
  useEffect(() => {
    if (revealed) return;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const finish = () => setRevealed(true);
    const timer = window.setTimeout(finish, tier.time);
    motion.addEventListener('change', finish);
    return () => { window.clearTimeout(timer); motion.removeEventListener('change', finish); };
  }, [revealed, tier.time]);

  const advance = () => revealed ? onClose() : setRevealed(true);
  return (
    <dialog ref={dialog} className="core-reveal" data-rarity={rarity} data-revealed={revealed}
      style={{ '--cr-tint': tier.tint, '--cr-glow': tier.glow, '--cr-time': tier.time + 'ms' } as CSSProperties}
      aria-labelledby="core-reveal-title" onCancel={event => {
        event.preventDefault();
        event.stopPropagation();
        advance();
      }}>
      <div className="core-reveal-shell">
        <header className="core-reveal-header">
          <span aria-hidden="true">✦</span><h2 id="core-reveal-title">{x.title}</h2><span aria-hidden="true">✦</span>
        </header>
        <div className="core-reveal-stage" aria-hidden="true">
          <svg className="core-reveal-chart" viewBox="0 0 640 310" preserveAspectRatio="xMidYMid slice" fill="none">
            <g stroke="currentColor">
              <ellipse cx="320" cy="155" rx="265" ry="76" transform="rotate(-17 320 155)" strokeDasharray="2 8"/>
              <ellipse cx="320" cy="155" rx="225" ry="100" transform="rotate(19 320 155)" opacity=".55"/>
              <ellipse cx="320" cy="155" rx="138" ry="138" opacity=".35"/>
              <path d="M32 155h72m432 0h72M320 16v41m0 196v41M92 101h55m347 109h55M468 60l18-11m-330 220 18-11"/>
            </g>
          </svg>
          <div className="core-reveal-flight">
            <div className="core-reveal-comet">
              <i className="core-reveal-tail"/>
              <svg viewBox="0 0 64 64"><path d="M32 0 38 25 64 32 38 39 32 64 25 39 0 32 25 25Z" fill="currentColor"/></svg>
            </div>
          </div>
          <div className="core-reveal-halo"/>
          <div className="core-reveal-rings"><i/><i/><i/></div>
          <div className="core-reveal-sparks">
            {radiation.slice(0, 8 + rarity * 4).map((star, i) => <i key={i} style={{
              '--x': star.x.toFixed(2) + 'px', '--y': star.y.toFixed(2) + 'px',
              '--delay': star.delay + 'ms', '--scale': star.scale,
            } as CSSProperties}/>)}
          </div>
          {revealed && <div className="core-reveal-emblem"><CoreGlyph id={reward.id}/></div>}
        </div>
        <div className="core-reveal-copy" role="status" aria-atomic="true">
          {revealed ? <div className="core-reveal-result">
            <p className="core-reveal-rarity"><span aria-hidden="true">{'✦'.repeat(rarity + 1)}</span> {x.rarities[rarity]}</p>
            <strong>{shapeName(lang, reward.id, SHAPES[reward.id]?.name ?? reward.id)}</strong>
            <p className="core-reveal-details">{reward.duplicate ? x.again : x.fresh} <span aria-hidden="true">·</span> {x.rank} {reward.rank}</p>
          </div> : <p className="core-reveal-incoming">{x.sequence}</p>}
        </div>
        <footer className="core-reveal-footer">
          <button type="button" ref={action} onClick={advance}>{revealed ? x.close : x.skip}</button>
        </footer>
      </div>
    </dialog>
  );
}

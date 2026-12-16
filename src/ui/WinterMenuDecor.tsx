import type { CSSProperties } from 'react';
import './winter-event.css';

const lights = Array.from({ length: 19 }, (_, i) => {
  const x = 25 + i * (950 / 18);
  const y = 16 + 21 * Math.sin(Math.PI * x / 500) ** 2;
  const colors = ['#ffd17f', '#69ead6', '#f798ac', '#a8d0ff'] as const;
  return { x, y, color: colors[i % colors.length], tilt: i % 2 === 0 ? -9 : 9 };
});

const flakes = Array.from({ length: 28 }, (_, i) => ({
  x: ((i * 43 + 7) % 97) + 1,
  size: 2 + i % 4,
  drift: (i % 3 - 1) * (18 + i % 6 * 6),
  duration: 10 + i % 9 * 1.15,
  delay: -(i * 1.73 % 17),
  stillY: (i * 47 + 13) % 95,
}));

export function WinterMenuDecor({ active, lowGraphics = false }: { active: boolean; lowGraphics?: boolean }) {
  if (!active) return null;
  return <div className="winter-menu-decor" data-low-graphics={lowGraphics} aria-hidden="true">
    <svg className="winter-garland" viewBox="0 0 1000 94" preserveAspectRatio="none" focusable="false">
      <path d="M0 16 C125 16 125 46 250 38 C375 30 375 16 500 16 C625 16 625 46 750 38 C875 30 875 16 1000 16"
        fill="none" stroke="#81b4c3" strokeOpacity=".44" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      {lights.map(({ x, y, color, tilt }, i) => <g key={i} style={{ color }}
        transform={`translate(${x} ${y}) rotate(${tilt})`}>
        <rect x="-2.4" y="-1" width="4.8" height="5" rx="1" fill="#546d7d" />
        <path className="winter-light" d="M-2.2 4h4.4c3 2.8 3.2 7.5 0 10.1a3.6 3.6 0 0 1-4.4 0c-3.2-2.6-3-7.3 0-10.1Z" fill="currentColor" />
      </g>)}
    </svg>
    {!lowGraphics && <div className="winter-snow">
      {flakes.map(({ x, size, drift, duration, delay, stillY }, i) => <i key={i} style={{
        '--flake-x': x + '%', '--flake-size': size + 'px', '--flake-drift': drift + 'px',
        '--flake-duration': duration + 's', '--flake-delay': delay + 's', '--flake-still-y': stillY + '%',
      } as CSSProperties} />)}
    </div>}
  </div>;
}

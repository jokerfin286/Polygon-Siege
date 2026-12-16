import { segmentDistanceSq } from './aim.ts';

interface Strand {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export type BossPattern =
  | { kind: 'eclipse'; duration: number; x: number; y: number; inner: number; outer: number }
  | { kind: 'web'; duration: number; width: number; strands: Strand[] };

// Keep the warning and hit test on the same snapshot, even if the boss moves.
export function eclipsePattern(x: number, y: number): BossPattern {
  return { kind: 'eclipse', duration: 1.45, x, y, inner: 94, outer: 202 };
}

export function webPattern(x: number, y: number, angle: number, crossed: boolean, math: Pick<Math, 'cos' | 'sin'> = Math): BossPattern {
  const strands: Strand[] = [];
  for (let axis = 0; axis < (crossed ? 2 : 1); axis++) {
    const a = angle + axis * Math.PI / 2;
    const dx = math.cos(a), dy = math.sin(a);
    for (const offset of [-150, 0, 150]) {
      const cx = x - dy * offset, cy = y + dx * offset;
      strands.push({ x1: cx - dx * 440, y1: cy - dy * 440, x2: cx + dx * 440, y2: cy + dy * 440 });
    }
  }
  return { kind: 'web', duration: crossed ? 1.6 : 1.25, width: 20, strands };
}

export function patternHits(pattern: BossPattern, x: number, y: number, radius: number, math: Pick<Math, 'hypot'> = Math) {
  if (pattern.kind === 'eclipse') {
    const distance = math.hypot(x - pattern.x, y - pattern.y);
    return distance + radius >= pattern.inner && distance - radius <= pattern.outer;
  }
  const reach = radius + pattern.width / 2;
  return pattern.strands.some((line) =>
    segmentDistanceSq(x, y, line.x1, line.y1, line.x2, line.y2) <= reach * reach);
}

import { segmentDistanceSq } from './aim.ts';
import { SHAPES } from './defs.ts';

interface Strand {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

type Point = { x: number; y: number };
export type Triangle = readonly [Point, Point, Point];
export type BossPattern =
  | { kind: 'eclipse'; duration: number; x: number; y: number; inner: number; outer: number }
  | { kind: 'fractal'; duration: number; tiles: Triangle[] }
  | { kind: 'web' | 'mirror'; duration: number; width: number; strands: Strand[] };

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

// Snapshot the current core. Its perimeter and central cuts are damaging only
// when the warning expires; the same strands drive the renderer and hit test.
export function mimicPattern(x: number, y: number, angle: number, coreId: string, crossed: boolean, math: Pick<Math, 'cos' | 'sin'> = Math): BossPattern {
  const shape = SHAPES[coreId] ?? SHAPES.circle;
  const radius = 150;
  const c = math.cos(angle), s = math.sin(angle);
  const local = shape.id === 'star' ? Array.from({ length: 10 }, (_, i) => {
    const a = i * Math.PI / 5, r = i % 2 === 0 ? 1 : .53;
    return [math.cos(a) * r, math.sin(a) * r] as const;
  }) : shape.outline ?? Array.from({ length: shape.sides || 20 }, (_, i) => {
    const a = i * Math.PI * 2 / (shape.sides || 20);
    return [math.cos(a), math.sin(a)] as const;
  });
  const points = local.map(([dx, dy]) => [x + radius * (c * dx - s * dy), y + radius * (s * dx + c * dy)]);
  const strands: Strand[] = points.map(([x1, y1], i) => {
    const [x2, y2] = points[(i + 1) % points.length];
    return { x1, y1, x2, y2 };
  });
  // Cuts stop at the circumscribed radius. The corners and spaces between
  // edges remain escapable, including for the slowest core.
  strands.push({ x1: x - c * radius, y1: y - s * radius, x2: x + c * radius, y2: y + s * radius });
  if (crossed) strands.push({ x1: x + s * radius, y1: y - c * radius, x2: x - s * radius, y2: y + c * radius });
  return { kind: 'mirror', duration: crossed ? 1.65 : 1.45, width: 18, strands };
}

// Snapshot independent triangular cells. They share one boss and one damage
// event: no spawned enemies or additional score/XP. Gaps remain unmarked.
export function fractalPattern(x: number, y: number, angle: number, phase2: boolean, math: Pick<Math, 'cos' | 'sin'> = Math): BossPattern {
  const tile = (cx: number, cy: number, r: number, a: number): Triangle => {
    const vertex=(i:number)=>({x:cx+r*math.cos(a+i*Math.PI*2/3),y:cy+r*math.sin(a+i*Math.PI*2/3)});
    return [vertex(0),vertex(1),vertex(2)];
  };
  const tiles = [tile(x, y, phase2 ? 80 : 70, angle)];
  const count = phase2 ? 6 : 3;
  for (let i = 0; i < count; i++) {
    const a = angle + i * Math.PI * 2 / count;
    tiles.push(tile(x + 170 * math.cos(a), y + 170 * math.sin(a), phase2 ? 54 : 51, a + Math.PI));
  }
  return { kind: 'fractal', duration: phase2 ? 1.65 : 1.45, tiles };
}
export function triangleHits(tile: Triangle, x: number, y: number, radius: number) {
  const cross = (a: Point, b: Point) => (b.x-a.x)*(y-a.y)-(b.y-a.y)*(x-a.x);
  const c = tile.map((a,i)=>cross(a,tile[(i+1)%3]));
  if(c.every(v=>v>=0)||c.every(v=>v<=0)) return true;
  return tile.some((a,i)=>{const b=tile[(i+1)%3];return segmentDistanceSq(x,y,a.x,a.y,b.x,b.y)<=radius*radius;});
}

export function patternHits(pattern: BossPattern, x: number, y: number, radius: number, math: Pick<Math, 'hypot'> = Math) {
  if (pattern.kind === 'eclipse') {
    const distance = math.hypot(x - pattern.x, y - pattern.y);
    return distance + radius >= pattern.inner && distance - radius <= pattern.outer;
  }
  if (pattern.kind === 'fractal') return pattern.tiles.some(tile => triangleHits(tile, x, y, radius));
  const reach = radius + pattern.width / 2;
  return pattern.strands.some((line) =>
    segmentDistanceSq(x, y, line.x1, line.y1, line.x2, line.y2) <= reach * reach);
}

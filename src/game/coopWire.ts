import type { Game } from './engine.ts';
import type { BossPattern } from './bossPatterns.ts';
import type { WeaponMount } from './aim.ts';

// Render-only wire format. Positional tuples and a per-frame palette avoid
// repeating dozens of keys/colors across every native entity in a snapshot.
type Enemy = Game['enemies'][number];
type Proj = Game['projs'][number];
type Player = {
  x: number; y: number; vx: number; vy: number; aim: number;
  hp: number; maxHp: number; invuln: number; shield: number; shape: string;
  weapons: Game['weapons']; mounts: WeaponMount[][];
  score: number; xp: number; xpNeed: number; level: number;
  combo: number; comboT: number; comboPow: number; firstCombo: boolean;
  wave: number; bosses: number; endless: boolean; down: boolean;
  color: string | null; skin?: string; trailId?: string; trail?: readonly string[]; winterTrail: boolean;
  banner?: string; bannerT: number;
  shake: [number, number]; flash?: [number, number, number, number];
};
type EnemyRow = [
  id: number, def: string, x: number, y: number, r: number, sides: number, hp: number, maxHp: number,
  rot: number, flash: number, age: number, state: number, windup: number, ax: number, ay: number,
  status: number, frozen: number, atk: Enemy['atk'], pattern?: BossPattern,
];
type BulletRow = [id: number, x: number, y: number, vx: number, vy: number, r: number, color: number, kind: number, rot: number];
type ProjRow = [id: number, x: number, y: number, vx: number, vy: number, r: number, color: number, kind: Proj['kind'], rot: number, crit: boolean];
type PickupRow = [id: number, x: number, y: number, value: number, life: number, heal: boolean];
type OrbitalRow = [id: number, x: number, y: number, r: number, kind: number, color: number, spin: number];
type HelperRow = [id: number, x: number, y: number, r: number, kind: number, color: number, rot: number, life: number];
type MineRow = [x: number, y: number, time: number, armed: number];
type HazardRow = [x: number, y: number, r: number, delay: number, windup: number, life: number, color: number];
type ParticleRow = [x: number, y: number, life: number, max: number, size: number, sides: number, rot: number, color: number];
type BeamRow = [x1: number, y1: number, x2: number, y2: number, life: number, max: number, w: number, color: number];
type RingRow = [x: number, y: number, r: number, life: number, max: number, w: number, color: number];
type FloaterRow = [x: number, y: number, life: number, max: number, size: number, color: number, text: string];

export type CoopView = {
  v: 1;
  time: number; width: number; height: number; theme: string;
  colors: string[];
  token: [x: number, y: number] | null;
  pilots: [Player, Player];
  enemies: EnemyRow[]; enemyBullets: BulletRow[]; projectiles: ProjRow[];
  pickups: PickupRow[]; orbitals: OrbitalRow[]; helpers: HelperRow[]; mines: MineRow[]; hazards: HazardRow[];
  particles: ParticleRow[]; beams: BeamRow[]; rings: RingRow[]; floats: FloaterRow[];
  clouds: [x: number, y: number, expires: number][];
};

const position = (n: number) => Number.isFinite(n) ? Math.round(n * 10) / 10 : 0;
const decimal = (n: number) => Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0;
// Lifetimes smaller than the quantization step retain a safe denominator.
const nonzero = (n: number) => Math.max(.001, decimal(n));
function rows<T extends { active: boolean }, R>(source: readonly T[], pack: (o: T, index: number) => R, limit = Infinity): R[] {
  const out: R[] = [];
  for (let i = 0; i < source.length && out.length < limit; i++) {
    if (source[i].active) out.push(pack(source[i], i));
  }
  return out;
}

function packPattern(pattern: BossPattern): BossPattern {
  const { kind, duration } = pattern;
  if (kind === 'eclipse') return { kind, duration, x: position(pattern.x), y: position(pattern.y), inner: pattern.inner, outer: pattern.outer };
  return { kind, duration, width: pattern.width, strands: pattern.strands.map(({ x1, y1, x2, y2 }) => ({
    x1: position(x1), y1: position(y1), x2: position(x2), y2: position(y2),
  })) };
}

export function packCoopView(a: Game, b: Game): CoopView {
  const colors: string[] = [];
  const palette = new Map<string, number>();
  const color = (value: string) => {
    let i = palette.get(value);
    if (i === undefined) { i = colors.length; colors.push(value); palette.set(value, i); }
    return i;
  };
  const pilots = [a, b] as const;
  const packPilot = (g: Game): Player => ({
    x: position(g.px), y: position(g.py), vx: position(g.pvx), vy: position(g.pvy), aim: decimal(g.aimA),
    hp: position(g.hp), maxHp: Math.max(1, position(g.maxHp)), invuln: decimal(g.invuln), shield: g.shield, shape: g.shapeId,
    weapons: g.weapons.slice(),
    mounts: g.weapons.map((_, i) => Array.from({ length: i === 0 ? 1 + (g.stats?.barrels ?? 0) : 1 }, (_, j) => {
      const mount = g.getWeaponMount(i, j);
      return { x: position(mount.x), y: position(mount.y), angle: decimal(mount.angle) };
    })),
    score: Math.floor(g.score), xp: position(g.xp), xpNeed: Math.max(1, position(g.xpNeed)), level: g.level,
    combo: g.combo, comboT: decimal(g.comboT), comboPow: decimal(g.stats?.comboPow ?? 0), firstCombo: g.showsFirstComboKill,
    wave: g.wave, bosses: g.bossesCleared, endless: g.endless, down: g.hp <= 0 || g.phase === 'dead',
    color: g.playerColor, skin: g.cosmeticSkinId, trailId: g.cosmeticPrestigeTrailId,
    trail: g.cosmeticPrestigeTrail?.slice(), winterTrail: g.cosmeticWinterTrail,
    banner: g.bannerT > 0 ? g.bannerText : undefined, bannerT: decimal(g.bannerT),
    shake: [position(g.fx.shakeX), position(g.fx.shakeY)],
    flash: g.fx.flash.active ? [decimal(g.fx.flash.life), nonzero(g.fx.flash.max), color(g.fx.flash.color), decimal(g.fx.flash.power)] : undefined,
  });
  const merge = <T>(read: (g: Game, offset: number) => T[]) => pilots.flatMap((g, i) => read(g, 1000 * i));
  return {
    v: 1, time: decimal(a.elapsed), width: a.worldW, height: a.worldH, theme: a.theme.id, colors,
    token: a.buildTokenDrop ? [position(a.buildTokenDrop.x), position(a.buildTokenDrop.y)] : null,
    pilots: [packPilot(a), packPilot(b)],
    enemies: rows(a.enemies, e => {
      const row: EnemyRow = [
      e.id, e.def.id, position(e.x), position(e.y), position(e.r), e.sides, position(e.hp), position(e.maxHp), decimal(e.rot),
      decimal(e.flash), decimal(e.age), e.state, decimal(e.windup), decimal(e.ax), decimal(e.ay),
      Number(e.enraged) | (Number(e.burn > 0) << 1) | (Number(e.poison > 0) << 2) |
        (Number(e.marked > 0) << 3) | (Number(e.voided > 0) << 4),
      decimal(e.frozen), e.atk,
      ];
      if (e.pattern) row[18] = packPattern(e.pattern);
      return row;
    }),
    enemyBullets: rows(a.ebullets, (r, i): BulletRow => [
      i, position(r.x), position(r.y), position(r.vx), position(r.vy), position(r.r), color(r.color), r.kind, decimal(r.rot),
    ]),
    projectiles: merge((g, offset) => rows(g.projs, (r, i): ProjRow => [
      i + offset, position(r.x), position(r.y), position(r.vx), position(r.vy), position(r.r), color(r.color), r.kind, decimal(r.rot), r.crit,
    ])),
    pickups: rows(a.pickups, (r, i): PickupRow => [i, position(r.x), position(r.y), r.v, decimal(r.life), r.heal]),
    orbitals: merge((g, offset) => rows(g.orbitals, (r, i): OrbitalRow => [
      i + offset, position(r.x), position(r.y), position(r.r), r.kind, color(r.color), decimal(r.spin),
    ])),
    helpers: merge((g, offset) => rows(g.helpers, (r, i): HelperRow => [
      i + offset, position(r.x), position(r.y), position(r.r), r.kind, color(r.color), decimal(r.rot), decimal(r.life),
    ])),
    mines: merge((g) => rows(g.mines, (r): MineRow => [position(r.x), position(r.y), decimal(r.t), decimal(r.armed)])),
    hazards: rows(a.hazards, (r): HazardRow => [
      position(r.x), position(r.y), position(r.r), decimal(r.delay), nonzero(r.windup), decimal(r.life), color(r.color),
    ]),
    // Cap cosmetic-only sparks and numbers; never cap threat geometry.
    particles: merge(g => rows(g.fx.parts, (r): ParticleRow => [
      position(r.x), position(r.y), decimal(r.life), nonzero(r.max), position(r.size), r.sides, decimal(r.rot), color(r.color),
    ], 88)),
    beams: merge(g => rows(g.fx.beams, (r): BeamRow => [
      position(r.x1), position(r.y1), position(r.x2), position(r.y2), decimal(r.life), nonzero(r.max), position(r.w), color(r.color),
    ])),
    rings: merge(g => rows(g.fx.rings, (r): RingRow => [
      position(r.x), position(r.y), position(r.r), decimal(r.life), nonzero(r.max), position(r.w), color(r.color),
    ], 35)),
    floats: merge(g => rows(g.fx.floats, (r): FloaterRow => [
      position(r.x), position(r.y), decimal(r.life), nonzero(r.max), r.size, color(r.color), r.text,
    ], 22)),
    clouds: (a.toxicClouds === b.toxicClouds ? a.toxicClouds : [...a.toxicClouds, ...b.toxicClouds])
      .map(r => [position(r.x), position(r.y), decimal(r.expires)]),
  };
}

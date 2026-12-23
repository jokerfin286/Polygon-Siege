// Shared by the ranked headless simulation and the canvas. No rendering, RNG, or
// wall-clock time here: the damage rectangles are also the visible warnings.
export const RIFT_PORTAL_SECONDS = 15;
export const RIFT_SECONDS = 90;
export const RIFT_W = 1280, RIFT_H = 960;
export const RIFT_PORTAL_RADIUS = 35;
export type RiftStage = 1 | 2 | 3;
export type RiftStatus = 'portal' | 'active' | 'cleared' | 'expired' | 'failed';
export interface RiftHUD {
  status: RiftStatus;
  seconds: number;
  stage: RiftStage;
  bonusScore: number;
  bonusCoins: number;
}
export interface RiftWall { x: number; y: number; w: number; h: number; live: boolean }
export interface RiftPortal { x: number; y: number; r: number }
export interface RiftField extends RiftHUD { age: number; portal: RiftPortal | null; walls: readonly RiftWall[] }

export function riftStage(age: number): RiftStage {
  return age >= 60 ? 3 : age >= 30 ? 2 : 1;
}

// Six immutable layouts (three configurations, preview/live). The engine
// and renderer can request this each tick without allocating new segments.
function layout(stage: RiftStage, live: boolean): readonly RiftWall[] {
  const walls: RiftWall[] = [];
  if (stage !== 2) {
    const gap = stage === 1 ? 440 : 688, room = 104;
    walls.push({x: 625, y: 0, w: 30, h: gap - room, live},
      {x: 625, y: gap + room, w: 30, h: RIFT_H - gap - room, live});
  }
  if (stage !== 1) {
    const gap = stage === 2 ? 774 : 414, room = 108;
    walls.push({x: 0, y: 465, w: gap - room, h: 30, live},
      {x: gap + room, y: 465, w: RIFT_W - gap - room, h: 30, live});
  }
  return walls;
}
const layouts = ([1, 2, 3] as const).map(stage => [layout(stage, false), layout(stage, true)]);
export function riftWalls(age: number) {
  const i = riftStage(age) - 1;
  return layouts[i][age - i * 30 >= 2 ? 1 : 0];
}
export function touchesRiftWall(wall: RiftWall, x: number, y: number, radius: number) {
  const dx = x - Math.max(wall.x, Math.min(wall.x + wall.w, x));
  const dy = y - Math.max(wall.y, Math.min(wall.y + wall.h, y));
  return wall.live && dx * dx + dy * dy <= radius * radius;
}

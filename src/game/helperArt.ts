import { drawMobileHelper } from './mobileHelperArt';
import { drawStationaryHelper } from './stationaryHelperArt';

// Presentation only. Indices correspond to the existing simulation's helper kinds.
export const HELPER_PORTRAITS: Record<string, { kind: number; color: string }> = {
  turret: { kind: 0, color: '#fbbf24' },
  drone: { kind: 1, color: '#8ef7ff' },
  companion: { kind: 2, color: '#7dfcd6' },
  laserDrone: { kind: 3, color: '#5ce1ff' },
  frostDrone: { kind: 4, color: '#7dd3fc' },
  fireDrone: { kind: 5, color: '#ff7a45' },
  shockDrone: { kind: 6, color: '#c4b5fd' },
  healDrone: { kind: 7, color: '#6ee7b7' },
  shieldDrone: { kind: 8, color: '#7dd3fc' },
  sniper: { kind: 9, color: '#e2e8f0' },
  flamethrower: { kind: 10, color: '#ff7a45' },
  beacon: { kind: 11, color: '#fde047' },
  wolf: { kind: 12, color: '#fb923c' },
  golem: { kind: 13, color: '#a8a29e' },
  prism: { kind: 14, color: '#fde047' },
  tractorDrone: { kind: 15, color: '#a7f36a' },
  mortarDrone: { kind: 16, color: '#fb7185' },
  orbit: { kind: 17, color: '#7dd3fc' },
};

export function isStationaryHelper(kind: number) {
  return kind === 0 || kind === 9 || kind === 10 || kind === 11;
}

export function paintOrbitGuard(ctx: CanvasRenderingContext2D, r: number, rot: number, color: string) {
  ctx.save();
  ctx.rotate(rot);
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.25, r * .13);
  ctx.fillStyle = '#0a2235';
  ctx.beginPath(); ctx.arc(0, 0, r * .65, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3;
    ctx.beginPath(); ctx.arc(0, 0, r, a - .7, a + .7); ctx.stroke();
  }
  ctx.fillStyle = '#e0f9ff';
  ctx.beginPath(); ctx.arc(0, 0, r * .24, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

export function paintHelperBody(ctx: CanvasRenderingContext2D, kind: number, r: number, rot: number, color: string, time: number, cd: number, life: number) {
  if (isStationaryHelper(kind)) drawStationaryHelper(ctx, kind, r, rot, color, time, cd, life);
  else if (kind === 17) paintOrbitGuard(ctx, r, rot, color);
  else drawMobileHelper(ctx, kind, r, rot, color, time, cd);
}

export function helperPortrait(id: string) {
  return Object.prototype.hasOwnProperty.call(HELPER_PORTRAITS, id) ? HELPER_PORTRAITS[id] : undefined;
}

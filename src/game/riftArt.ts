/** Canvas-only artwork for the optional Rift. The supplied wall rects and portal
 * radius come directly from the simulation; drawing never consumes its RNG. */
import { RIFT_PORTAL_SECONDS, type RiftPortal as Portal, type RiftWall as Wall, type RiftStage as Stage } from './rift.ts';
type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
const mono = '"SF Mono", ui-monospace, Menlo, monospace';
const shades = [
  ['#15203a', '#0d0f26', '#070815', '#7283d047'],
  ['#15313b', '#101529', '#070d17', '#5bcaca36'],
  ['#2b1937', '#161127', '#0b0816', '#d793eb42'],
] as const;

function hexSection(ctx: Ctx, x: number, y: number, r: number, start: number, side: number) {
  // A cut prism face, rather than a solid sprite, keeps the core visible.
  const a = start + side * TAU / 6, b = a + TAU / 6;
  ctx.beginPath();
  ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  ctx.lineTo(x + Math.cos(b) * r, y + Math.sin(b) * r);
}

export function paintRiftPortal(ctx: Ctx, p: Portal, age: number, scale: number, reduced: boolean) {
  const seconds = Math.max(0, RIFT_PORTAL_SECONDS - age);
  const rotate = reduced ? 0 : Math.min(RIFT_PORTAL_SECONDS, age) * .24;
  const r = p.r, ir = r * .79, px = 1 / Math.max(.25, scale);
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.translate(p.x, p.y);
  const halo = ctx.createRadialGradient(0, 0, r * .52, 0, 0, r * 2.2);
  halo.addColorStop(0, '#9b63ff73'); halo.addColorStop(.58, '#954bfa25'); halo.addColorStop(1, '#844bfa00');
  ctx.fillStyle = halo;
  ctx.fillRect(-r * 2.2, -r * 2.2, r * 4.4, r * 4.4);
  // Countdown collar marks the actual portal (not a damage circle).
  const arc = -Math.PI / 2;
  ctx.lineWidth = Math.max(2, 1.8 * px);
  ctx.strokeStyle = '#51486c';
  ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
  ctx.strokeStyle = seconds > 3 ? '#9cfcff' : '#ffe5a0';
  if (seconds > 0) {
    ctx.beginPath(); ctx.arc(0, 0, r, arc, arc + TAU * Math.min(seconds / RIFT_PORTAL_SECONDS, 1)); ctx.stroke();
  }
  ctx.fillStyle = '#0c0c1e';
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = i * TAU / 6 + rotate + arc;
    const x = Math.cos(a) * ir, y = Math.sin(a) * ir;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath(); ctx.fill();
  for (let i = 0; i < 6; i++) {
    const a = i * TAU / 6 + rotate + arc, mid = a + TAU / 12;
    hexSection(ctx, 0, 0, ir, arc + rotate, i);
    ctx.lineTo(Math.cos(mid + .22) * r * .40, Math.sin(mid + .22) * r * .40);
    ctx.lineTo(Math.cos(a + .24) * r * .57, Math.sin(a + .24) * r * .57);
    ctx.closePath(); ctx.fillStyle = i % 2 ? '#413175' : '#205369'; ctx.fill();
    hexSection(ctx, 0, 0, ir, arc + rotate, i);
    ctx.strokeStyle = i % 2 ? '#d9acff' : '#75f9e4'; ctx.lineWidth = Math.max(1.7, 1.3 * px); ctx.stroke();
    // Fragments use analytic positions; the inner light always points inward.
    const d = reduced ? .55 : 1 - ((age * .32 + i * .381) % 1);
    const rad = r * (1.13 + d * .48), cx = Math.cos(mid) * rad, cy = Math.sin(mid) * rad;
    ctx.fillStyle = i % 2 ? '#d3acffbb' : '#8be9efb0';
    ctx.beginPath(); ctx.moveTo(cx - Math.cos(mid) * 3, cy - Math.sin(mid) * 3);
    ctx.lineTo(cx + Math.cos(mid + .55) * 4, cy + Math.sin(mid + .55) * 4);
    ctx.lineTo(cx + Math.cos(mid - .55) * 4, cy + Math.sin(mid - .55) * 4);
    ctx.closePath(); ctx.fill();
  }
  // A narrow tear, deliberately different from a solid upgrade/token diamond.
  ctx.rotate(-.16);
  ctx.beginPath(); ctx.moveTo(r * .13, -r * .52); ctx.lineTo(-r * .08, -r * .12);
  ctx.lineTo(r * .05, r * .01); ctx.lineTo(-r * .14, r * .52);
  ctx.lineTo(r * .19, r * .02); ctx.lineTo(r * .045, -r * .14); ctx.closePath();
  ctx.fillStyle = '#faffff'; ctx.fill();
  ctx.restore();
}

export function paintRiftGround(ctx: Ctx, w: number, h: number, cx: number, cy: number, scale: number, stage: Stage) {
  const [center, middle, outside, lattice] = shades[stage - 1];
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  const wash = ctx.createRadialGradient(w * .47, h * .42, 0, w * .47, h * .42, Math.max(w, h) * .79);
  wash.addColorStop(0, center); wash.addColorStop(.55, middle); wash.addColorStop(1, outside);
  ctx.fillStyle = wash; ctx.fillRect(-40, -40, w + 80, h + 80);
  const step = Math.max(38, 90 * scale), row = step * .69;
  const ox = (-cx * scale) % step, oy = (-cy * scale) % (2 * row);
  // Dark facets behave as a world-anchored surface rather than a HUD overlay.
  ctx.lineWidth = 1; ctx.strokeStyle = lattice;
  ctx.beginPath();
  for (let j = -2; j < h / row + 3; j++) {
    const y = oy + row * j;
    const dx = (j & 1) * step / 2;
    for (let x = ox + dx - 2 * step; x < w + step; x += step) {
      ctx.moveTo(x + step, y); ctx.lineTo(x, y); ctx.lineTo(x + step / 2, y + row);
      ctx.lineTo(x + step, y);
    }
  }
  ctx.stroke();

  // Inlaid prism facets break up the tile field. Keys use absolute lattice
  // coordinates so facets never pop in and out as the camera scrolls.
  const column0 = Math.trunc(cx * scale / step);
  const row0 = 2 * Math.trunc(cy * scale / (row * 2));
  for (let j = -2; j < h / row + 2; j++) {
    const y = oy + row * j;
    const dx = (j & 1) * step / 2;
    for (let i = -2; i < w / step + 2; i++) {
      const col = i + column0, band = j + row0;
      const hash = ((col * 37 + band * 53) % 17 + 17) % 17;
      if (hash !== 0 && hash !== 3) continue;
      const x = ox + i * step + dx;
      ctx.fillStyle = hash === 0 ? '#a284d70d' : '#58caca0a';
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + step, y);
      ctx.lineTo(x + step / 2, y + row); ctx.closePath(); ctx.fill();
      if (hash === 0) {
        ctx.fillStyle = '#b2c7ee41';
        ctx.fillRect(x + step * .5 - 1.1, y + row - 1.1, 2.2, 2.2);
      }
    }
  }
  ctx.restore();
}

export function paintRiftSeal(ctx: Ctx, w: number, h: number, scale: number, stage: Stage) {
  // Recessed floor engraving at the centre, softer than any interactive object.
  const x = w / 2, y = h / 2, r = Math.min(w, h) * .27;
  ctx.save(); ctx.translate(x, y);
  ctx.strokeStyle = '#a9bdff20'; ctx.lineWidth = 1.3 / scale;
  for (let i = 0; i < 6; i++) {
    hexSection(ctx, 0, 0, r, Math.PI / 6, i); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, r * .78, i * TAU / 6 + .06, (i + 1) * TAU / 6 - .15); ctx.stroke();
  }
  ctx.lineWidth = 2.2 / scale; ctx.strokeStyle = '#ae9bd522';
  for (let i = 0; i < stage; i++) {
    const xx = (i - (stage - 1) / 2) * 21;
    ctx.beginPath(); ctx.moveTo(xx + 3, -18); ctx.lineTo(xx - 7, 1); ctx.lineTo(xx + 6, 1);
    ctx.lineTo(xx - 3, 18); ctx.stroke();
  }
  ctx.restore();
}

export function paintRiftWalls(ctx: Ctx, walls: readonly Wall[], scale: number) {
  if (!walls.length) return;
  const px = 1 / Math.max(.25, scale);
  ctx.save(); ctx.globalCompositeOperation = 'source-over';
  for (const { x, y, w, h, live } of walls) {
    if (w <= 0 || h <= 0) continue;
    // Clip all visible damage marks to the authoritative collision rectangle.
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.fillStyle = live ? '#522548df' : '#ffc6781c';
    ctx.fillRect(x, y, w, h);
    const ink = live ? '#ff8dbd' : '#ffd492';
    ctx.lineWidth = 1.2 * px; ctx.strokeStyle = live ? '#f27fbb6c' : '#ffd49250';
    ctx.beginPath();
    const s = 17 * px;
    for (let d = 0; d < w + h + s; d += s) {
      const a = Math.max(0, d - w), b = Math.min(d, h);
      if (a < b) { ctx.moveTo(x + d - a, y + a); ctx.lineTo(x + d - b, y + b); }
    }
    ctx.stroke();
    const edge = Math.min(live ? 2 * px : 1.5 * px, w / 3, h / 3);
    ctx.lineWidth = edge; ctx.strokeStyle = ink;
    if (!live) ctx.setLineDash([6 * px, 5 * px]);
    ctx.strokeRect(x + edge / 2, y + edge / 2, w - edge, h - edge);
    if (live) {
      // Unbroken spine vs hollow amber hatching while materializing.
      ctx.strokeStyle = '#ffdbec'; ctx.lineWidth = 1.6 * px;
      ctx.beginPath();
      if (w > h) { ctx.moveTo(x, y + h / 2); ctx.lineTo(x + w, y + h / 2); }
      else { ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w / 2, y + h); }
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}

export function paintRiftBoundary(ctx: Ctx, w: number, h: number, scale: number) {
  ctx.save();
  ctx.lineWidth = 2.2 / scale; ctx.strokeStyle = '#bfa5f5a6'; ctx.strokeRect(0, 0, w, h);
  ctx.lineWidth = 1 / scale; ctx.strokeStyle = '#8ed8de68'; ctx.setLineDash([12 / scale, 8 / scale]);
  ctx.strokeRect(6 / scale, 6 / scale, w - 12 / scale, h - 12 / scale);
  ctx.restore();
}

/** Screen-space marker: readable on a phone even at maximum camera zoom-out. */
export function paintPortalLocator(ctx: Ctx, x: number, y: number, screenRadius: number, w: number, h: number, seconds: number, ru: boolean) {
  const inside = x >= 18 && x <= w - 18 && y >= 18 && y <= h - 18;
  ctx.save(); ctx.globalCompositeOperation = 'source-over';
  const text = (ru ? 'РАЗЛОМ' : 'RIFT') + '  ' + Math.max(0, Math.ceil(seconds)) + (ru ? ' с' : 's');
  ctx.font = '700 11px ' + mono; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const hw = ctx.measureText(text).width / 2 + 8;
  if (inside) {
    const lx = Math.min(w - hw - 3, Math.max(hw + 3, x));
    const dy = screenRadius + 23;
    const ly = Math.max(13, Math.min(h - 14, y > dy + 17 ? y - dy : y + dy));
    ctx.beginPath(); ctx.moveTo(lx - hw + 4, ly - 9); ctx.lineTo(lx + hw, ly - 9);
    ctx.lineTo(lx + hw, ly + 5); ctx.lineTo(lx + hw - 4, ly + 9); ctx.lineTo(lx - hw, ly + 9);
    ctx.lineTo(lx - hw, ly - 5); ctx.closePath();
    ctx.fillStyle = '#0b101ef2'; ctx.fill();
    ctx.strokeStyle = '#a6adcbbf'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = seconds > 3 ? '#d6fcff' : '#ffe6ad'; ctx.fillText(text, lx, ly + .5);
  } else {
    // Intersect a ray with a safe inset rectangle to point towards an offscreen portal.
    const dx = x - w / 2, dy = y - h / 2, ang = Math.atan2(dy, dx);
    const f = Math.min((w / 2 - 22) / Math.max(Math.abs(dx), .01), (h / 2 - 42) / Math.max(Math.abs(dy), .01));
    ctx.translate(w / 2 + dx * f, h / 2 + dy * f); ctx.rotate(ang);
    ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-6, -7); ctx.lineTo(-3, 0); ctx.lineTo(-6, 7); ctx.closePath();
    ctx.fillStyle = '#a4f6ed'; ctx.fill(); ctx.strokeStyle = '#271538'; ctx.lineWidth = 2; ctx.stroke();
  }
  ctx.restore();
}

export function paintRiftArrival(ctx: Ctx, w: number, h: number, x: number, y: number, age: number) {
  if (age < 0 || age > .85) return;
  // A single expanding outline, not a full-screen flash. Skip for reduced motion.
  const p = age / .85, r = (0.03 + p * p) * Math.hypot(w, h);
  ctx.save(); ctx.strokeStyle = '#9decff'; ctx.globalAlpha = .38 * (1 - p);
  ctx.lineWidth = 1 + 3 * (1 - p); ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
  ctx.restore();
}

import { SHAPES, shapeVertices } from './defs';

type Body = { x: number; y: number; r: number; hp: number; maxHp: number; flash: number; frozen: number; enraged: boolean };

function polygon(ctx: CanvasRenderingContext2D, points: number[]) {
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  ctx.closePath();
}

/** Shared boss/guide silhouette: four mirror shards surround the copied core. */
export function paintMimic(ctx: CanvasRenderingContext2D, body: Body, coreId: string, time: number, health = true) {
  const shape = SHAPES[coreId] ?? SHAPES.circle;
  const color = body.frozen > 0 ? '#83ceff' : body.enraged ? '#ff97d6' : '#b7f4ff';
  ctx.save();
  ctx.translate(body.x, body.y);
  ctx.scale(body.r, body.r);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.fillStyle = '#b7f4ff12';
  ctx.beginPath(); ctx.arc(0, 0, 1.36, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 4; i++) {
    ctx.save(); ctx.rotate(i * Math.PI / 2 + time * .24);
    const pulse = .07 * Math.sin(time * 2.8 + i * Math.PI / 2);
    ctx.translate(1 + pulse, 0);
    polygon(ctx, [-.19, -.46, .22, -.30, .36, 0, .22, .30, -.19, .46, .04, 0]);
    ctx.fillStyle = body.flash > 0 ? '#ffffff' : '#183844';
    ctx.strokeStyle = color; ctx.lineWidth = .045; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(.08, -.23); ctx.lineTo(.22, 0); ctx.lineTo(.08, .23);
    ctx.lineWidth = .025; ctx.strokeStyle = '#ffffffc0'; ctx.stroke();
    ctx.restore();
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = .065;
  ctx.fillStyle = body.flash > 0 ? '#ffffff' : '#1a3248';
  polygon(ctx, shapeVertices(0, 0, .76, shape.sides, -.5 * Math.PI, shape.outline)); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = '#e9fcff'; ctx.lineWidth = .034;
  polygon(ctx, shapeVertices(0, 0, .42, shape.sides, -.5 * Math.PI, shape.outline)); ctx.stroke();
  // A diagonal pair of bright highlights reads as a reflection, not an ally.
  ctx.strokeStyle = color; ctx.lineWidth = .047;
  ctx.beginPath(); ctx.moveTo(-.22,-.06); ctx.lineTo(.05,-.33); ctx.moveTo(-.08,.14); ctx.lineTo(.28,-.22); ctx.stroke();
  if (health) {
    ctx.fillStyle = '#07111ddb'; ctx.fillRect(-1.1,-1.49,2.2,.09);
    ctx.fillStyle = color; ctx.fillRect(-1.1,-1.49,2.2*Math.max(0,Math.min(1,body.hp/body.maxHp)),.09);
  }
  ctx.restore();
}

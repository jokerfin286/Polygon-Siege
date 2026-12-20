/** Canvas-only visual language for the Distorter. Neither effects nor animation
 * influence the authoritative node locations, link phase, hit width or HP. */
type Body = { x: number; y: number; r: number; hp: number; maxHp: number; flash: number; frozen: number };
type Link = { x: number; y: number; toX: number; toY: number; active: boolean; width: number };

const armor = [
  [-.95, -.56, -.41, -.98, .16, -.84, .04, -.47, -.28, -.16, -.74, -.12, -.90, -.30],
  [.29, -.90, .91, -.59, 1, -.02, .78, .35, .43, .22, .21, -.12, .28, -.49, .14, -.57],
  [-.83, .11, -.45, .05, -.17, .27, .39, .44, .75, .48, .43, .96, -.31, 1.01, -.93, .54],
] as const;
const fractures = [
  [-.82, -.53, -.48, -.79, -.25, -.62, -.08, -.73],
  [.40, -.72, .68, -.53, .59, -.35, .84, -.23, .79, .04],
  [-.69, .41, -.41, .68, -.16, .64, .21, .79, .39, .67],
] as const;

function line(ctx: CanvasRenderingContext2D, xy: readonly number[]) {
  ctx.beginPath();
  ctx.moveTo(xy[0], xy[1]);
  for (let i = 2; i < xy.length; i += 2) ctx.lineTo(xy[i], xy[i + 1]);
}

function lineWorld(ctx: CanvasRenderingContext2D, edge: Link, nx = 0, ny = 0) {
  ctx.beginPath();
  ctx.moveTo(edge.x + nx, edge.y + ny);
  ctx.lineTo(edge.toX + nx, edge.toY + ny);
  ctx.stroke();
}

export function paintDistorterLinks(ctx: CanvasRenderingContext2D, links: readonly Link[], scale: number) {
  if (!links.length) return;
  const px = 1 / Math.max(.25, scale);
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.lineCap = 'butt';
  for (const edge of links) {
    const dx = edge.toX - edge.x;
    const dy = edge.toY - edge.y;
    const length = Math.hypot(dx, dy);
    if (!Number.isFinite(length) || length < 1) continue;
    const half = edge.width;
    const nx = -dy / length * half, ny = dx / length * half;
    ctx.setLineDash([]);
    // Lane ends match node centers and width matches the authoritative half-width.
    ctx.lineWidth = half * 2;
    ctx.strokeStyle = edge.active ? '#e42a9270' : '#f096221f';
    lineWorld(ctx, edge);
    if (edge.active) {
      // Continuous hot core: even in grayscale or with animations disabled the
      // solid rail is distinguishable from the dashed, hollow warning lane.
      ctx.strokeStyle = '#ff4bae';
      ctx.lineWidth = Math.max(2.2 * px, 3.8);
      lineWorld(ctx, edge, nx * .82, ny * .82);
      lineWorld(ctx, edge, -nx * .82, -ny * .82);
      ctx.strokeStyle = '#fff4dc';
      ctx.lineWidth = Math.max(2.8 * px, 4.2);
      lineWorld(ctx, edge);
    } else {
      ctx.strokeStyle = '#ffd184';
      ctx.lineWidth = Math.max(1.2 * px, 1.35);
      ctx.setLineDash([9 * px, 7 * px]);
      lineWorld(ctx, edge, nx * .9, ny * .9);
      lineWorld(ctx, edge, -nx * .9, -ny * .9);
      ctx.setLineDash([]);
      // Small hollow pips emphasize the safe-to-cross warning without flashing.
      const kx = dx / length * 3.4 * px, ky = dy / length * 3.4 * px;
      const ux = -dy / length * 2.8 * px, uy = dx / length * 2.8 * px;
      for (let i = Math.floor(length / (36 * px)); i > 0; i--) {
        const f = i * 36 * px / length;
        if (f > .93) continue;
        const x = edge.x + dx * f, y = edge.y + dy * f;
        ctx.beginPath();
        ctx.moveTo(x - kx, y - ky); ctx.lineTo(x + ux, y + uy);
        ctx.lineTo(x + kx, y + ky); ctx.lineTo(x - ux, y - uy);
        ctx.closePath(); ctx.stroke();
      }
    }
  }
  ctx.restore();
}

export function paintDistorter(ctx: CanvasRenderingContext2D, body: Body, phase: 1 | 2, t: number, showHealth = true) {
  const size = Math.max(1, body.r);
  const cyan = body.frozen > 0;
  const hit = body.flash > 0;
  ctx.save();
  ctx.translate(body.x, body.y);
  ctx.scale(size, size);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // An off-round hollow silhouette, not a reskinned standard polygon.
  ctx.fillStyle = '#df2c9b23';
  ctx.beginPath(); ctx.ellipse(0, .04, 1.21, 1.14, -.18, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = phase === 2 ? '#f790a8' : '#b25ed9';
  ctx.lineWidth = .028;
  ctx.beginPath();
  ctx.arc(0, 0, 1.21, -.95, .15); ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 1.18, 1.06, 1.97); ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 1.24, 2.72, 3.70); ctx.stroke();
  ctx.fillStyle = '#140b25';
  ctx.beginPath(); ctx.arc(0, -.03, .59, 0, Math.PI * 2); ctx.fill();

  const breath = Math.sin(t * 3.2) * (phase === 2 ? .045 : .022);
  for (let i = 0; i < armor.length; i++) {
    ctx.save();
    const offset = (phase === 2 ? .105 : .023) + breath;
    ctx.translate([-.56, .64, -.07][i] * offset, [-.62, -.31, .75][i] * offset);
    ctx.strokeStyle = hit ? '#fff2e4' : cyan ? '#a7ebff' : i === 1 ? '#ffca76' : '#f677ce';
    ctx.fillStyle = hit ? '#84446b' : cyan ? '#244057' : i === 1 ? '#4c2235' : '#411c59';
    ctx.lineWidth = .052;
    line(ctx, armor[i]); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = i === 1 ? '#fff0b0' : '#fda8e2';
    ctx.lineWidth = .024;
    line(ctx, fractures[i]); ctx.stroke();
    ctx.restore();
  }

  // Distorted eye has a stable white center; the phase-two armor opens wider.
  ctx.fillStyle = '#ff51a84d';
  ctx.beginPath(); ctx.ellipse(0, 0, .50, .26, -.28, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#ff9fcf';
  ctx.lineWidth = .045;
  line(ctx, [-.46, .10, -.21, -.14, .14, -.19, .45, -.11, .13, .11, -.13, .19, -.46, .10]);
  ctx.stroke();
  ctx.fillStyle = '#fff2cc';
  line(ctx, [-.12, .02, -.03, -.143, .095, -.04, .02, .13]); ctx.closePath(); ctx.fill();

  if (showHealth) {
    const hp = Math.max(0, Math.min(1, body.hp / Math.max(1, body.maxHp)));
    ctx.fillStyle = '#0a0617'; ctx.fillRect(-1.05, -1.32, 2.1, .10);
    ctx.fillStyle = '#ef77c5'; if (hp > 0) ctx.fillRect(-1.05, -1.32, 2.1 * hp, .10);
  }
  ctx.restore();
}

export function paintDistorterNode(ctx: CanvasRenderingContext2D, node: Body, viewScale: number) {
  const radius = Math.max(1, node.r);
  const sw = Math.max(1.3 / Math.max(viewScale, .25), 1.8);
  const s = radius + 4.5;
  ctx.save();
  ctx.translate(node.x, node.y);
  ctx.lineCap = 'square';
  ctx.lineJoin = 'round';
  // Full target crosshairs and a visible HP gauge communicate destructibility.
  ctx.strokeStyle = '#ffd693';
  ctx.lineWidth = sw;
  ctx.beginPath();
  for (const [x, y] of [[-1,-1], [1,-1], [-1,1], [1,1]]) {
    ctx.moveTo(x * s, y * (s - 6));
    ctx.lineTo(x * s, y * s);
    ctx.lineTo(x * (s - 6), y * s);
  }
  ctx.stroke();
  ctx.strokeStyle = '#ffe5ae';
  ctx.fillStyle = node.flash > 0 ? '#de708e' : '#4b1e44';
  line(ctx, [0,-radius*.9, radius*.86,0, 0,radius*.9, -radius*.86,0]);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff0c4';
  ctx.fillRect(-sw * .58, -sw * .58, sw * 1.16, sw * 1.16);
  const hp = Math.max(0, Math.min(1, node.hp / Math.max(1, node.maxHp)));
  const width = Math.max(23, radius * 2);
  const y = s + 5;
  ctx.fillStyle = '#100917';
  ctx.fillRect(-width / 2 - 1, y - 1, width + 2, 5);
  ctx.fillStyle = '#efbf7b';
  if (hp > 0) ctx.fillRect(-width / 2, y, width * hp, 3);
  ctx.restore();
}

/** Visual-only motifs. Cosmetics never feed the simulation or replay rules. */
const skins = {
  white:        { motif: 'pearl', ink: '#f1f5f9', light: '#bdf8eb', aura: '#56c8bd' },
  'pr-jade':    { motif: 'jade', ink: '#69ffc0', light: '#ddff97', aura: '#18b783' },
  'pr-fuchsia': { motif: 'quartz', ink: '#ff77ad', light: '#ffebfa', aura: '#e949a5' },
  'pr-chrome':  { motif: 'chrome', ink: '#d3e2ed', light: '#64caff', aura: '#4865d9' },
} as const;

export const skinArt = (id?: string) => id && Object.prototype.hasOwnProperty.call(skins, id) ? skins[id as keyof typeof skins] : undefined;

const TAU = Math.PI * 2;
type SkinArt = NonNullable<ReturnType<typeof skinArt>>;

function polygon(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, sides: number, rotation = 0) {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = i * TAU / sides + rotation;
    const dx = x + Math.cos(a) * r;
    const dy = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(dx, dy);
    else ctx.lineTo(dx, dy);
  }
  ctx.closePath();
}

export function paintSkinHalo(ctx: CanvasRenderingContext2D, art: SkinArt, x: number, y: number, r: number, time: number, dim: boolean) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = art.light;
  ctx.fillStyle = art.aura;
  ctx.lineWidth = Math.max(1.2, r * .12);
  ctx.globalAlpha = dim ? .28 : .7;
  const { motif } = art;
  ctx.beginPath();
  if (motif === 'pearl') {
    ctx.ellipse(0, 0, r * 1.68, r * 1.33, -.35, 0, TAU);
    ctx.stroke();
  } else if (motif === 'jade') {
    polygon(ctx, 0, 0, r * 1.62, 3, time * .24);
    ctx.stroke();
  } else if (motif === 'quartz') {
    ctx.setLineDash([r * .33, r * .18]);
    polygon(ctx, 0, 0, r * 1.48, 6, Math.PI / 6);
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    ctx.arc(0, 0, r * 1.65, time * .35 + .35, time * .35 + Math.PI + .35);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.94, time * .35 + Math.PI + .43, time * .35 + TAU + .26);
    ctx.lineWidth *= .65;
    ctx.stroke();
  }

  ctx.fillStyle = art.light;
  const count = motif === 'chrome' ? 2 : motif === 'jade' ? 3 : 4;
  for (let i = 0; i < count; i++) {
    const a = i * TAU / count + .35 + time * (motif === 'quartz' ? -.32 : .28);
    const sx = Math.cos(a) * r * 1.9;
    const sy = Math.sin(a) * r * (motif === 'pearl' ? 1.52 : 1.9);
    const sr = r * (motif === 'jade' ? .26 : .16);
    if (motif === 'pearl') {
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, TAU);
      ctx.fill();
    } else if (motif === 'quartz') {
      ctx.fillRect(sx - sr * 1.55, sy - sr * .45, sr * 3.1, sr * .9);
      ctx.fillRect(sx - sr * .45, sy - sr * 1.55, sr * .9, sr * 3.1);
    } else {
      polygon(ctx, sx, sy, sr, 4, motif === 'jade' ? a : Math.PI / 4);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function skinBody(ctx: CanvasRenderingContext2D, art: SkinArt, x: number, y: number, r: number) {
  const gradient = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
  if (art.motif === 'chrome') {
    gradient.addColorStop(0, '#f1fbff');
    gradient.addColorStop(.38, '#687aab');
    gradient.addColorStop(.52, '#182743');
    gradient.addColorStop(.7, '#c7e7ff');
    gradient.addColorStop(1, '#4e597d');
  } else {
    gradient.addColorStop(0, art.light);
    gradient.addColorStop(.62, art.aura);
    gradient.addColorStop(1, art.motif === 'pearl' ? '#dff6ea' : '#10142e');
  }
  return gradient;
}

export function paintArenaArt(ctx: CanvasRenderingContext2D, id: string, w: number, h: number, time: number) {
  if (id !== 'pr-tide' && id !== 'pr-eclipse' && id !== 'pr-archive') return;
  const unit = Math.min(w, h);
  ctx.save();
  ctx.lineWidth = 1.4;
  if (id === 'pr-tide') {
    // Layered caustics, in broad horizontal bands rather than another ice grid.
    ctx.strokeStyle = '#58e0d9';
    for (let i = 0; i < 6; i++) {
      const y = h * (.13 + i * .145);
      const drift = Math.sin(time * .37 + i) * unit * .09;
      ctx.globalAlpha = .11 + i % 2 * .045;
      ctx.beginPath();
      ctx.moveTo(-.06 * w, y);
      ctx.bezierCurveTo(.18 * w, y + drift, .34 * w, y - unit * .18, .52 * w, y - drift);
      ctx.bezierCurveTo(.69 * w, y + unit * .16, .86 * w, y - drift, 1.06 * w, y + drift);
      ctx.stroke();
    }
  } else if (id === 'pr-eclipse') {
    const cx = w * .78, cy = h * .27, r = unit * .14;
    const glow = ctx.createRadialGradient(cx, cy, r * .64, cx, cy, r * 1.9);
    glow.addColorStop(0, 'rgba(255,154,107,0)');
    glow.addColorStop(.28, 'rgba(255,154,107,.26)');
    glow.addColorStop(1, 'rgba(255,154,107,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - r * 2, cy - r * 2, r * 4, r * 4);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.fillStyle = 'rgba(18,9,23,.82)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(254,165,113,.42)';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.015, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(254,165,113,.19)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, r * 1.75, r * .42, -.42, 0, TAU);
    ctx.stroke();
  } else {
    // Broken amethyst shelves and an open lattice.
    ctx.strokeStyle = '#bd8bff';
    for (let i = 0; i < 8; i++) {
      const x = w * (.12 + (i % 4) * .26);
      const y = h * (i < 4 ? .23 : .76);
      const r = unit * (.055 + i % 3 * .018);
      ctx.globalAlpha = .15 + (i % 2) * .055;
      ctx.setLineDash([r * .62, r * .24]);
      polygon(ctx, x, y, r, 6, Math.PI / 6);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(x, y - r * .58);
      ctx.lineTo(x, y + r * .58);
      ctx.stroke();
    }
  }
  ctx.restore();
}

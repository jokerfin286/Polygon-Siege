/** Stationary ally silhouettes. Everything here is cosmetic: life/cooldown are
 * read only, and the renderer retains ownership of the beacon's 160-unit aura. */
const INK = '#0a1422';
const LIGHT = '#f2fbff';
const TAU = Math.PI * 2;

function shape(ctx: CanvasRenderingContext2D, xy: readonly number[], fill: string, stroke: string, width = .12) {
  ctx.beginPath();
  ctx.moveTo(xy[0], xy[1]);
  for (let i = 2; i < xy.length; i += 2) ctx.lineTo(xy[i], xy[i + 1]);
  ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  if (width > 0) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
}

function polygon(ctx: CanvasRenderingContext2D, r: number, n: number, a: number, fill: string, stroke: string, width = .12) {
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const t = a + i / n * TAU;
    const x = Math.cos(t) * r, y = Math.sin(t) * r;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke();
}

function disk(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, stroke?: string, width = .12) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = fill; ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
}

function stroke(ctx: CanvasRenderingContext2D, xy: readonly number[], color: string, width = .12) {
  ctx.beginPath(); ctx.moveTo(xy[0], xy[1]);
  for (let i = 2; i < xy.length; i += 2) ctx.lineTo(xy[i], xy[i + 1]);
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
}

function arc(ctx: CanvasRenderingContext2D, radius: number, start: number, end: number, color: string, width = .12) {
  ctx.beginPath(); ctx.arc(0, 0, radius, start, end);
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
}

/** Center is the helper's world position; its input radius is never enlarged in
 * the simulation. The base is planted; only the head turns with the game. */
export function drawStationaryHelper(
  ctx: CanvasRenderingContext2D, kind: number, r: number, rot: number,
  color: string, time: number, cd: number, life: number,
): void {
  if (!Number.isFinite(r) || r <= 0) return;
  const phase = Number.isFinite(time) ? time : 0;
  const facing = Number.isFinite(rot) ? rot : 0;
  const col = color || '#8ef7ff';
  // Static bright heads when reduced motion is requested. Otherwise the tiny
  // core changes intensity in response to existing cooldown (not a fire cue).
  const interval = kind === 9 ? 1.1 : kind === 10 ? .12 : .42;
  const nearReady = Number.isFinite(cd) && cd < interval * .28;
  const luminous = phase === 0 || nearReady ? LIGHT : col;
  ctx.save();
  ctx.scale(r, r);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (kind === 0) {
    // Sentinel: low, boxy four-foot platform and blunt, split front head.
    shape(ctx, [-.78,-1,.78,-1,1,-.78,1,.78,.78,1,-.78,1,-1,.78,-1,-.78], INK, col);
    ctx.strokeStyle = col; ctx.lineWidth = .16;
    ctx.beginPath();
    for (const x of [-1, 1]) for (const y of [-1, 1]) {
      ctx.moveTo(x * .68, y * 1.05); ctx.lineTo(x * 1.05, y * 1.05); ctx.lineTo(x * 1.05, y * .68);
    }
    ctx.stroke();
    ctx.rotate(facing);
    // Wide forked emitter; physically just a graphic for the existing turret.
    shape(ctx, [-.48,-.42,.78,-.42,.85,-.33,1.58,-.33,1.58,.33,.85,.33,.78,.42,-.48,.42], '#26314a', col);
    stroke(ctx, [.28,-.15,1.44,-.15], luminous, .11);
    stroke(ctx, [.28,.15,1.44,.15], luminous, .11);
    disk(ctx, -.19, 0, .35, INK, col);
    disk(ctx, -.19, 0, .14, luminous);
  } else if (kind === 9) {
    // Sniper: three splayed feet + distinct long, narrow diamond emitter.
    for (let i = 0; i < 3; i++) {
      ctx.save(); ctx.rotate(-Math.PI / 2 + i * TAU / 3);
      shape(ctx, [.29,-.19,1.09,-.25,1.25,0,1.09,.25,.29,.19], INK, col, .11);
      stroke(ctx, [.85,0,1.07,0], LIGHT, .13);
      ctx.restore();
    }
    disk(ctx, 0, 0, .59, '#1e3347', col, .13);
    ctx.rotate(facing);
    shape(ctx, [-.82,0,-.31,-.34,.42,-.28,.65,-.13,1.88,-.13,2.1,0,1.88,.13,.65,.13,.42,.28,-.31,.34], INK, col, .10);
    stroke(ctx, [.62,0,1.97,0], luminous, .10);
    shape(ctx, [-.47,0,-.2,-.25,.06,0,-.2,.25], luminous, col, .06);
  } else if (kind === 10) {
    // Incinerator: chunky split fins and a flared hexagonal furnace head.
    shape(ctx, [-1,-.48,-.6,-.88,.52,-.88,.92,-.5,.92,.5,.52,.88,-.6,.88,-1,.48], INK, col);
    ctx.rotate(facing);
    for (const s of [-1, 1]) {
      shape(ctx, [-.85,.35*s,-.68,.78*s,.38,.78*s,.59,.48*s,.35,.32*s], '#41263b', col, .10);
      disk(ctx, -.43, .56 * s, .095, LIGHT);
    }
    shape(ctx, [-.59,-.41,.4,-.41,1.23,-.59,1.53,-.42,1.53,.42,1.23,.59,.4,.41,-.59,.41], '#472336', col, .12);
    stroke(ctx, [1.29,-.28,1.29,.28], luminous, .19);
    stroke(ctx, [.89,-.27,.89,.27], col, .12);
    disk(ctx, -.2, 0, .25, INK, col);
    disk(ctx, -.2, 0, .105, luminous);
  } else if (kind === 11) {
    // Aura beacon: no barrel. Four-way altar and animated crystal suspended in
    // the center. The real buff boundary remains the existing world-space aura.
    polygon(ctx, .87, 4, Math.PI / 4, INK, col);
    const remaining = Number.isFinite(life) ? Math.min(1, Math.max(0, life / 18)) : 1;
    const pulse = phase === 0 ? 1 : .9 + .10 * Math.sin(phase * 2.4);
    for (let i = 0; i < 4; i++) {
      ctx.save(); ctx.rotate(i * Math.PI / 2);
      shape(ctx, [.58,-.15,.88,-.24,1.12,-.14,1.12,.14,.88,.24,.58,.15], '#25384a', col, .10);
      ctx.restore();
    }
    // A compact life ring under the crystal, not a second range ring.
    arc(ctx, .54, -Math.PI / 2, Math.PI * 1.5, '#465269', .08);
    if (remaining > 0) arc(ctx, .54, -Math.PI / 2, -Math.PI / 2 + remaining * TAU, col, .09);
    ctx.rotate(phase === 0 ? 0 : facing);
    ctx.scale(pulse, pulse);
    shape(ctx, [0,-.43,.31,-.08,.17,.29,0,.42,-.17,.29,-.31,-.08], '#fef3ad', col, .09);
    stroke(ctx, [0,-.43,0,.42], LIGHT, .10);
    stroke(ctx, [-.31,-.08,0,.04,.31,-.08], col, .08);
  }
  ctx.restore();
}

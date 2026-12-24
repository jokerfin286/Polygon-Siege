/**
 * Canvas-only silhouettes for the mobile allies. Coordinates are normalized to
 * the helper's existing radius: none of these shapes affect hitboxes or replay.
 * All geometry is in the caller's translated space; time=0 is the still pose.
 */
const HULL = '#102331';
const INSET = '#08131f';
const WHITE = '#f2fcff';
const STEEL = '#bccfdf';
const TAU = Math.PI * 2;

function shape(ctx: CanvasRenderingContext2D, xy: readonly number[], fill: string, edge?: string, width = .13) {
  ctx.beginPath();
  ctx.moveTo(xy[0], xy[1]);
  for (let i = 2; i < xy.length; i += 2) ctx.lineTo(xy[i], xy[i + 1]);
  ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  if (edge) { ctx.strokeStyle = edge; ctx.lineWidth = width; ctx.stroke(); }
}

function line(ctx: CanvasRenderingContext2D, xy: readonly number[], color: string, width = .12) {
  ctx.beginPath();
  ctx.moveTo(xy[0], xy[1]);
  for (let i = 2; i < xy.length; i += 2) ctx.lineTo(xy[i], xy[i + 1]);
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
}

function disk(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, fill: string, edge?: string, width = .13) {
  ctx.beginPath(); ctx.arc(x, y, radius, 0, TAU);
  ctx.fillStyle = fill; ctx.fill();
  if (edge) { ctx.strokeStyle = edge; ctx.lineWidth = width; ctx.stroke(); }
}

function arc(ctx: CanvasRenderingContext2D, r: number, a: number, b: number, color: string, width = .12) {
  ctx.beginPath(); ctx.arc(0, 0, r, a, b);
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
}

function core(ctx: CanvasRenderingContext2D, color: string, radius = .22) {
  disk(ctx, 0, 0, radius, INSET, color, .10);
  disk(ctx, 0, 0, radius * .4, WHITE);
}

/** Draw one allied unit, centered at (0,0), in world units. */
export function drawMobileHelper(
  ctx: CanvasRenderingContext2D, kind: number, r: number, rot: number, color: string, time: number, cd: number,
): void {
  if (!Number.isFinite(r) || r <= 0) return;
  const col = color || '#8ef7ff';
  const t = Number.isFinite(time) ? time : 0;
  const ready = t !== 0 && Number.isFinite(cd) && cd > .45;
  ctx.save();
  ctx.scale(r, r);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // A low-cost filled halo ties the mixed silhouettes to a common allied palette.
  const alpha = ctx.globalAlpha;
  ctx.globalAlpha = alpha * .12;
  disk(ctx, 0, 0, 1.37, col);
  ctx.globalAlpha = alpha;

  switch (kind) {
    case 1: { // Helper drone: broad swept-wing craft, central cockpit.
      ctx.rotate(rot + Math.PI / 2);
      shape(ctx, [0,-1.03, .38,-.3, .98,.45, .34,.31, 0,.79, -.34,.31, -.98,.45, -.38,-.3], HULL, col);
      line(ctx, [-.66,.35, -.28,.16], WHITE, .1);
      line(ctx, [.66,.35, .28,.16], WHITE, .1);
      core(ctx, col, .23);
      ctx.globalAlpha = alpha * (.72 + .23 * Math.sin(t * 7));
      disk(ctx, 0, .66, .10, col);
      break;
    }
    case 2: { // Ally Shape: a mini-core protected by four surrounding plates.
      ctx.rotate(t * 0.9);
      shape(ctx, [0,-.99, .33,-.55, .55,-.33, .99,0, .55,.33, .33,.55, 0,.99, -.33,.55, -.55,.33, -.99,0, -.55,-.33, -.33,-.55], HULL, col);
      arc(ctx, .66, -.56, .56, WHITE);
      arc(ctx, .66, Math.PI-.56, Math.PI+.56, WHITE);
      shape(ctx, [0,-.34, .34,0, 0,.34, -.34,0], INSET, col, .11);
      disk(ctx, 0, 0, .15, WHITE);
      break;
    }
    case 3: { // Laser Wasp: horned emitter with an elongated twin-pincer nose.
      ctx.rotate(rot + Math.PI / 2);
      shape(ctx, [0,-.86, .4,-.17, .47,.4, 0,.9, -.47,.4, -.4,-.17], HULL, col);
      const jaw = .06 * Math.sin(t * 6);
      line(ctx, [-.42,.25, -.87,-.1, -.62-jaw,-.88], col, .21);
      line(ctx, [.42,.25, .87,-.1, .62+jaw,-.88], col, .21);
      line(ctx, [0,-.64, 0,.38], WHITE, .18);
      disk(ctx, 0, .54, .12, INSET);
      break;
    }
    case 4: { // Cryo Mite: six-finned snowflake, not a plain triangle.
      ctx.rotate(t * .5);
      shape(ctx, [0,-1.08, .24,-.45, .94,-.54, .51,0, .94,.54, .24,.45, 0,1.08, -.24,.45, -.94,.54, -.51,0, -.94,-.54, -.24,-.45], HULL, col);
      ctx.strokeStyle = WHITE; ctx.lineWidth = .12;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = i * TAU / 6 - Math.PI / 2;
        ctx.moveTo(.18 * Math.cos(a), .18 * Math.sin(a));
        ctx.lineTo(.77 * Math.cos(a), .77 * Math.sin(a));
      }
      ctx.stroke(); disk(ctx, 0, 0, .21, INSET, col);
      break;
    }
    case 5: { // Ember Scout: three-flame silhouette, a hot central teardrop.
      const sway = .08 * Math.sin(t * 5);
      shape(ctx, [sway,-1.1, .23,-.53, .52,-.72, .79,-.08, .77,.45, .48,.82, 0,1, -.48,.82, -.77,.45, -.79,-.08, -.48,-.52, -.29,-.18], HULL, col, .16);
      shape(ctx, [sway,-.53, .39,.15, .26,.49, 0,.66, -.28,.49, -.39,.15], '#ffb37a');
      disk(ctx, 0, .30, .15, WHITE);
      break;
    }
    case 6: { // Spark Bug: electric bolt body between opposing contact pads.
      ctx.rotate(.10 * Math.sin(t * 3));
      shape(ctx, [-.22,-1.03, .61,-1.03, .18,-.21, .86,-.21, -.16,1.03, .04,.23, -.67,.23], HULL, col, .16);
      line(ctx, [.17,-.72, -.14,-.12, .36,-.12, -.04,.48], WHITE, .15);
      ctx.globalAlpha = alpha * (.68 + .28 * Math.sin(t * 9));
      disk(ctx, -.77,-.44, .12, col);
      disk(ctx, .75,.46, .12, col);
      break;
    }
    case 7: { // Medic Pod: an unmistakable white medical cross.
      shape(ctx, [-.31,-.96, .31,-.96, .31,-.32, .96,-.32, .96,.32, .31,.32, .31,.96, -.31,.96, -.31,.32, -.96,.32, -.96,-.32, -.31,-.32], HULL, col, .15);
      ctx.globalAlpha = alpha * (.84 + .12 * Math.sin(t * 3.4));
      ctx.fillStyle = WHITE;
      ctx.fillRect(-.14,-.63,.28,1.26); ctx.fillRect(-.63,-.14,1.26,.28);
      break;
    }
    case 8: { // Aegis Bit: heater shield silhouette with two nested plates.
      shape(ctx, [-.85,-.76, 0,-1.02, .85,-.76, .78,.20, .45,.70, 0,1.04, -.45,.7, -.78,.20], HULL, col, .15);
      line(ctx, [-.51,-.47, 0,-.64, .51,-.47, .44,.10, 0,.61, -.44,.10, -.51,-.47], WHITE, .12);
      const spread = .91 + .10 * Math.sin(t * 2.4);
      ctx.globalAlpha = alpha * .55;
      arc(ctx, 1.20, Math.PI * 1.5 - spread, Math.PI * 1.5 + spread, col, .11);
      break;
    }
    case 12: { // Pack Leader: two pointed ears, slanted eyes, tapered wolf muzzle.
      shape(ctx, [-.78,-1.02, -.27,-.67, .27,-.67, .78,-1.02, .86,-.29, .70,.34, .35,.61, .24,.95, -.24,.95, -.35,.61, -.70,.34, -.86,-.29], HULL, col, .14);
      line(ctx, [-.51,-.28, -.17,-.10], WHITE, .17);
      line(ctx, [.51,-.28, .17,-.10], WHITE, .17);
      shape(ctx, [-.28,.22, .28,.22, .18,.45, -.18,.45], col);
      // A tiny moving jaw accent without displacing the unit or its hitbox.
      line(ctx, [-.19,.63, 0,.72 + .045*Math.sin(t*7), .19,.63], STEEL, .09);
      break;
    }
    case 13: { // Stone Golem: heavy segmented plating and oversized block arms.
      shape(ctx, [-.55,-.88, .55,-.88, .68,-.58, .62,.57, .41,.90, -.41,.90, -.62,.57, -.68,-.58], HULL, col, .13);
      shape(ctx, [-.72,-.70, -.96,-.46, -.96,.45, -.72,.72, -.45,.42, -.45,-.42], '#273748', col, .13);
      shape(ctx, [.72,-.70, .96,-.46, .96,.45, .72,.72, .45,.42, .45,-.42], '#273748', col, .13);
      line(ctx, [-.32,-.48, .32,-.48], WHITE, .14);
      shape(ctx, [0,-.22, .26,.08, 0,.37, -.26,.08], INSET, col, .10);
      disk(ctx, 0,.06,.11 + .025*Math.sin(t*2.2), WHITE);
      break;
    }
    case 14: { // Light Prism: faceted crystal, a tall split rhombus.
      ctx.rotate(.14 * Math.sin(t*2.6));
      shape(ctx, [0,-1.15, .76,-.06, 0,1.15, -.76,-.06], HULL, col, .15);
      shape(ctx, [0,-1.0, 0,.96, -.62,-.06], '#36404d');
      line(ctx, [0,-1.02, 0,1.02], WHITE, .12);
      line(ctx, [-.68,-.06, 0,.24, .68,-.06], col, .12);
      ctx.globalAlpha = alpha * (.65 + .25*Math.sin(t*3));
      line(ctx, [-.93,-.33, -1.1,-.53], WHITE, .1);
      line(ctx, [.93,-.33, 1.1,-.53], WHITE, .1);
      break;
    }
    case 15: { // Collector Drone: U-shaped magnet, visibly open at one end.
      ctx.rotate(rot + Math.PI / 2);
      shape(ctx, [-.92,-.88, -.34,-.88, -.34,.02, -.20,.25, .20,.25, .34,.02, .34,-.88, .92,-.88, .92,.10, .72,.67, .25,.88, -.25,.88, -.72,.67, -.92,.10], HULL, col, .13);
      line(ctx, [-.87,-.61, -.4,-.61], WHITE, .19);
      line(ctx, [.4,-.61, .87,-.61], WHITE, .19);
      const lift = .09*Math.sin(t*4);
      shape(ctx, [0,-.65+lift, .14,-.49+lift, 0,-.33+lift, -.14,-.49+lift], WHITE);
      break;
    }
    case 16: { // Mortar Drone: round launcher well and triangular landing feet.
      const inset = ready ? .1 : .03;
      shape(ctx, [0,-1.05, .32,-.55, .77,-.40, 1.02,.52, .43,.51, 0,.95, -.43,.51, -1.02,.52, -.77,-.40, -.32,-.55], HULL, col, .13);
      disk(ctx, 0,0,.62, '#2b3947', col, .13);
      arc(ctx, .51, -.7,.72, WHITE, .13);
      disk(ctx, 0,0,.28+inset, INSET, WHITE, .12);
      disk(ctx, 0,0,.09, col);
      break;
    }
    default:
      disk(ctx, 0, 0, .7, HULL, col);
      core(ctx, col);
  }
  ctx.restore();
}

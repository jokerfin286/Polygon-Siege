import type { DisruptionField } from './disruption';
type Body = { x: number; y: number; r: number; hp: number; maxHp: number; flash: number; frozen: number; enraged: boolean };

function path(ctx: CanvasRenderingContext2D, points: number[]) {
  ctx.beginPath(); ctx.moveTo(points[0], points[1]);
  for (let i=2;i<points.length;i+=2) ctx.lineTo(points[i],points[i+1]);
  ctx.closePath();
}

/** Heavy six-arm crown with a dark split core, shared between game and Guide. */
export function paintDestroyer(ctx: CanvasRenderingContext2D, body: Body, time: number, health = true) {
  const color=body.frozen>0?'#8fe6ff':body.enraged?'#ff8eaa':'#d99cff';
  ctx.save();ctx.translate(body.x,body.y);ctx.scale(body.r,body.r);
  ctx.lineJoin='round';ctx.lineCap='round';
  ctx.fillStyle='#be64f31a';ctx.beginPath();ctx.arc(0,0,1.30,0,Math.PI*2);ctx.fill();
  for(let i=0;i<6;i++) {
    ctx.save();ctx.rotate(i*Math.PI/3+time*.12);
    path(ctx,[.45,-.20,.84,-.35,1.22,-.22,1.24,.22,.84,.35,.45,.20,.63,0]);
    ctx.fillStyle=body.flash>0?'#fff':'#30223e';ctx.strokeStyle=color;ctx.lineWidth=.055;ctx.fill();ctx.stroke();
    ctx.strokeStyle='#ffdcf9';ctx.lineWidth=.035;ctx.beginPath();ctx.moveTo(.87,-.16);ctx.lineTo(1.09,-.10);ctx.lineTo(1.09,.10);ctx.lineTo(.87,.16);ctx.stroke();ctx.restore();
  }
  ctx.fillStyle='#0a0817';ctx.strokeStyle=color;ctx.lineWidth=.07;
  path(ctx,[0,-.79,.65,-.48,.65,.48,0,.79,-.65,.48,-.65,-.48]);ctx.fill();ctx.stroke();
  ctx.strokeStyle='#ffe1f8';ctx.lineWidth=.075;ctx.beginPath();ctx.moveTo(0,-.49);ctx.lineTo(0,.15);ctx.stroke();
  ctx.fillStyle=color;ctx.beginPath();ctx.arc(0,.39,.058,0,Math.PI*2);ctx.fill();
  if(health){ctx.fillStyle='#07111d';ctx.fillRect(-1.1,-1.47,2.2,.09);ctx.fillStyle=color;ctx.fillRect(-1.1,-1.47,2.2*Math.max(0,Math.min(1,body.hp/body.maxHp)),.09);}
  ctx.restore();
}
export function paintDisruptionField(ctx: CanvasRenderingContext2D, field: DisruptionField, time: number) {
  const on=field.warning<=0; const c=on?'#e095ff':'#ffc675';
  ctx.save();ctx.globalCompositeOperation='source-over';ctx.translate(field.x,field.y);
  ctx.fillStyle=on?'#a334c62c':'#ffc67516';ctx.beginPath();ctx.arc(0,0,field.radius,0,Math.PI*2);ctx.fill();
  ctx.strokeStyle=c;ctx.lineWidth=on?3.5:2.7;
  if(!on)ctx.setLineDash([12,8]);
  ctx.beginPath();ctx.arc(0,0,field.radius,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);
  // Dashed warning vs solid active boundary remains legible in grayscale.
  ctx.strokeStyle=on?'#d89efa95':'#ffc67566';ctx.lineWidth=1.6;
  ctx.beginPath();ctx.arc(0,0,Math.max(0,field.radius-10),0,Math.PI*2);ctx.stroke();
  for(let i=0;i<8;i++){
    ctx.save();ctx.rotate(i*Math.PI/4+time*.10);ctx.beginPath();
    ctx.moveTo(field.radius-26,-7);ctx.lineTo(field.radius-17,0);ctx.lineTo(field.radius-26,7);
    ctx.stroke();ctx.restore();
  }
  ctx.restore();
}
export function paintSuppressedHelper(ctx: CanvasRenderingContext2D, radius: number) {
  ctx.save();ctx.globalAlpha=1;ctx.strokeStyle='#f8b3ff';ctx.lineWidth=2;
  ctx.beginPath();ctx.arc(0,0,radius+4,0,Math.PI*2);ctx.stroke();
  ctx.beginPath();ctx.moveTo(-radius*.9,radius*.9);ctx.lineTo(radius*.9,-radius*.9);ctx.stroke();ctx.restore();
}

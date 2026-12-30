type Body = {x:number;y:number;r:number;hp:number;maxHp:number;flash:number;frozen:number;enraged:boolean};
function tri(ctx:CanvasRenderingContext2D,r:number) {
  ctx.beginPath();
  for(let i=0;i<3;i++){const a=i*Math.PI*2/3-Math.PI/2;const x=r*Math.cos(a),y=r*Math.sin(a);if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}
  ctx.closePath();
}
/** A tessellated crown of independent-looking facets around one shared core. */
export function paintFractal(ctx:CanvasRenderingContext2D,b:Body,time:number,health=true){
  const c=b.frozen>0?'#9aeaff':b.enraged?'#ffcd79':'#67f0cd';
  ctx.save();ctx.translate(b.x,b.y);ctx.scale(b.r,b.r);ctx.lineJoin='round';
  ctx.fillStyle='#56e9c218';ctx.beginPath();ctx.arc(0,0,1.3,0,Math.PI*2);ctx.fill();
  ctx.save();ctx.rotate(time*.22);
  for(let i=0;i<3;i++){
    ctx.save();ctx.rotate(i*Math.PI*2/3);ctx.translate(0,-.82);
    tri(ctx,.46);ctx.fillStyle=b.flash>0?'#fff':'#153d3a';ctx.strokeStyle=c;ctx.lineWidth=.055;ctx.fill();ctx.stroke();
    ctx.rotate(Math.PI);tri(ctx,.24);ctx.fillStyle=c;ctx.fill();ctx.restore();
  }
  ctx.rotate(-time*.44);tri(ctx,.56);ctx.fillStyle='#071a24';ctx.strokeStyle=c;ctx.lineWidth=.075;ctx.fill();ctx.stroke();
  ctx.rotate(Math.PI);tri(ctx,.25);ctx.fillStyle='#ddfff3';ctx.fill();ctx.restore();
  if(health){ctx.fillStyle='#07111d';ctx.fillRect(-1.1,-1.47,2.2,.09);ctx.fillStyle=c;ctx.fillRect(-1.1,-1.47,2.2*Math.max(0,Math.min(1,b.hp/b.maxHp)),.09);}
  ctx.restore();
}

import { WINTER_CRYSTAL_GOAL } from '../src/game/winterEvent.ts';

// Test-only steering policy. It observes the same arena objects a player sees
// and returns normal WASD directions and an index into actual upgrade choices.
const critical=['secondwind','shieldmax','hp','regen','bossHunter','giant','dmg','multi','armor','rate','cd','leech'];
const attack=['multi','dmg','shieldmax','hp','regen','pierce','rate','cd','orbit','salvage','drone','armor','fire','shock','explode','companion','bastion','leech'];
const directions=[[0,0,''],[0,-1,'w'],[1,-1,'wd'],[1,0,'d'],[1,1,'sd'],[0,1,'s'],[-1,1,'sa'],[-1,0,'a'],[-1,-1,'wa']];
function priority(choice, g) {
  const stat=choice.def.stat;
  if(g.hp<g.maxHp*.6&&['hp','regen','shieldmax','armor'].includes(stat)) return -3;
  const j=critical.indexOf(stat);
  if(j>=0)return j;
  const i=attack.indexOf(stat);
  return i>=0?15+i:choice.def.kind==='shape'&&['square','pentagon','cross','hexagon','heptagon'].includes(choice.def.shape??choice.def.id)?12:choice.def.kind==='shape'?48:choice.def.kind==='weapon'?28:60;
}
export function chooseUpgrade(g) {
  return g.choices.reduce((best,c,i)=>priority(c,g)<priority(g.choices[best],g)?i:best,0);
}
export function winterKeys(g) {
  const distance=(x,y)=>Math.hypot(x-g.px,y-g.py);
  const local=g.enemies.filter(e=>e.active&&distance(e.x,e.y)<480);
  const short=[...g.pickups.filter(p=>p.active&&distance(p.x,p.y)<400&&(!p.heal||g.hp<g.maxHp*.87)),...(g.winterCrystals<WINTER_CRYSTAL_GOAL?g.winterDrops:[])];
  let target, top=Infinity;
  for(const p of short){
    const d=distance(p.x,p.y);
    const value=(p.heal&&g.hp<g.maxHp*.87)?4:(p.v===undefined&&g.winterCrystals<WINTER_CRYSTAL_GOAL)?2+Math.min(5,(p.value??1)/12):1+p.v*.04;
    const threat=local.reduce((cost,e)=>cost+Math.max(0,95-Math.hypot(p.x-e.x,p.y-e.y))*1.5,0);
    const cost=d/value+threat;
    if(cost<top){top=cost;target=p;}
  }
  if(!target) {
    const near=local.sort((a,b)=>distance(a.x,a.y)-distance(b.x,b.y))[0];
    const boss=g.enemies.find(e=>e.active&&e.def.boss);
    if(boss){
      const theta=Math.atan2(g.py-boss.y,g.px-boss.x)+.58;
      target={x:Math.max(120,Math.min(g.worldW-120,boss.x+260*Math.cos(theta))),
        y:Math.max(120,Math.min(g.worldH-120,boss.y+260*Math.sin(theta)))};
    } else if(near&&distance(near.x,near.y)>205) target=near;
  }
  const bolts=g.ebullets.filter(e=>e.active&&distance(e.x,e.y)<280);
  const hazards=g.hazards.filter(e=>e.active&&distance(e.x,e.y)<e.r+180);
  let move='',best=-Infinity;
  for(const [x,y,key] of directions) {
    const mag=Math.hypot(x,y)||1;
    const dx=x/mag,dy=y/mag;
    const step=key?Math.min(96,Math.max(35,target?distance(target.x,target.y):96)):0;
    const px=g.px+dx*step,py=g.py+dy*step;
    const wall=Math.min(px,py,g.worldW-px,g.worldH-py);
    if(wall<24)continue;
    let score=target?Math.hypot(target.x-g.px,target.y-g.py)-Math.hypot(target.x-px,target.y-py):0;
    for(const e of local){
      const d=Math.hypot(px-e.x,py-e.y);
      score-=Math.max(0,e.r+105-d)*(e.def.boss?2.8:1.75);
    }
    for(const e of hazards)score-=Math.max(0,e.r+35-Math.hypot(px-e.x,py-e.y))*2.2;
    for(const e of bolts){
      const d=Math.hypot(px-(e.x+e.vx*.2),py-(e.y+e.vy*.2));
      score-=Math.max(0,e.r+35-d)*1.25;
    }
    if(!target)score-=step/10;
    score-=Math.max(0,75-wall)*.55;
    if(score>best){best=score;move=key;}
  }
  return move;
}

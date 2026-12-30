import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, getBestCache, setBestCache } from '../src/game/engine.ts';
import { SHAPES, SHAPE_ORDER, UPGRADES, ENEMIES, CAMPAIGN_BOSS_IDS, WEAPONS } from '../src/game/defs.ts';
import { WINTER_BOSS } from '../src/game/winterEvent.ts';
import { POLAR_FORGER, EVIL_SANTA } from '../src/game/winterBosses.ts';
import { EVOLUTIONS } from '../src/game/buildEvolutions.ts';

function sceneGame(guide=true) {
  return new Game({getContext:()=>({setTransform(){}}),getBoundingClientRect:()=>({width:640,height:400})},()=>{},guide);
}
const tick = (g, scene, seconds) => { for(let i=0;i<seconds*60;i++)g.advanceGuide(1/60,scene); };
test('Guide is isolated: never changes persisted best, uses no result/checkpoint, cannot drive real run',()=>{
  const playing=sceneGame(false);
  assert.throws(()=>playing.prepareGuide({core:'circle'}),/isolated/);
  assert.throws(()=>playing.advanceGuide(1/60,{core:'circle'}),/isolated/);
  const old=getBestCache();setBestCache(987654);
  try {
    const g=sceneGame(), scene={core:'circle',enemy:'b_fractal',phase:2};
    g.prepareGuide(scene); let writes=0;g.onResult=()=>writes++;g.onCheckpoint=()=>{writes++;return true;};
    g.score=1e9;g.victory=true;g.checkpoint();g.finishRun(true);
    assert.equal(writes,0);assert.equal(getBestCache(),987654);
    tick(g,scene,15);assert.equal(getBestCache(),987654);
    assert.equal(playing.phase,'menu');assert.deepEqual(playing.owned,{});
  }finally{setBestCache(old);}
});
test('Every core and every weapon uses native fire/FX in the guide',()=>{
  const g=sceneGame();
  for(const core of SHAPE_ORDER){
    const scene={core};g.prepareGuide(scene);assert.equal(g.shapeId,core);assert.equal(g.weapons[0],SHAPES[core].weapon);
    tick(g,scene,1/60);
    assert(g.projs.some(p=>p.active)||g.fx.beams.some(p=>p.active)||g.fx.rings.some(p=>p.active)||g.orbitals.some(p=>p.active),core);
  }
  for(const weapon of Object.keys(WEAPONS)){
    const scene={core:'square',weapon};g.prepareGuide(scene);tick(g,scene,1/60);
    assert(g.projs.some(p=>p.active)||g.fx.beams.some(p=>p.active)||g.fx.rings.some(p=>p.active)||g.orbitals.some(p=>p.active),weapon);
  }
});
test('All twenty mastery cards compare the actual rank-one base with ranks 1–3',()=>{
  const g=sceneGame();
  const metrics={circleGyro:['rate','ricochet'],circleFlow:['speed','regen'],trianglePrism:['damage','width'],triangleSlip:['speed','crit'],squareBelt:['damage','pierce'],squareFortress:['hp','armor'],pentagonSeek:['projectileSpeed','damage'],pentagonVenom:['poison'],hexagonBurst:['count','rate'],hexagonGuard:['hp','guards'],heptagonRelay:['jumps','jumpRange'],heptagonCharge:['damage','shield'],octagonSiege:['damage','radius'],octagonTreads:['speed','armor'],diamondLens:['damage','width'],diamondDrift:['speed','crit'],starSwarm:['count'],starFlare:['projectileSpeed','radius'],crossResonance:['radius','rate'],crossSanctuary:['hp','regen']};
  const cards=UPGRADES.filter(u=>u.forShape);assert.equal(cards.length,20);
  for(const card of cards){
    g.prepareGuide({core:card.forShape});let before=g.guideMasteryStats();
    for(let rank=1;rank<=3;rank++){
      const scene={core:card.forShape,cards:[{id:card.id,rank}],effect:card.id};
      g.prepareGuide(scene);
      assert.equal(g.owned[card.id],rank);
      const after=g.guideMasteryStats();
      for(const metric of metrics[card.id])assert(after[metric]>before[metric],card.id+' '+metric+' rank '+rank);
      tick(g,scene,1);before=after;
    }
  }
  g.prepareGuide({core:'hexagon',cards:[{id:'hexagonBurst',rank:3}]});
  assert.equal(g.guideMasteryStats().count,12);
  g.prepareGuide({core:'cross',cards:[{id:'crossSanctuary',rank:3}]});
  assert.equal(g.guideMasteryStats().hp,255);assert.equal(g.guideMasteryStats().regen,3);
  g.prepareGuide({core:'circle',cards:[{id:'circleGyro',rank:3}]});
  assert.equal(g.guideMasteryStats().ricochet,3);
});
test('All enemies, twelve campaign bosses and event phases produce live scenes',()=>{
  const g=sceneGame();
  for(const id of Object.keys(ENEMIES).filter(k=>k!=='distorter_node')){
    for(const phase of ENEMIES[id].boss?[1,2]:[1]){
      const scene={core:'circle',enemy:id,phase};
      g.prepareGuide(scene);assert(g.enemies.some(e=>e.active&&e.def.id===id));assert.equal(g.weapons.length,0);
      tick(g,scene,4);
      assert(g.enemies.some(e=>e.active&&e.def.id===id),id);
      assert.equal(g.riftField,null);
    }
  }
  assert.equal(CAMPAIGN_BOSS_IDS.length,12);
  for(const [boss,max] of [[WINTER_BOSS,2],[POLAR_FORGER,2],[EVIL_SANTA,3]]){
    for(let phase=1;phase<=max;phase++){
      const scene={core:'circle',enemy:boss.id,phase,winter:true};
      g.prepareGuide(scene);assert.equal(g.winterBossPhase,phase);
      tick(g,scene,3);assert.equal(g.winterBossPhase,phase);
    }
  }
});
test('All seven published evolutions can be staged using the actual owned pair',()=>{
  const g=sceneGame();
  for(const e of EVOLUTIONS){
    const scene={core:'circle',effect:e.id,cards:e.cards.map(id=>({id,rank:1}))};
    g.prepareGuide(scene);for(const id of e.cards)assert.equal(g.owned[id],1);
    tick(g,scene,4);
  }
});

test('Every upgrade either has a valid native demonstration or is explicitly non-visual',async()=>{
  const {guideUpgradeScene,guideHasScene}=await import('../src/game/guideScenes.ts');
  const g=sceneGame();let count=0, passive=0;
  for(const u of UPGRADES){
    if(!guideHasScene(u)){passive++;continue;}
    const {scene,req}=guideUpgradeScene(u,u.max);
    g.prepareGuide(scene);
    for(const id of req) if(id!=='w_laser') assert(g.owned[id]>0,u.id+' missing '+id);
    if(u.kind==='weapon')assert.equal(g.weapons[0],u.weapon,u.id);
    else if(u.kind==='shape')assert.equal(g.shapeId,u.shape,u.id);
    else assert.equal(g.owned[u.id],u.max,u.id);
    tick(g,scene,1.4);
    count++;
  }
  assert.equal(count+passive,UPGRADES.length);assert.equal(passive,5);
  console.log('catalog coverage:', count,'native scenes,',passive,'non-visual effects');
});

test('Staged evolution previews actually trigger native conditional mechanics',()=>{
  const g=sceneGame();
  function prepare(id){const e=EVOLUTIONS.find(e=>e.id===id);const s={core:'circle',effect:id,cards:e.cards.map(id=>({id,rank:1}))};g.prepareGuide(s);return s;}
  let s=prepare('cold-circuit'),transfer=false;
  for(let i=0;i<60;i++){g.advanceGuide(1/60,s);transfer ||= g.enemies.some(e=>e.active&&e.frozen>0&&e.cryoFrozen===0);}
  assert(transfer,'freeze transfers visibly');
  s=prepare('reserve-circuit');const start=g.shieldT;tick(g,s,.5);assert(g.shieldT>start+.5,'medic advances charge beyond elapsed');
  s=prepare('defense-perimeter');tick(g,s,.2);
  assert(g.projs.some(p=>p.active&&p.vx<0),'turret fires left toward closest player threat');
  s=prepare('medevac');let drawn=false;for(let i=0;i<60;i++){g.advanceGuide(1/60,s);drawn ||= g.fx.beams.some(b=>b.active&&b.color==='#8affc0');}
  assert(drawn,'medevac draws native health pickup beam');
  s=prepare('cover-fire');tick(g,s,.2);
  assert(g.fx.rings.some(r=>r.active&&r.x>g.px+100),'mortar explosion around golem threat');
  s=prepare('seeking-path');let steered=false;
  for(let i=0;i<80;i++){g.advanceGuide(1/60,s);steered ||= g.projs.some(p=>p.active&&p.hits.length===1&&p.vy>10);}
  assert(steered,'pierced disk actually steers toward the next target');
  s=prepare('emergency-barrier');let pulse=false;for(let i=0;i<90;i++){g.advanceGuide(1/60,s);pulse ||= g.fx.rings.some(r=>r.active&&r.color==='#9df7de');}
  assert(pulse,'losing shield fires actual panic pulse');
});

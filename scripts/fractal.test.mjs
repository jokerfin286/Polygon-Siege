import test from 'node:test';
import assert from 'node:assert/strict';
import { headlessGame, replayAdminAware } from '../server/replay.mjs';
import { CAMPAIGN_BOSS_IDS, DESTROYER_CAMPAIGN_BOSS_IDS, FRACTAL_ID } from '../src/game/defs.ts';
import { fractalPattern, triangleHits, patternHits } from '../src/game/bossPatterns.ts';
import { winterMath } from '../src/game/winterMath.ts';
import { buildStartConfig,newMeta } from '../src/game/meta.ts';
import { buildMainRules,destroyerMainRules,adminTestRules,RunLog,command,hz,encodeAdminTestAction,decodeAdminTestAction } from '../src/ranking/run.ts';
const config=buildStartConfig(newMeta());
function setup(rules=buildMainRules,winter=false,guest=false){
  const g=headlessGame();g.applyMeta(config);g.reset(guest?undefined:{runId:'fractal-qa',seed:573,rules},winter,undefined,guest);return g;
}
function order(g){const ids=[];for(let i=0;i<g.campaignBossIds.length;i++){const b=g.spawnBoss();ids.push(b.def.id);g.killEnemy(b);g.bossCount++;}return ids;}
function turn(g,b,dt){g.updateSpecialEnemy(b,dt,b.speed,-1,0,350);}
function encounter(g){const b=g.spawnEnemy(FRACTAL_ID,g.px+350,g.py,1);assert.ok(b);b.atkT=0;turn(g,b,0);assert.equal(b.pattern.kind,'fractal');return b;}

test('Fractal is encounter nine in rules 15, with old roster/order, guest, admin indices and winter isolation',()=>{
  const old=setup(destroyerMainRules),current=setup();
  assert.deepEqual(old.campaignBossIds,DESTROYER_CAMPAIGN_BOSS_IDS);
  assert.deepEqual(current.campaignBossIds,CAMPAIGN_BOSS_IDS);
  const a={kind:'boss',index:11};assert.deepEqual(decodeAdminTestAction(encodeAdminTestAction(a)),a);
  assert.equal(old.applyAdminTestAction(a),false);assert.equal(old.spawnEnemy(FRACTAL_ID,100,100,1),undefined);
  assert.equal(setup(buildMainRules,true).spawnEnemy(FRACTAL_ID,100,100,1),undefined);
  assert.ok(setup(buildMainRules,false,true).campaignBossIds.includes(FRACTAL_ID));
  const before=order(old),after=order(current);
  assert.equal(after[8],FRACTAL_ID);assert.equal(new Set(after).size,12);
  assert.deepEqual(after.filter(id=>id!==FRACTAL_ID),before);
  current.endless=true;assert.equal(new Set(order(current)).size,12);
});
test('fixed triangles respect interior, edge/radius, leave navigable gaps in both phases and are deterministic',()=>{
  const tile=[{x:0,y:0},{x:100,y:0},{x:0,y:100}];
  assert.ok(triangleHits(tile,20,20,0));assert.ok(triangleHits(tile,50,50,0));
  assert.ok(!triangleHits(tile,50,-10,9));assert.ok(triangleHits(tile,50,-10,10));
  for(const phase2 of [false,true])for(const a of [0,.5,1.3,2,3.8]){
    const p=fractalPattern(500,500,a,phase2,winterMath);
    assert.deepEqual(p,fractalPattern(500,500,a,phase2,winterMath));
    assert.equal(p.tiles.length,phase2?7:4);
    assert.ok(patternHits(p,500,500,14));
    let safe=0;
    for(let i=0;i<36;i++){const th=i*Math.PI/18;safe+=!patternHits(p,500+90*Math.cos(th),500+90*Math.sin(th),22);}
    assert.ok(safe>=12,'safe positions around central triangle');
    assert.ok(!patternHits(p,800,500,22));
    for(const t of p.tiles){const x=t.reduce((s,v)=>s+v.x,0)/3,y=t.reduce((s,v)=>s+v.y,0)/3;assert.ok(patternHits(p,x,y,0));}
  }
});
test('locked harmless warning, one hit, safe gap, phase two cancels previous warning, no duplicate reward',()=>{
  const g=setup(),b=encounter(g);
  let hits=0;g.hurtPlayer=()=>hits++;
  const p=b.pattern,origin=[g.px,g.py],seed=g.seed;
  turn(g,b,1.4);assert.equal(hits,0);assert.equal(b.pattern,p);assert.equal(g.seed,seed);
  g.px+=300;turn(g,b,.06);assert.equal(hits,0);assert.equal(b.pattern,undefined);
  [g.px,g.py]=origin;b.atkT=0;turn(g,b,0);turn(g,b,1.46);assert.equal(hits,1);
  turn(g,b,.1);assert.equal(hits,1);
  b.atkT=0;turn(g,b,0);const first=b.pattern;
  b.hp=b.maxHp*.49;g.updateEnemies(1/60);
  assert.equal(b.pattern,undefined);assert.equal(hits,1);
  b.atkT=0;turn(g,b,0);assert.notEqual(b.pattern,first);assert.equal(b.pattern.tiles.length,7);
  assert.equal(g.enemies.filter(e=>e.active&&e.def.boss).length,1);
  turn(g,b,1.66);assert.equal(hits,2);
  const kills=g.kills,score=g.score;g.killEnemy(b);assert.equal(g.kills,kills+1);assert.ok(g.score>score);
  const after=g.score;g.killEnemy(b);assert.equal(g.score,after);
});
test('Rift suspends the exact cast and pool reuse clears it',()=>{
  const g=setup(),b=encounter(g),p=b.pattern,remaining=b.windup;
  g.riftStatus='portal';g.enterRift();assert.ok(!g.enemies.some(e=>e.active&&e.def.id===FRACTAL_ID));
  g.completeRift();assert.equal(b.pattern,p);assert.equal(b.windup,remaining);
  g.killEnemy(b);const e=g.spawnEnemy('ecircle',g.px+200,g.py,1);assert.equal(e.pattern,undefined);
});
test('native private journal sees actual fractal cast/detonation and exact authorized server replay',()=>{
  const ticket={runId:'fractal-native-qa',seed:573,rules:buildMainRules,adminAllowed:true,adminRules:adminTestRules};
  const g=headlessGame();g.applyMeta(config);g.reset(ticket);const log=new RunLog(ticket);let result;
  g.onResult=r=>result=r;
  assert.ok(log.adminAction(g,{kind:'immortality',enabled:true}));
  assert.ok(log.adminAction(g,{kind:'boss',index:11}));
  let warning=false,detonated=false;
  for(let n=0;n<1800;n++){
    while(g.phase==='levelup'){log.record(command.pick);g.pick(g.choices[0].key);}
    log.frame(g,1/hz);
    const b=g.enemies.find(e=>e.active&&e.def.id===FRACTAL_ID);
    warning ||= b?.pattern?.kind==='fractal';
    detonated ||= warning&&!!b&&!b.pattern&&b.atkT>1;
    if(warning&&detonated)break;
  }
  assert.ok(warning&&detonated);
  assert.ok(log.adminAction(g,{kind:'finish'}));
  const proof=log.proof(result);assert.deepEqual(replayAdminAware(ticket,config,proof,true,adminTestRules)?.outcome,proof.outcome);
  assert.equal(replayAdminAware(ticket,config,proof,false),null);
});

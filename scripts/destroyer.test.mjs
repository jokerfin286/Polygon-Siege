import test from 'node:test';
import assert from 'node:assert/strict';
import { headlessGame, replayAdminAware } from '../server/replay.mjs';
import { DESTROYER_CAMPAIGN_BOSS_IDS as CAMPAIGN_BOSS_IDS,MIMIC_CAMPAIGN_BOSS_IDS,DESTROYER_ID,UPGRADES } from '../src/game/defs.ts';
import { destroyerField, isDisrupted, fieldContains } from '../src/game/disruption.ts';
import { buildStartConfig,newMeta } from '../src/game/meta.ts';
import { destroyerMainRules as buildMainRules,mimicMainRules,adminTestRules,RunLog,command,hz,encodeAdminTestAction,decodeAdminTestAction } from '../src/ranking/run.ts';
const config=buildStartConfig(newMeta());
function setup(rules=buildMainRules,cards=[],winter=false,guest=false){
  const g=headlessGame();g.applyMeta(config);g.reset(guest?undefined:{runId:'destroyer-qa',seed:573,rules},winter,undefined,guest);
  for(const id of cards){const d=UPGRADES.find(x=>x.id===id);assert.ok(d,id);g.applyUpgrade(d);}
  return g;
}
function encounter(g=setup()){
  const b=g.spawnEnemy(DESTROYER_ID,g.px+380,g.py,1);assert.ok(b);
  b.atkT=0;g.updateSpecialEnemy(b,0,b.speed,-1,0,380);
  assert.ok(g.disruptionField);return b;
}
function turn(g,b,dt){g.updateSpecialEnemy(b,dt,b.speed,-1,0,380);}
function activate(g,b){turn(g,b,b.disruption.warning+.01);assert.equal(b.disruption.warning,0);}
function order(g){const ids=[];for(let i=0;i<g.campaignBossIds.length;i++){const b=g.spawnBoss();ids.push(b.def.id);g.killEnemy(b);g.bossCount++;}return ids;}

test('Destroyer is campaign encounter seven under latest rules only, with unchanged earlier order and admin encoding',()=>{
  const old=setup(mimicMainRules),current=setup();
  assert.deepEqual(old.campaignBossIds,MIMIC_CAMPAIGN_BOSS_IDS);
  assert.equal(old.spawnEnemy(DESTROYER_ID,100,100,1),undefined);
  assert.equal(setup(buildMainRules,[],true).spawnEnemy(DESTROYER_ID,100,100,1),undefined);
  assert.ok(setup(buildMainRules,[],false,true).campaignBossIds.includes(DESTROYER_ID));
  const before=order(old),after=order(current);
  assert.equal(after[6],DESTROYER_ID);assert.equal(new Set(after).size,11);
  assert.deepEqual(after.filter(id=>id!==DESTROYER_ID),before);
  current.endless=true;assert.equal(new Set(order(current)).size,11);
  const a={kind:'boss',index:10};assert.deepEqual(decodeAdminTestAction(encodeAdminTestAction(a)),a);
  assert.equal(old.applyAdminTestAction(a),false);
  assert.deepEqual(current.campaignBossIds,CAMPAIGN_BOSS_IDS);
});
test('warning is fixed and harmless; one boundary-respecting pulse, timed active field and enlarged fresh phase two',()=>{
  const g=setup(),b=encounter(g);
  let hits=0;g.hurtPlayer=()=>hits++;
  const f=b.disruption,origin=[f.x,f.y];assert.equal(f.radius,145);
  turn(g,b,1.4);assert.equal(hits,0);assert.ok(!isDisrupted(f,f.x,f.y));
  g.px+=220;turn(g,b,.04);assert.equal(hits,0);
  assert.equal(f.warning>0,true);
  g.px=origin[0];turn(g,b,.02);assert.equal(hits,1);
  assert.deepEqual([f.x,f.y],origin);assert.ok(isDisrupted(f,f.x+f.radius,f.y));
  assert.ok(!isDisrupted(f,f.x+f.radius+1,f.y));assert.ok(fieldContains(f,f.x+f.radius+g.pr,f.y,g.pr));
  turn(g,b,1);assert.equal(hits,1);assert.ok(f.active>0);
  b.hp=b.maxHp*.49;g.updateEnemies(1/60);
  assert.equal(g.disruptionField,undefined);assert.equal(f.active,0);assert.equal(hits,1);
  b.atkT=0;turn(g,b,0);const second=b.disruption;
  assert.equal(second.radius,185);assert.equal(second.warning,1.65);assert.equal(second.active,3);
  activate(g,b);assert.equal(hits,2);turn(g,b,3.01);assert.equal(g.disruptionField,undefined);assert.equal(hits,2);
});
test('suppressed medics, shield, collector, mortar, turret and beacon keep lives/normal actions; recovery outside is immediate',()=>{
  const g=setup(buildMainRules,['healDrone','shieldDrone','tractorDrone','mortarDrone','turret','beacon']);
  g.updateHelpers(0);
  for(const h of g.helpers)if(h.active){h.x=g.px;h.y=g.py;h.cd=0;}
  const t=g.freeHelper();Object.assign(t,{active:true,kind:0,x:g.px,y:g.py,cd:0,life:10,dmg:9,rot:0});
  const enemy=g.spawnEnemy('esquare',g.px+300,g.py,100);
  const b=encounter(g);g.hp=g.maxHp-30;g.shield=0;
  const item=g.pickups[0];Object.assign(item,{active:true,heal:false,x:g.px+g.stats.pickup+110,y:g.py,v:10,vx:0,vy:0,life:10});
  const beforeHP=g.hp;
  g.updateHelpers(0);assert.ok(g.hp>beforeHP,'warning has no suppression');
  g.hp=g.maxHp-30;g.shield=0;for(const h of g.helpers)if(h.active)h.cd=0;
  for(const p of g.projs)p.active=false;item.vx=item.vy=0;
  g.hurtPlayer=()=>{};activate(g,b);
  const hp=g.hp,life=t.life,cd=[...g.wcd],ehp=enemy.hp;
  g.updateHelpers(.01);
  assert.equal(g.hp,hp);assert.equal(g.shield,0);assert.equal(item.vx,0);
  assert.equal(g.projs.filter(p=>p.active).length,0);assert.equal(enemy.hp,ehp);
  assert.deepEqual(g.wcd,cd);assert.ok(t.active&&t.life<life);assert.equal(t.cd,0);
  assert.ok(g.helpers.some(h=>h.active&&h.kind===7&&(h.x!==g.px||h.y!==g.py)),'drone still moves');
  // Same ready actions resume when field no longer overlaps them.
  b.disruption.x+=600;g.updateHelpers(0);
  assert.ok(g.hp>hp);assert.equal(g.shield,1);assert.ok(item.vx!==0);
  assert.ok(g.projs.some(p=>p.active));assert.ok(t.cd>0);
});
test('golem does not intercept during suppression; destruction, pool reuse and Rift remove active field from current arena',()=>{
  const g=setup(buildMainRules,['golem']);g.updateHelpers(0);
  const h=g.helpers.find(h=>h.active&&h.kind===13);h.x=g.px+80;h.y=g.py;
  const b=encounter(g);g.hurtPlayer=()=>{};activate(g,b);
  function shoot(){const bullet=g.ebullets[0];Object.assign(bullet,{active:true,x:h.x,y:h.y,vx:0,vy:0,r:4,dmg:1,life:1,color:'#f00',kind:0});g.updateEBullets(0);return bullet.active;}
  assert.equal(shoot(),true);
  const field=b.disruption;g.riftStatus='portal';g.enterRift();
  assert.equal(g.disruptionField,undefined);assert.ok(field.active>0);
  g.completeRift();assert.equal(g.disruptionField,field);assert.equal(shoot(),true);
  g.killEnemy(b);assert.equal(field.active,0);assert.equal(g.disruptionField,undefined);assert.equal(shoot(),false);
  const replacement=g.spawnEnemy('ecircle',g.px+200,g.py,1);assert.equal(replacement.disruption,undefined);
});
test('core weapon, orbital guards and existing projectiles remain active inside suppression',()=>{
  const g=setup(buildMainRules,['orbit']);const b=encounter(g);
  g.hurtPlayer=()=>{};activate(g,b);
  g.updateOrbitals(0);
  const guard=g.orbitals.find(o=>o.active&&o.kind===0);assert.ok(guard);
  assert.ok(fieldContains(b.disruption,guard.x,guard.y));
  const foe=g.spawnEnemy('esquare',guard.x,guard.y,100);
  const hp=foe.hp;g.updateOrbitals(0);assert.ok(foe.hp<hp);
  const seed=g.seed;g.wcd[0]=0;g.updateWeapons(0);
  assert.ok(g.projs.some(p=>p.active),'native weapon still fires');
  assert.notEqual(g.seed,seed);
});
test('native private journal observes real helper suppression and verifies exact server replay',()=>{
  const ticket={runId:'destroyer-native-qa',seed:178,rules:buildMainRules,adminAllowed:true,adminRules:adminTestRules};
  const g=headlessGame();g.applyMeta(config);g.reset(ticket);const log=new RunLog(ticket);let result;
  g.onResult=r=>result=r;
  assert.ok(log.adminAction(g,{kind:'immortality',enabled:true}));
  // Existing deterministic native choices, no synthetic upgrades or positions.
  for(const id of ['focus','healDrone','shieldDrone']){
    assert.ok(log.adminAction(g,{kind:'upgrade'}));
    const i=g.choices.findIndex(x=>x.def.id===id);assert.ok(i>=0,id);log.record(command.pick+i);g.pick(g.choices[i].key);
  }
  assert.ok(log.adminAction(g,{kind:'boss',index:10}));
  let warning=false,disabled=false,recovered=false;
  for(let n=0;n<1800;n++){
    while(g.phase==='levelup'){log.record(command.pick);g.pick(g.choices[0].key);}
    log.frame(g,1/hz);
    const f=g.disruptionField;
    warning ||= !!f&&f.warning>0;
    disabled ||= g.helpers.some(h=>h.active&&h.kind===7&&g.isHelperDisrupted(h));
    recovered ||= disabled&&!g.helpers.some(h=>h.active&&h.kind===7&&g.isHelperDisrupted(h));
    if(warning&&disabled&&recovered)break;
  }
  assert.ok(warning&&disabled&&recovered);
  assert.ok(log.adminAction(g,{kind:'finish'}));
  const proof=log.proof(result);assert.deepEqual(replayAdminAware(ticket,config,proof,true,adminTestRules)?.outcome,proof.outcome);
  assert.equal(replayAdminAware(ticket,config,proof,false),null);
});

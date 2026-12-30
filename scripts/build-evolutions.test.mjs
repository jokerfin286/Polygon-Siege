import test from 'node:test';
import assert from 'node:assert/strict';
import { headlessGame, replayAdminAware, replay } from '../server/replay.mjs';
import { UPGRADES } from '../src/game/defs.ts';
import { activeEvolutions, offeredEvolutions } from '../src/game/buildEvolutions.ts';
import { buildStartConfig, newMeta } from '../src/game/meta.ts';
import { buildMainRules, riftMainRules, adminTestRules, RunLog, command, hz } from '../src/ranking/run.ts';
const config = buildStartConfig(newMeta());
const def = id => UPGRADES.find(d => d.id === id);
function setup(rules=buildMainRules, cards=['mine','dash'], winter=false, guest=false) {
  const g=headlessGame();g.applyMeta(config);
  g.reset(guest?undefined:{runId:'retreat-qa',seed:42,rules},winter,undefined,guest);
  for(const id of cards)g.applyUpgrade(def(id));
  g.keys.add('d');g.pvx=100;g.mineT=.06;
  return g;
}
function dash(g) {
  g.tryDash();g.updatePlayer(1/60);
  return [g.px,g.py];
}
function ticks(g,n=5) {
  for(let i=0;i<n;i++){g.dashT-=1/60;g.updatePlayer(1/60);}
}
const mines=g=>g.mines.filter(m=>m.active);
test('Mine plus dash uses the unchanged native mine placement and offers no evolution',()=>{
  const current=setup(),legacy=setup(riftMainRules);
  const origin=dash(current);dash(legacy);
  ticks(current);ticks(legacy);
  const [a]=mines(current),[b]=mines(legacy);
  assert.equal(mines(current).length,1);assert.equal(mines(legacy).length,1);
  assert.notDeepEqual([a.x,a.y],origin);
  assert.deepEqual([a.x,a.y,a.dmg,a.r,a.armed,a.source,current.mineT],[b.x,b.y,b.dmg,b.r,b.armed,b.source,legacy.mineT]);
  assert.equal(current.seed,legacy.seed);
  assert.deepEqual(activeEvolutions(current.owned),[]);
  assert.deepEqual(offeredEvolutions('dash',{mine:3}),[]);
  let state;current.onState=v=>state=v;current.push();
  assert.deepEqual(state.build.evolutions,[]);
  assert.equal(state.build.slots.length,2);assert.equal(state.build.limit,6);
});

function coldFixture(rules=buildMainRules, cards=['frostDrone','shockDrone'], winter=false) {
  const g=setup(rules,cards,winter);
  g.updateHelpers(0);
  for(const h of g.helpers)if(h.active){h.x=g.px;h.y=g.py;h.cd=10;}
  return g;
}
function freezeTargets(g, second='esquare'){
  const first=g.spawnEnemy('esquare',g.px+70,g.py,100);
  const target=g.spawnEnemy(second,g.px+230,g.py,100);
  assert.ok(first&&target);
  return [first,target];
}
function helperFire(g, kind){
  const h=g.helpers.find(h=>h.active&&h.kind===kind);assert.ok(h);
  for(const x of g.helpers)if(x.active)x.cd=10;
  h.cd=0;g.updateHelpers(0);
}
test('Cold Circuit transports only a direct Cryo Mite freeze through the existing Spark Bug second hit',()=>{
  const results=[];
  for(const rules of [riftMainRules,buildMainRules]){
    const g=coldFixture(rules);
    const [first,second]=freezeTargets(g);
    helperFire(g,4);
    assert.equal(first.frozen,.55);
    assert.equal(first.cryoFrozen,rules===buildMainRules?.55:0);
    helperFire(g,6);
    assert.equal(second.frozen,rules===buildMainRules?.35:0);
    assert.equal(second.cryoFrozen,0,'a transferred status cannot itself become a Cryo source');
    results.push([first.hp,second.hp,g.seed,g.helpers.find(h=>h.active&&h.kind===6).cd]);
  }
  assert.deepEqual(results[0],results[1],'no extra damage, shots, random draws or recharge');
});
test('Cold Circuit caps remaining freeze, preserves stronger status, weakens boss transfer and excludes unrelated ice',()=>{
  for(const [remaining, prior, tags, expected] of [
    [.19,0,true,.19],[.55,.9,true,.9],[.55,0,false,0],[0,0,true,0]
  ]){
    const g=coldFixture();const [a,b]=freezeTargets(g);
    a.frozen=remaining;a.cryoFrozen=tags?remaining:0;b.frozen=prior;
    helperFire(g,6);assert.equal(b.frozen,expected);
  }
  const g=coldFixture();const [a,b]=freezeTargets(g,'b_prism');
  a.frozen=a.cryoFrozen=.55;helperFire(g,6);
  assert.ok(b.def.boss);assert.equal(b.frozen,.35*.4);
});
test('Cold Circuit rejects missing pair, winter, out-of-range and stale/recycled source marks',()=>{
  for(const [cards,winter] of [[['shockDrone'],false],[['frostDrone','shockDrone'],true]]){
    const g=coldFixture(buildMainRules,cards,winter);const [a,b]=freezeTargets(g);
    a.frozen=a.cryoFrozen=.55;helperFire(g,6);assert.equal(b.frozen,0);
  }
  const g=coldFixture();const [a,b]=freezeTargets(g);
  a.frozen=a.cryoFrozen=.55;b.x+=30;
  helperFire(g,6);assert.equal(b.hp,b.maxHp);
  g.withdrawBuildCard(def('frostDrone'));assert.equal(a.cryoFrozen,0);
  a.cryoFrozen=.55;g.killEnemy(a);
  const recycled=g.spawnEnemy('esquare',g.px,g.py,100);assert.equal(recycled.cryoFrozen,0);
});
test('Cold Circuit source decays in game time and withdrawal clears a suspended arena',()=>{
  const g=coldFixture();const [a]=freezeTargets(g);helperFire(g,4);
  g.updateEnemies(.1);assert.ok(Math.abs(a.cryoFrozen-.45)<1e-8);
  g.suspendedArena=g.snapshotArena();g.enemies=[g.blankEnemy()];
  g.enemies[0].cryoFrozen=.4;g.withdrawBuildCard(def('frostDrone'));
  assert.equal(g.enemies[0].cryoFrozen,0);assert.equal(a.cryoFrozen,0);
});
test('Evolution registry can show both pairs, excludes outgoing or already owned upgrades, and clears on replacement',()=>{
  const owned={mine:1,dash:1,frostDrone:2,shockDrone:1};
  assert.deepEqual(activeEvolutions(owned),['cold-circuit']);
  assert.deepEqual(offeredEvolutions('shockDrone',{frostDrone:2}).map(e=>e.id),['cold-circuit']);
  assert.deepEqual(offeredEvolutions('shockDrone',{frostDrone:2},'frostDrone'),[]);
  assert.deepEqual(offeredEvolutions('frostDrone',owned),[]);
  assert.deepEqual(activeEvolutions({...owned,shockDrone:0}),[]);
});
test('A native journal activating Cold Circuit in a real fight replays through the same engine',()=>{
  const ticket={runId:'cold-native-qa',seed:19,rules:buildMainRules,adminAllowed:true,adminRules:adminTestRules};
  const g=headlessGame();g.applyMeta(config);g.reset(ticket);
  const log=new RunLog(ticket);let result;
  g.onResult=r=>result=r;
  assert.ok(log.adminAction(g,{kind:'immortality',enabled:true}));
  // Same deterministic native choices as play, no state injection.
  for(const id of ['haste','tractorDrone','shockDrone','crit','shockpow','frostDrone']){
    assert.ok(log.adminAction(g,{kind:'upgrade'}));
    const i=g.choices.findIndex(c=>c.def.id===id);assert.ok(i>=0);
    log.record(command.pick+i);g.pick(g.choices[i].key);
  }
  let transferred=false;
  for(let i=0;i<7200&&!transferred;i++){
    if(g.phase==='levelup'){
      log.record(command.pick);g.pick(g.choices[0].key);
    }
    log.frame(g,1/hz);
    transferred=g.enemies.some(e=>e.active&&e.frozen>0&&e.cryoFrozen===0&&e.def.boss!==true);
  }
  assert.ok(transferred,'real drone hits must produce a transferred freeze');
  while(g.phase==='levelup'){log.record(command.pick);g.pick(g.choices[0].key);}
  assert.ok(log.adminAction(g,{kind:'finish'}));
  const proof=log.proof(result);assert.ok(proof);
  assert.deepEqual(replayAdminAware(ticket,config,proof,true,adminTestRules)?.outcome,proof.outcome);
});

test('Reserve Circuit advances a missing shield only on otherwise wasted Medic Pod pulses',()=>{
  const results=[];
  for(const rules of [riftMainRules,buildMainRules]){
    const g=coldFixture(rules,['healDrone','shieldDrone']);
    g.shield=0;g.shieldT=2;g.hp=g.maxHp;
    helperFire(g,7);
    assert.ok(Math.abs(g.shieldT-(rules===buildMainRules?2.35:2))<1e-8);
    assert.equal(g.shield,0,'only the normal shield recharge grants a charge');
    assert.equal(g.hp,g.maxHp);
    results.push([g.seed,g.helpers.find(h=>h.active&&h.kind===7).cd,g.shieldMax]);
  }
  assert.deepEqual(results[0],results[1]);
});
test('Reserve Circuit neither overheals nor adds charge at full shield or past the threshold',()=>{
  const g=coldFixture(buildMainRules,['healDrone','shieldDrone']);
  g.shield=0;g.shieldT=2;g.hp=g.maxHp-1;helperFire(g,7);
  assert.equal(g.hp,g.maxHp);assert.equal(g.shieldT,2);
  g.shield=g.shieldMax;helperFire(g,7);assert.equal(g.shieldT,2);
  g.shield=0;g.shieldT=8.9;helperFire(g,7);assert.equal(g.shieldT,9);assert.equal(g.shield,0);
  helperFire(g,7);assert.equal(g.shieldT,9);
  // Aegis uses its unchanged cooldown and shield limit.
  helperFire(g,8);assert.equal(g.shield,1);
  assert.equal(g.helpers.find(h=>h.active&&h.kind===8).cd,5.5);
});
test('Reserve Circuit excludes winter, missing pair, and withdrawn cards',()=>{
  for(const [cards,winter] of [[['healDrone','shieldmax'],false],[['healDrone','shieldDrone'],true]]){
    const g=coldFixture(buildMainRules,cards,winter);
    g.hp=g.maxHp;g.shield=0;g.shieldT=1;helperFire(g,7);assert.equal(g.shieldT,1);
  }
  const g=coldFixture(buildMainRules,['healDrone','shieldDrone','shieldmax']);
  delete g.owned.shieldDrone;g.withdrawBuildCard(def('shieldDrone'));
  g.hp=g.maxHp;g.shield=0;g.shieldT=1;helperFire(g,7);assert.equal(g.shieldT,1);
});
function perimeterFixture(rules=buildMainRules,cards=['turret','beacon'],winter=false){
  const g=setup(rules,cards,winter);g.updateHelpers(0);
  const b=g.helpers.find(h=>h.active&&h.kind===11);
  if(b){b.x=g.px;b.y=g.py;}
  const t=g.freeHelper();Object.assign(t,{active:true,kind:0,x:g.px+100,y:g.py,cd:0,life:10,dmg:9,rot:0});
  // Nearest to turret is to its right, nearest to player is to its left.
  const a=g.spawnEnemy('esquare',g.px-45,g.py,100);
  const nearTurret=g.spawnEnemy('esquare',g.px+105,g.py,100);
  assert.ok(a&&nearTurret);
  return {g,b,t,a,nearTurret};
}
test('Defense Perimeter focuses the nearest enemy to the player inside shared live aura',()=>{
  const shots=[];
  for(const rules of [riftMainRules,buildMainRules]){
    const {g,t}=perimeterFixture(rules);
    g.updateHelpers(0);const ps=g.projs.filter(p=>p.active);
    assert.equal(ps.length,1);const [p]=ps;
    assert.equal(Math.sign(p.vx),rules===buildMainRules?-1:1);
    shots.push([p.dmg,p.life,p.pierce,p.r,t.cd,g.seed]);
  }
  assert.deepEqual(shots[0],shots[1],'no extra firepower, shots, recharge or RNG');
});
test('Defense Perimeter falls back when aura is absent, separated, expired or has no eligible targets',()=>{
  for(const mode of ['missing','winter','expired','player outside','turret outside','target outside','removed']){
    const {g,b,t,a,nearTurret}=perimeterFixture(buildMainRules,mode==='missing'?['turret']:['turret','beacon'],mode==='winter');
    if(mode==='expired')b.life=0;
    if(mode==='player outside')b.x=g.px+170;
    if(mode==='turret outside')t.x=g.px+170;
    if(mode==='target outside'){a.x=g.px-161;nearTurret.x=g.px+170;}
    if(mode==='removed'){delete g.owned.beacon;g.withdrawBuildCard(def('beacon'));}
    g.updateHelpers(0);
    const [p]=g.projs.filter(p=>p.active);assert.ok(p,mode);
    // Turret outside (170) is left of neither target; the closer right-side target
    // remains the normal choice even though its shot now points left.
    const expected=Math.sign(nearTurret.x-t.x);
    assert.equal(Math.sign(p.vx),expected,mode);
  }
});
test('Six slots may activate three independent evolutions; either new card detaches normally',()=>{
  assert.deepEqual(activeEvolutions({frostDrone:1,shockDrone:1,healDrone:1,shieldDrone:1,turret:1,beacon:1}),
    ['cold-circuit','reserve-circuit','defense-perimeter']);
  assert.deepEqual(offeredEvolutions('beacon',{turret:1},'turret'),[]);
  assert.deepEqual(offeredEvolutions('healDrone',{shieldDrone:1}).map(e=>e.id),['reserve-circuit']);
  assert.deepEqual(activeEvolutions({turret:1,healDrone:1,shieldDrone:0,beacon:0}),[]);
  const g=setup(buildMainRules,['frostDrone','shockDrone','healDrone','shieldDrone','turret','beacon']);
  let st;g.onState=v=>st=v;g.push();
  assert.equal(st.build.slots.length,6);assert.equal(st.build.limit,6);assert.equal(st.build.evolutions.length,3);
});

for(const [seed,choices,kind] of [
  [178,['focus','healDrone','shieldDrone'],'reserve-circuit'],
  [398,['fireDrone','dmg','turret','beacon'],'defense-perimeter']
])test('Native journal activates and reproduces '+kind,()=>{
  const ticket={runId:kind+'-native-qa',seed,rules:buildMainRules,adminAllowed:true,adminRules:adminTestRules};
  const g=headlessGame();g.applyMeta(config);g.reset(ticket);const log=new RunLog(ticket);let result;
  g.onResult=r=>result=r;
  if(seed===398)assert.ok(log.adminAction(g,{kind:'immortality',enabled:true}));
  for(const id of choices){
    assert.ok(log.adminAction(g,{kind:'upgrade'}));
    const i=g.choices.findIndex(x=>x.def.id===id);assert.ok(i>=0);
    log.record(command.pick+i);g.pick(g.choices[i].key);
  }
  let observed=false;
  const original=g.updateHelpers;
  // Observational instrumentation only: normal inputs and native choices are
  // recorded, not injected positions, health, cooldowns or upgrades.
  g.updateHelpers=function(dt){
    const pre=this.shieldT;
    const before=seed===398?this.projs.map(p=>p.active):[];
    const targets=seed===398?this.helpers.filter(h=>h.active&&h.kind===0&&h.cd<=dt*this.stats.droneRate&&h.life>dt)
      .map(h=>({h,nearest:this.nearestEnemy(h.x,h.y,460)})):[];
    original.call(this,dt);
    if(seed===178&&this.shieldT>pre+.001)observed=true;
    for(const {h,nearest} of targets)if(nearest){
      const p=this.projs.find((p,i)=>!before[i]&&p.active&&Math.abs(Math.hypot(p.x-h.x,p.y-h.y)-12)<.001);
      if(p&&Math.abs(Math.sin(Math.atan2(p.vy,p.vx)-this.math.atan2(nearest.y-h.y,nearest.x-h.x)))>.05)observed=true;
    }
  };
  for(let i=0;i<18000&&!result&&!observed;i++){
    if(g.phase==='levelup'){log.record(command.pick);g.pick(g.choices[0].key);}
    log.frame(g,1/hz);
  }
  assert.ok(observed,'native simulation must exercise actual evolution behavior');
  while(g.phase==='levelup'){log.record(command.pick);g.pick(g.choices[0].key);}
  if(!result)assert.ok(log.adminAction(g,{kind:'finish'}));
  const proof=log.proof(result);assert.ok(proof);
  assert.deepEqual(replayAdminAware(ticket,config,proof,true,adminTestRules)?.outcome,proof.outcome);
});

test('Bombs and Gravity Well preserve ordinary bomb placement and have no combined evolution',()=>{
  const results=[];
  for(const rules of [riftMainRules,buildMainRules]){
    const g=setup(rules,['bombdrop','bombdrop','bombdrop','slowfield']);
    g.elapsed=1.1;g.keys.clear();g.pvx=0;
    g.spawnEnemy('esquare',g.px,g.py+100,100);
    g.spawnEnemy('esquare',g.px+130,g.py,100);
    g.bombT=0;g.updatePlayer(0);
    const bombs=mines(g);assert.equal(bombs.length,3);
    const [a]=bombs;assert.ok(Math.abs(a.x-g.px-46*g.math.cos(1.1))<.001);
    for(const b of bombs)assert.ok(Math.abs(Math.hypot(b.x-g.px,b.y-g.py)-46)<.001);
    results.push([g.seed,g.bombT,bombs.map(b=>[b.x,b.y,b.source,b.dmg,b.r,b.armed])]);
    assert.deepEqual(activeEvolutions(g.owned),[]);
    assert.deepEqual(offeredEvolutions('bombdrop',{slowfield:1}),[]);
  }
  assert.deepEqual(results[0],results[1]);
});
function medevacFixture(rules=buildMainRules,cards=['tractorDrone','fieldMedicine'],winter=false){
  const g=coldFixture(rules,cards,winter);
  const reach=g.stats.pickup;
  const entries=[[reach+60,true],[reach+40,true],[reach+261,true],[reach-1,true],
    [reach+30,false],[reach+40,false],[reach+50,false],[reach+60,false]];
  for(const [distance,heal] of entries){
    g.dropPickup(g.px+distance,g.py,1,heal);
  }
  for(const p of g.pickups){p.vx=p.vy=0;}
  return g;
}
test('Medevac trades one XP pull for closest eligible health pickup and does not heal remotely',()=>{
  for(const rules of [riftMainRules,buildMainRules]){
    const g=medevacFixture(rules);g.hp=g.maxHp*.5;
    const hp=g.hp,seed=g.seed;helperFire(g,15);
    const pulled=g.pickups.map((p,i)=>p.active&&p.vx<0?i:-1).filter(i=>i>=0);
    assert.deepEqual(pulled,rules===buildMainRules?[1,4,5,6]:[4,5,6,7]);
    assert.equal(g.hp,hp);assert.equal(g.seed,seed);
    assert.equal(g.helpers.find(h=>h.active&&h.kind===15).cd,2.4);
    // Physical pickup still applies the existing Field Medicine heal exactly once.
    const closest=g.pickups[1];closest.x=g.px;closest.y=g.py;g.updatePickups(0);
    assert.equal(closest.active,false);
    assert.ok(Math.abs(g.hp-(hp+g.maxHp*.12*1.2))<1e-8);
  }
});
test('Medevac keeps four XP targets above threshold, without pair, in winter or with no eligible medicine',()=>{
  for(const mode of ['healthy','missing','winter','no eligible','withdrawn']){
    const g=medevacFixture(buildMainRules,mode==='missing'?['tractorDrone']:['tractorDrone','fieldMedicine'],mode==='winter');
    g.hp=g.maxHp*(mode==='healthy'?.50001:.4);
    if(mode==='no eligible'){g.pickups[0].active=false;g.pickups[1].active=false;}
    if(mode==='withdrawn'){delete g.owned.fieldMedicine;g.withdrawBuildCard(def('fieldMedicine'));}
    helperFire(g,15);
    const pulled=g.pickups.map((p,i)=>p.active&&p.vx<0?i:-1).filter(i=>i>=0);
    assert.deepEqual(pulled,[4,5,6,7],mode);
  }
});
test('Overlapping and independent evolution pairs remain ordinary six-slot combinations',()=>{
  assert.deepEqual(activeEvolutions({bombdrop:1,slowfield:1,tractorDrone:1,fieldMedicine:1,mine:1,dash:1}),
    ['medevac']);
  assert.deepEqual(offeredEvolutions('bombdrop',{slowfield:2}).map(e=>e.id),[]);
  assert.deepEqual(offeredEvolutions('tractorDrone',{fieldMedicine:1},'fieldMedicine'),[]);
  assert.deepEqual(offeredEvolutions('fieldMedicine',{tractorDrone:1}).map(e=>e.id),['medevac']);
});

for(const [seed,choices,kind] of [
  [6,['dmg','dmg','fieldMedicine','levelRepair','hp','explode','tractorDrone'],'medevac']
])test('Native journal activates and replays '+kind,()=>{
  const ticket={runId:kind+'-native-qa',seed,rules:buildMainRules,adminAllowed:true,adminRules:adminTestRules};
  const g=headlessGame();g.applyMeta(config);g.reset(ticket);const log=new RunLog(ticket);let result;
  g.onResult=r=>result=r;
  for(const id of choices){
    assert.ok(log.adminAction(g,{kind:'upgrade'}));
    const i=g.choices.findIndex(x=>x.def.id===id);assert.ok(i>=0);
    log.record(command.pick+i);g.pick(g.choices[i].key);
  }
  let observed=false;
  // Observe the normal native simulation without assigning gameplay state.
    const original=g.updateHelpers;
    g.updateHelpers=function(dt){
      const pre=this.pickups.map(p=>[p.vx,p.vy]);original.call(this,dt);
      if(this.hp<=this.maxHp*.5)observed=this.pickups.some((p,i)=>p.active&&p.heal&&
        Math.abs(Math.hypot(p.vx,p.vy)-980)<.001&&(p.vx!==pre[i][0]||p.vy!==pre[i][1]));
    };
  for(let i=0;i<18000&&!result&&!observed;i++){
    if(g.phase==='levelup'){log.record(command.pick);g.pick(g.choices[0].key);}
    log.frame(g,1/hz);
  }
  assert.ok(observed);
  while(g.phase==='levelup'){log.record(command.pick);g.pick(g.choices[0].key);}
  if(!result)assert.ok(log.adminAction(g,{kind:'finish'}));
  const proof=log.proof(result);assert.ok(proof);
  assert.deepEqual(replayAdminAware(ticket,config,proof,true,adminTestRules)?.outcome,proof.outcome);
});

function seekingFixture(rules=buildMainRules,cards=['homing','pierce'],winter=false){
  const g=setup(rules,cards,winter);
  const a=g.spawnEnemy('esquare',g.px+65,g.py,100);
  const b=g.spawnEnemy('esquare',g.px,g.py+100,100);
  const p=g.freeProj();Object.assign(p,{active:true,x:g.px,y:g.py,vx:100,vy:0,r:3,dmg:12,pierce:1,life:1,kind:'bullet',color:'#abcdef',rot:0,spin:0,homing:2,aoe:0,crit:false,bounced:0,split:0,trail:1});
  p.hits=[a.id];
  return {g,a,b,p};
}
test('Seeking Path steers toward a fresh target without additional pierce, range, speed or damage',()=>{
  const results=[];
  for(const rules of [riftMainRules,buildMainRules]){
    const {g,a,b,p}=seekingFixture(rules);g.updateProjs(.05);
    assert.ok(Math.abs(p.vy-(rules===buildMainRules?Math.sin(.1)*100:0))<.001);
    assert.ok(Math.abs(Math.hypot(p.vx,p.vy)-100)<.001);
    assert.deepEqual(p.hits,[a.id]);
    results.push([p.pierce,p.life,p.dmg,p.bounced,p.homing,g.seed,a.hp,b.hp]);
  }
  assert.deepEqual(results[0],results[1]);
});
test('Seeking Path activates only on existing hit list and preserves direction without a fresh target',()=>{
  for(const mode of ['no fresh','outside range','no hits','winter','missing','withdrawal']){
    const {g,a,b,p}=seekingFixture(buildMainRules,mode==='missing'?['homing']:['homing','pierce'],mode==='winter');
    if(mode==='no fresh')b.active=false;
    if(mode==='outside range')b.y=g.py+420;
    if(mode==='no hits')p.hits.length=0;
    if(mode==='withdrawal'){delete g.owned.pierce;g.withdrawBuildCard(def('pierce'));}
    p.vx=0;p.vy=100;g.updateProjs(.05);
    if(mode==='no fresh'||mode==='outside range')assert.ok(Math.abs(p.vx)<.001,mode);
    else assert.ok(p.vx>0,mode);
  }
});
test('Seeking Path leaves normal ricochet expiry and hit-list reset intact',()=>{
  for(const rules of [riftMainRules,buildMainRules]){
    const {g,b,p}=seekingFixture(rules);p.life=0;p.bounced=1;
    g.updateProjs(0);assert.equal(p.active,true);assert.equal(p.bounced,0);
    assert.equal(p.life,.6);assert.deepEqual(p.hits,[]);
    assert.ok(Math.abs(p.vx)<.001);assert.ok(Math.abs(p.vy-100)<.001);
    b.active=false;g.updateProjs(0);assert.equal(p.bounced,0);
  }
});
function emergencyFixture(rules=buildMainRules,cards=['shieldDrone','panicPulse'],winter=false){
  const g=setup(rules,cards,winter);g.shield=1;g.invuln=0;g.panicCd=0;
  const a=g.spawnEnemy('esquare',g.px+80,g.py,100);
  const b=g.spawnEnemy('esquare',g.px+200,g.py,100);
  a.vx=a.vy=b.vx=b.vy=0;
  g.eShoot(g.px+70,g.py,0,100,10,3,'#f00');
  g.eShoot(g.px+170,g.py,0,100,10,3,'#f00');
  const shots=g.ebullets.filter(b=>b.active);
  return {g,a,b,shots};
}
test('Emergency Barrier uses a ready pulse on shield loss, pushing and clearing only nearby threats',()=>{
  for(const rules of [riftMainRules,buildMainRules]){
    const {g,a,b,shots}=emergencyFixture(rules);const hp=g.hp,seed=g.seed;
    g.hurtPlayer(20,g.px+50,g.py);
    const enabled=rules===buildMainRules;
    assert.equal(g.shield,0);assert.equal(g.hp,hp);
    assert.equal(g.panicCd,enabled?8:0);
    assert.ok(Math.abs(a.vx-(enabled?400:0))<1e-8);assert.equal(b.vx,0);
    assert.equal(a.hp,a.maxHp);assert.equal(b.hp,b.maxHp);
    assert.equal(shots[0].active,!enabled);assert.equal(shots[1].active,true);
    assert.equal(g.seed,seed);
  }
});
test('Emergency Barrier shares recharge with HP damage and does not create an extra pulse',()=>{
  const {g,a}=emergencyFixture();g.hurtPlayer(20,g.px+50,g.py);
  assert.equal(g.panicCd,8);assert.ok(Math.abs(a.vx-400)<1e-8);
  g.invuln=0;g.shield=1;g.hurtPlayer(20,g.px+50,g.py);
  assert.equal(g.panicCd,8);assert.ok(Math.abs(a.vx-400)<1e-8);
  g.invuln=0;const hp=g.hp;g.hurtPlayer(20,g.px+50,g.py);
  assert.ok(g.hp<hp);assert.ok(Math.abs(a.vx-400)<1e-8);
  g.invuln=0;g.panicCd=0;g.hurtPlayer(20,g.px+50,g.py);
  assert.ok(Math.abs(a.vx-800)<1e-8);assert.equal(g.panicCd,8);
});
test('Emergency Barrier excludes old rules, winter and missing or withdrawn pair; normal HP pulse remains',()=>{
  for(const mode of ['legacy','winter','missing','withdrawal']){
    const {g,a}=emergencyFixture(mode==='legacy'?riftMainRules:buildMainRules,mode==='missing'?['shieldmax','panicPulse']:['shieldDrone','panicPulse'],mode==='winter');
    if(mode==='withdrawal'){delete g.owned.shieldDrone;g.withdrawBuildCard(def('shieldDrone'));g.shield=1;}
    g.hurtPlayer(20,g.px+50,g.py);assert.equal(g.panicCd,0,mode);assert.equal(a.vx,0);
    g.invuln=0;g.hurtPlayer(20,g.px+50,g.py);assert.equal(g.panicCd,8,mode);assert.ok(Math.abs(a.vx-400)<1e-8);
  }
});
test('One card may activate two overlapping evolutions without occupying another slot',()=>{
  assert.deepEqual(offeredEvolutions('shieldDrone',{healDrone:1,panicPulse:1}).map(e=>e.id),['reserve-circuit','emergency-barrier']);
  assert.deepEqual(offeredEvolutions('shieldDrone',{healDrone:1,panicPulse:1},'panicPulse').map(e=>e.id),['reserve-circuit']);
  const g=setup(buildMainRules,['healDrone','shieldDrone','panicPulse','homing','pierce']);let st;
  g.onState=v=>st=v;g.push();
  assert.equal(st.build.slots.length,5);assert.equal(st.build.limit,6);
  assert.deepEqual(st.build.evolutions,['reserve-circuit','seeking-path','emergency-barrier']);
});

for(const [seed,choices,kind] of [
  [193,['dmg','shieldorbs','homing','dmg','pierce'],'seeking-path'],
  [154,['panicPulse','firedmg','shieldDrone'],'emergency-barrier']
])test('Native journal activates and replays '+kind,()=>{
  const ticket={runId:kind+'-native-qa',seed,rules:buildMainRules,adminAllowed:true,adminRules:adminTestRules};
  const g=headlessGame();g.applyMeta(config);g.reset(ticket);const log=new RunLog(ticket);let result;
  g.onResult=r=>result=r;
  for(const id of choices){
    assert.ok(log.adminAction(g,{kind:'upgrade'}));
    const i=g.choices.findIndex(x=>x.def.id===id);assert.ok(i>=0);
    log.record(command.pick+i);g.pick(g.choices[i].key);
  }
  let observed=false;
  // Only observe real targeting/shield consumption. No injected game state.
  if(seed===193){
    const original=g.nearestEnemy;
    g.nearestEnemy=function(x,y,max,skip,skipHits){
      const t=original.call(this,x,y,max,skip,skipHits);
      if(skipHits?.length&&t){
        const prev=original.call(this,x,y,max,skip);
        if(prev&&skipHits.includes(prev.id)&&prev!==t)observed=true;
      }
      return t;
    };
  }else{
    const original=g.hurtPlayer;
    g.hurtPlayer=function(...args){
      const shield=this.shield,cd=this.panicCd;
      original.apply(this,args);
      if(shield>this.shield&&cd<=0&&this.panicCd===8)observed=true;
    };
  }
  for(let i=0;i<18000&&!result&&!observed;i++){
    if(g.phase==='levelup'){log.record(command.pick);g.pick(g.choices[0].key);}
    log.frame(g,1/hz);
  }
  assert.ok(observed);
  while(g.phase==='levelup'){log.record(command.pick);g.pick(g.choices[0].key);}
  if(!result)assert.ok(log.adminAction(g,{kind:'finish'}));
  const proof=log.proof(result);assert.ok(proof);
  assert.deepEqual(replayAdminAware(ticket,config,proof,true,adminTestRules)?.outcome,proof.outcome);
});

function guardFixture(rules=buildMainRules,cards=['orbit','dash','w_blades'],winter=false){
  const g=setup(rules,cards,winter);g.weapons.push('blades');g.rebuildOrbitals();
  g.dashT=.075;g.dashDx=.6;g.dashDy=.8;
  return g;
}
test('Orbit guards and blades with dash retain the original orbit in every phase',()=>{
  const a=guardFixture(),b=guardFixture(riftMainRules);
  for(const t of [.15,.075,0]){
    a.dashT=b.dashT=t;a.updateOrbitals(0);b.updateOrbitals(0);
    const x=a.orbitals.filter(o=>o.active),y=b.orbitals.filter(o=>o.active);
    assert.ok(x.some(o=>o.kind===0));assert.ok(x.some(o=>o.kind===1));
    assert.deepEqual(x,y);assert.equal(a.seed,b.seed);
  }
  assert.deepEqual(activeEvolutions(a.owned),[]);
  assert.deepEqual(offeredEvolutions('dash',{mine:1,orbit:1}),[]);
});
function coverFixture(rules=buildMainRules,cards=['golem','mortarDrone'],winter=false){
  const g=setup(rules,cards,winter);g.updateHelpers(0);
  const golem=g.helpers.find(h=>h.active&&h.kind===13),mortar=g.helpers.find(h=>h.active&&h.kind===16);
  if(golem){golem.x=g.px+190;golem.y=g.py;}
  mortar.x=g.px;mortar.y=g.py;mortar.cd=0;
  const near=g.spawnEnemy('esquare',g.px-30,g.py,100);
  const threat=g.spawnEnemy('esquare',g.px+200,g.py,100);
  return {g,golem,mortar,near,threat};
}
test('Cover Fire relocates a normal mortar blast toward a golem without increasing power or cooldown',()=>{
  const results=[];
  for(const rules of [riftMainRules,buildMainRules]){
    const {g,mortar,near,threat}=coverFixture(rules);
    const explosions=[];g.explode=(...args)=>explosions.push(args);
    g.updateHelpers(0);
    assert.equal(explosions.length,1);
    assert.deepEqual(explosions[0].slice(0,2),rules===buildMainRules?[threat.x,threat.y]:[near.x,near.y]);
    results.push([explosions[0].slice(2),mortar.cd,g.seed]);
  }
  assert.deepEqual(results[0],results[1]);
});
test('Cover Fire falls back out of normal range, out of golem radius, missing, withdrawn and winter',()=>{
  for(const mode of ['range','radius','missing','withdrawal','winter']){
    const {g,golem,near,threat}=coverFixture(buildMainRules,mode==='missing'?['mortarDrone']:['golem','mortarDrone'],mode==='winter');
    if(mode==='range'){golem.x=g.px+440;threat.x=g.px+440;}
    if(mode==='radius'){golem.y=g.py+101;}
    if(mode==='withdrawal'){delete g.owned.golem;g.withdrawBuildCard(def('golem'));}
    const explosions=[];g.explode=(...args)=>explosions.push(args);g.updateHelpers(0);
    assert.equal(explosions.length,1,mode);assert.deepEqual(explosions[0].slice(0,2),[near.x,near.y],mode);
  }
});
test('Only Cover Fire activates in the five-slot mixed mine / orbit / dash build',()=>{
  assert.deepEqual(offeredEvolutions('dash',{orbit:1,mine:1}).map(e=>e.id),[]);
  const g=setup(buildMainRules,['mine','orbit','dash','golem','mortarDrone']);let state;g.onState=v=>state=v;g.push();
  assert.equal(state.build.slots.length,5);
  assert.deepEqual(state.build.evolutions,['cover-fire']);
});

for(const [seed,choices,kind] of [
  [379,['mortarDrone','mine','shockDrone','golem'],'cover-fire']
])test('Native journal activates and replays '+kind,()=>{
  const ticket={runId:kind+'-native-qa',seed,rules:buildMainRules,adminAllowed:true,adminRules:adminTestRules};
  const g=headlessGame();g.applyMeta(config);g.reset(ticket);const log=new RunLog(ticket);let result;
  g.onResult=r=>result=r;
  if(seed===379)assert.ok(log.adminAction(g,{kind:'immortality',enabled:true}));
  for(const id of choices){
    assert.ok(log.adminAction(g,{kind:'upgrade'}));
    const i=g.choices.findIndex(x=>x.def.id===id);assert.ok(i>=0);
    log.record(command.pick+i);g.pick(g.choices[i].key);
  }
  let observed=false;
  const original=g.explode;
  g.explode=function(x,y,r,dmg,color,...rest){
    if(color==='#fb7185'){
      const h=this.helpers.find(h=>h.active&&h.kind===16);
      const nearest=h&&this.nearestEnemy(h.x,h.y,430);
      if(nearest&&(nearest.x!==x||nearest.y!==y))observed=true;
    }
    return original.call(this,x,y,r,dmg,color,...rest);
  };
  for(let i=0;i<18000&&!result&&!observed;i++){
    if(g.phase==='levelup'){log.record(command.pick);g.pick(g.choices[0].key);}
    log.frame(g,1/hz);
  }
  assert.ok(observed);
  while(g.phase==='levelup'){log.record(command.pick);g.pick(g.choices[0].key);}
  if(!result)assert.ok(log.adminAction(g,{kind:'finish'}));
  const proof=log.proof(result);assert.ok(proof);
  assert.deepEqual(replayAdminAware(ticket,config,proof,true,adminTestRules)?.outcome,proof.outcome);
});

test('A natural run with dash and orbit retains native trajectories and replays exactly',()=>{
  const config=buildStartConfig({...newMeta(),upgrades:{s_hp:4,s_dmg:4,s_regen:3,s_rate:3,s_armor:3,s_pickup:2}});
  const ticket={runId:'natural-orbit-qa',seed:19,rules:buildMainRules};
  const g=headlessGame();g.applyMeta(config);g.reset(ticket);
  const log=new RunLog(ticket);let result;
  g.onResult=r=>result=r;
  const picked=[];
  let guardDuringDash=false;
  let observed=false;
  const original=g.updateOrbitals;
  // Observational only: check normal orbit during a dash, never inject
  // a card, position, cooldown, resource or administrative capability.
  g.updateOrbitals=function(dt){
    original.call(this,dt);
    if(this.dashT>0&&this.dashT<.14&&this.orbitals.some(o=>o.active&&o.kind===0))guardDuringDash=true;
    if(this.dashT>0&&this.dashT<.14&&this.orbitals.some(o=>o.active&&o.kind===0&&
      Math.hypot(o.x-this.px-this.math.cos(o.angle)*o.dist,o.y-this.py-this.math.sin(o.angle)*o.dist)>.1))observed=true;
  };
  for(let frame=0;frame<18000&&!result;frame++){
    if(g.phase==='levelup'){const c=g.choices[0];picked.push(c.def.id);log.record(command.pick);g.pick(c.key);}
    if(frame%120===40){g.keys.clear();if(frame<1800)g.keys.add(['d','s','a','w'][Math.floor(frame/120)%4]);}
    if(frame%120===92&&(frame<2000||frame>=4000))g.tryDash();
    log.frame(g,1/hz);
  }
  assert.deepEqual(picked.slice(0,2),['dash','orbit']);
  assert.ok(guardDuringDash);assert.equal(observed,false);
  assert.ok(result?.score>0);assert.equal(g.usedAdminTest,false);
  const proof=log.proof(result);assert.ok(proof);
  assert.deepEqual(replay(ticket,config,proof),proof.outcome);
});

test('Cover Fire preserves the ordinary blast when redirecting would hit fewer enemies',()=>{
  const {g,near,threat}=coverFixture();
  const cluster=g.spawnEnemy('esquare',near.x,near.y+30,100);
  assert.ok(cluster);
  const hits=[];g.explode=(...args)=>hits.push(args);
  g.updateHelpers(0);
  assert.equal(hits.length,1);assert.deepEqual(hits[0].slice(0,2),[near.x,near.y]);
  assert.notDeepEqual(hits[0].slice(0,2),[threat.x,threat.y]);
});

test('A native private QA journal carries native guards through the full Rift and restores the campaign',()=>{
  const ticket={runId:'orbit-rift-qa',seed:132,rules:buildMainRules,adminAllowed:true,adminRules:adminTestRules};
  const g=headlessGame();g.applyMeta(config);g.reset(ticket);
  const log=new RunLog(ticket);let result;
  g.onResult=r=>result=r;
  for(const id of ['orbit','xpwave','shieldreg','dash']){
    assert.ok(log.adminAction(g,{kind:'upgrade'}));
    const i=g.choices.findIndex(x=>x.def.id===id);assert.ok(i>=0);
    log.record(command.pick+i);g.pick(g.choices[i].key);
  }
  assert.ok(log.adminAction(g,{kind:'immortality',enabled:true}));
  assert.ok(log.adminAction(g,{kind:'oneHit',enabled:true}));
  assert.ok(log.adminAction(g,{kind:'boss',index:0}));
  function step(){
    while(g.phase==='levelup'){log.record(command.pick);g.pick(g.choices[0].key);}
    log.frame(g,1/hz);
  }
  for(let n=0;n<2400&&!g.riftField;n++)step();
  assert.equal(g.riftField?.status,'portal');
  const gate=g.riftField.portal;
  // Stationary first-boss scenario: portal is always to the left of the
  // center position. Enter by a normal movement input, not a teleport.
  assert.ok(gate.x<g.px);g.keys.add('a');
  for(let n=0;n<120&&g.riftField.status==='portal';n++)step();
  assert.equal(g.riftField.status,'active');
  assert.equal(activeEvolutions(g.owned).includes('vanguard-orbit'),false);
  assert.equal(g.dashT,0);
  const home=g.suspendedArena, score=g.score;
  let observed=false, guardDuringDash=false;
  const original=g.updateOrbitals;
  g.updateOrbitals=function(dt){
    original.call(this,dt);
    if(this.riftField?.status==='active'&&this.dashT>0&&this.dashT<.14&&this.orbitals.some(o=>o.active&&o.kind===0))guardDuringDash=true;
    if(this.riftField?.status==='active'&&this.dashT>0&&this.dashT<.14&&
      this.orbitals.some(o=>o.active&&o.kind===0&&Math.hypot(
        o.x-this.px-this.math.cos(o.angle)*o.dist,o.y-this.py-this.math.sin(o.angle)*o.dist)>.1))observed=true;
  };
  // Fixed fixture motion, no targeting policy or online connection.
  for(let n=0;n<10000&&g.riftField.status==='active';n++){
    if(n%120===0){g.keys.clear();g.keys.add(['d','s','a','w'][Math.floor(n/120)%4]);}
    if(n%120===30)g.tryDash();
    step();
  }
  assert.ok(guardDuringDash);assert.equal(observed,false);
  assert.equal(g.riftField.status,'cleared');
  assert.equal(g.enemies,home.enemies);
  assert.equal(g.suspendedArena,null);
  assert.ok(g.score>score);
  assert.ok(g.riftField.bonusScore>0);
  assert.equal(g.riftField.bonusCoins,0,'private admin QA never credits currency');
  assert.equal(g.dashT,0);
  assert.equal(activeEvolutions(g.owned).includes('vanguard-orbit'),false);
  for(let i=0;i<60;i++)step();
  assert.ok(log.adminAction(g,{kind:'finish'}));
  const proof=log.proof(result);assert.ok(proof);
  const verified=replayAdminAware(ticket, config, proof,true,adminTestRules);
  assert.deepEqual(verified?.outcome,proof.outcome);
  assert.equal(verified.usedAdminTest,true);
  assert.equal(verified.publicAdminTest,false);
  assert.equal(verified.riftBonusCoins,undefined);
  assert.equal(replay(ticket,config,proof),null,'test-only journal is never ranked');
});

test('The approved public catalog contains precisely seven evolutions',()=>{
  const all={frostDrone:1,shockDrone:1,healDrone:1,shieldDrone:1,turret:1,beacon:1,tractorDrone:1,fieldMedicine:1,homing:1,pierce:1,panicPulse:1,golem:1,mortarDrone:1,mine:1,dash:1,orbit:1,bombdrop:1,slowfield:1};
  assert.deepEqual(activeEvolutions(all),['cold-circuit','reserve-circuit','defense-perimeter','medevac','seeking-path','emergency-barrier','cover-fire']);
});

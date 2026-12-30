import test from 'node:test';
import assert from 'node:assert/strict';
import { headlessGame, replayAdminAware } from '../server/replay.mjs';
import { BOSS_IDS, MIMIC_CAMPAIGN_BOSS_IDS as CAMPAIGN_BOSS_IDS, DISTORTER_CAMPAIGN_BOSS_IDS, DISTORTER_ID, MIMIC_ID, SHAPES } from '../src/game/defs.ts';
import { mimicPattern, patternHits } from '../src/game/bossPatterns.ts';
import { winterMath } from '../src/game/winterMath.ts';
import { buildCoreStartConfig, newMeta } from '../src/game/meta.ts';
import { mimicMainRules as buildMainRules, evolutionMainRules, riftMainRules, distorterMainRules, elementalPairMainRules, command, adminTestRules, RunLog, hz, encodeAdminTestAction, decodeAdminTestAction } from '../src/ranking/run.ts';

function game(rules = buildMainRules, winter = false, guest = false) {
  const g = headlessGame();
  g.reset(guest ? undefined : { runId: 'mimic-qa', seed: 1361, rules }, winter, undefined, guest);
  return g;
}

test('Mimic extends only current ordinary campaign; old roster and old action positions stay fixed', () => {
  for (const [rules, roster] of [[elementalPairMainRules,BOSS_IDS],[distorterMainRules,DISTORTER_CAMPAIGN_BOSS_IDS],[riftMainRules,DISTORTER_CAMPAIGN_BOSS_IDS],[evolutionMainRules,DISTORTER_CAMPAIGN_BOSS_IDS],[buildMainRules,CAMPAIGN_BOSS_IDS]]) {
    const g=game(rules);
    assert.deepEqual(g.campaignBossIds,roster);
    if (rules!==buildMainRules) assert.equal(g.spawnEnemy(MIMIC_ID,400,400,1),undefined);
    const order=[];
    for (let i=0;i<roster.length;i++) {
      const boss=g.spawnBoss();
      assert.ok(boss);order.push(boss.def.id);g.killEnemy(boss);g.bossCount++;
    }
    assert.equal(new Set(order).size,roster.length);
    assert.equal(g.bossesCleared,roster.length);
    if (rules===buildMainRules) {
      assert.equal(order[2],DISTORTER_ID);assert.equal(order[4],MIMIC_ID);
      const old=game(evolutionMainRules),oldOrder=[];
      for(let i=0;i<old.campaignBossIds.length;i++){const b=old.spawnBoss();oldOrder.push(b.def.id);old.killEnemy(b);old.bossCount++;}
      assert.deepEqual(order.filter(id=>id!==MIMIC_ID),oldOrder);
      g.endless=true;const endless=[];
      for(let i=0;i<roster.length;i++){const b=g.spawnBoss();endless.push(b.def.id);g.killEnemy(b);g.bossCount++;}
      assert.equal(new Set(endless).size,roster.length);
    }
  }
  assert.equal(game(buildMainRules,true).spawnEnemy(MIMIC_ID,400,400,1),undefined);
  assert.ok(game(buildMainRules,false,true).campaignBossIds.includes(MIMIC_ID));
  const action={kind:'boss', index:9};assert.deepEqual(decodeAdminTestAction(encodeAdminTestAction(action)),action);
});

test('ten different core silhouettes have deterministic bounded geometry and a safe escape',()=>{
  const keys=new Set();
  for(const [id,shape] of Object.entries(SHAPES)) {
    const first=mimicPattern(500,500,0,id,false,winterMath);
    const second=mimicPattern(500,500,0,id,true,winterMath);
    assert.equal(first.kind,'mirror');
    assert.equal(first.strands.length,(shape.outline?.length??(shape.sides||20))+1);
    assert.equal(second.strands.length,first.strands.length+1);
    assert.deepEqual(second.strands.slice(0,-1),first.strands);
    assert.ok(second.duration>first.duration);
    assert.ok(first.strands.every(s=>Object.values(s).every(Number.isFinite)));
    const edge=first.strands[0];
    assert.ok(patternHits(first,(edge.x1+edge.x2)/2,(edge.y1+edge.y2)/2,15,winterMath));
    assert.ok(patternHits(first,500,500,15,winterMath));
    assert.ok(!patternHits(second,750,500,23,winterMath));
    // For the slowest core, a reachable safe destination exists within every warning.
    for(const pattern of [first,second]) {
      assert.ok([45,65,90,120,190,205].some(r=>Array.from({length:32},(_,i)=>i*Math.PI/16).some(a=>!patternHits(pattern,500+r*Math.cos(a),500+r*Math.sin(a),23,winterMath))),id);
    }
    keys.add(JSON.stringify(first.strands));
  }
  assert.equal(keys.size,10);
});

test('warning is fixed, phase transition cancels old cast, intersections hurt once, and recycled boss has no stale cast',()=>{
  const g=game();g.px=700;g.py=650;g.shapeId='cross';
  const e=g.spawnEnemy(MIMIC_ID,400,650,1);e.atkT=0;
  let hits=0;g.hurtPlayer=()=>hits++;
  g.updateSpecialEnemy(e,1/60,e.speed,1,0,300);
  const old=e.pattern;assert.equal(old.kind,'mirror');assert.equal(hits,0);
  g.px=920;g.py=900;
  g.updateSpecialEnemy(e,.4,e.speed,1,0,500);assert.equal(e.pattern,old);assert.equal(hits,0);
  e.hp=e.maxHp*.49;g.updateEnemies(1/60);
  assert.ok(e.enraged);assert.equal(e.pattern,undefined);assert.equal(hits,0);
  g.px=700;g.py=650;e.atkT=0;g.updateSpecialEnemy(e,1/60,e.speed,1,0,300);
  assert.equal(e.pattern.strands.length,old.strands.length+1);
  // One hit even at a crossing, not one hit per strand.
  g.updateSpecialEnemy(e,2,e.speed,1,0,300);assert.equal(hits,1);assert.equal(e.pattern,undefined);
  e.atkT=0;g.updateSpecialEnemy(e,1/60,e.speed,1,0,300);
  const score=g.score;g.killEnemy(e);const paid=g.score;assert.ok(paid>score);
  g.killEnemy(e);assert.equal(g.score,paid);
  const recycled=g.spawnEnemy('ecircle',600,600,1);assert.equal(recycled.pattern,undefined);
});

test('native authorized Mimic encounter replays exact output; unprivileged journal rejected',()=>{
  const config=buildCoreStartConfig({...newMeta(),coreCollection:{equipped:'star',copies:{circle:1,star:1}}});
  const ticket={runId:'native-mimic-proof',seed:573,rules:buildMainRules,adminAllowed:true,adminRules:adminTestRules};
  const g=headlessGame();g.applyMeta(config);g.reset(ticket);
  const log=new RunLog(ticket);let result;
  g.onResult=r=>result=r;
  assert.equal(g.shapeId,'star');
  assert.ok(log.adminAction(g,{kind:'immortality',enabled:true}));
  assert.ok(log.adminAction(g,{kind:'boss',index:9}));
  let warned=false, fired=false;
  for(let i=0;i<1200;i++){
    while(g.phase==='levelup'){log.record(command.pick);g.pick(g.choices[0].key);}
    const b=g.enemies.find(e=>e.active&&e.def.id===MIMIC_ID);
    const before=b?.pattern;
    log.frame(g,1/hz);
    warned ||= b?.pattern?.kind==='mirror';
    fired ||= !!before && b?.active && !b.pattern;
  }
  assert.ok(warned&&fired);
  assert.ok(log.adminAction(g,{kind:'finish'}));
  const proof=log.proof(result);
  assert.deepEqual(replayAdminAware(ticket,config,proof,true,adminTestRules)?.outcome,proof.outcome);
  assert.equal(replayAdminAware(ticket,config,proof,false),null);
});

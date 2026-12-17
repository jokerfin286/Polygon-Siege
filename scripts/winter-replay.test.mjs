import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import crypto, { randomUUID } from 'node:crypto';
import { syncBuiltinESMExports } from 'node:module';
import { createApi } from '../server/api.mjs';
import { headlessGame, replayWinter } from '../server/replay.mjs';
import { RunLog, command, hz, buildMainRules } from '../src/ranking/run.ts';
import { blankProgress } from '../src/account/progress.ts';
import {
  WINTER_OPENS, WINTER_CLOSES, WINTER_RULES, WINTER_REWARDS, WINTER_CRYSTAL_GOAL, WINTER_SECONDS,
  buildWinterStartConfig, winterDay, winterModifier,
} from '../src/game/winterEvent.ts';
import { seedLegacyProgress } from './legacy-progress-fixture.mjs';
import { chooseUpgrade, winterKeys } from './winter-steering.mjs';

function play(ticket, drive=true, winter=true) {
  const g=headlessGame();
  const log=new RunLog(ticket);
  let result;
  const fought=new Set();
  g.onResult=r=>{result=r;};
  g.applyMeta(winter?buildWinterStartConfig():ticket.config);
  g.reset(ticket,winter,ticket.modifier);
  for(let n=0;n<(winter?WINTER_SECONDS*hz*8:24000)&&!result;n++) {
    if(g.phase==='levelup') {
      const index=drive?chooseUpgrade(g):0;
      log.record(command.pick+index);
      g.pick(g.choices[index].key);
    }
    if(drive&&n%4===0){
      const keys=winterKeys(g);
      g.keys.clear();
      for(const key of keys)g.keys.add(key);
    }
    log.frame(g,1/hz);
    if(winter)for(const e of g.enemies)if(e.active&&e.def.boss)fought.add(e.def.id);
  }
  assert(result,'Only a completed simulation can supply a replay');
  const proof=log.proof(result);
  assert(proof);
  return {proof,won:g.winterWon,boss:g.winterBossDefeated,bosses:g.winterBossesDefeated,crystals:g.winterCrystals,fought};
}

test('Every daily modifier admits a genuine input-only winter victory', () => {
  for (const [modifier, seed] of [['close-crystals',12],['winter-patrol',88],['wider-frost',40]]) {
    const ticket={runId:'winter-fixture-'+modifier,seed,modifier};
    const run=play(ticket);
    assert.equal(run.won,true,modifier);
    assert.equal(run.bosses,3,modifier);
    assert.equal(run.fought.size,3,modifier);
    assert(run.crystals>=WINTER_CRYSTAL_GOAL,modifier);
    const replay=replayWinter(ticket,buildWinterStartConfig(),run.proof,modifier);
    assert.equal(replay?.won,true,modifier);
  }
});

test('Winter replay rewards follow real results, owner, UTC ticket, repeat receipts and persistent inventory', async t=>{
  const dir=mkdtempSync(join(tmpdir(),'ps-winter-replay-'));
  const database=join(dir,'test.sqlite');
  const firstMidnight=Date.UTC(2026,11,18);
  const midnights=[0,1,2].map(n=>firstMidnight+n*86_400_000);
  const midnight=midnights.find(ms=>winterModifier(ms)==='close-crystals')??firstMidnight;
  let now=midnight-20*60_000,backend;
  const server=createServer((req,res)=>backend.handle(req,res));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  const startBackend=()=>{
    backend?.close();
    backend=createApi({origin,database,clock:()=>now,cosmeticOwnerLogin:''});
  };
  startBackend();
  t.after(async()=>{
    await new Promise(resolve=>server.close(resolve));
    backend.close();
    rmSync(dir,{recursive:true,force:true});
  });
  const device=()=>{
    let cookie='';
    return async (path,data={},status=200)=>{
      const r=await fetch(origin+'/api/'+path,{method:'POST',
        headers:{origin,cookie,'X-Polygon':'1','Content-Type':'application/json'},
        body:JSON.stringify(data),
      });
      const set=r.headers.get('set-cookie');
      if(set)cookie=set.split(';')[0];
      const json=await r.json();
      assert.equal(r.status,status,path+' '+JSON.stringify(json));
      return json;
    };
  };
  const writer=device(),mirror=device(),other=device(),guest=device();
  const creds={login:'WinterReplayQA',password:randomUUID(),remember:true};
  const a=await writer('register',creds);
  const x=await other('register',{login:'WinterSecondQA',password:randomUUID(),remember:true});
  await mirror('login',creds);
  const legacy=blankProgress();
  const saved=await writer('progress',{userId:a.user.id,revision:0,progress:legacy,winterChoices:1});
  const oldRights=blankProgress();
  Object.assign(oldRights.meta,{winter2026:true,winterTitle:true,winterTrail2026:true,winterTrailEquipped:true});
  // Model an account written by the preceding release: only its private save is
  // initialized directly in the isolated test DB, never a proof or ranking.
  backend.close();
  backend=undefined;
  seedLegacyProgress(database,x.user.id,oldRights,1);
  startBackend();
  const attempted=blankProgress();
  Object.assign(attempted.meta,{winterColor2026:true,winterColorEquipped:true,winterArena2026:true,winterArenaEquipped:true});
  const preserved=await other('progress',{userId:x.user.id,revision:1,progress:attempted,winterChoices:1});
  for(const name of ['winter2026','winterTrail2026'])assert.equal(preserved.progress.meta[name],true,name);
  for(const name of ['winterColor2026','winterColorEquipped','winterArena2026','winterArenaEquipped'])
    assert.equal(preserved.progress.meta[name],undefined,name);
  const request={userId:a.user.id,rules:WINTER_RULES};
  // This CI process fixes only the entropy for a four-byte run seed. The
  // production path still issues the ticket, stores it, verifies the full
  // legal input journal independently, and randomly picks the prize.
  let fixedSeed=null;
  const entropy=crypto.randomBytes;
  t.mock.method(crypto,'randomBytes',(size,...args)=>{
    if(size!==4||fixedSeed===null||args.length)return entropy(size,...args);
    const bytes=Buffer.alloc(4);
    bytes.writeUInt32LE(fixedSeed);
    return bytes;
  });
  syncBuiltinESMExports();
  t.after(()=>{t.mock.restoreAll();syncBuiltinESMExports();});
  const start=(who=writer,status=200)=>who('winter/start',request,status);
  const submit=(who,proof,status=200)=>who('winter/finish',{userId:a.user.id,...proof},status);
  assert(now>=WINTER_OPENS&&now<WINTER_CLOSES);
  await start(guest,401);
  await start(other,401);
  const old=await start();
  assert.equal(old.day,winterDay(now));
  assert.equal(old.modifier,winterModifier(now));
  const loss=play(old,false);
  assert.equal(loss.won,false,'A stationary local run should lose the event');
  now=midnight+20*60_000;
  const daily=await guest('winter/daily');
  assert.deepEqual(daily,{open:true,day:winterDay(now),modifier:winterModifier(now),now});
  assert.deepEqual(await mirror('winter/start',{...request,day:old.day},409),{error:'dayChanged'});
  fixedSeed=12;
  const next=await start(mirror);
  assert.equal(next.seed,fixedSeed);
  assert.equal(next.day,old.day+1);
  assert.equal(next.modifier,winterModifier(now));
  assert.notEqual(next.modifier,old.modifier);
  await submit(guest,loss.proof,401);
  await submit(other,loss.proof,401);
  const lost=await submit(mirror,loss.proof);
  assert.deepEqual({accepted:lost.accepted,won:lost.won,reward:lost.reward},{accepted:true,won:false,reward:null});
  const lostAgain=await submit(writer,loss.proof);
  assert.deepEqual({accepted:lostAgain.accepted,won:lostAgain.won,reward:lostAgain.reward},{accepted:true,won:false,reward:null});

  const payouts=[], diagnostics=[];
  let ticket=next, firstWinProof;
  // Every attempt uses an unmodified server-issued seed from the fixed local
  // entropy source. The policy presses only movement and real upgrade inputs.
  for(let i=0;i<4;i++){
    const run=play(ticket);
    diagnostics.push({bosses:run.bosses,crystals:run.crystals,sec:Math.round(run.proof.outcome.ms/1000)});
    now+=Math.ceil(run.proof.ticks*1000/hz)+5000;
    let receipt;
    if(run.won&&!payouts.length){
      const both=await Promise.all([submit(writer,run.proof),submit(mirror,run.proof)]);
      assert.deepEqual(both[0],both[1],'Concurrent duplicates on two devices must receive one reward');
      receipt=both[0];
    } else receipt=await submit(i%2?writer:mirror,run.proof);
    assert.equal(receipt.accepted,true);
    assert.equal(receipt.won,run.won);
    if(run.won){
      assert(run.boss);
      assert(run.crystals>=WINTER_CRYSTAL_GOAL);
      assert.equal(run.bosses,3);
      assert.equal(run.fought.size,3,'A victorious genuine winter run fights three unique bosses');
      payouts.push(receipt.reward);
      firstWinProof ??= run.proof;
      const duplicate=await submit(i%2?mirror:writer,run.proof);
      assert.deepEqual([duplicate.accepted,duplicate.won,duplicate.reward],[true,true,receipt.reward]);
    } else assert.equal(receipt.reward,null);
    if(payouts.length<4) ticket=await start();
  }
  assert.equal(payouts.length,4,'The local winter QA should win enough genuine runs: '+JSON.stringify(diagnostics));
  assert.deepEqual(payouts.slice(0,3).sort(),[...WINTER_REWARDS].sort());
  assert.equal(payouts[3],null);
  const finalMeta=(await mirror('session')).progress.meta;
  for(const name of ['winter2026','winterTrail2026','winterColor2026','winterArena2026'])assert.equal(finalMeta[name],true,name);
  startBackend();
  const restored=await writer('session');
  for(const name of ['winter2026','winterTrail2026','winterColor2026','winterArena2026'])
    assert.equal(restored.progress.meta[name],true,name);
  assert.deepEqual(await guest('leaderboard'),{top:[],mine:null},'Verified winter runs must not populate ranked main-game records');
  assert.equal(restored.progress.best,saved.progress.best,'Winter runs must not replace the ordinary personal record');
  assert.deepEqual(restored.progress.scores,saved.progress.scores);
  const main={userId:a.user.id,mode:'main',rules:buildMainRules,revision:restored.revision};
  fixedSeed=null;
  const ordinary=await writer('runs/start',main);
  const normal=play(ordinary,false,false);
  now+=Math.ceil(normal.proof.ticks*1000/hz)+5000;
  const receipt=await writer('runs/finish',{...main,...normal.proof});
  assert.equal(receipt.accepted,true);
  await submit(writer,normal.proof,400);
  now=WINTER_CLOSES+1;
  await start(writer,400);
  const oldWin=await submit(mirror,firstWinProof);
  assert.deepEqual([oldWin.accepted,oldWin.won,oldWin.reward],[true,true,payouts[0]]);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { createApi } from '../server/api.mjs';
import { replayAdminAware } from '../server/replay.mjs';
import { buildStartConfig, newMeta } from '../src/game/meta.ts';
import { blankProgress } from '../src/account/progress.ts';
import { riftMainRules, evolutionMainRules, mimicMainRules, destroyerMainRules, fractalMainRules, buildMainRules, distorterMainRules } from '../src/ranking/run.ts';

// Fixed native input traces, not an autoplay controller. The first is pinned to
// production v3.0.2 (219a74d); the second touches and completes a v11 Rift,
// returns to the interrupted run and dies. Both are ordinary, non-admin games.
const historical = {"runId":"t16","ticks":20217,"actions":[3937,2131935,2129951,438177,1697697,2133857,552865,1583071,765857,1368095,1179553,956321,409505,1642401,89953,2131935,180129,1261473,696351,1068961,167841,903073,2133857,434081,1701855,1273761,860191,2131873,65441,2072417,434081,1701855,589729,1544223,16289,2119585,2133857,2131935,438177,1695775,2131873,2133857,2131904,2564001,1138593,749473,1826721,1240993,1879969,1548193,126881,298913,446369,823201],"outcome":{"score":106702,"level":53,"kills":1112,"shape":"circle","ms":326250}};
const cleared = {"runId":"t7","ticks":33798,"actions":[3937,2131935,659361,1474591,2131873,765857,1372001,2131935,2129951,888737,1247137,450465,1687393,536481,769953,833503,1986465,147487,475041,1660833,384929,1752929,180129,1955807,2129951,561057,1574817,1318817,819041,2131935,389025,1744927,884641,1251233,700321,1437537,2131935,1347489,786463,2131873,393121,1744737,2131904,3407777,1081249,647073,950177,487329,1118113,1961889,1712033,294817,1470369,1515551,178112],"outcome":{"score":185231,"level":62,"kills":1924,"shape":"circle","ms":537333}};
const config=()=>buildStartConfig({...newMeta(),upgrades:{
  s_hp:8,s_dmg:8,s_regen:6,s_rate:6,s_armor:5,s_xp:6,s_pickup:5,
}});
test('actual two-boss v3.0.2 input trace still settles the original score, with no Rift payout', () => {
  const validated=replayAdminAware({runId:historical.runId, seed:16, rules:distorterMainRules},config(),historical,false);
  assert.deepEqual(validated?.outcome,historical.outcome);
  assert.equal(validated.questStats.bosses.length,2);
  assert.equal(validated.riftBonusCoins,undefined);
});

for (const issuedRules of [riftMainRules, evolutionMainRules, mimicMainRules, destroyerMainRules, fractalMainRules, buildMainRules]) test('ordinary v'+issuedRules+' replay settles the exact Rift score to the world board/quest and credits bonus coins once',async t=>{
  let api,now=Date.UTC(2026,11,23,9);
  const srv=createServer((req,res)=>api.handle(req,res));
  await new Promise(resolve=>srv.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+srv.address().port, dir=mkdtempSync(join(tmpdir(),'rift-qa-')),database=join(dir,'fixture.sqlite');
  api=createApi({origin,database,clock:()=>now}); const db=new DatabaseSync(database);
  t.after(async()=>{await new Promise(r=>srv.close(r)); db.close(); api.close(); rmSync(dir,{recursive:true,force:true});});
  let cookie='';
  const call=async(path,data)=>{
    const response=await fetch(origin+'/api/'+path,data===undefined?{headers:{cookie,origin}}:{
      method:'POST',headers:{cookie,origin,'content-type':'application/json','x-polygon':'1'},body:JSON.stringify(data),
    });
    const set=response.headers.get('set-cookie'); if(set)cookie=set.split(';')[0];
    const x=await response.json(); assert.equal(response.status,200,path+': '+JSON.stringify(x)); return x;
  };
  const {user}=await call('register',{login:'RiftReplayQA',password:randomUUID()});
  const initial=await call('progress',{userId:user.id,revision:0,progress:blankProgress()});
  const ticket=await call('runs/start',{userId:user.id,revision:initial.revision,mode:'main',rules:buildMainRules});
  const c=config(); Object.assign(c.mods,{dmg:2,hp:450,armor:8});
  // Pin known scenario parameters on the isolated authority, not in the submitted result.
  db.prepare('UPDATE main_runs SET config=?, seed=?, rules=? WHERE id=?').run(JSON.stringify(c),7,issuedRules,ticket.runId);
  db.prepare('INSERT INTO quest_world (round,progress,started,next_at) VALUES (8,0,?,NULL)').run(now);
  const world0=(await call('quests')).world.quest;assert.equal(world0.id,'world-9');assert.ok(world0.target>cleared.outcome.score);
  now+=850000;
  const post={...cleared,runId:ticket.runId,mode:'main',userId:user.id};
  const receipt=await call('runs/finish',post);
  assert.equal(receipt.accepted,true); assert.equal(receipt.board,'build');assert.equal(receipt.riftBonusCoins,285);
  assert.deepEqual(receipt.coreMilestones,[100_000]);
  const world=await call('leaderboard',{board:'build'});
  assert.equal(world.mine.score,cleared.outcome.score);assert.equal(world.top.length,1);
  assert.equal((await call('quests')).world.quest.progress,cleared.outcome.score);
  const credited=await call('session',{});assert.equal(credited.progress.meta.coins,285);
  assert.deepEqual(await call('runs/finish',post),receipt);
  assert.equal((await call('session',{})).progress.meta.coins,285);
  assert.equal((await call('quests')).world.quest.progress,cleared.outcome.score);
});

test('creator-issued BOT mark: reduced verified score and wallet, never an editable save right',async t=>{
  let api,now=Date.UTC(2026,11,23,9);
  const srv=createServer((req,res)=>api.handle(req,res));await new Promise(r=>srv.listen(0,'127.0.0.1',r));
  const origin='http://127.0.0.1:'+srv.address().port, dir=mkdtempSync(join(tmpdir(),'bot-qa-')),database=join(dir,'fixture.sqlite');
  const launch=(owner='')=>{api?.close();api=createApi({origin,database,clock:()=>now,cosmeticOwnerLogin:owner});};launch();
  t.after(async()=>{await new Promise(r=>srv.close(r));api.close();rmSync(dir,{recursive:true,force:true});});
  function device(){let cookie='';return async(path,data={},status=200)=>{
    const response=await fetch(origin+'/api/'+path,{method:'POST',headers:{cookie,origin,'connection':'close','content-type':'application/json','x-polygon':'1'},body:JSON.stringify(data)});
    const set=response.headers.get('set-cookie');if(set)cookie=set.split(';')[0];const x=await response.json();assert.equal(response.status,status,path+': '+JSON.stringify(x));return x;
  };}
  const owner=device(),bot=device(),other=device();const pc={login:'Creator',password:randomUUID()},bc={login:'nya',password:randomUUID(),profilePublic:true};
  const {user:creator}=await owner('register',pc),{user}=await bot('register',bc),{user:otherId}=await other('register',{login:'Human',password:randomUUID()});
  const start=await bot('progress',{userId:user.id,revision:0,progress:blankProgress()});
  await other('progress',{userId:otherId.id,revision:0,progress:blankProgress()});
  launch(pc.login);await owner('profile/admin/enable',{userId:creator.id,enabled:true});
  const base='profile/admin/players',who={userId:creator.id,targetId:user.id};
  const old=await bot('runs/start',{userId:user.id,revision:start.revision,mode:'main',rules:buildMainRules});assert.equal(old.config.botRewardLimit,undefined);
  const detail=(await owner(base+'/get',who)).player;
  const mark={...who,login:bc.login,revision:detail.revision,requestId:randomUUID(),action:{kind:'bot',value:true},confirm:bc.login};
  await other(base+'/edit',{...mark,userId:otherId.id},403);
  await owner(base+'/edit',{...mark,confirm:'Human'},400);
  const marked=(await owner(base+'/edit',mark)).player;assert.equal(marked.bot,true);
  await bot('session',{},401);const account=await bot('login',bc);assert.equal(account.botMedal,true);assert.equal(account.admin,undefined);
  await bot('runs/finish',{...cleared,runId:old.runId,userId:user.id,mode:'main'},400);
  const forged=structuredClone(account.progress);forged.meta.coins=999999;forged.meta.botMedal=false;
  const saved=await bot('progress',{userId:user.id,revision:account.revision,resetEpoch:account.resetEpoch,progress:forged});assert.equal(saved.botMedal,true);assert.equal(saved.progress.meta.coins,0);
  const ticket=await bot('runs/start',{userId:user.id,revision:saved.revision,mode:'main',rules:buildMainRules});assert.equal(ticket.config.botRewardLimit,true);
  const c=config();Object.assign(c.mods,{dmg:2,hp:450,armor:8});c.botRewardLimit=true;
  const db=new DatabaseSync(database);db.prepare('UPDATE main_runs SET config=?, seed=? WHERE id=?').run(JSON.stringify(c),7,ticket.runId);db.close();
  const limited={...cleared,runId:ticket.runId,outcome:{...cleared.outcome,score:Math.floor(cleared.outcome.score/10)}};
  const reduced=replayAdminAware({runId:ticket.runId,seed:7,rules:buildMainRules},c,limited,false);assert.deepEqual(reduced.outcome,limited.outcome);assert.equal(reduced.riftBonusCoins,undefined);assert.ok(reduced.verifiedRunCoins>0);
  assert.equal(replayAdminAware({runId:ticket.runId,seed:7,rules:buildMainRules},c,{...cleared,runId:ticket.runId},false),null);
  now+=850000;const post={...limited,mode:'main',userId:user.id};const receipt=await bot('runs/finish',post);
  assert.equal(receipt.accepted,true);assert.equal(receipt.verifiedRunCoins,reduced.verifiedRunCoins);assert.equal(receipt.riftBonusCoins,undefined);assert.equal(receipt.coreMilestones,undefined);
  const credited=await bot('session');assert.equal(credited.progress.meta.coins,reduced.verifiedRunCoins);
  assert.deepEqual(await bot('runs/finish',post),receipt);assert.equal((await bot('session')).progress.meta.coins,reduced.verifiedRunCoins);
  const board=await bot('leaderboard',{board:'build'});assert.equal(board.mine.score,limited.outcome.score);
  assert.deepEqual((await other('profile/public',{name:'nya',board:'build'})).profile.medals,[{kind:'bot'}]);
  assert.equal((await other('session')).botMedal,undefined);
  const current=(await owner(base+'/get',who)).player;now+=60001;
  await owner(base+'/edit',{...mark,revision:current.revision,requestId:randomUUID(),action:{kind:'bot',value:false}});
  const unmarked=await bot('login',bc);assert.equal(unmarked.botMedal,undefined);
  const normal=await bot('runs/start',{userId:user.id,revision:unmarked.revision,mode:'main',rules:buildMainRules});assert.equal(normal.config.botRewardLimit,undefined);
  assert.deepEqual(await bot('runs/finish',post),receipt);
});

test('BOT reward factor applies once to all score/coin bonuses, not guest or winter',async()=>{
  const {headlessGame}=await import('../server/replay.mjs');
  const ticket={runId:'factor-qa',seed:42,rules:riftMainRules};
  function simulated(cfg,t,win=false){
    const g=headlessGame();g.applyMeta(cfg);g.reset(t,win);
    Object.assign(g,{score:123456,kills:100,bonusScore:10000,bonusCoins:100,riftExtraScore:12345,riftExtraCoins:222});
    return g;
  }
  const c=config(),ordinary=simulated(c,ticket),marked=simulated({...c,botRewardLimit:true},ticket);
  assert.equal(marked.score,ordinary.score);assert.equal(marked.result().score,Math.floor(ordinary.result().score/10));
  assert.equal(marked.result().coins,Math.floor(ordinary.result().coins/10));assert.equal(marked.verifiedRunCoins,marked.result().coins);
  assert.equal(marked.riftBonusCoins,Math.floor(ordinary.riftBonusCoins/10));
  assert.equal(simulated({...c,botRewardLimit:true},undefined).serverPaysFullRun,false);
  assert.equal(simulated({...c,botRewardLimit:true},ticket,true).serverPaysFullRun,false);
});

test('existing Rift wallet schema upgrades without changing prior receipts',async()=>{
  const {createRiftWallet}=await import('../server/rift-wallet.mjs');
  const db=new DatabaseSync(':memory:');
  try {
    db.exec(`CREATE TABLE players(id TEXT PRIMARY KEY,revision INTEGER,progress TEXT,updated_at INTEGER);
      INSERT INTO players VALUES('p',3,'{"meta":{"coins":42}}',0);
      CREATE TABLE rift_coin_receipts(run_id TEXT PRIMARY KEY,player_id TEXT REFERENCES players(id),revision INTEGER,coins INTEGER CHECK(coins>0),UNIQUE(player_id,revision));
      INSERT INTO rift_coin_receipts VALUES('legacy','p',3,42);`);
    const wallet=createRiftWallet(db,()=>123);
    assert.equal(wallet.receipt('p','legacy'),42);assert.equal(wallet.kind('p','legacy'),'rift');
    wallet.credit('p','new',7,'bot');wallet.credit('p','new',7,'bot');
    assert.equal(wallet.receipt('p','new'),7);assert.equal(wallet.kind('p','new'),'bot');assert.equal(wallet.revision('p'),4);
    assert.equal(JSON.parse(db.prepare("SELECT progress FROM players WHERE id='p'").get().progress).meta.coins,49);
  } finally {db.close();}
});

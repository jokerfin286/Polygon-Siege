import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createApi } from '../server/api.mjs';
import { blankProgress } from '../src/account/progress.ts';
import { headlessGame } from '../server/replay.mjs';
import { RunLog, command, hz, buildMainRules } from '../src/ranking/run.ts';

function play(ticket) {
  const game=headlessGame();
  const log=new RunLog(ticket);
  let result;
  game.onResult=r=>{result=r;};
  game.applyMeta(ticket.config);
  game.reset(ticket);
  for(let n=0;n<24000&&!result;n++) {
    if(game.phase==='levelup') { log.record(command.pick); game.pick(game.choices[0].key); }
    log.frame(game,1/hz);
  }
  assert(result);
  return log.proof(result);
}

test('Registration visibility is explicit, never overwrites existing accounts, and gates public title tone',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'ps-registration-sharing-'));
  const database=join(dir,'test.sqlite');
  let backend,now=Date.now();
  const server=createServer((req,res)=>backend.handle(req,res));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  const start=(cosmeticOwnerLogin='')=>{
    backend?.close();
    backend=createApi({origin,database,clock:()=>now,cosmeticOwnerLogin});
  };
  start();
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
  const credentials=login=>({login,password:randomUUID(),remember:true});
  const guest=device(),legacyOpen=device(),legacyClosed=device();
  const openCreds=credentials('EarlyOpenQA'),closedCreds=credentials('EarlyClosedQA');
  const beforeOpen=await legacyOpen('register',openCreds);
  const beforeClosed=await legacyClosed('register',closedCreds);
  assert.equal(beforeOpen.profilePublic,false);
  assert.equal(beforeClosed.profilePublic,false);
  assert.equal((await legacyOpen('profile/visibility',{userId:beforeOpen.user.id,public:true})).profilePublic,true);

  const ownerCreds=credentials('FreshDefaultQA');
  start();
  const newOptIn=device(),newOptOut=device(),invalid=device();
  assert.equal((await newOptOut('register',{...credentials('FreshPrivateQA'),profilePublic:false})).profilePublic,false);
  const badCreds=credentials('BadPreferenceQA');
  assert.deepEqual(await invalid('register',{...badCreds,profilePublic:'true'},400),{error:'badVisibility'});
  assert.equal((await invalid('register',badCreds)).profilePublic,false,'A rejected registration must not consume the login');
  const newOwner=await newOptIn('register',{...ownerCreds,profilePublic:true});
  assert.equal(newOwner.profilePublic,true);
  await guest('register',{...openCreds,profilePublic:false},409);
  await guest('register',{...closedCreds,profilePublic:true},409);
  assert.equal((await legacyOpen('login',{...openCreds,profilePublic:false})).profilePublic,true);
  assert.equal((await legacyClosed('login',{...closedCreds,profilePublic:true})).profilePublic,false);

  start(ownerCreds.login);
  const publicProfile=()=>guest('profile/public',{name:ownerCreds.login,board:'build'});
  assert.deepEqual(await publicProfile(),{profile:null},'A new opt-in account not in the top remains absent');
  const initialize=async(device,account)=>device('progress',{userId:account.user.id,revision:0,progress:blankProgress(),winterChoices:1});
  async function ranked(device,account) {
    const saved=await initialize(device,account);
    const input={userId:account.user.id,revision:saved.revision,mode:'main',rules:buildMainRules};
    for(let i=0;i<3;i++){
      const ticket=await device('runs/start',input);
      const proof=play(ticket);
      now+=900_000;
      const receipt=await device('runs/finish',{...input,...proof});
      assert.equal(receipt.accepted,true);
      if(receipt.personalBest)return;
    }
    assert.fail('A genuine input-only run should enter the local board');
  }
  await ranked(newOptIn,newOwner);
  await ranked(legacyOpen,beforeOpen);
  const readBoard=async(device=guest)=>{
    const board=await device('leaderboard',{board:'build'});
    assert.deepEqual(board.top.map(r=>r.name).sort(),[openCreds.login,ownerCreds.login].sort());
    assert(!JSON.stringify(board).includes(newOwner.user.id));
    return board;
  };
  const keys=['level','ms','name','rank','score','shape'];
  const find=(board,name=ownerCreds.login)=>board.top.find(row=>row.name===name);
  assert.deepEqual(Object.keys(find(await readBoard())).sort(),keys);
  assert.equal((await publicProfile()).profile.title,null);
  await legacyOpen('profile/cosmetic-title',{userId:beforeOpen.user.id,title:'admin'},403);
  const select=title=>newOptIn('profile/cosmetic-title',{userId:newOwner.user.id,title});
  const share=value=>newOptIn('profile/visibility',{userId:newOwner.user.id,public:value});
  for(const titleTone of ['admin','creator','beta']){
    await select(titleTone);
    const board=await readBoard(newOptIn);
    assert.deepEqual(Object.keys(find(board)).sort(),[...keys,'titleTone']);
    assert.equal(find(board).titleTone,titleTone);
    assert.equal(board.mine.titleTone,titleTone);
    assert.equal(find(board,openCreds.login).titleTone,undefined);
    assert.deepEqual((await publicProfile()).profile.title,titleTone);
  }
  await share(false);
  assert.deepEqual(Object.keys(find(await readBoard())).sort(),keys);
  assert.deepEqual(await publicProfile(),{profile:null});
  const ownSession=await newOptIn('session');
  assert.equal(ownSession.cosmetics.title,'beta','Opt-out hides the color without changing the owner selection');
  await share(true);
  assert.equal(find(await readBoard()).titleTone,'beta');
  await select(null);
  assert.deepEqual(Object.keys(find(await readBoard())).sort(),keys);
  await select('beta');
  start();
  assert.deepEqual(Object.keys(find(await readBoard())).sort(),keys,'An opted-in account without an active grant must not color the row');
  assert.equal((await publicProfile()).profile.title,null);
  assert.equal((await legacyOpen('session')).profilePublic,true);
  assert.equal((await legacyClosed('session')).profilePublic,false);
});

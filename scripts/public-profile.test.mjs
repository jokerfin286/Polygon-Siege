import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createApi } from '../server/api.mjs';
import { seedLegacyProgress } from './legacy-progress-fixture.mjs';
import { headlessGame } from '../server/replay.mjs';
import { RunLog, command, hz, buildMainRules, buildSlotLimit } from '../src/ranking/run.ts';
import { blankProgress } from '../src/account/progress.ts';

function play(ticket) {
  const game = headlessGame();
  const log = new RunLog(ticket);
  let result;
  game.onResult = r => { result = r; };
  game.applyMeta(ticket.config);
  game.reset(ticket);
  for (let frame = 0; frame < 24_000 && !result; frame++) {
    if (game.phase === 'levelup') {
      log.record(command.pick);
      game.pick(game.choices[0].key);
    }
    log.frame(game, 1/hz);
  }
  assert(result, 'The local input-only test run should reach an actual result');
  const cards = [];
  for (let slot = 0; slot < buildSlotLimit; slot++) {
    const id = game.buildCardId(slot);
    if (id) cards.push({ id, rank: game.owned[id] });
  }
  return { proof: log.proof(result), cards, weapons: [...game.weapons] };
}

test('Public profile opt-in is owner-only and changes a strict projection of visible leaderboard rows', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ps-profile-sharing-'));
  const database = join(dir,'test.sqlite');
  let now = Date.UTC(2026,11,16,12), api;
  const server = createServer((req,res) => api.handle(req,res));
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  const origin = 'http://127.0.0.1:'+server.address().port;
  const restart = (cosmeticOwnerLogin='') => {
    api?.close();
    api = createApi({ origin,database,clock:()=>now,cosmeticOwnerLogin });
  };
  restart();
  t.after(async()=>{
    await new Promise(resolve=>server.close(resolve));
    api.close();
    rmSync(dir,{recursive:true,force:true});
  });
  const device = () => {
    let cookie = '';
    return async (path, data={}, status=200) => {
      const r=await fetch(origin+'/api/'+path,{method:'POST',
        headers:{origin,cookie,'Content-Type':'application/json','X-Polygon':'1'},
        body:JSON.stringify(data),
      });
      const set=r.headers.get('set-cookie');
      if(set) cookie=set.split(';')[0];
      const result=await r.json();
      assert.equal(r.status,status,path+' '+JSON.stringify(result));
      return result;
    };
  };
  const writer=device(), reader=device(), outsider=device(), guest=device();
  const own={login:'ShareProfileQA',password:randomUUID(),remember:true};
  const foreign={login:'OffboardQA',password:randomUUID(),remember:true};
  const a=await writer('register',own);
  const x=await outsider('register',foreign);
  assert.equal(a.profilePublic,false);
  const progress=blankProgress();
  Object.assign(progress.meta,{coins:987654,winter2026:true,winterTitle:true,winterTrail2026:true,winterTrailEquipped:true});
  progress.scores=[300,100,400,200].map((score,i)=>({
    name:'YOU',score,shape:'circle',level:4+i,time:32.123+i,kills:77+i,
    date:Date.UTC(2026,11,12+i,21,45,33),runId:'private-run-'+i,
  }));
  progress.best=400;
  progress.profilePublic=true;
  const save=(who,account,body)=>who('progress',{userId:account.user.id,revision:account.revision,progress:body,
    winterChoices:1,profilePublic:true});
  const preexisting=blankProgress();
  Object.assign(preexisting.meta,{winter2026:true,winterTitle:true,winterTrail2026:true,winterTrailEquipped:true});
  seedLegacyProgress(database,a.user.id,preexisting);
  let saved=await save(writer,a,progress);
  assert.equal(saved.profilePublic,false,'A save/import cannot opt a player into the public profile');
  assert.equal(saved.progress.profilePublic,undefined);
  await save(outsider,x,blankProgress());
  await reader('login',own);
  restart(own.login);

  const get=(who,name=own.login)=>who('profile/public',{name,board:'build'});
  const visibility=(who,userId,value,status=200)=>who('profile/visibility',{userId,public:value},status);
  assert.deepEqual(await get(guest),{profile:null});
  await visibility(guest,a.user.id,true,401);
  await visibility(outsider,a.user.id,true,401);
  await visibility(writer,x.user.id,true,401);
  await visibility(writer,a.user.id,'true',400);
  const start={userId:a.user.id,mode:'main',rules:buildMainRules,revision:saved.revision};
  let rankedRun;
  for(let tries=0;tries<3;tries++) {
    const ticket=await writer('runs/start',start);
    const verified=play(ticket);
    const { proof } = verified;
    now+=900_000;
    const receipt=await writer('runs/finish',{...start,...proof, rankedBuild: { cards: [{ id: 'mine', rank: 100 }] } });
    assert.equal(receipt.accepted,true);
    if(receipt.personalBest) { rankedRun = verified; break; }
  }
  const board=await guest('leaderboard',{board:'build'});
  assert.equal(board.top[0]?.name,own.login,'A real locally verified run is needed for top-100');
  assert.deepEqual(await get(writer),{profile:null});
  assert.deepEqual(await get(outsider),{profile:null});
  assert.deepEqual(await get(guest),{profile:null});
  assert.equal((await visibility(outsider,x.user.id,true)).profilePublic,true);
  assert.deepEqual(await get(guest,foreign.login),{profile:null},'Opt-in does not publish an offboard player');
  assert.deepEqual(await get(guest,'NoSuchProfile'),{profile:null});
  assert.deepEqual(await get(guest,'shareprofileqa'),{profile:null},'Lookup requires an exact visible nickname');

  assert.equal((await visibility(writer,a.user.id,true)).profilePublic,true);
  assert.equal((await reader('session')).profilePublic,true);
  const exposed=await get(guest);
  assert.deepEqual(await get(outsider),exposed);
  assert.deepEqual(Object.keys(exposed).sort(),['profile']);
  assert.deepEqual(Object.keys(exposed.profile).sort(),['medals','rankedBuild','runs','title']);
  const { score, shape, level, ms } = rankedRun.proof.outcome;
  assert.deepEqual(exposed.profile.rankedBuild, { score, shape, level, ms, cards: rankedRun.cards, weapons: rankedRun.weapons },
    'Read the actual verified loadout rather than client input or personal history');
  assert.deepEqual(await get(guest, own.login), exposed);
  assert.deepEqual(await guest('profile/public',{name:own.login,board:'archive'}), {profile:null});
  assert.equal(exposed.profile.title,'winter');
  assert(exposed.profile.medals.some(m=>m.kind==='winter'));
  assert(exposed.profile.medals.some(m=>m.kind==='trail'));
  assert(exposed.profile.medals.every(m=>Object.keys(m).join(',')==='kind'));
  assert.equal(exposed.profile.runs.length,3);
  assert.deepEqual(exposed.profile.runs.map(r=>r.score),[400,300,200]);
  assert(exposed.profile.runs.every(r=>Object.keys(r).sort().join(',')==='date,level,ms,score,shape'));
  assert.deepEqual(exposed.profile.runs[0],{score:400,shape:'circle',level:6,ms:34123,date:Date.UTC(2026,11,14)});
  assert.doesNotMatch(JSON.stringify(exposed),/987654|private-run-|runId|coins|progress|kills/);
  const choose=title=>reader('profile/cosmetic-title',{userId:a.user.id,title});
  await choose('beta');
  assert.equal((await get(guest)).profile.title,'beta');
  await choose(null);
  assert.equal((await get(guest)).profile.title,'winter');
  restart(own.login);
  assert.equal((await get(guest)).profile.title,'winter','Opt-in survives backend restarts');
  assert.deepEqual((await get(guest)).profile.rankedBuild, exposed.profile.rankedBuild, 'Verified build survives backend restart');
  assert.equal((await visibility(reader,a.user.id,false)).profilePublic,false);
  assert.equal((await writer('session')).profilePublic,false);
  assert.deepEqual(await get(guest),{profile:null});
  assert.deepEqual(await guest('leaderboard',{board:'build'}),board,'Revocation must not remove the compact leaderboard data');
  saved=await writer('session');
  assert.equal(saved.progress.meta.coins,987654);
  assert.equal(saved.progress.meta.winterTitle,true);
  assert.equal(saved.progress.scores.length,4,'Visibility must not edit any personal runs');
  // A row installed by an older release has no stored snapshot. Do not
  // substitute the account's inventory or replay from its personal history.
  const legacyDb = new DatabaseSync(database);
  try { legacyDb.prepare('DELETE FROM world_build_loadouts WHERE run_id=?').run(rankedRun.proof.runId); }
  finally { legacyDb.close(); }
  await visibility(writer,a.user.id,true);
  assert.equal((await get(guest)).profile.rankedBuild, undefined);
});

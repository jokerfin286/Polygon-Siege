import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApi } from '../server/api.mjs';
import { checkAccount } from '../src/account/api.ts';
import { blankProgress } from '../src/account/progress.ts';

test('Private one-shot startup clears only the approved owner reset collection, rejects stale saves and is idempotent', async () => {
  const temp = mkdtempSync(join(tmpdir(), 'ps-cleanup-'));
  const database = join(temp, 'temporary.sqlite');
  let api;
  const server = createServer((req, res) => api.handle(req, res));
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const cosmeticOwnerLogin = 'ExampleOwner';
  const base = { origin, database, cosmeticOwnerLogin };
  const secret = 'synthetic-only-password';
  const jar = {};
  async function send(person, path, data = {}, status = 200) {
    const r = await fetch(origin + '/api/' + path, { method:'POST', headers:{ origin, 'content-type':'application/json','x-polygon':'1',
      cookie: jar[person] ?? '' }, body: JSON.stringify(data)});
    const cookie = r.headers.get('set-cookie');
    if(cookie) jar[person] = cookie.split(';')[0];
    assert.equal(r.status, status);
    return await r.json();
  }
  const action = 'v1:exampleowner:' + '3'.repeat(32);
  try {
    api = createApi(base);
    const owner = await send('owner','register',{login:cosmeticOwnerLogin,password:secret});
    const other = await send('other','register',{login:'AnotherPlayer',password:secret});
    const db = new DatabaseSync(database);
    const seed = blankProgress();
    seed.best = 987;
    seed.scores = [{name:'YOU',score:987,time:42,kills:5,level:3,date:1735023100000,shape:'circle'}];
    Object.assign(seed.meta, { coins:7000, unlockedColors:['teal','sky','violet','lime','white'], colorId:'white', upgrades:{s_hp:2},
      winter2026:true,winterTrail2026:true,winterTrailEquipped:true,
      resetUnlocks:['pr-chrome','pr-ion','pr-core'],resetOwned:['pr-chrome','pr-ion'],resetEquipped:{skin:'pr-chrome',trail:'pr-ion'},
      lastReset:{id:'old-receipt',reward:'rare',unlocks:['pr-core']},resetRewards:{rare:2,common:1},shopSpent:4000 });
    for(const a of [owner,other]) {
      db.prepare('UPDATE players SET revision=7,progress=? WHERE id=?').run(JSON.stringify(seed),a.user.id);
      db.prepare('INSERT INTO full_reset_epochs (player_id,reset_id) VALUES (?,?)').run(a.user.id,'old-receipt');
    }
    const before = await send('other','session');
    api.close();
    api = createApi({...base,ownerResetMaintenance:action.replace('exampleowner','anotherplayer')});
    assert.deepEqual((await send('owner','session')).progress,seed);
    api.close();
    db.prepare('DELETE FROM full_reset_epochs WHERE player_id=?').run(owner.user.id);
    api = createApi({...base,ownerResetMaintenance:action});
    assert.deepEqual((await send('owner','session')).progress,seed);
    api.close();
    db.prepare('INSERT INTO full_reset_epochs (player_id,reset_id) VALUES (?,?)').run(owner.user.id,'old-receipt');
    api = createApi({...base,ownerResetMaintenance:action});
    const after = checkAccount(await send('owner','session'));
    assert.equal(after.revision,8);
    assert.equal(after.resetEpoch,'old-receipt');
    assert.deepEqual(after.progress.scores,seed.scores);
    assert.equal(after.progress.best,seed.best);
    assert.equal(after.progress.meta.shopSpent,4000);
    for(const key of ['resetUnlocks','resetOwned','resetEquipped','resetRewards','lastReset']) assert.ok(!(key in after.progress.meta));
    for(const key of ['coins','unlockedColors','colorId','upgrades','winter2026','winterTrail2026','winterTrailEquipped']) assert.deepEqual(after.progress.meta[key],seed.meta[key]);
    assert.deepEqual(await send('other','session'),before);
    await send('owner','progress',{userId:owner.user.id,revision:8,progress:seed,resetEpoch:'older-epoch'},409);
    await send('owner','progress',{userId:owner.user.id,revision:8,progress:seed,resetEpoch:after.resetEpoch},409);
    await send('owner','shop/reset',{userId:owner.user.id,revision:8,requestId:'old-receipt',confirmReset:'arsenal-one-item-v2'},409);
    const saved=await send('owner','progress',{userId:owner.user.id,revision:8,progress:{...after.progress,meta:{...after.progress.meta,coins:7100}},resetEpoch:after.resetEpoch});
    assert.equal(saved.progress.meta.coins,7100);
    api.close(); api=createApi({...base,ownerResetMaintenance:action});
    assert.deepEqual(await send('owner','session'),saved);
    db.close();
  } finally { api?.close(); await new Promise(r=>server.close(r)); rmSync(temp,{recursive:true,force:true}); }
});

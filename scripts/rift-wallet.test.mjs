import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createApi } from '../server/api.mjs';
import { createRiftWallet } from '../server/rift-wallet.mjs';
import { blankProgress } from '../src/account/progress.ts';
import { api } from '../src/account/api.ts';
import { CloudSave } from '../src/account/sync.ts';
import { RESET_UNLOCK_TERMS } from '../src/game/prestige.ts';

test('Replay credit, retry, stale save, multiple devices and reset on an isolated real API', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ps-rift-coins-')), database = join(dir, 'fixture.sqlite');
  let backend, cookie;
  const server = createServer((req, res) => backend.handle(req, res));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  backend = createApi({ origin, database });
  const fixtures = new DatabaseSync(database), wallet = createRiftWallet(fixtures, Date.now);
  t.after(async () => { await new Promise(r => server.close(r)); fixtures.close(); backend.close(); rmSync(dir, {recursive:true,force:true}); });
  async function send(path, body, status = 200) {
    const res = await fetch(origin + '/api/' + path, { method:'POST', headers: {
      origin, 'X-Polygon':'1', 'Content-Type':'application/json', ...(cookie ? {cookie} : {}),
    }, body: JSON.stringify(body) });
    if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
    const json = await res.json();
    assert.equal(res.status, status, JSON.stringify(json));
    return json;
  }
  const {user} = await send('register', {login:'RiftWallet',password:randomUUID()});
  const base = blankProgress(); base.meta.coins = 10; base.meta.upgrades.s_hp = 1;
  await send('progress', {userId:user.id,revision:0,progress:base});
  const award = (run, amount, commit = true) => {
    fixtures.exec('BEGIN IMMEDIATE');
    wallet.credit(user.id, run, amount);
    fixtures.exec(commit ? 'COMMIT' : 'ROLLBACK');
  };
  award('a',30,false);
  assert.equal(wallet.receipt(user.id,'a'),0);
  award('a',30); award('a',30);
  assert.equal(wallet.receipt(user.id,'a'),30);
  assert.equal((await send('session',{})).progress.meta.coins,40);
  const local = structuredClone(base); local.meta.coins = 25;
  const legacyBody = {userId:user.id,revision:1,progress:local};
  const legacyConflict = await send('progress',legacyBody,409);
  assert.equal(legacyConflict.latest.progress.meta.coins,40,'old clients must not receive a successful automatic rebase');
  const retryBody = {...legacyBody,riftWalletVersion:1};
  const rebased = await send('progress',retryBody);
  assert.equal(rebased.progress.meta.coins,55);
  assert.deepEqual(await send('progress',retryBody),rebased,'lost response to stale save cannot duplicate replay bonus');
  assert.equal(rebased.coreCaseRevision,2);
  assert.equal(rebased.riftCreditRevision,2);
  // A stale tab that only learned the latest revision cannot undo the payout.
  await send('progress',{...retryBody,revision:rebased.revision},409);
  award('b',18);
  const secondDevice = await send('session',{});
  assert.equal(secondDevice.progress.meta.coins,73);
  const spent = structuredClone(secondDevice.progress); spent.meta.coins = 61;
  const paid = await send('progress',{userId:user.id,revision:secondDevice.revision,
    coreCaseRevision:secondDevice.coreCaseRevision,progress:spent});
  const stale = await send('progress',{...retryBody,progress:base},409);
  assert.equal(stale.latest.progress.meta.coins,61,'unrelated purchase is never rolled back by a rebase');
  const reset = await send('shop/reset',{userId:user.id,requestId:'rift-reset-fixture',revision:paid.revision,confirmReset:RESET_UNLOCK_TERMS});
  assert.equal(reset.progress.meta.coins,0);
  await send('progress',retryBody,409);
  award('b',18);
  assert.equal((await send('session',{})).progress.meta.coins,0,'old receipt cannot resurrect reset balance');
});

test('Queued edit while a save is rebased carries a confirmed Rift credit once', async t => {
  const values = new Map(), original = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{setItem:(k,v)=>values.set(k,v),getItem:k=>values.get(k)??null,removeItem:k=>values.delete(k)}});
  t.after(()=>{if(original) Object.defineProperty(globalThis,'localStorage',original);else delete globalThis.localStorage;});
  let release, calls = 0;
  const waiting = new Promise(r=>{ release=r; });
  const account = {user:{id:'local-rift',login:'Local'},revision:1,updatedAt:1,progress:blankProgress()};
  const cloud = new CloudSave(account, {save:async(_id, rev, input, _epoch, barrier)=>{
    calls++;
    if(calls===1){
      assert.equal(rev,1); assert.equal(barrier,0); await waiting;
      const progress=structuredClone(input); progress.meta.coins+=20;
      return {...account,progress,revision:3,coreCaseRevision:2,riftCreditRevision:2};
    }
    assert.equal(rev,3); assert.equal(barrier,2); assert.equal(input.meta.coins,26);
    return {...account,progress:input,revision:4,coreCaseRevision:2,riftCreditRevision:2};
  }});
  const edit = n => {const p=blankProgress(); p.meta.coins=n;return p;};
  cloud.change(edit(3)); cloud.change(edit(6)); release();
  await cloud.flush();
  assert.equal(calls,2); assert.equal(cloud.progress.meta.coins,26); assert.equal(cloud.dirty,false);
});

test('Cold-start local edits rebase using the original wallet barrier, not the new session barrier', async t => {
  const values = new Map(), original = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{setItem:(k,v)=>values.set(k,v),getItem:k=>values.get(k)??null,removeItem:k=>values.delete(k)}});
  t.after(()=>{if(original) Object.defineProperty(globalThis,'localStorage',original);else delete globalThis.localStorage;});
  const session = {user:{id:'cold-rift',login:'Cold'},revision:2,updatedAt:2,progress:blankProgress(),coreCaseRevision:2,riftCreditRevision:2};
  session.progress.meta.coins = 38;
  const local = blankProgress(); local.meta.coins = 11;
  values.set('polygon-siege-queue-v1:cold-rift', JSON.stringify({id:'cold-save',revision:1,progress:local,walletBarrier:0,winterChoices:2}));
  const cloud = new CloudSave(session,{save:async(_id,rev,progress,_epoch,barrier)=>{
    assert.equal(rev,1); assert.equal(barrier,0);
    const rebased=structuredClone(progress); rebased.meta.coins+=30;
    return {...session,revision:3,progress:rebased};
  }});
  assert.equal(cloud.snapshot().status,'offline'); assert.equal(cloud.progress.meta.coins,11);
  await cloud.flush();
  assert.equal(cloud.progress.meta.coins,41); assert.equal(cloud.dirty,false);
  assert.equal(values.size,0);
});

test('Finish receipt bypasses an older pending session read and retries an offline local result before adopting balance', async t => {
  const original = api.session; t.after(()=>{api.session=original;});
  const user = {id:'receipt-rift',login:'Receipt'};
  const before = {user,revision:1,updatedAt:1,progress:blankProgress()};
  const fresh = {...before,revision:2,coreCaseRevision:2,riftCreditRevision:2,progress:blankProgress()};
  fresh.progress.meta.coins=50;
  let calls=0, reads=0, release;
  const old = new Promise(r=>{release=r;});
  api.session=()=> (++reads===1 ? old : Promise.resolve(fresh));
  const cloud=new CloudSave(before,{save:async (_id,rev,p,_epoch,barrier)=>{
    assert.equal(rev,1); assert.equal(barrier,0);
    if (++calls<=2) throw Error('offline');
    const progress=structuredClone(p); progress.meta.coins+=50;
    return {...fresh,revision:3,progress};
  }});
  const poll=cloud.refreshAfterExternalReset();
  const local=blankProgress(); local.meta.coins=12;
  cloud.change(local); await cloud.flush();
  assert.equal(cloud.snapshot().status,'offline'); assert.equal(cloud.dirty,true);
  await cloud.refreshRiftWallet(); // resolves despite an older pre-award read still in flight
  assert.equal(reads,2); assert.equal(calls,3);
  assert.equal(cloud.dirty,false); assert.equal(cloud.progress.meta.coins,62);
  release(before); await poll;
  assert.equal(cloud.snapshot().status,'synced'); assert.equal(cloud.progress.meta.coins,62);
});

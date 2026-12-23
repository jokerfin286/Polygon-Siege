import test from 'node:test';
import assert from 'node:assert/strict';
import { headlessGame } from '../server/replay.mjs';
import { buildStartConfig, newMeta } from '../src/game/meta.ts';
import { addResult } from '../src/game/storage.ts';
import { riftMainRules, distorterMainRules } from '../src/ranking/run.ts';
import { riftWalls, touchesRiftWall } from '../src/game/rift.ts';

const tick = 1 / 60;
const ticket = { runId: 'local-rift-check', seed: 9234, rules: riftMainRules };
function game(t = ticket, winter = false, guest = false) {
  const g = headlessGame(); g.applyMeta(buildStartConfig(newMeta()));
  g.reset(t, winter, undefined, guest); return g;
}
function boss(g) {
  const e = g.spawnEnemy(g.campaignBossIds[0], g.px + 450, g.py + 220, 1);
  assert.ok(e?.def.boss);
  g.killEnemy(e); g.fx.hitStop = 0;
}
function offer(g) {
  assert.equal(g.riftField, null); boss(g);
  assert.equal(g.riftField.status, 'portal');
  assert.equal(g.riftField.seconds, 15);
  return { ...g.riftField.portal };
}
function enter(g) {
  const p = offer(g); g.px = p.x; g.py = p.y;
  g.frame(tick);
  assert.equal(g.riftField.status, 'active');
  assert.equal(g.riftField.seconds, 90);
  assert.equal(g.riftField.portal, null);
  return p;
}
function advance(g, seconds) {
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    if (g.phase === 'levelup') g.pick(g.choices[0].key);
    g.frame(tick);
  }
}

test('portal after first boss only; active simulation, not pause time, consumes its 15-second window', () => {
  const g = game(); const p = offer(g);
  assert.ok(Math.hypot(p.x - g.px, p.y - g.py) > g.pr + p.r);
  g.pause(); advance(g, 16); assert.equal(g.riftField.seconds, 15); g.resume();
  advance(g, 15 - tick); assert.equal(g.riftField.status, 'portal');
  advance(g, tick); assert.equal(g.riftField.status, 'expired');
  assert.equal(g.riftField.portal, null); assert.equal(g.riftField.bonusScore, 0);
  boss(g); assert.equal(g.riftField.status, 'expired');
  g.reset(ticket); assert.equal(g.riftField, null);
});

test('winter and issued v10 tickets never open a Rift; an ordinary local guest can enter by touch', () => {
  for (const g of [game({...ticket, rules:distorterMainRules}), game(ticket, true)]) {
    boss(g); g.frame(tick); assert.equal(g.riftField, null);
  }
  const guest = game(null, false, true); enter(guest);
  assert.equal(guest.riftField.stage, 1);
});

test('three distinct telegraphed boundary patterns: warning rectangles do not damage before activation', () => {
  const layouts = [0,30,60].map(age => {
    const preview = riftWalls(age + 1.99), active = riftWalls(age + 2.01);
    assert.ok(preview.length > 0);
    assert.deepEqual(preview.map(({live,...r}) => r), active.map(({live,...r}) => r));
    const a=active[0], x=a.x+a.w/2, y=a.y+a.h/2;
    assert.equal(touchesRiftWall(preview[0], x, y, 15), false);
    assert.equal(touchesRiftWall(a, x, y, 15), true);
    return JSON.stringify(active);
  });
  assert.equal(new Set(layouts).size, 3);
});

test('player, main arena and clocks survive the excursion; exactly one segment bonus, not a run-wide multiplier', () => {
  const g = game(); g.score = 18005; g.kills = 37; g.hp = g.maxHp - 25;
  g.hasDash = true; g.rerolls = 2; const weapons = g.weapons.slice();
  const homeDims = [g.worldW,g.worldH];
  const p = offer(g);
  const marker = g.spawnEnemy('ecircle', 212, 150, 1);
  const token = g.buildTokenDrop; assert.ok(token);
  g.px = p.x; g.py = p.y; const beforeHP=g.hp;
  g.frame(tick);
  assert.equal(g.riftField.status, 'active'); assert.equal(g.hp,beforeHP);
  assert.deepEqual(g.weapons,weapons); assert.equal(g.hasDash,true); assert.equal(g.rerolls,2);
  assert.equal(g.enemies.includes(marker),false); assert.equal(g.buildTokenDrop,null);
  assert.deepEqual([g.worldW,g.worldH],[1280,960]);
  const start = {score:g.score,kills:g.kills,elapsed:g.elapsed,wave:g.wave};
  const markerPos = [marker.x,marker.y]; const bossDue = g.bossT - g.elapsed;
  // Isolate timing/economy from random combat loot; this is a fixture, not a published run.
  g.invuln = 9999; g.xpNeed = 1e9;
  for (const [seconds,expectedStage] of [[30.1,2],[30,3],[29.8,3]]) {
    advance(g,seconds);
    assert.equal(g.riftField.status,'active');
    assert.equal(g.riftField.stage,expectedStage);
    assert.equal(g.riftField.bonusScore,0);
    assert.deepEqual([marker.x,marker.y],markerPos);
    assert.equal(g.wave,start.wave);
  }
  // The final ordinary frame after return is deliberately not advanced.
  for(let i=0;i<60 && g.riftField.status==='active';i++)g.frame(tick);
  const r=g.riftField; assert.equal(r.status,'cleared');
  const rawScore=g.score-r.bonusScore-start.score, rawKills=g.kills-start.kills;
  assert.ok(rawScore>0 && rawKills>0);
  assert.equal(r.bonusScore,Math.floor(rawScore + 1e-8));
  assert.equal(r.bonusCoins,Math.floor((rawScore/100+rawKills*.5)*g.coinMul*(1+g.stats.salvage) + 1e-8));
  assert.ok(Math.abs((g.elapsed-start.elapsed)-90)<.001);
  assert.ok(Math.abs((g.bossT-g.elapsed)-bossDue)<.001);
  assert.equal(g.enemies.includes(marker),true); assert.deepEqual([marker.x,marker.y],markerPos);
  assert.deepEqual(g.buildTokenDrop,token); assert.deepEqual([g.worldW,g.worldH],homeDims);
  assert.ok(Math.hypot(g.px-p.x,g.py-p.y)<2 && g.invuln>0);
  const result=g.result(), rawCoins=Math.max(1,Math.floor(((g.score-r.bonusScore)/100+g.kills*.5)*g.coinMul*(1+g.stats.salvage)));
  assert.equal(result.coins,rawCoins+r.bonusCoins);
  const a=addResult(result,newMeta(),[],0), b=addResult(result,a.meta,a.scores,a.best);
  assert.equal(a.credit,result.coins); assert.equal(b.credit,0);
  const bonus=[r.bonusScore,r.bonusCoins];
  advance(g,1); assert.deepEqual([g.riftField.bonusScore,g.riftField.bonusCoins],bonus);
});

test('death inside the Rift gives base earnings only; quitting early never emits a payable result', () => {
  const dead=game(); enter(dead);
  dead.killEnemy(dead.spawnEnemy('ecircle', 400,400,1));
  assert.ok(dead.score>0); const baseScore=dead.score; let result;
  dead.onResult=r=>result=r; dead.invuln=0; dead.hurtPlayer(1e6,100,100);
  assert.equal(dead.phase,'dead'); assert.equal(dead.riftField.status,'failed');
  assert.equal(dead.riftField.bonusCoins,0); assert.equal(dead.riftField.bonusScore,0);
  assert.equal(result.score,Math.floor(baseScore));
  assert.equal(result.coins,Math.max(1,Math.floor(baseScore/100+dead.kills*.5)));
  const quit=game(); enter(quit); let paid=0; quit.onResult=()=>paid++; quit.leaveRun();
  assert.equal(quit.phase,'menu'); assert.equal(paid,0); assert.equal(quit.riftBonusCoins,0);
});

test('lethal contact on the final simulation frame wins over the completion bonus', () => {
  const g=game(); enter(g); g.riftAge=90-tick/2; g.hp=1; g.invuln=0;
  const lastGate=riftWalls(g.riftAge)[0]; assert.ok(lastGate.live);
  g.px=lastGate.x+lastGate.w/2; g.py=lastGate.y+lastGate.h/2;
  g.frame(tick);
  assert.equal(g.phase,'dead'); assert.equal(g.riftField.status,'failed');
  assert.equal(g.riftField.bonusScore,0); assert.equal(g.riftField.bonusCoins,0);
});

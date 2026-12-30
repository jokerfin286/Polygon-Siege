/** Offline fixed-loadout comparison. No account, browser, network or ranking submission.
 * Synthetic starting cards and static motion hold the experiment constant. This
 * is not a valid ranked proof and does not model human decision-making.
 */
import assert from 'node:assert/strict';
import { headlessGame } from '../server/replay.mjs';
import { SHAPE_ORDER, UPGRADES } from '../src/game/defs.ts';
import { activeEvolutions } from '../src/game/buildEvolutions.ts';
import { newMeta, buildStartConfig } from '../src/game/meta.ts';
import { buildMainRules, riftMainRules, hz } from '../src/ranking/run.ts';

const scenarios = {
  mobility: ['mine','dash','orbit','bombdrop','slowfield','dmg'],
  sustain: ['healDrone','shieldDrone','panicPulse','tractorDrone','fieldMedicine','dmg'],
  elemental: ['homing','pierce','frostDrone','shockDrone','fire','shock'],
  fortification: ['turret','beacon','golem','mortarDrone','formation','dmg'],
  control: ['dmg','rate','hp','regen','armor','crit'],
};
const late = process.argv.includes('--late');
const sessions = late ? [
  {seed: 83, rank: 3, duration: 240, pattern: ['d','s','a','w']},
] : [
  {seed: 37, rank: 1, duration: 120, pattern: ['d','s','a','w']},
  {seed: 197, rank: 2, duration: 120, pattern: ['d','','s','','a','','w','']},
];
const base = buildStartConfig(late ? {...newMeta(), upgrades: {s_hp:4,s_dmg:4,s_regen:3,s_rate:3,s_armor:3,s_pickup:2}} : newMeta());
const def = id => UPGRADES.find(x => x.id === id);
const results = [];
function sample(core, cards, session, rules) {
  const g = headlessGame();
  g.applyMeta({...base, startCore:{id:core, rank:session.rank}});
  g.reset({runId:'local-fixed-fixture',seed:session.seed,rules});
  assert.equal(g.shapeId,core);
  for (const id of cards) {
    const card = def(id); assert.ok(card,id);
    for(let i=0;i<Math.min(session.rank,card.max);i++)g.applyUpgrade(card);
  }
  assert.equal(g.buildSlots.length,6);
  assert.deepEqual(g.buildSlots,cards);
  // Fixed fixture: do not introduce RNG-dependent new cards/levels in the two
  // treatments. EXP pickups still score; enemy AI and damage remain native.
  g.xpNeed = Infinity;
  for(let f=0;f<session.duration*hz && g.phase==='playing';f++){
    if(f%120===0){
      g.keys.clear();
      const direction=session.pattern[Math.floor(f/120)%session.pattern.length];
      if(direction)g.keys.add(direction);
    }
    if(f%120===30)g.tryDash();
    g.frame(1/hz);
  }
  assert.ok(['playing','dead','clear'].includes(g.phase),g.phase);
  const values = {
    score: Math.floor(g.score), kills:g.kills, seconds: Math.round(g.elapsed*100)/100,
    hp: Math.round(Math.max(0,g.hp)/g.maxHp*1000)/10, phase:g.phase,
    wave:g.wave, bosses:g.defeatedBosses.size, rift:g.riftStatus, seed:g.seed,
  };
  assert.ok(Object.values(values).filter(v=>typeof v==='number').every(Number.isFinite));
  return values;
}
const group = process.argv.find(arg=>arg.startsWith('--group='))?.slice(8);
if(group)assert.ok(scenarios[group],group);
for(const [name,cards] of Object.entries(scenarios)){
  if(group&&name!==group)continue;
  const pairs=activeEvolutions(Object.fromEntries(cards.map(c=>[c,1])));
  for(const core of SHAPE_ORDER)for(const session of sessions){
    const baseline=sample(core,cards,session,riftMainRules);
    const candidate=sample(core,cards,session,buildMainRules);
    if(!pairs.length)assert.deepEqual(candidate,baseline,'unchanged build must be exactly deterministic');
    results.push({name,core,seed:session.seed,rank:session.rank,pairs,baseline,candidate});
  }
  console.error(name,':',results.length,'paired fixtures completed');
}
console.log(JSON.stringify({scenarios,sessions,metaMods:base.mods,results},null,2));

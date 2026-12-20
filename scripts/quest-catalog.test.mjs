import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DAILY_QUESTS, WEEKLY_QUESTS, WORLD_QUESTS } from '../server/questCatalog.mjs';

const metrics = new Set(['score','kills','duration','runs','level','combo','bosses','beacons']);
const allowedRule = ['single','minimum','minScore','minKills','minDuration','minLevel'];

test('catalog has 450 uniquely identified bilingual quests with positive targets and supported filters', () => {
  assert.deepEqual([DAILY_QUESTS.length,WEEKLY_QUESTS.length,WORLD_QUESTS.length],[100,300,50]);
  const all=[...DAILY_QUESTS,...WEEKLY_QUESTS,...WORLD_QUESTS];
  assert.equal(new Set(all.map(q=>q.id)).size,all.length);
  for (const pool of [DAILY_QUESTS,WEEKLY_QUESTS,WORLD_QUESTS]) {
    const objectives = pool.map(q => JSON.stringify([q.metric, q.target, Object.entries(q.rule ?? {}).sort()]));
    assert.equal(new Set(objectives).size, pool.length);
    for (const lang of ['ru','en']) {
      assert.equal(new Set(pool.map(q=>q.title[lang])).size,pool.length);
      assert.equal(new Set(pool.map(q=>q.description[lang])).size,pool.length);
    }
    for (const q of pool) {
      assert.ok(metrics.has(q.metric),q.id);
      assert.ok(Number.isInteger(q.target)&&q.target>0,q.id);
      for (const lang of ['ru','en']) {
        assert.ok(q.title[lang].length>5 && q.description[lang].length>35,q.id);
        assert.doesNotMatch(q.description[lang],/undefined|NaN/);
        assert.ok(q.objective[lang].length > 8 && q.objective[lang].length <= q.description[lang].length,q.id);
      }
      for(const [key,value] of Object.entries(q.rule??{})){
        assert.ok(allowedRule.includes(key),q.id);
        assert.ok(key==='single'?value===true:Number.isInteger(value)&&value>0,q.id);
      }
      if(q.rule?.single&&q.rule.minimum&&q.metric!=='runs') assert.ok(q.target>=q.rule.minimum,q.id);
    }
  }
});

test('each weekly rotation contains 3 distinct objective metrics, none requires locked cores', () => {
  for (let i=0;i<WEEKLY_QUESTS.length;i+=3) {
    assert.equal(new Set(WEEKLY_QUESTS.slice(i,i+3).map(q=>q.metric)).size,3);
  }
  assert.ok([...DAILY_QUESTS,...WEEKLY_QUESTS].every(q=>!q.rule?.core));
  for (const pool of [DAILY_QUESTS,WEEKLY_QUESTS]) {
    // At least 30 different underlying predicate structures ignoring numeric cutoffs and thresholds.
    assert.ok(new Set(pool.map(q=>[q.metric,...Object.keys(q.rule??{}).sort()].join(':'))).size>=30);
  }
});

test('world opens with an attainable community goal and uses only aggregatable metrics', () => {
  assert.equal(WORLD_QUESTS[0].metric,'kills');
  assert.equal(WORLD_QUESTS[0].target,1000);
  assert.ok(WORLD_QUESTS.every(q=>q.metric!=='level'&&q.metric!=='combo'&&!q.rule?.single));
});

test('dashboard summaries show the real objective without replacing full conditions', () => {
  assert.equal(DAILY_QUESTS[0].summary.ru, 'Забег от 1 мин');
  assert.match(DAILY_QUESTS[0].objective.ru, /длительностью/);
  assert.match(WEEKLY_QUESTS[0].summary.ru, /^Набери 110\s000 очков$/);
  assert.match(WORLD_QUESTS[0].summary.en, /^Together, defeat 1,000 enemies$/);
  for (const quest of [...DAILY_QUESTS, ...WEEKLY_QUESTS, ...WORLD_QUESTS]) {
    for (const lang of ['ru', 'en']) assert.ok(quest.summary[lang].length > 0 && quest.summary[lang].length <= 160);
  }
});

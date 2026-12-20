import test from 'node:test';
import assert from 'node:assert/strict';
import { headlessGame, replay, replayAdminAware } from '../server/replay.mjs';
import { buildStartConfig, newMeta } from '../src/game/meta.ts';
import { buildMainRules, balancedComboMainRules, RunLog, command, radix } from '../src/ranking/run.ts';

const ticket = { runId: 'curse-trial', seed: 1361, rules: buildMainRules };
const cfg = buildStartConfig(newMeta());
function setup(t = ticket, winter = false, guest = false, config = cfg) {
  const g = headlessGame();
  g.applyMeta(config);
  g.reset(t, winter, undefined, guest);
  return g;
}

test('A beacon is optional, requires proximity and pays one existing replacement token after 20 seconds', () => {
  const g = setup();
  g.elapsed = 50;
  g.updateCursedBeacon();
  const b = g.cursedBeacon;
  assert.ok(b);
  assert.equal(g.activateCursedBeacon(), false);
  g.px = b.x;
  g.py = b.y;
  assert.equal(g.activateCursedBeacon(), true);
  assert.equal(g.activateCursedBeacon(), false);
  assert.equal(g.buildTokenHeld, false);
  for (const t of [51, 56, 61, 66, 69.99]) {
    g.elapsed = t;
    g.updateCursedBeacon();
    assert.equal(g.buildTokenHeld, false);
  }
  assert.equal(b.pulses, 4);
  assert.equal(g.enemies.filter(e => e.active).length, 14);
  g.elapsed = 70;
  g.updateCursedBeacon();
  assert.equal(g.cursedBeacon, null);
  assert.equal(g.buildTokenHeld, true);
  assert.equal(g.buildTokenSerial, 1);
  g.updateCursedBeacon();
  assert.equal(g.buildTokenSerial, 1);
  assert.equal(g.questStatistics.beacons, 1);
  g.reset(ticket);
  assert.equal(g.questStatistics.beacons, 0);
});

test('Idle beacons expire and old, winter and already-full runs do not activate them', () => {
  for (const g of [setup({ ...ticket, rules: balancedComboMainRules }), setup(ticket, true)]) {
    g.elapsed = 51;
    g.update(1 / 60);
    assert.equal(g.cursedBeacon, null);
    assert.equal(g.activateCursedBeacon(), false);
  }
  const guest = setup(null, false, true);
  guest.elapsed = 51;
  guest.updateCursedBeacon();
  assert.ok(guest.cursedBeacon);
  guest.elapsed += 22;
  guest.updateCursedBeacon();
  assert.equal(guest.buildTokenHeld, false);
  assert.equal(guest.cursedBeacon, null);
  const g = setup();
  g.elapsed = 50;
  g.updateCursedBeacon();
  g.px = g.cursedBeacon.x;
  g.py = g.cursedBeacon.y;
  g.buildTokenHeld = true;
  assert.equal(g.activateCursedBeacon(), false);
});

test('A real ranked beacon run replays exactly; early or old-rule activations are refused', () => {
  // A sturdy ordinary loadout prevents random early death while exercising
  // the actual movement log, encounter, kills and final proof.
  const tuned = { ...cfg, mods: { hp: 82, dmg: .32, rate: .35, armor: 2 } };
  const g = setup(ticket, false, false, tuned);
  const log = new RunLog(ticket);
  let result, activated = false, survived = false;
  g.onResult = outcome => { result = outcome; };
  assert.equal(log.activateBeacon(g), false);
  for (let frame = 0; frame < 36000 && !result; frame++) {
    if (g.phase === 'levelup') {
      log.record(command.pick);
      g.pick(g.choices[0].key);
    }
    if (g.phase === 'clear') g.leaveRun();
    g.keys.clear();
    const b = !activated && g.cursedBeacon;
    if (b) {
      if (!(activated = log.activateBeacon(g))) {
        const dx = b.x - g.px, dy = b.y - g.py;
        if (Math.abs(dx) > 24) g.keys.add(dx < 0 ? 'a' : 'd');
        if (Math.abs(dy) > 24) g.keys.add(dy < 0 ? 'w' : 's');
      }
    }
    log.frame(g, 1 / 60);
    if (activated && g.buildTokenHeld) survived = true;
  }
  assert.ok(activated && survived && result);
  const proof = log.proof(result);
  assert.ok(proof.actions.some(a => a % radix === command.activateBeacon));
  assert.deepEqual(replay(ticket, tuned, proof), proof.outcome);
  const observed = replayAdminAware(ticket, tuned, { ...proof,
    questStats: { bosses: ['made_up'], combo: 1e6, beacons: 1e6, endless: true },
  }, false);
  assert.deepEqual(observed.questStats, g.questStatistics);
  assert.equal(observed.questStats.beacons, 1);
  assert.ok(observed.questStats.combo > 0);
  assert.equal(replay(ticket, tuned, { ...proof, actions: [command.activateBeacon, ...proof.actions] }), null);
  assert.equal(replay({ ...ticket, rules: balancedComboMainRules }, tuned, proof), null);
});

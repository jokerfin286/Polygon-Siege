import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { blankProgress, readProgress } from '../src/account/progress.ts';
import { hz } from '../src/ranking/run.ts';
import {
  WINTER_SECONDS, WINTER_RULES, WINTER_REWARDS, buildWinterStartConfig, winterDay, winterModifier, winterOpen,
} from '../src/game/winterEvent.ts';
import { validProof } from './replay.mjs';

const dayMs = 86_400_000;
// Allow generous simulation time for hit stop and slowdown, not 12 hours of event input.
const tickLimit = WINTER_SECONDS * hz * 8;
const badRun = { error: 'badRun' };
const rewards = {
  trail: 'winterTrail2026', color: 'winterColor2026', arena: 'winterArena2026',
};
const ownership = [
  ['winter2026', 'winterTitle', false],
  ['winterTrail2026', 'winterTrailEquipped', false],
  ['winterColor2026', 'winterColorEquipped', true],
  ['winterArena2026', 'winterArenaEquipped', true],
];

// Progress/import can change permitted equipment, but cannot create server rights.
// Clients v1 know only the legacy equipment, and older clients know none.
export function protectWinterProgress(progress, previous, choices) {
  const meta = { ...progress.meta };
  for (const [right, equipped, isNew] of ownership) {
    if (previous?.meta[right] !== true) {
      delete meta[right];
      delete meta[equipped];
      continue;
    }
    meta[right] = true;
    const mayEquip = choices === 2 || (choices === 1 && !isNew);
    if ((mayEquip ? progress.meta[equipped] : previous.meta[equipped]) === true) meta[equipped] = true;
    else delete meta[equipped];
  }
  return { ...progress, meta };
}

function verify(workerData) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./winter-worker.mjs', import.meta.url), { workerData });
    const timer = setTimeout(() => {
      reject(new Error('Winter replay timed out'));
      void worker.terminate();
    }, 60_000);
    worker.once('message', resolve);
    worker.once('error', reject);
    worker.once('exit', () => {
      clearTimeout(timer);
      reject(new Error('Winter replay interrupted'));
    });
  });
}

export function winter(db, clock, competitive) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS winter_runs (
      id TEXT PRIMARY KEY NOT NULL, player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      started INTEGER NOT NULL, seed INTEGER NOT NULL, rules INTEGER NOT NULL, day INTEGER NOT NULL,
      modifier TEXT NOT NULL, config TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','accepted','rejected')),
      won INTEGER NOT NULL DEFAULT 0 CHECK(won IN (0,1)),
      reward TEXT CHECK(reward IN ('trail','color','arena'))
    ) STRICT;
    CREATE INDEX IF NOT EXISTS winter_runs_expiry ON winter_runs(started) WHERE status='open';
  `);
  const issue = db.prepare(`INSERT INTO winter_runs (id,player_id,started,seed,rules,day,modifier,config)
    VALUES (?,?,?,?,?,?,?,?)`);
  const get = db.prepare('SELECT * FROM winter_runs WHERE id=? AND player_id=?');
  const getProgress = db.prepare('SELECT progress,revision FROM players WHERE id=?');
  const setProgress = db.prepare('UPDATE players SET progress=?,revision=revision+1,updated_at=? WHERE id=? AND revision=?');
  const complete = db.prepare("UPDATE winter_runs SET status=?,won=?,reward=? WHERE id=? AND player_id=? AND status='open'");
  const expire = db.prepare("DELETE FROM winter_runs WHERE status='open' AND started<?");
  const receipt = run => ({ accepted: run.status === 'accepted', won: run.won === 1, reward: run.reward });
  const active = new Map();
  let nextCleanup = 0;

  function start(account, data) {
    if (!account?.user?.id || data.rules !== WINTER_RULES) return badRun;
    const now = clock();
    if (!winterOpen(now)) return { error: 'closed' };
    const day = winterDay(now);
    if (data.day !== undefined && data.day !== day) return { error: 'dayChanged' };
    const runId = randomUUID(), seed = randomBytes(4).readUInt32LE();
    const modifier = winterModifier(now);
    const cleanup = now >= nextCleanup;
    db.exec('BEGIN IMMEDIATE');
    try {
      const decision = competitive?.start(account.user.id, now);
      if (decision) {
        db.exec('ROLLBACK');
        return { error: decision };
      }
      if (cleanup) expire.run(now - dayMs);
      issue.run(runId, account.user.id, now, seed, WINTER_RULES, day, modifier, JSON.stringify(buildWinterStartConfig()));
      db.exec('COMMIT');
      if (cleanup) nextCleanup = now + 3600_000;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return { runId, seed, rules: WINTER_RULES, day, modifier };
  }

  async function finish(id, proof) {
    if (!id || typeof proof.runId !== 'string') return badRun;
    const run = get.get(proof.runId, id);
    if (!run) return badRun;
    // A saved receipt is authoritative, regardless of expiry or a later UTC day.
    if (run.status !== 'open') return receipt(run);
    if (competitive?.restricted(id)) return { error: 'competitiveRestricted' };
    const age = clock() - run.started;
    if (run.rules !== WINTER_RULES || age < 0 || age > dayMs ||
        !validProof(proof) || proof.ticks > tickLimit || proof.ticks > (age + 2000) * hz / 1000) return badRun;

    const pending = active.get(id);
    if (pending?.runId === run.id) return pending.receipt;
    if (active.size >= 2 || pending) return { error: 'busy' };
    const submission = settle(id, run, proof);
    active.set(id, { runId: run.id, receipt: submission });
    try { return await submission; }
    finally { active.delete(id); }
  }

  async function settle(id, run, data) {
    const { ticks, actions, outcome: { score, shape, level, kills, ms } } = data;
    const proof = { runId: run.id, ticks, actions, outcome: { score, shape, level, kills, ms } };
    const ticket = { runId: run.id, seed: run.seed };
    const result = await verify({ ticket, proof, config: JSON.parse(run.config), modifier: run.modifier });
    const won = result?.won === true;
    db.exec('BEGIN IMMEDIATE');
    try {
      const current = get.get(run.id, id);
      if (!current || current.status !== 'open') {
        db.exec('ROLLBACK');
        return current ? receipt(current) : badRun;
      }
      if (competitive?.restricted(id)) {
        db.exec('ROLLBACK');
        return { error: 'competitiveRestricted' };
      }
      let reward = null;
      if (won) {
        const stored = getProgress.get(id);
        const progress = stored?.progress ? readProgress(JSON.parse(stored.progress)) : blankProgress();
        if (!stored || !progress) throw new Error('Cannot grant winter reward to an invalid account save');
        const unowned = WINTER_REWARDS.filter(key => progress.meta[rewards[key]] !== true);
        reward = unowned.length ? unowned[randomInt(unowned.length)] : null;
        if (reward || progress.meta.winter2026 !== true) {
          const meta = { ...progress.meta, winter2026: true, ...(reward ? { [rewards[reward]]: true } : {}) };
          const next = readProgress({ ...progress, meta });
          if (!next || next.meta.winter2026 !== true || (reward && next.meta[rewards[reward]] !== true)) {
            throw new Error('Invalid server winter reward');
          }
          if (setProgress.run(JSON.stringify(next), clock(), id, stored.revision).changes !== 1) {
            throw new Error('Winter save was not updated');
          }
        }
      }
      const accepted = result !== null;
      competitive?.finish(id, accepted, accepted ? Math.ceil(ticks * 1000 / hz) : 0);
      if (complete.run(accepted ? 'accepted' : 'rejected', won ? 1 : 0, reward, run.id, id).changes !== 1) {
        throw new Error('Winter receipt was not saved');
      }
      db.exec('COMMIT');
      return { accepted, won, reward };
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  return { start, finish };
}

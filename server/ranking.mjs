import { randomBytes, randomUUID } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { gzipSync } from 'node:zlib';
import { buildStartConfig } from '../src/game/meta.ts';
import { hz, legacyMainRules, rules } from '../src/ranking/run.ts';
import { validProof } from './replay.mjs';

const week = 7 * 86400_000;
const badRun = { error: 'badRun' };

// A verified zero is valid, but an empty leaderboard has a baseline of zero.
export function isRankingImprovement(score, previousScore = 0) {
  return score > previousScore;
}

function verify(input) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./verify-worker.mjs', import.meta.url), { workerData: input });
    const timer = setTimeout(() => { void worker.terminate(); }, 300_000);
    worker.once('message', resolve);
    worker.once('error', reject);
    worker.once('exit', () => {
      clearTimeout(timer);
      reject(new Error('Replay interrupted'));
    });
  });
}

export function ranking(db, clock) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS main_runs (
      id TEXT PRIMARY KEY, player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      started INTEGER NOT NULL, rules INTEGER NOT NULL, seed INTEGER NOT NULL, config TEXT,
      status TEXT NOT NULL DEFAULT 'open', journal BLOB
    ) STRICT;
    CREATE INDEX IF NOT EXISTS runs_by_time ON main_runs(started);
    CREATE INDEX IF NOT EXISTS runs_by_player ON main_runs(player_id, status);
    CREATE TABLE IF NOT EXISTS world_best (
      player_id TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
      run_id TEXT UNIQUE NOT NULL REFERENCES main_runs(id),
      score INTEGER NOT NULL, level INTEGER NOT NULL, shape TEXT NOT NULL, ms INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS best_by_score ON world_best(score DESC);
  `);
  const fields = 'p.login AS name, b.score, b.shape, b.level, b.ms';
  const from = 'FROM world_best b JOIN players p ON p.id=b.player_id';
  const top = db.prepare(`SELECT RANK() OVER (ORDER BY b.score DESC) AS rank, ${fields}
    ${from} ORDER BY b.score DESC, p.login_key LIMIT 100`);
  const mine = db.prepare(`SELECT 1+(SELECT count(*) FROM world_best WHERE score>b.score) AS rank,
    ${fields} ${from} WHERE b.player_id=?`);
  const best = db.prepare('SELECT run_id,score FROM world_best WHERE player_id=?');
  const highest = db.prepare('SELECT score FROM world_best ORDER BY score DESC LIMIT 1');
  const getRun = db.prepare('SELECT id,started,status,rules,seed,config FROM main_runs WHERE id=? AND player_id=?');
  const receipt = (id, run) => ({
    accepted: run.status === 'accepted', personalBest: best.get(id)?.run_id === run.id,
    worldRecord: run.status === 'accepted' && JSON.parse(run.config ?? '{}').worldRecord === true,
  });
  const active = new Map();
  let nextCleanup = 0;

  function start(account, data) {
    if (data.mode !== 'main' || data.rules !== rules || !account.progress ||
        account.revision !== data.revision) return badRun;
    const now = clock();
    if (now >= nextCleanup) {
      // Keep permanent records and their logs. Expire unused tickets and superseded receipts.
      db.prepare(`DELETE FROM main_runs WHERE started<? AND id NOT IN (SELECT run_id FROM world_best)`).run(now - week);
      nextCleanup = now + 3600_000;
    }
    const ticket = { runId: randomUUID(), seed: randomBytes(4).readUInt32LE(), rules };
    const config = buildStartConfig(account.progress.meta);
    db.prepare(`INSERT INTO main_runs (id,player_id,started,rules,seed,config)
      VALUES (?,?,?,?,?,?)`).run(ticket.runId, account.user.id, now, rules, ticket.seed, JSON.stringify(config));
    return { ...ticket, config };
  }

  async function finish(id, data) {
    if (data.mode !== 'main' || typeof data.runId !== 'string') return badRun;
    const run = getRun.get(data.runId, id);
    if (!run) return badRun;
    if (run.status !== 'open') return receipt(id, run);
    const age = clock() - run.started;
    if ((run.rules !== rules && run.rules !== legacyMainRules) || age > week || !validProof(data) || data.ticks > (age + 2000) * hz / 1000) return badRun;
    const pending = active.get(id);
    if (pending?.runId === run.id) return pending.receipt;
    if (active.size >= 2 || pending) return { error: 'busy' };
    const submission = publish(id, run, data);
    active.set(id, { runId: run.id, receipt: submission });
    try { return await submission; }
    finally { active.delete(id); }
  }

  async function publish(id, run, data) {
    const { runId, ticks, actions, outcome: { score, shape, level, kills, ms } } = data;
    const proof = { runId, ticks, actions, outcome: { score, shape, level, kills, ms } };
    const ticket = { runId, seed: run.seed, rules: run.rules };
    const config = JSON.parse(run.config);
    const result = await verify({ ticket, proof, config });
    const journal = gzipSync(JSON.stringify(proof), { level: 1 });
    db.exec('BEGIN IMMEDIATE');
    try {
      const saved = getRun.get(runId, id);
      if (!saved || saved.status !== 'open') {
        db.exec('ROLLBACK');
        return saved ? receipt(id, saved) : badRun;
      }
      const previous = best.get(id);
      const improved = result !== null && isRankingImprovement(result.score, previous?.score);
      const globalBest = improved ? highest.get() : null;
      const worldRecord = improved && isRankingImprovement(result.score, globalBest?.score);
      if (improved) {
        db.prepare(`INSERT INTO world_best (player_id,run_id,score,level,shape,ms) VALUES (?,?,?,?,?,?)
          ON CONFLICT(player_id) DO UPDATE SET run_id=excluded.run_id,score=excluded.score,
          level=excluded.level,shape=excluded.shape,ms=excluded.ms WHERE excluded.score>world_best.score`)
          .run(id, runId, result.score, result.level, result.shape, result.ms);
        // A superseded best no longer needs its replay, but may be retried
        // within the ticket window. Preserve only its world-record flag.
        if (previous) db.prepare(`UPDATE main_runs SET journal=NULL, config=
          CASE WHEN json_extract(config, '$.worldRecord')=1 THEN '{"worldRecord":true}' ELSE NULL END WHERE id=?`)
          .run(previous.run_id);
      }
      if (!result) {
        // Limit disk used by disputed submissions on the shared persistent volume.
        db.prepare(`UPDATE main_runs SET config=NULL,journal=NULL WHERE status='rejected'
          AND (player_id=? OR id IN (SELECT id FROM main_runs WHERE status='rejected' AND journal IS NOT NULL
          ORDER BY started DESC LIMIT -1 OFFSET 39))`).run(id);
      }
      const keep = improved || !result;
      db.prepare('UPDATE main_runs SET status=?,config=?,journal=? WHERE id=?')
        .run(result ? 'accepted' : 'rejected',
          worldRecord ? JSON.stringify({ ...config, worldRecord: true }) : keep ? run.config : null,
          keep ? journal : null, runId);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return receipt(id, getRun.get(runId, id));
  }

  return { start, finish, board: id => ({ top: top.all(), mine: id ? mine.get(id) ?? null : null }) };
}

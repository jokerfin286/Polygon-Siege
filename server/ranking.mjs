import { accountBans } from './account-bans.mjs';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { gzipSync } from 'node:zlib';
import { buildCoreStartConfig } from '../src/game/meta.ts';
import { adminTestRules, buildMainRules, riftMainRules, isBuildMainRules, hz, legacyMainRules, portableMainRules } from '../src/ranking/run.ts';
import { readRankedBuild, readRankedLoadout } from '../src/ranking/public-build.ts';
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

export function ranking(db, clock, { canAdmin = () => false, canStartAdmin = canAdmin, publicTestOwner = () => null, currentRevision, milestones, quests, competitive, riftWallet, botFor = () => false } = {}) {
  accountBans(db);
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
    CREATE TABLE IF NOT EXISTS world_best_build (
      player_id TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
      run_id TEXT UNIQUE NOT NULL REFERENCES main_runs(id),
      score INTEGER NOT NULL, level INTEGER NOT NULL, shape TEXT NOT NULL, ms INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS build_best_by_score ON world_best_build(score DESC);
    CREATE TABLE IF NOT EXISTS world_build_loadouts (
      run_id TEXT PRIMARY KEY NOT NULL REFERENCES main_runs(id) ON DELETE CASCADE,
      loadout TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS admin_test_runs (
      run_id TEXT PRIMARY KEY NOT NULL REFERENCES main_runs(id) ON DELETE CASCADE,
      admin_rules INTEGER NOT NULL,
      used_admin INTEGER NOT NULL DEFAULT 0 CHECK(used_admin IN (0,1)),
      public_test INTEGER NOT NULL DEFAULT 0 CHECK(public_test IN (0,1))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS admin_test_best (
      player_id TEXT PRIMARY KEY NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      run_id TEXT UNIQUE NOT NULL,
      score INTEGER NOT NULL, level INTEGER NOT NULL, shape TEXT NOT NULL, ms INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS admin_test_best_build (
      player_id TEXT PRIMARY KEY NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      run_id TEXT UNIQUE NOT NULL,
      score INTEGER NOT NULL, level INTEGER NOT NULL, shape TEXT NOT NULL, ms INTEGER NOT NULL
    ) STRICT;
  `);
  // The ruleset is taken from the immutable server ticket. Each partition
  // has its own bests/replays, and a query cannot turn one into the other.
  function standings(table) {
    const fields = 'p.login AS name, b.score, b.shape, b.level, b.ms';
    const from = `FROM ${table} b JOIN players p ON p.id=b.player_id`;
    const top = db.prepare(`SELECT RANK() OVER (ORDER BY b.score DESC) AS rank, ${fields}
      ${from} WHERE NOT EXISTS (SELECT 1 FROM account_bans WHERE player_id=b.player_id) ORDER BY b.score DESC, p.login_key LIMIT 100`);
    const mine = db.prepare(`SELECT 1+(SELECT count(*) FROM ${table} x WHERE x.score>b.score AND NOT EXISTS (SELECT 1 FROM account_bans WHERE player_id=x.player_id)) AS rank,
      ${fields} ${from} WHERE b.player_id=? AND NOT EXISTS (SELECT 1 FROM account_bans WHERE player_id=b.player_id)`);
    const best = db.prepare(`SELECT run_id,score FROM ${table} WHERE player_id=?`);
    const highest = db.prepare(`SELECT score FROM ${table} b WHERE NOT EXISTS (SELECT 1 FROM account_bans WHERE player_id=b.player_id) ORDER BY score DESC LIMIT 1`);
    const upsert = db.prepare(`INSERT INTO ${table} (player_id,run_id,score,level,shape,ms) VALUES (?,?,?,?,?,?)
      ON CONFLICT(player_id) DO UPDATE SET run_id=excluded.run_id,score=excluded.score,
      level=excluded.level,shape=excluded.shape,ms=excluded.ms WHERE excluded.score>${table}.score`);
    const erase = db.prepare(`DELETE FROM ${table} WHERE player_id=?`);
    return { top, mine, best, highest, upsert, erase };
  }
  const classic = standings('world_best');
  const build = standings('world_best_build');
  const saveLoadout = db.prepare('INSERT INTO world_build_loadouts (run_id,loadout) VALUES (?,?)');
  const deleteLoadout = db.prepare('DELETE FROM world_build_loadouts WHERE run_id=?');
  const readLoadout = db.prepare(`SELECT b.score,b.shape,b.level,b.ms,s.loadout FROM world_best_build b
    JOIN world_build_loadouts s ON s.run_id=b.run_id WHERE b.player_id=?`);
  const standingsFor = ticketRules => isBuildMainRules(ticketRules) ? build : classic;
  const getRun = db.prepare(`SELECT m.id,m.started,m.status,m.rules,m.seed,m.config,
    a.run_id IS NOT NULL AS admin_allowed,a.admin_rules,a.used_admin,a.public_test
    FROM main_runs m LEFT JOIN admin_test_runs a ON a.run_id=m.id WHERE m.id=? AND m.player_id=?`);
  const issueRun = db.prepare(`INSERT INTO main_runs (id,player_id,started,rules,seed,config)
    VALUES (?,?,?,?,?,?)`);
  const allowAdmin = db.prepare('INSERT INTO admin_test_runs (run_id,admin_rules) VALUES (?,?)');
  const markUsed = db.prepare('UPDATE admin_test_runs SET used_admin=1,public_test=? WHERE run_id=?');
  // Table names are fixed at initialization. A run uses only its ticket's
  // partition, and deleting an override never writes to the official table.
  function adminStandings(scope, ordinaryTable, testTable) {
    const bestFields = 'run_id,score,shape,level,ms';
    const testBest = db.prepare(`SELECT ${bestFields} FROM ${testTable} WHERE player_id=?`);
    const officialBest = db.prepare(`SELECT ${bestFields} FROM ${ordinaryTable} WHERE player_id=?`);
    const deleteTestBest = db.prepare(`DELETE FROM ${testTable} WHERE player_id=? AND run_id=?`);
    const erase = db.prepare(`DELETE FROM ${testTable} WHERE player_id=?`);
    const upsertTest = db.prepare(`INSERT INTO ${testTable} (player_id,run_id,score,level,shape,ms) VALUES (?,?,?,?,?,?)
      ON CONFLICT(player_id) DO UPDATE SET run_id=excluded.run_id,score=excluded.score,level=excluded.level,
      shape=excluded.shape,ms=excluded.ms WHERE excluded.score>${testTable}.score`);
    const overlay = `WITH visible_scores AS (
      SELECT player_id, score, level, shape, ms, 0 AS is_test
      FROM ${ordinaryTable} b WHERE NOT EXISTS (
        SELECT 1 FROM ${testTable} a WHERE a.player_id=:owner AND a.player_id=b.player_id AND a.score>b.score
      )
      UNION ALL
      SELECT player_id, score, level, shape, ms, 1
      FROM ${testTable} a WHERE a.player_id=:owner AND NOT EXISTS (
        SELECT 1 FROM ${ordinaryTable} b WHERE b.player_id=a.player_id AND b.score>=a.score
      )
    ), ranked AS (
      SELECT RANK() OVER (ORDER BY s.score DESC) AS rank, p.login AS name, s.score, s.shape, s.level, s.ms,
        s.is_test, s.player_id, p.login_key
      FROM visible_scores s JOIN players p ON p.id=s.player_id
      WHERE NOT EXISTS (SELECT 1 FROM account_bans WHERE player_id=s.player_id)
    )`;
    const fields = 'rank,name,score,shape,level,ms,is_test';
    const projectedTop = db.prepare(overlay + ` SELECT ${fields} FROM ranked ORDER BY score DESC,login_key LIMIT 100`);
    const projectedMine = db.prepare(overlay + ` SELECT ${fields} FROM ranked WHERE player_id=:player`);
    return { scope, testBest, officialBest, deleteTestBest, erase, upsertTest, projectedTop, projectedMine };
  }
  const classicAdmin = adminStandings('classic', 'world_best', 'admin_test_best');
  const buildAdmin = adminStandings('build', 'world_best_build', 'admin_test_best_build');
  const adminStandingFor = ticketRules => isBuildMainRules(ticketRules) ? buildAdmin : classicAdmin;
  const adminScope = scope => scope === 'build' ? buildAdmin : scope === 'classic' ? classicAdmin : null;
  const project = row => {
    if (!row) return null;
    const { rank, name, score, shape, level, ms } = row;
    return { rank, name, score, shape, level, ms };
  };
  function receipt(id, run) {
    if (run.status === 'reset') return badRun;
    const onBuildBoard = isBuildMainRules(run.rules);
    const scope = onBuildBoard ? { board: 'build' } : {};
    if (run.used_admin) {
      if (!canAdmin(id)) return badRun;
      const adminStanding = adminStandingFor(run.rules);
      const testPersonalBest = adminStanding.testBest.get(id)?.run_id === run.id;
      const visibleTest = testPersonalBest && publicTestOwner() === id &&
        adminStanding.projectedTop.all({ ':owner': id }).some(row => row.is_test === 1);
      return { ...scope, accepted: true, personalBest: false, worldRecord: false,
        adminTest: true, publicTest: run.public_test === 1, testPersonalBest, visibleTest };
    }
    const best = standingsFor(run.rules).best.get(id);
    const accepted = run.status === 'accepted';
    const personalBest = best?.run_id === run.id;
    let worldRecord = accepted && JSON.parse(run.config ?? '{}').worldRecord === true;
    if (onBuildBoard && worldRecord) {
      // A late or retried receipt must not announce an archived or overtaken
      // run, including one hidden by the owner's newer visible test override.
      const current = personalBest ? buildBoard(id).mine : null;
      worldRecord = current?.rank === 1 && current.score === best.score;
    }
    const coreMilestones = accepted ? milestones?.fromRun(id, run.id) : null;
    const riftCoins = accepted && run.rules === riftMainRules ? riftWallet?.receipt(id, run.id) : 0;
    return { ...scope, accepted, personalBest, worldRecord,
      ...(riftCoins ? riftWallet.kind(id,run.id) === 'bot' ? { verifiedRunCoins: riftCoins } : { riftBonusCoins: riftCoins } : {}),
      ...(coreMilestones?.length ? { coreMilestones, freeCoreCases: milestones.state(id).available } : {}),
    };
  }
  const active = new Map();
  let nextCleanup = 0;

  function start(account, data) {
    // Classic is read-only for new starts. Previously issued tickets still
    // finish using their saved rules and write only to their own archive.
    if (data.mode !== 'main' || data.rules !== buildMainRules || !account.progress ||
        account.revision !== data.revision) return badRun;
    const now = clock();
    const id = account.user.id;
    db.exec('BEGIN IMMEDIATE');
    try {
      // A reset may commit on another connection after the caller reads the
      // account. Never issue its pre-reset loadout against the new generation.
      if (currentRevision && currentRevision(id) !== data.revision) {
        db.exec('COMMIT');
        return badRun;
      }
      const decision = competitive?.start(id, now);
      if (decision) {
        db.exec('ROLLBACK');
        return { error: decision };
      }
      const cleanup = now >= nextCleanup;
      if (cleanup) {
        // Keep permanent records and their logs; expire superseded tickets.
        db.prepare(`DELETE FROM main_runs WHERE started<?
          AND id NOT IN (SELECT run_id FROM world_best)
          AND id NOT IN (SELECT run_id FROM world_best_build)
          AND id NOT IN (SELECT run_id FROM admin_test_best)
          AND id NOT IN (SELECT run_id FROM admin_test_best_build)`).run(now - week);
      }
      const ticket = { runId: randomUUID(), seed: randomBytes(4).readUInt32LE(), rules: data.rules };
      // Freeze the current loadout for new tickets. Older proofs always
      // retain their own already-saved configuration.
      const config = buildCoreStartConfig(account.progress.meta);
      if (botFor(id)) config.botRewardLimit = true;
      const adminAllowed = canAdmin(id) && canStartAdmin(id);
      issueRun.run(ticket.runId, id, now, ticket.rules, ticket.seed, JSON.stringify(config));
      if (adminAllowed) allowAdmin.run(ticket.runId, adminTestRules);
      db.exec('COMMIT');
      if (cleanup) nextCleanup = now + 3600_000;
      return { ...ticket, config, ...(adminAllowed ? { adminAllowed: true, adminRules: adminTestRules } : {}) };
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  async function finish(id, data) {
    if (data.mode !== 'main' || typeof data.runId !== 'string') return badRun;
    const run = getRun.get(data.runId, id);
    if (!run) return badRun;
    if (run.status !== 'open') return receipt(id, run);
    if (competitive?.restricted(id)) return { error: 'competitiveRestricted' };
    const age = clock() - run.started;
    if ((run.rules !== portableMainRules && run.rules !== legacyMainRules && !isBuildMainRules(run.rules)) || age > week || !validProof(data) || data.ticks > (age + 2000) * hz / 1000) return badRun;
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
    const adminAllowed = run.admin_allowed === 1 && run.admin_rules === adminTestRules && canAdmin(id);
    const verified = await verify({ ticket, proof, config, adminAllowed, adminRules: run.admin_rules });
    const journal = gzipSync(JSON.stringify(proof), { level: 1 });
    db.exec('BEGIN IMMEDIATE');
    let publishedTest = false;
    try {
      const saved = getRun.get(runId, id);
      if (!saved || saved.status !== 'open') {
        db.exec('ROLLBACK');
        return saved ? receipt(id, saved) : badRun;
      }
      if (competitive?.restricted(id)) {
        db.exec('ROLLBACK');
        return { error: 'competitiveRestricted' };
      }
      const eligibleTest = adminAllowed && run.admin_rules === adminTestRules && canAdmin(id);
      const usedAdmin = verified?.usedAdminTest === true;
      const result = usedAdmin && !eligibleTest ? null : verified?.outcome ?? null;
      if (result && usedAdmin) {
        const publicTest = verified.publicAdminTest === true;
        const adminStanding = adminStandingFor(run.rules);
        const previous = publicTest ? adminStanding.testBest.get(id) : null;
        const improved = publicTest && isRankingImprovement(result.score, previous?.score);
        if (improved) {
          adminStanding.upsertTest.run(id, runId, result.score, result.level, result.shape, result.ms);
          if (previous) db.prepare('UPDATE main_runs SET config=NULL,journal=NULL WHERE id=?').run(previous.run_id);
        }
        markUsed.run(publicTest ? 1 : 0, runId);
        db.prepare("UPDATE main_runs SET status='accepted',config=?,journal=? WHERE id=?")
          .run(improved ? run.config : null, improved ? journal : null, runId);
        publishedTest = improved;
      } else {
        // A case comes only from the verified ordinary result, never the
        // claimed score or an administrator test. Ledger inserts are atomic
        // with settlement and survive later leaderboard resets.
        competitive?.finish(id, !!result, result ? Math.ceil(ticks * 1000 / hz) : 0);
        if (result && config.botRewardLimit === true && verified.verifiedRunCoins > 0) {
          riftWallet?.credit(id, runId, verified.verifiedRunCoins, 'bot');
        } else if (result && run.rules === riftMainRules && verified.riftBonusCoins > 0) {
          riftWallet?.credit(id, runId, verified.riftBonusCoins);
        }
        if (result && isBuildMainRules(run.rules)) milestones?.award(id, runId, result.score);
        if (result && isBuildMainRules(run.rules)) quests?.accrue(id, run.started, result, verified.questStats);
        const standing = standingsFor(run.rules);
        const previous = standing.best.get(id);
        const improved = result !== null && isRankingImprovement(result.score, previous?.score);
        const globalBest = improved ? (isBuildMainRules(run.rules) ? buildBoard(null).top[0] : standing.highest.get()) : null;
        const worldRecord = improved && isRankingImprovement(result.score, globalBest?.score);
        if (improved) {
          standing.upsert.run(id, runId, result.score, result.level, result.shape, result.ms);
          if (standing === build) {
            if (previous) deleteLoadout.run(previous.run_id);
            const loadout = readRankedLoadout(verified.rankedLoadout);
            if (loadout) saveLoadout.run(runId, JSON.stringify(loadout));
          }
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
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    const settled = receipt(id, getRun.get(runId, id));
    if (publishedTest && settled.visibleTest) {
      console.info(JSON.stringify({ event: 'admin-test-leaderboard-published', time: clock(), rules: run.rules }));
    }
    return settled;
  }

  function visibleBoard(standing, adminStanding, id, includeAdminTest) {
    const owner = includeAdminTest ? publicTestOwner() : null;
    if (!owner || !canAdmin(owner) || !adminStanding.testBest.get(owner)) {
      return { top: standing.top.all(), mine: id ? standing.mine.get(id) ?? null : null };
    }
    return { top: adminStanding.projectedTop.all({ ':owner': owner }).map(project),
      mine: id ? project(adminStanding.projectedMine.get({ ':owner': owner, ':player': id })) : null };
  }

  const board = (id, includeAdminTest = false) => visibleBoard(classic, classicAdmin, id, includeAdminTest);
  const buildBoard = (id, includeAdminTest = true) => visibleBoard(build, buildAdmin, id, includeAdminTest);

  // The caller must enforce current top-100 membership and profile opt-in
  // in the same read transaction. No historic record is inferred from a save.
  function publicRankedBuild(id) {
    const row = readLoadout.get(id);
    if (!row) return null;
    const testScore = publicTestOwner() === id && canAdmin(id) ? buildAdmin.testBest.get(id)?.score : undefined;
    if (testScore > row.score) return null;
    try {
      const { score, shape, level, ms, loadout } = row;
      return readRankedBuild({ ...JSON.parse(loadout), score, shape, level, ms });
    } catch { return null; }
  }

  // The token is private, not an authorization credential. Bind it to the
  // player and immutable selected test ticket to prevent stale confirmation.
  const testBestToken = (scope, id, row) => createHash('sha256')
    .update(JSON.stringify([scope === 'classic' ? 'admin-test-best-v1' : 'admin-test-best-build-v1', id, row.run_id]))
    .digest('hex');
  const publicBestFields = row => {
    if (!row) return null;
    const { score, shape, level, ms } = row;
    return { score, shape, level, ms };
  };

  function previewAdminTestBest(id, scope = 'build') {
    const adminStanding = adminScope(scope);
    if (!adminStanding) throw new Error('Unknown admin leaderboard scope');
    const row = adminStanding.testBest.get(id);
    return {
      record: publicBestFields(row),
      official: publicBestFields(adminStanding.officialBest.get(id)),
      visible: Boolean(row && publicTestOwner() === id && canAdmin(id) &&
        adminStanding.projectedTop.all({ ':owner': id }).some(entry => entry.is_test === 1)),
      token: row ? testBestToken(scope, id, row) : null,
    };
  }

  // The authenticated caller owns the transaction and the idempotency receipt.
  // Never update world_best, account progress, or any of the original replays.
  function removeAdminTestBest(id, token, scope = 'build') {
    const adminStanding = adminScope(scope);
    if (!adminStanding) return 'stale';
    const row = adminStanding.testBest.get(id);
    if (!row) return 'absent';
    if (token !== testBestToken(scope, id, row)) return 'stale';
    return adminStanding.deleteTestBest.run(id, row.run_id).changes === 1 ? 'deleted' : 'stale';
  }

  // Called only inside the authenticated Arsenal reset transaction. Keep
  // winter and other players entirely out of this scope.
  const revokeCapability = db.prepare('DELETE FROM admin_test_runs WHERE run_id IN (SELECT id FROM main_runs WHERE player_id=?)');
  const invalidateOld = db.prepare("UPDATE main_runs SET status='reset',config=NULL,journal=NULL WHERE player_id=? AND status!='reset'");
  function clearForReset(id) {
    classic.erase.run(id);
    const best = build.best.get(id);
    if (best) deleteLoadout.run(best.run_id);
    build.erase.run(id);
    classicAdmin.erase.run(id);
    buildAdmin.erase.run(id);
    revokeCapability.run(id);
    invalidateOld.run(id);
  }

  return { start, finish, board, buildBoard, publicRankedBuild, previewAdminTestBest, removeAdminTestBest, clearForReset };
}

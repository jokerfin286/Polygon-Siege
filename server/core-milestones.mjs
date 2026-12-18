import { CORE_SCORE_MILESTONES } from '../src/account/progress.ts';

// Permanent, bounded ledger: exactly one row per account and milestone.
// earned_run intentionally has no FK: old replay journals can be purged or
// invalidated by an Armory reset without regranting a lifetime reward.
export function coreMilestones(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS core_score_milestones (
    player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    threshold INTEGER NOT NULL CHECK(threshold IN (${CORE_SCORE_MILESTONES.join(',')})),
    earned_run TEXT NOT NULL,
    consumed INTEGER NOT NULL DEFAULT 0 CHECK(consumed IN (0,1)),
    PRIMARY KEY(player_id, threshold)
  ) STRICT;`);
  const award = db.prepare(`INSERT INTO core_score_milestones(player_id, threshold, earned_run)
    VALUES(?,?,?) ON CONFLICT(player_id, threshold) DO NOTHING`);
  const aggregate = db.prepare(`SELECT count(*) - coalesce(sum(consumed),0) AS available,
    count(*) + coalesce(sum(consumed),0) AS revision FROM core_score_milestones WHERE player_id=?`);
  const fromRun = db.prepare('SELECT threshold FROM core_score_milestones WHERE player_id=? AND earned_run=? ORDER BY threshold');
  const use = db.prepare(`UPDATE core_score_milestones SET consumed=1
    WHERE player_id=? AND consumed=0 AND threshold=(SELECT min(threshold) FROM core_score_milestones WHERE player_id=? AND consumed=0)`);
  return {
    award(id, runId, verifiedScore) {
      for (const threshold of CORE_SCORE_MILESTONES) {
        if (verifiedScore >= threshold) award.run(id, threshold, runId);
      }
    },
    state: id => aggregate.get(id),
    fromRun: (id, runId) => fromRun.all(id, runId).map(row => row.threshold),
    consume: id => use.run(id, id).changes === 1,
  };
}

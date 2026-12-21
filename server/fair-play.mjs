const hour = 3600_000;
const refill = 12_000;
const allowance = 5 * refill;
const retention = 7 * 24 * hour;

export function fairPlay(db, clock) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS competitive_intake (
      player_id TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
      available_at INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS competitive_activity (
      bucket INTEGER NOT NULL, player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      starts INTEGER NOT NULL, verified INTEGER NOT NULL, rejected INTEGER NOT NULL, play_ms INTEGER NOT NULL,
      PRIMARY KEY(bucket,player_id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS competitive_restrictions (
      player_id TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
      expires INTEGER NOT NULL
    ) STRICT;
  `);
  const updateActivity = db.prepare(`INSERT INTO competitive_activity VALUES(?,?,?,?,?,?)
    ON CONFLICT(bucket,player_id) DO UPDATE SET starts=starts+excluded.starts,
      verified=verified+excluded.verified, rejected=rejected+excluded.rejected, play_ms=play_ms+excluded.play_ms`);
  const prune = db.prepare('DELETE FROM competitive_activity WHERE bucket<?');
  const pruneIntake = db.prepare('DELETE FROM competitive_intake WHERE available_at<?');
  const pruneRestrictions = db.prepare('DELETE FROM competitive_restrictions WHERE expires<=?');
  const intake = db.prepare('SELECT available_at FROM competitive_intake WHERE player_id=?');
  const saveIntake = db.prepare(`INSERT INTO competitive_intake VALUES(?,?)
    ON CONFLICT(player_id) DO UPDATE SET available_at=excluded.available_at`);
  const restriction = db.prepare('SELECT expires FROM competitive_restrictions WHERE player_id=?');
  let nextPrune = 0;
  const restricted = (id, now = clock()) => (restriction.get(id)?.expires ?? 0) > now;

  return {
    restricted,
    // Both modes call this inside their ticket-issuance transaction.
    start(id, now) {
      if (restricted(id, now)) return 'competitiveRestricted';
      const next = Math.max(intake.get(id)?.available_at ?? now, now) + refill;
      if (next - now > allowance) return 'rate';
      saveIntake.run(id, next);
      const bucket = Math.floor(now / hour) * hour;
      updateActivity.run(bucket, id, 1, 0, 0, 0);
      if (now >= nextPrune) {
        prune.run(bucket - retention);
        pruneIntake.run(now - allowance);
        pruneRestrictions.run(now);
        nextPrune = now + hour;
      }
    },
    // Never use client totals, pointer cadence, headless flags or IP addresses.
    // These private aggregates are leads for review, not verdicts.
    finish(id, accepted, simulatedMs = 0) {
      updateActivity.run(Math.floor(clock() / hour) * hour, id, 0,
        accepted ? 1 : 0, accepted ? 0 : 1, accepted ? simulatedMs : 0);
    },
  };
}

export function fairPlayReview(db, now) {
  return db.prepare(`SELECT p.login, sum(a.starts) AS starts, sum(a.verified) AS verified,
    sum(a.rejected) AS rejected, sum(a.play_ms) AS play_ms
    FROM competitive_activity a JOIN players p ON p.id=a.player_id
    WHERE a.bucket>=? AND a.bucket<=? GROUP BY p.id
    HAVING sum(a.play_ms)>=? OR sum(a.rejected)>=? OR sum(a.starts)>=?
    ORDER BY play_ms DESC, rejected DESC, starts DESC, p.login LIMIT 100`)
    .all(Math.floor(now / hour) * hour - 23 * hour, now, 12 * hour, 15, 150);
}

export function changeCompetitiveRestriction(db, exactLogin, now, hours) {
  if (!Number.isSafeInteger(hours) || hours < 0 || hours > 168) throw new Error('Expected 0–168 hours');
  const row = db.prepare('SELECT id FROM players WHERE login=?').get(exactLogin);
  if (!row) throw new Error('Exact login not found');
  if (hours === 0) {
    db.prepare('DELETE FROM competitive_restrictions WHERE player_id=?').run(row.id);
    return null;
  }
  const until = now + hours * hour;
  db.prepare(`INSERT INTO competitive_restrictions VALUES(?,?)
    ON CONFLICT(player_id) DO UPDATE SET expires=excluded.expires`).run(row.id, until);
  return new Date(until).toISOString();
}

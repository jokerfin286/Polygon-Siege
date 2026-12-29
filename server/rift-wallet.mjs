// Unrestricted saves pay normal earnings; the replay transaction pays the
// verified wallet credit for a Rift bonus or a moderated account’s complete
// run reward. It owns the balance update and the durable unique receipt.
export function createRiftWallet(db, clock) {
  db.exec(`CREATE TABLE IF NOT EXISTS rift_coin_receipts (
    run_id TEXT PRIMARY KEY NOT NULL, player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    revision INTEGER NOT NULL, coins INTEGER NOT NULL CHECK(coins > 0),
    kind TEXT NOT NULL DEFAULT 'rift' CHECK(kind IN ('rift','bot')),
    UNIQUE(player_id, revision)
  ) STRICT`);
  if (!db.prepare('PRAGMA table_info(rift_coin_receipts)').all().some(v=>v.name==='kind'))
    db.exec("ALTER TABLE rift_coin_receipts ADD COLUMN kind TEXT NOT NULL DEFAULT 'rift' CHECK(kind IN ('rift','bot'))");
  const credited = db.prepare('SELECT coins,kind FROM rift_coin_receipts WHERE run_id=? AND player_id=?');
  const player = db.prepare("SELECT revision, json_extract(progress,'$.meta.coins') AS coins FROM players WHERE id=?");
  const increment = db.prepare(`UPDATE players SET progress=json_set(progress,'$.meta.coins',?),
    revision=revision+1, updated_at=? WHERE id=? AND revision=?`);
  const record = db.prepare('INSERT INTO rift_coin_receipts(run_id,player_id,revision,coins,kind) VALUES(?,?,?,?,?)');
  const latest = db.prepare('SELECT revision FROM rift_coin_receipts WHERE player_id=? AND revision<=? ORDER BY revision DESC LIMIT 1');
  const after = db.prepare(`SELECT count(*) AS count, coalesce(sum(coins),0) AS coins FROM rift_coin_receipts
    WHERE player_id=? AND revision>? AND revision<=?`);
  return {
    credit(id, runId, amount, kind = 'rift') {
      // Called only inside the same BEGIN IMMEDIATE that settles this ticket.
      if (!Number.isSafeInteger(amount) || amount <= 0) throw new RangeError('Invalid verified Rift payout');
      if (credited.get(runId, id)) return;
      const row = player.get(id);
      if (!row || !Number.isSafeInteger(row.coins) || row.coins < 0) throw new Error('Missing Rift wallet');
      const delta = Math.min(amount, Number.MAX_SAFE_INTEGER - row.coins);
      if (!delta) return;
      if (increment.run(row.coins + delta, clock(), id, row.revision).changes !== 1) throw new Error('Rift wallet changed');
      record.run(runId, id, row.revision + 1, delta, kind);
    },
    receipt: (id, runId) => credited.get(runId, id)?.coins ?? 0,
    kind: (id, runId) => credited.get(runId, id)?.kind,
    revision: (id, through = Number.MAX_SAFE_INTEGER) => latest.get(id, through)?.revision ?? 0,
    since: (id, from, through) => after.get(id, from, through),
  };
}

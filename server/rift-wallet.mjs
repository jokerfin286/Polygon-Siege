// The ordinary save still pays its normal earnings. Only a successful v11
// replay can contribute the additional Rift coins. The ranking transaction
// owns both the balance update and the unique durable receipt.
export function createRiftWallet(db, clock) {
  db.exec(`CREATE TABLE IF NOT EXISTS rift_coin_receipts (
    run_id TEXT PRIMARY KEY NOT NULL, player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    revision INTEGER NOT NULL, coins INTEGER NOT NULL CHECK(coins > 0),
    UNIQUE(player_id, revision)
  ) STRICT`);
  const credited = db.prepare('SELECT coins FROM rift_coin_receipts WHERE run_id=? AND player_id=?');
  const player = db.prepare("SELECT revision, json_extract(progress,'$.meta.coins') AS coins FROM players WHERE id=?");
  const increment = db.prepare(`UPDATE players SET progress=json_set(progress,'$.meta.coins',?),
    revision=revision+1, updated_at=? WHERE id=? AND revision=?`);
  const record = db.prepare('INSERT INTO rift_coin_receipts(run_id,player_id,revision,coins) VALUES(?,?,?,?)');
  const latest = db.prepare('SELECT revision FROM rift_coin_receipts WHERE player_id=? AND revision<=? ORDER BY revision DESC LIMIT 1');
  const after = db.prepare(`SELECT count(*) AS count, coalesce(sum(coins),0) AS coins FROM rift_coin_receipts
    WHERE player_id=? AND revision>? AND revision<=?`);
  return {
    credit(id, runId, amount) {
      // Called only inside the same BEGIN IMMEDIATE that settles this ticket.
      if (!Number.isSafeInteger(amount) || amount <= 0) throw new RangeError('Invalid verified Rift payout');
      if (credited.get(runId, id)) return;
      const row = player.get(id);
      if (!row || !Number.isSafeInteger(row.coins) || row.coins < 0) throw new Error('Missing Rift wallet');
      const delta = Math.min(amount, Number.MAX_SAFE_INTEGER - row.coins);
      if (!delta) return;
      if (increment.run(row.coins + delta, clock(), id, row.revision).changes !== 1) throw new Error('Rift wallet changed');
      record.run(runId, id, row.revision + 1, delta);
    },
    receipt: (id, runId) => credited.get(runId, id)?.coins ?? 0,
    revision: (id, through = Number.MAX_SAFE_INTEGER) => latest.get(id, through)?.revision ?? 0,
    since: (id, from, through) => after.get(id, from, through),
  };
}

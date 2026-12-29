// Account bans are server-owned and independent of temporary competitive limits.
// This schema is also installed by ranking() for offline/standalone database tests.
export function accountBans(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS account_bans (
    player_id TEXT PRIMARY KEY NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    banned_at INTEGER NOT NULL,
    reason TEXT NOT NULL CHECK(length(reason)<=160)
  ) STRICT`);
  const get=db.prepare('SELECT banned_at,reason FROM account_bans WHERE player_id=?');
  const put=db.prepare('INSERT INTO account_bans VALUES(?,?,?) ON CONFLICT(player_id) DO UPDATE SET banned_at=excluded.banned_at,reason=excluded.reason');
  const remove=db.prepare('DELETE FROM account_bans WHERE player_id=?');
  return {get:id=>get.get(id)??null,has:id=>!!get.get(id),ban:(id,at,reason)=>put.run(id,at,reason),unban:id=>remove.run(id)};
}

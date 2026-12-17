import { readProgress } from '../src/account/progress.ts';

export const maxAdminCoinTransfer = 1_000_000;
const recentLimit = 12;
const requestPattern = /^[a-z0-9-]{1,80}$/i;
const testVersionPattern = /^[a-z0-9._~-]{16,128}$/i;
const invalid = { error: 'badAdminAction' };
const forbidden = { error: 'forbidden' };
const disabled = { error: 'adminDisabled' };
const conflict = { error: 'conflict' };
const done = { ok: true };

export function adminTools(db, clock, { hasGrant, previewTest, removeTest }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admin_preferences (
      player_id TEXT PRIMARY KEY NOT NULL REFERENCES players(id) ON DELETE CASCADE
    ) STRICT;
    CREATE TABLE IF NOT EXISTS admin_operations (
      player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      request_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      at INTEGER NOT NULL,
      amount INTEGER,
      test_version TEXT,
      PRIMARY KEY (player_id,request_id),
      CHECK ((kind='coins' AND amount IS NOT NULL AND amount BETWEEN 1 AND 1000000 AND test_version IS NULL)
        OR (kind='testRemoved' AND amount IS NULL AND test_version IS NOT NULL))
    ) STRICT;
    CREATE INDEX IF NOT EXISTS admin_operations_recent ON admin_operations(player_id,at DESC);
  `);
  const enabledRow = db.prepare('SELECT 1 FROM admin_preferences WHERE player_id=?');
  const enable = db.prepare('INSERT INTO admin_preferences VALUES (?) ON CONFLICT(player_id) DO NOTHING');
  const disable = db.prepare('DELETE FROM admin_preferences WHERE player_id=?');
  const getProgress = db.prepare('SELECT progress,revision FROM players WHERE id=?');
  const setProgress = db.prepare('UPDATE players SET progress=?,revision=revision+1,updated_at=? WHERE id=? AND revision=?');
  const seen = db.prepare('SELECT kind,amount,test_version FROM admin_operations WHERE player_id=? AND request_id=?');
  // Keep the private receipt and audit atomic with the mutation. Identifiers
  // are for deduplication only, never returned as audit history.
  const append = db.prepare('INSERT INTO admin_operations (player_id,request_id,kind,at,amount,test_version) VALUES (?,?,?,?,?,?)');
  const latest = db.prepare(`SELECT kind,at,amount FROM admin_operations
    WHERE player_id=? ORDER BY at DESC,rowid DESC LIMIT ${recentLimit}`);

  function enabled(id) { return !!enabledRow.get(id); }
  function state(id) {
    if (!hasGrant(id)) return undefined;
    const preview = previewTest(id, 'build');
    const archive = previewTest(id, 'classic');
    return {
      enabled: enabled(id),
      recent: latest.all(id).map(({ kind, at, amount }) => kind === 'coins' ? { kind, at, amount } : { kind, at }),
      testScore: preview.record?.score ?? null,
      officialScore: preview.official?.score ?? null,
      testVersion: preview.token ?? null,
      ...(archive.token ? { archive: {
        testScore: archive.record?.score ?? null,
        officialScore: archive.official?.score ?? null,
        testVersion: archive.token,
      } } : {}),
    };
  }
  function transaction(work) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  function setEnabled(id, { enabled: value }) {
    if (!hasGrant(id)) return forbidden;
    if (typeof value !== 'boolean') return invalid;
    if (value) enable.run(id); else disable.run(id);
    return done;
  }
  function isRequestId(value) { return typeof value === 'string' && requestPattern.test(value); }
  function addCoins(id, { requestId, revision, amount }) {
    if (!hasGrant(id)) return forbidden;
    if (!isRequestId(requestId) || !Number.isSafeInteger(revision) || revision < 0 ||
        !Number.isSafeInteger(amount) || amount < 1 || amount > maxAdminCoinTransfer) return invalid;
    return transaction(() => {
      if (!hasGrant(id)) return forbidden;
      const previous = seen.get(id, requestId);
      if (previous) return previous.kind === 'coins' && previous.amount === amount ? done : conflict;
      if (!enabled(id)) return disabled;
      const row = getProgress.get(id);
      if (!row?.progress) return invalid;
      if (row.revision !== revision) return conflict;
      let progress;
      try { progress = readProgress(JSON.parse(row.progress)); } catch { return invalid; }
      if (!progress) return invalid;
      if (progress.meta.coins > Number.MAX_SAFE_INTEGER - amount) return { error: 'coinsOverflow' };
      const next = { ...progress, meta: { ...progress.meta, coins: progress.meta.coins + amount } };
      const now = clock();
      if (setProgress.run(JSON.stringify(next), now, id, revision).changes !== 1) return conflict;
      append.run(id, requestId, 'coins', now, amount, null);
      return done;
    });
  }
  function removeTestRecord(id, { requestId, testVersion, board = 'build' }) {
    if (!hasGrant(id)) return forbidden;
    if ((board !== 'build' && board !== 'archive') || !isRequestId(requestId) || typeof testVersion !== 'string' || !testVersionPattern.test(testVersion)) return invalid;
    const auditVersion = board === 'archive' ? 'archive.' + testVersion : testVersion;
    return transaction(() => {
      if (!hasGrant(id)) return forbidden;
      const previous = seen.get(id, requestId);
      if (previous) return previous.kind === 'testRemoved' && previous.test_version === auditVersion ? done : conflict;
      if (!enabled(id)) return disabled;
      if (removeTest(id, testVersion, board === 'archive' ? 'classic' : 'build') !== 'deleted') return conflict;
      append.run(id, requestId, 'testRemoved', clock(), null, auditVersion);
      return done;
    });
  }
  return { enabled, state, setEnabled, addCoins, removeTestRecord };
}

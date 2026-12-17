import { loginPattern, readProgress } from '../src/account/progress.ts';

// Private startup task, never an HTTP operation. Both the existing server-owned
// login binding and the explicit one-shot target have to match the same row.
export function clearOwnerResetHistory(db, { ownerId, ownerKey, setting, now }) {
  const match = /^v1:([^:]+):([0-9a-f]{32})$/.exec(setting);
  if (!match || !loginPattern.test(match[1]) || match[1] !== ownerKey || !ownerId ||
      !Number.isSafeInteger(now) || now < 0) return 'target-not-verified';
  const id = 'owner-cleanup-' + match[2];
  db.exec('BEGIN IMMEDIATE');
  try {
    const row = db.prepare('SELECT login_key, revision, progress FROM players WHERE id=?').get(ownerId);
    if (!row?.progress || row.login_key !== ownerKey) throw Error('Maintenance target changed');
    const seen = db.prepare('SELECT 1 FROM shop_reset_receipts WHERE player_id=? AND request_id=?');
    const mark = db.prepare('INSERT OR IGNORE INTO shop_reset_receipts (player_id,request_id) VALUES (?,?)');
    if (seen.get(ownerId, id)) {
      db.exec('COMMIT');
      return 'already-applied';
    }
    const before = JSON.parse(row.progress);
    if (!readProgress(before)) throw Error('Invalid progress before maintenance');
    const { resetUnlocks, resetOwned, resetEquipped, resetRewards, lastReset, ...meta } = before.meta;
    const hadData = !!(resetUnlocks?.length || resetOwned?.length ||
      (resetEquipped && Object.keys(resetEquipped).length) || resetRewards || lastReset);
    if (hadData) {
      // Preserve mixed ordinary shop spending and the epoch attached to live
      // ranking tickets. If there is no epoch, do not introduce one blindly.
      const epoch = db.prepare('SELECT reset_id FROM full_reset_epochs WHERE player_id=?').get(ownerId)?.reset_id;
      if (!epoch) {
        db.exec('ROLLBACK');
        return 'existing-epoch-required';
      }
      if (lastReset?.id) mark.run(ownerId, lastReset.id);
      const after = { ...before, meta };
      if (!readProgress(after)) throw Error('Invalid progress after maintenance');
      const updated = db.prepare('UPDATE players SET progress=?, revision=revision+1, updated_at=? WHERE id=? AND revision=?')
        .run(JSON.stringify(after), now, ownerId, row.revision);
      if (updated.changes !== 1) throw Error('Maintenance update not applied');
    }
    mark.run(ownerId, id);
    db.exec('COMMIT');
    return hadData ? 'complete' : 'already-empty';
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

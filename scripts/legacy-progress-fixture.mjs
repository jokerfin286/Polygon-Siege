import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

// Tests call this only on a temporary database they just created. Model an
// already-existing save from before server verification; do not mint new rights.
export function seedLegacyProgress(database, playerId, progress, revision = 0) {
  const db = new DatabaseSync(database);
  try {
    assert.equal(db.prepare('UPDATE players SET progress=?,revision=? WHERE id=?')
      .run(JSON.stringify(progress), revision, playerId).changes, 1);
  } finally { db.close(); }
}

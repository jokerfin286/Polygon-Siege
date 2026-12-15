import { DatabaseSync, backup } from 'node:sqlite';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hosting } from './hosting.mjs';

// Run manually inside the service via Railway SSH. Never expose a download route.
const source = hosting(process.env).database ?? fileURLToPath(new URL('../data/polygon.sqlite', import.meta.url));
if (!existsSync(source)) throw new Error('No database at the configured location.');
const output = join(mkdtempSync(join(tmpdir(), 'polygon-backup-')), 'polygon.sqlite');
const db = new DatabaseSync(source, { readOnly: true });
try {
  await backup(db, output);
} finally {
  db.close();
}
const snapshot = new DatabaseSync(output, { readOnly: true });
try {
  if (snapshot.prepare('PRAGMA quick_check').get().quick_check !== 'ok') throw new Error('Backup integrity check failed');
} finally {
  snapshot.close();
}
console.log(output);

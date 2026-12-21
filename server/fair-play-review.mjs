// Operator-only: use on the game server, never publish this report.
import { DatabaseSync } from 'node:sqlite';
import { statSync } from 'node:fs';
import { hosting } from './hosting.mjs';
import { changeCompetitiveRestriction, fairPlayReview } from './fair-play.mjs';

const [command, login, rawHours, ...extra] = process.argv.slice(2);
if (extra.length || !((command === 'review' && login === undefined) ||
    (command === 'restrict' && login && /^[1-9][0-9]{0,2}$/.test(rawHours ?? '')) ||
    (command === 'restore' && login && rawHours === undefined))) {
  throw new Error('Usage: fair-play-review.mjs review | restrict EXACT_LOGIN HOURS | restore EXACT_LOGIN');
}
const { database } = hosting(process.env);
if (!database || !statSync(database).isFile()) throw new Error('Set POLYGON_DB to the existing game database');
const db = new DatabaseSync(database, { readOnly: command === 'review' });
try {
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=4000;');
  const now = Date.now();
  const result = command === 'review' ? fairPlayReview(db, now) :
    { login, restrictedUntil: changeCompetitiveRestriction(db, login, now, command === 'restore' ? 0 : Number(rawHours)) };
  console.log(JSON.stringify(result, null, 2));
} finally { db.close(); }

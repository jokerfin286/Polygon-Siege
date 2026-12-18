import { DatabaseSync } from 'node:sqlite';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { hosting } from './hosting.mjs';
import { replay } from './replay.mjs';
import { buildMainRules, legacyBuildMainRules, swapBuildMainRules, isBuildMainRules, legacyMainRules, rules } from '../src/ranking/run.ts';

const login = process.argv[2]?.normalize('NFKC').toLowerCase();
if (!login) throw new Error('Usage: node server/review.mjs LOGIN [--rejected]');
const path = hosting(process.env).database ?? fileURLToPath(new URL('../data/polygon.sqlite', import.meta.url));
const db = new DatabaseSync(path, { readOnly: true });
const rejected = process.argv.includes('--rejected');
const scope = process.argv.includes('--archive') ? 'archive' : process.argv.includes('--world') ? 'world' : 'all';
const hasBuild = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='world_best_build'").get();
const buildRows = hasBuild ? 'UNION ALL SELECT run_id,score,shape,ms,level FROM world_best_build' : '';
const run = db.prepare(`SELECT r.id,r.seed,r.rules,r.config,r.journal,b.score,b.shape,b.ms,b.level
  FROM players p JOIN main_runs r ON r.player_id=p.id LEFT JOIN (
    SELECT run_id,score,shape,ms,level FROM world_best
    ${buildRows}
  ) b ON r.id=b.run_id
  WHERE p.login_key=? AND r.journal IS NOT NULL AND ${rejected ? "r.status='rejected'" : 'b.run_id IS NOT NULL'}
  AND (?='all' OR (?='world' AND r.rules IN (?,?,?)) OR (?='archive' AND r.rules NOT IN (?,?,?)))
  ORDER BY r.started DESC LIMIT 1`).get(login, scope, scope, legacyBuildMainRules, swapBuildMainRules, buildMainRules, scope, legacyBuildMainRules, swapBuildMainRules, buildMainRules);
db.close();
if (!run) throw new Error('No stored replay for this player');
if (run.rules !== rules && run.rules !== legacyMainRules && !isBuildMainRules(run.rules)) throw new Error('Use game rules version ' + run.rules);
const proof = JSON.parse(gunzipSync(run.journal).toString('utf8'));
let mismatch;
const result = replay({ runId: run.id, seed: run.seed, rules: run.rules }, JSON.parse(run.config), proof, reason => { mismatch = reason; });
const matches = !!result && (rejected || ['score','level','ms','shape'].every(k => result[k] === run[k]));
console.log(JSON.stringify({ runId: run.id, ticks: proof.ticks, actions: proof.actions.length,
  claimed: proof.outcome, verified: result, matches, mismatch }));
if (!matches) process.exitCode = 1;

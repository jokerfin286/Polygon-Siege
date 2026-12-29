import { clearOwnerResetHistory } from './reset-maintenance.mjs';
import { randomBytes, randomInt, randomUUID, createHash, timingSafeEqual, scrypt } from 'node:crypto';
import { promisify } from 'node:util';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { isIP } from 'node:net';
import { applyPrestige, legacySafePrestige, RESET_UNLOCK_TERMS } from '../src/game/prestige.ts';
import { applyAppearance, resetPurchases, sameReset, shopSpent } from '../src/game/meta.ts';
import { applyCoreCase, CORE_CASE_PRICE, CORE_CASE_WEIGHT, readCoreCollection } from '../src/game/cores.ts';
import { fairPlay } from './fair-play.mjs';
import { ranking } from './ranking.mjs';
import { createRiftWallet } from './rift-wallet.mjs';
import { coreMilestones } from './core-milestones.mjs';
import { quests } from './quests.mjs';
import { adminTools } from './admin.mjs';
import { playerManagement } from './player-management.mjs';
import { accountBans } from './account-bans.mjs';
import { protectWinterProgress, winter } from './winter.mjs';
import { winterDay, winterModifier, winterOpen } from '../src/game/winterEvent.ts';
import { awardedCosmeticMedalKinds, projectPublicProfile } from './public-profile.mjs';
import { loginPattern, passwordMin, passwordMax, readProgress, preserveCoreCollection, maxSaveBytes } from '../src/account/progress.ts';

const derive = promisify(scrypt);
const hashPassword = (password, salt) =>
  derive(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
const digest = value => createHash('sha256').update(value).digest('hex');
const appRoot = fileURLToPath(new URL('../', import.meta.url));
const defaultDb = resolve(appRoot, 'data', 'polygon.sqlite');
const sessionSeconds = 30 * 24 * 3600;
const authPaths = new Set(['/api/login', '/api/register']);
const titlePath = '/api/profile/cosmetic-title';
const adminPath = '/api/profile/admin';
const adminEnablePath = adminPath + '/enable';
const adminCoinsPath = adminPath + '/coins';
const adminRemovePath = adminPath + '/remove-test';
const adminPaths = new Set([adminPath, adminEnablePath, adminCoinsPath, adminRemovePath]);
const managementBase = adminPath + '/players';
const managementPaths = new Set([managementBase, managementBase + '/get', managementBase + '/edit']);
const appearancePath = '/api/shop/appearance';
const corePath = '/api/shop/core';
const visibilityPath = '/api/profile/visibility';
const publicProfilePath = '/api/profile/public';
const winterDailyPath = '/api/winter/daily';
const winterStartPath = '/api/winter/start';
const winterFinishPath = '/api/winter/finish';
const cosmeticTitles = new Set(['admin', 'creator', 'beta']);
const normalizeLogin = value => value.trim().normalize('NFKC');
const paths = new Set([...authPaths, ...adminPaths, ...managementPaths, '/api/session', '/api/logout', '/api/progress', '/api/shop/reset', '/api/shop/prestige', appearancePath, corePath,
  '/api/leaderboard', '/api/runs/start', '/api/runs/finish', titlePath, visibilityPath, publicProfilePath,
  winterDailyPath, winterStartPath, winterFinishPath]);

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin' });
  res.end(JSON.stringify(body));
}

async function parseBody(req, limit = maxSaveBytes) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) return null;
    chunks.push(chunk);
  }
  try {
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return data && typeof data === 'object' && !Array.isArray(data) ? data : null;
  } catch { return null; }
}

export function createApi({ origin, database = process.env.POLYGON_DB || defaultDb, clock = Date.now, railway = false,
  cosmeticOwnerLogin = process.env.POLYGON_COSMETIC_OWNER_LOGIN,
  betaTesterLogins = process.env.POLYGON_BETA_TESTER_LOGINS,
  ownerResetMaintenance }) {
  const host = new URL(origin);
  const secure = host.protocol === 'https:';
  if (origin !== host.origin || (!secure && (host.protocol !== 'http:' ||
      !['127.0.0.1', 'localhost', '[::1]'].includes(host.hostname)))) {
    throw new Error('Use an exact HTTPS origin without a trailing slash, or HTTP on localhost.');
  }
  const cookie = secure ? '__Host-ps_session' : 'ps_dev_' + host.port;
  if (database !== ':memory:') mkdirSync(dirname(database), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(database);
  db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=4000;');
  db.exec([
    'CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, login TEXT NOT NULL, login_key TEXT UNIQUE NOT NULL,',
    'salt BLOB NOT NULL, password_hash BLOB NOT NULL, progress TEXT, revision INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0) STRICT;',
    'CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE, expires INTEGER NOT NULL) STRICT;',
    'CREATE TABLE IF NOT EXISTS shop_reset_receipts (player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,',
    'request_id TEXT NOT NULL, PRIMARY KEY(player_id, request_id)) STRICT;',
    'CREATE TABLE IF NOT EXISTS core_case_receipts (player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,',
    'request_id TEXT NOT NULL, revision INTEGER NOT NULL, reward TEXT NOT NULL, PRIMARY KEY(player_id, request_id)) STRICT;',
    'CREATE INDEX IF NOT EXISTS core_case_receipts_revision ON core_case_receipts(player_id,revision DESC);',
    'CREATE INDEX IF NOT EXISTS sessions_expires ON sessions(expires);',
    'CREATE TABLE IF NOT EXISTS full_reset_epochs (player_id TEXT PRIMARY KEY NOT NULL',
    'REFERENCES players(id) ON DELETE CASCADE, reset_id TEXT NOT NULL) STRICT;',
    'CREATE TABLE IF NOT EXISTS profile_visibility (player_id TEXT PRIMARY KEY NOT NULL',
    'REFERENCES players(id) ON DELETE CASCADE) STRICT;',
  ].join(' '));
  const bans = accountBans(db);
  const competitive = fairPlay(db, clock);
  const event = winter(db, clock, competitive);
  const optedIn = db.prepare('SELECT 1 FROM profile_visibility WHERE player_id=?');
  const publishProfile = db.prepare('INSERT INTO profile_visibility (player_id) VALUES (?) ON CONFLICT(player_id) DO NOTHING');
  const unpublishProfile = db.prepare('DELETE FROM profile_visibility WHERE player_id=?');
  const selectPublished = db.prepare(`SELECT p.id,p.login,p.login_key,p.progress FROM players p
    JOIN profile_visibility v ON v.player_id=p.id WHERE p.login_key=? AND p.login=?`);
  const selectUser = db.prepare('SELECT id, login, login_key, revision, updated_at, progress FROM players WHERE id=?');
  // Resolve only an existing player at startup. A later registration of a
  // previously unclaimed login does not acquire cosmetic eligibility.
  const ownerLogin = typeof cosmeticOwnerLogin === 'string' ? normalizeLogin(cosmeticOwnerLogin) : '';
  const ownerKey = loginPattern.test(ownerLogin) ? ownerLogin.toLowerCase() : null;
  const ownerId = ownerKey === null ? null :
    db.prepare('SELECT id FROM players WHERE login_key=?').get(ownerKey)?.id ?? null;
  const mayChooseTitle = row => ownerId !== null && row?.id === ownerId && row.login_key === ownerKey;
  // Bind the allowlist to exact, currently existing identities at startup.
  const betaNames = typeof betaTesterLogins === 'string' && betaTesterLogins.length <= 400
    ? betaTesterLogins.split(',') : [];
  const findBeta = db.prepare('SELECT id,login FROM players WHERE login_key=? AND login=?');
  const betaPlayers = betaNames.length <= 16 && new Set(betaNames).size === betaNames.length &&
      betaNames.every(name => loginPattern.test(name) && normalizeLogin(name) === name)
    ? betaNames.map(name => findBeta.get(name.toLowerCase(), name)) : [];
  const boundBeta = new Map(betaPlayers.filter(Boolean).map(row => [row.id, row.login]));
  let management;
  const isBeta = row => {
    if (!row) return false;
    const override = management?.betaOverride(row.id);
    return override === undefined ? boundBeta.get(row.id) === row.login && boundBeta.has(row.id) : override === 1;
  };
  const hasAdminGrant = id => {
    const row = selectUser.get(id);
    return awardedCosmeticMedalKinds(mayChooseTitle(row), isBeta(row))
      .some(kind => kind === 'owner-admin' || kind === 'owner-creator');
  };
  const admin = adminTools(db, clock, {
    hasGrant: hasAdminGrant,
    previewTest: (id, scope) => ranks.previewAdminTestBest(id, scope),
    removeTest: (id, version, scope) => ranks.removeAdminTestBest(id, version, scope),
  });
  const milestones = coreMilestones(db);
  const questService = quests(db, clock);
  const riftWallet = createRiftWallet(db, clock);
  const ranks = ranking(db, clock, {
    riftWallet,
    milestones,
    competitive,
    quests: questService,
    canAdmin: hasAdminGrant,
    canStartAdmin: id => hasAdminGrant(id) && admin.enabled(id),
    publicTestOwner: () => ownerId,
    currentRevision: id => selectUser.get(id)?.revision,
    botFor: id => management?.isBot(id) === true,
  });
  // Deploying disabled code does not create even the private table.
  let selectTitle, setTitle, unsetTitle;
  if (ownerId !== null || boundBeta.size) {
    db.exec(`CREATE TABLE IF NOT EXISTS cosmetic_titles (
      player_id TEXT PRIMARY KEY NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      title TEXT NOT NULL CHECK (title IN ('admin', 'creator', 'beta'))
    ) STRICT;`);
    selectTitle = db.prepare('SELECT title FROM cosmetic_titles WHERE player_id=?');
    setTitle = db.prepare(`INSERT INTO cosmetic_titles (player_id,title) VALUES (?,?)
      ON CONFLICT(player_id) DO UPDATE SET title=excluded.title`);
    unsetTitle = db.prepare('DELETE FROM cosmetic_titles WHERE player_id=?');
  }
  const eligibleTitle = (row, title) => mayChooseTitle(row) ? cosmeticTitles.has(title) : isBeta(row) && title === 'beta';
  function readTitle(row) {
    const title = selectTitle?.get(row.id)?.title;
    return eligibleTitle(row, title) ? title : null;
  }
  management = playerManagement(db, clock, {
    isOwner: id => mayChooseTitle(selectUser.get(id)), enabled: admin.enabled,
    betaFor: id => isBeta(selectUser.get(id)), bans,
  });
  const currentUser = db.prepare('SELECT player_id FROM sessions WHERE token_hash=? AND expires>? AND NOT EXISTS (SELECT 1 FROM account_bans WHERE player_id=sessions.player_id)');
  const insertPlayer = db.prepare(`INSERT INTO players (id,login,login_key,salt,password_hash)
    VALUES (?,?,?,?,?) ON CONFLICT(login_key) DO NOTHING`);
  const update = db.prepare('UPDATE players SET progress=?, revision=revision+1, updated_at=? WHERE id=? AND revision=?');
  const coreReceipt = db.prepare('SELECT reward FROM core_case_receipts WHERE player_id=? AND request_id=?');
  const logCoreReceipt = db.prepare('INSERT INTO core_case_receipts(player_id,request_id,revision,reward) VALUES(?,?,?,?)');
  const coreCaseRevision = db.prepare('SELECT revision FROM core_case_receipts WHERE player_id=? ORDER BY revision DESC LIMIT 1');
  const knownReset = db.prepare('SELECT 1 FROM shop_reset_receipts WHERE player_id=? AND request_id=?');
  const resetEpoch = db.prepare('SELECT reset_id FROM full_reset_epochs WHERE player_id=?');
  const advanceResetEpoch = db.prepare(`INSERT INTO full_reset_epochs (player_id,reset_id) VALUES (?,?)
    ON CONFLICT(player_id) DO UPDATE SET reset_id=excluded.reset_id`);
  const logReset = db.prepare('INSERT OR IGNORE INTO shop_reset_receipts (player_id,request_id) VALUES (?,?)');
  const dropSession = db.prepare('DELETE FROM sessions WHERE token_hash=?');
  const sessions = (token, maxAge) => cookie + '=' + token + '; HttpOnly; SameSite=Lax; Path=/' +
    (secure ? '; Secure' : '') + (maxAge == null ? '' : '; Max-Age=' + maxAge);
  function account(id) {
    const row = selectUser.get(id);
    const adminState = admin.state(id);
    const epoch = resetEpoch.get(id)?.reset_id;
    // This existing wire token protects inventory-changing wallet writes,
    // including verified Rift credits, even for an older tab.
    const riftCreditRevision = riftWallet.revision(id);
    const caseRevision = Math.max(coreCaseRevision.get(id)?.revision ?? 0, riftCreditRevision);
    const earnedCases = milestones.state(id);
    return { user: { id, login: row.login }, revision: row.revision, updatedAt: row.updated_at,
      progress: row.progress ? JSON.parse(row.progress) : null,
      profilePublic: !!optedIn.get(id),
      ...(epoch ? { resetEpoch: epoch } : {}),
      ...(caseRevision ? { coreCaseRevision: caseRevision } : {}),
      ...(riftCreditRevision ? { riftCreditRevision } : {}),
      ...(earnedCases.revision ? { coreMilestoneRevision: earnedCases.revision } : {}),
      ...(earnedCases.available ? { freeCoreCases: earnedCases.available } : {}),
      ...(adminState ? { admin: adminState } : {}),
      ...(mayChooseTitle(row) ? { playerManagement: true } : {}),
      ...(management.isBot(id) ? { botMedal: true } : {}),
      ...(mayChooseTitle(row) || isBeta(row) ? { cosmetics: { title: readTitle(row) } } : {}),
      ...(!mayChooseTitle(row) && isBeta(row) ? { betaMedal: true } : {}) };
  }

  if (ownerResetMaintenance !== undefined) {
    try {
      const result = clearOwnerResetHistory(db, { ownerId, ownerKey, setting: ownerResetMaintenance, now: clock() });
      console.info('Owner reset collection maintenance:', result);
    } catch {
      // A refused or rolled-back task must not take the game offline.
      console.error('Owner reset collection maintenance: failed');
    }
  }

  function registerPlayer(id, login, key, salt, secret, publicProfile) {
    // Opt-in belongs only to a successful new registration, atomically.
    if (!publicProfile) return insertPlayer.run(id, login, key, salt, secret).changes > 0;
    db.exec('BEGIN IMMEDIATE');
    try {
      const created = insertPlayer.run(id, login, key, salt, secret).changes > 0;
      if (created) publishProfile.run(id);
      db.exec('COMMIT');
      return created;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  const ranksFor = (id, scope) => scope === 'build' ? ranks.buildBoard(id, true) : ranks.board(id, true);

  function publicLeaderboard(id, scope) {
    if (!selectTitle) return ranksFor(id, scope);
    // Keep the eligible, opted-in title and the visible rank window in sync.
    db.exec('BEGIN DEFERRED');
    try {
      const board = ranksFor(id, scope);
      const tones = new Map();
      for (const playerId of new Set([ownerId, ...boundBeta.keys(), ...db.prepare('SELECT player_id FROM managed_beta WHERE granted=1').all().map(row => row.player_id)])) {
        if (playerId === null || !optedIn.get(playerId)) continue;
        const row = selectUser.get(playerId);
        if (!row || !board.top.some(entry => entry.name === row.login)) continue;
        const title = readTitle(row);
        if (title) tones.set(row.login, title);
      }
      if (!tones.size) return board;
      const paint = row => row && tones.has(row.name) ? { ...row, titleTone: tones.get(row.name) } : row;
      return { top: board.top.map(paint), mine: paint(board.mine) };
    } finally { db.exec('COMMIT'); }
  }

  function publicProfile(data) {
    if (typeof data.name !== 'string' || !loginPattern.test(data.name) ||
        Object.keys(data).some(key => key !== 'name' && key !== 'board') ||
        (data.board !== undefined && data.board !== 'build' && data.board !== 'archive')) return null;
    // Membership is physical top-100, not rank <= 100 (ties can cross the cut).
    // Both membership and opt-in are read from the same SQLite snapshot.
    db.exec('BEGIN DEFERRED');
    let row, owner, title, beta, rankedBuild;
    try {
      if (ranksFor(null, data.board).top.some(entry => entry.name === data.name)) {
        row = selectPublished.get(data.name.toLowerCase(), data.name);
        if (row) {
          owner = mayChooseTitle(row);
          beta = isBeta(row);
          if (owner || beta) title = readTitle(row);
          if (data.board === 'build') rankedBuild = ranks.publicRankedBuild(row.id);
        }
      }
    } finally { db.exec('COMMIT'); }
    return row ? { ...projectPublicProfile(row.progress, owner, title, beta, management.isBot(row.id)),
      ...(rankedBuild ? { rankedBuild } : {}) } : null;
  }

  // Bounded work per process, per address and per normalized login.
  let running = 0;
  const limits = new Map();
  function throttle(key, max) {
    const now = clock();
    if (limits.size > 2000) {
      for (const [k,v] of limits) if (v.until <= now) limits.delete(k);
      if (limits.size > 2000 && !limits.has(key)) return true;
    }
    let entry = limits.get(key);
    if (!entry || entry.until <= now) {
      entry = { count: 0, until: now + 60_000 };
      limits.set(key, entry);
    }
    return ++entry.count > max;
  }
  const dummySalt = randomBytes(16);
  async function handle(req, res) {
    const route = req.url;
    const fail = (status, error) => send(res, status, { error });
    if (route === '/api/quests' && req.method === 'GET') {
      if (req.headers.origin !== undefined && req.headers.origin !== origin) return fail(403, 'origin');
      if (req.headers['sec-fetch-site'] === 'cross-site') return fail(403, 'origin');
      const now = clock();
      const token = req.headers.cookie?.split(/;\s*/).find(c => c.startsWith(cookie + '='))?.slice(cookie.length + 1);
      const id = token ? currentUser.get(digest(token), now)?.player_id : undefined;
      return send(res, 200, questService.status(id, now));
    }
    if (!paths.has(route)) return fail(404, 'missing');
    if (req.method !== 'POST' || req.headers.origin !== origin || req.headers['x-polygon'] !== '1' ||
        req.headers['content-type']?.split(';')[0] !== 'application/json') return fail(403, 'origin');
    const replayBody = route === '/api/runs/finish' || route === winterFinishPath;
    const data = await parseBody(req, replayBody ? 3 * 1024 * 1024 : maxSaveBytes);
    if (!data) return fail(400, 'invalid');
    if (route === winterDailyPath) {
      const now = clock();
      return send(res, 200, { open: winterOpen(now), day: winterDay(now), modifier: winterModifier(now), now });
    }
    const token = req.headers.cookie?.split(/;\s*/).find(c => c.startsWith(cookie + '='))?.slice(cookie.length + 1);
    const tokenHash = digest(token ?? '');
    if (authPaths.has(route)) {
      const register = route === '/api/register';
      if (register && Object.hasOwn(data, 'profilePublic') && typeof data.profilePublic !== 'boolean') {
        return fail(400, 'badVisibility');
      }
      if (typeof data.login !== 'string' || typeof data.password !== 'string') return fail(400, 'invalid');
      const login = normalizeLogin(data.login);
      if (!loginPattern.test(login)) return fail(400, 'badLogin');
      const length = Array.from(data.password).length;
      if (length < passwordMin || length > passwordMax) return fail(400, 'badPassword');
      const key = login.toLowerCase();
      const proxyIP = req.headers['x-real-ip'];
      const ip = railway && typeof proxyIP === 'string' && isIP(proxyIP) ? proxyIP : req.socket.remoteAddress;
      if (running >= 4 || throttle('ip:' + ip, 40) || throttle('login:' + key, 10)) {
        return fail(429, 'rate');
      }
      const row = db.prepare('SELECT id,salt,password_hash FROM players WHERE login_key=?').get(key);
      const salt = register ? randomBytes(16) : row?.salt ?? dummySalt;
      let secret;
      running++;
      try { secret = await hashPassword(data.password, salt); }
      finally { running--; }
      const id = register ? randomUUID() : row?.id;
      if (register) {
        if (!registerPlayer(id, login, key, salt, secret, data.profilePublic === true)) return fail(409, 'taken');
      } else if (!row || !timingSafeEqual(secret, row.password_hash)) {
        return fail(401, 'credentials');
      }
      if (!register) {
        const live = db.prepare('SELECT id,salt,password_hash FROM players WHERE login_key=?').get(key);
        if (!live || live.id!==id || !timingSafeEqual(secret,live.password_hash)) return fail(401,'credentials');
        if (bans.has(id)) return fail(403,'accountBanned');
      }
      const next = randomBytes(32).toString('base64url');
      const remember = data.remember === true;
      db.prepare('DELETE FROM sessions WHERE expires<=?').run(clock());
      dropSession.run(tokenHash);
      db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(digest(next), id, clock() + (remember ? sessionSeconds : 43200) * 1000);
      res.setHeader('Set-Cookie', sessions(next, remember ? sessionSeconds : null));
      return send(res, 200, account(id));
    }
    if (route === publicProfilePath) return send(res, 200, { profile: publicProfile(data) });
    const id = currentUser.get(tokenHash, clock())?.player_id;
    if (route === '/api/leaderboard') {
      if (data.board !== undefined && data.board !== 'build' && data.board !== 'archive') return fail(400, 'badBoard');
      return send(res, 200, publicLeaderboard(id, data.board));
    }
    if (route === '/api/logout') {
      if (id && data.userId !== id) return fail(401, 'expired');
      dropSession.run(tokenHash);
      res.setHeader('Set-Cookie', sessions('', 0));
      return send(res, 200, { ok: true });
    }
    if (!id) return fail(401, 'expired');
    if (route === '/api/session') return send(res, 200, account(id));
    // The cookie chooses the account. The payload must also match, so an old tab
    // can never submit its pending progress under a newly signed-in account.
    if (data.userId !== id) return fail(401, 'expired');
    if (managementPaths.has(route)) {
      if (!mayChooseTitle(selectUser.get(id)) || !admin.enabled(id)) return fail(403, 'forbidden');
      if (throttle(route + ':' + id, route.endsWith('/edit') ? 30 : 100)) return fail(429, 'rate');
      const result = route === managementBase ? management.list(id, data) :
        route.endsWith('/get') ? management.get(id, data) : management.mutate(id, data);
      if (result.error) return fail(result.error === 'forbidden' ? 403 : result.error === 'playerMissing' ? 404 : result.error === 'playerChanged' ? 409 : 400, result.error);
      return send(res, 200, result);
    }
    if (adminPaths.has(route)) {
      if (!hasAdminGrant(id)) return fail(403, 'forbidden');
      if (route === adminPath) return send(res, 200, account(id));
      if ((route === adminCoinsPath || route === adminRemovePath) && throttle(route + ':' + id, 20)) {
        return fail(429, 'rate');
      }
      const result = route === adminEnablePath ? admin.setEnabled(id, data) :
        route === adminCoinsPath ? admin.addCoins(id, data) : admin.removeTestRecord(id, data);
      if (result.ok) return send(res, 200, account(id));
      if (result.error === 'conflict') return send(res, 409, { error: 'conflict', latest: account(id) });
      return fail(['forbidden', 'adminDisabled'].includes(result.error) ? 403 : 400, result.error);
    }
    if (route === visibilityPath) {
      if (typeof data.public !== 'boolean') return fail(400, 'badVisibility');
      if (data.public) publishProfile.run(id);
      else unpublishProfile.run(id);
      return send(res, 200, account(id));
    }
    if (route === titlePath) {
      const row = selectUser.get(id);
      if (!mayChooseTitle(row) && !isBeta(row)) return fail(403, 'forbidden');
      if (data.title !== null && !cosmeticTitles.has(data.title)) return fail(400, 'badCosmeticTitle');
      if (data.title !== null && !eligibleTitle(row, data.title)) return fail(403, 'forbidden');
      if (throttle(titlePath + ':' + id, 30)) return fail(429, 'rate');
      if (data.title === null) unsetTitle.run(id);
      else setTitle.run(id, data.title);
      return send(res, 200, account(id));
    }
    const competitiveErrorStatus = error => error === 'rate' ? 429 : error === 'competitiveRestricted' ? 403 :
      error === 'busy' ? 503 : error === 'dayChanged' ? 409 : 400;
    if (route === winterStartPath || route === winterFinishPath) {
      if (throttle(route + ':' + id, 15)) return fail(429, 'rate');
      const response = route === winterStartPath ? event.start(account(id), data) : await event.finish(id, data);
      if (response.error) {
        return fail(competitiveErrorStatus(response.error), response.error);
      }
      return send(res, 200, route === winterFinishPath ? { ...response, account: account(id) } : response);
    }
    if (route === '/api/runs/start' || route === '/api/runs/finish') {
      if (throttle(route + ':' + id, 15)) return fail(429, 'rate');
      const response = route === '/api/runs/start' ? ranks.start(account(id), data) : await ranks.finish(id, data);
      if (response.error) return fail(competitiveErrorStatus(response.error), response.error);
      return send(res, 200, response);
    }
    const previous = account(id);
    if (route === '/api/shop/reset') {
      // v2.4.8 clients could recover their last receipt, but must reload before
      // making a new destructive reset under the changed unlock terms.
      if ((data.confirmReset !== RESET_UNLOCK_TERMS && data.confirmReset !== 'arsenal-full-v1') ||
          typeof data.requestId !== 'string' ||
          !/^[a-z0-9-]{1,80}$/i.test(data.requestId) || !Number.isSafeInteger(data.revision) ||
          data.revision < 0 || !previous.progress) return fail(400, 'badSave');
      db.exec('BEGIN IMMEDIATE');
      try {
        const current = account(id);
        const previousReset = current.progress?.meta.lastReset?.id;
        let status = 200;
        let body = current;
        if (previousReset !== data.requestId) {
          if (data.confirmReset !== RESET_UNLOCK_TERMS) {
            status = 400;
            body = { error: 'badSave' };
          } else if (!current.progress || current.revision !== data.revision || knownReset.get(id, data.requestId)) {
            status = 409;
            body = { error: 'conflict', latest: current };
          } else {
            const meta = resetPurchases(current.progress.meta, data.requestId, randomInt(100), max => randomInt(max));
            if (!meta) {
              status = 400;
              body = { error: 'badSave' };
            } else {
              meta.coins = 0;
              delete meta.lastPayout;
              const next = readProgress({ ...current.progress, meta, best: 0, scores: [] });
              if (!next) throw new Error('Reset produced invalid progress');
              if (update.run(JSON.stringify(next), clock(), id, data.revision).changes !== 1) {
                throw new Error('Reset transaction did not update player');
              }
              ranks.clearForReset(id);
              advanceResetEpoch.run(id, data.requestId);
              if (previousReset) logReset.run(id, previousReset);
              logReset.run(id, data.requestId);
              body = account(id);
            }
          }
        }
        db.exec('COMMIT');
        return send(res, status, body);
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    }
    if (route === corePath) {
      const open = data.kind === 'open';
      const equip = data.kind === 'equip';
      if ((!open && !equip) || !Number.isSafeInteger(data.revision) || data.revision < 0 ||
          open && (typeof data.requestId !== 'string' || !/^[a-z0-9-]{1,80}$/i.test(data.requestId)) ||
          equip && typeof data.id !== 'string') return fail(400, 'badSave');
      db.exec('BEGIN IMMEDIATE');
      try {
        const current = account(id);
        const receipt = open ? coreReceipt.get(id, data.requestId) : null;
        let status = 200, body;
        if (receipt) {
          body = { account: current, reward: JSON.parse(receipt.reward) };
        } else if (!current.progress) {
          status = 400; body = { error: 'badSave' };
        } else if (current.revision !== data.revision) {
          status = 409; body = { error: 'conflict', latest: current };
        } else if (throttle(corePath + ':' + id, 30)) {
          status = 429; body = { error: 'rate' };
        } else {
          const meta = { ...current.progress.meta };
          const collection = readCoreCollection(meta.coreCollection);
          if (open && !current.freeCoreCases && meta.coins < CORE_CASE_PRICE ||
              equip && (!Object.hasOwn(collection.copies, data.id) || !collection.copies[data.id])) {
            status = 400; body = { error: 'badSave' };
          } else if (equip && data.id === collection.equipped) {
            body = { account: current };
          } else {
            let reward;
            if (open) {
              const result = applyCoreCase(collection, randomInt(CORE_CASE_WEIGHT));
              reward = result.reward;
              meta.coreCollection = result.collection;
              if (current.freeCoreCases) {
                if (!milestones.consume(id)) throw new Error('Free case was no longer available');
              } else meta.coins -= CORE_CASE_PRICE;
            } else meta.coreCollection = { ...collection, equipped: data.id };
            const next = readProgress({ ...current.progress, meta });
            if (!next || update.run(JSON.stringify(next), clock(), id, current.revision).changes !== 1) {
              throw new Error('Core transaction did not update player');
            }
            if (reward) logCoreReceipt.run(id, data.requestId, current.revision + 1, JSON.stringify(reward));
            body = { account: account(id), ...(reward ? { reward } : {}) };
          }
        }
        db.exec('COMMIT');
        return send(res, status, body);
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    }
    if (route === appearancePath) {
      if (!Number.isSafeInteger(data.revision) || data.revision < 0 || !previous.progress) return fail(400, 'badSave');
      const current = previous.progress.meta;
      const meta = applyAppearance(current, data.kind, data.itemId);
      if (!meta) return fail(400, 'badSave');
      if (meta === current) return send(res, 200, previous);
      if (previous.revision !== data.revision) return send(res, 409, { error: 'conflict', latest: previous });
      const next = readProgress({ ...previous.progress, meta });
      if (!next) return fail(400, 'badSave');
      const result = update.run(JSON.stringify(next), clock(), id, data.revision);
      const latest = account(id);
      if (!result.changes) return send(res, 409, { error: 'conflict', latest });
      return send(res, 200, latest);
    }
    if (route === '/api/shop/prestige') {
      if (!Number.isSafeInteger(data.revision) || !previous.progress) return fail(400, 'badSave');
      const current = previous.progress.meta;
      const meta = applyPrestige(current, data.itemId, data.action, shopSpent(current));
      if (!meta) return fail(400, 'badSave');
      if (meta === current) return send(res, 200, previous);
      if (previous.revision !== data.revision) return send(res, 409, { error: 'conflict', latest: previous });
      const result = update.run(JSON.stringify({ ...previous.progress, meta }), clock(), id, data.revision);
      const latest = account(id);
      if (!result.changes) return send(res, 409, { error: 'conflict', latest });
      return send(res, 200, latest);
    }
    const progress = readProgress(data.progress);
    if (!progress || !Number.isSafeInteger(data.revision) || data.revision < 0) return fail(400, 'badSave');
    // A stale tab, an old offline queue or a pre-reset file must never
    // resurrect surrendered inventory or refund an already paid core case
    // via ordinary snapshot writes, even when an older client learns the revision.
    const epoch = resetEpoch.get(id)?.reset_id;
    // If only verified bonuses landed while an ordinary save was in flight,
    // rebase that save (including an offline result) rather than erase either
    // side. Any concurrent purchase/reset/other edit uses normal conflict rules.
    const delta = data.revision < previous.revision
      ? riftWallet.since(id, data.revision, previous.revision) : null;
    const caseBarrier = coreCaseRevision.get(id)?.revision ?? 0;
    const sawOriginalBarrier = caseBarrier <= data.revision &&
      (data.coreCaseRevision ?? 0) === Math.max(caseBarrier, riftWallet.revision(id, data.revision));
    // Older clients cannot carry a rebased credit into a second queued local edit.
    // Fail closed on the existing inventory barrier rather than acknowledge their stale write.
    const canAdjust = data.riftWalletVersion === 1 && delta && delta.coins > 0 && sawOriginalBarrier;
    const onlyRift = canAdjust && delta.count === previous.revision - data.revision;
    if ((epoch && data.resetEpoch !== epoch) ||
        (previous.coreCaseRevision && data.coreCaseRevision !== previous.coreCaseRevision && !canAdjust) ||
        (previous.progress && (epoch || previous.progress.meta.lastReset) && !sameReset(progress.meta, previous.progress.meta))) {
      return send(res, 409, { error: 'conflict', latest: previous });
    }
    // Seasonal ownership is server-only. Older clients preserve choices they
    // cannot represent; a save/import can never award an item.
    if (canAdjust) progress.meta.coins = Math.min(Number.MAX_SAFE_INTEGER, progress.meta.coins + delta.coins);
    // Marked accounts can spend or preserve verified currency, but client saves
    // cannot mint earnings. The replay transaction issues their entire payout.
    if (management.isBot(id)) progress.meta.coins = Math.min(progress.meta.coins, previous.progress?.meta.coins ?? 0);
    const protectedProgress = preserveCoreCollection({ ...progress, meta: legacySafePrestige(progress.meta, previous.progress?.meta) }, previous.progress);
    const canonical = readProgress(protectWinterProgress(protectedProgress, previous.progress, data.winterChoices));
    if (!canonical) return fail(400, 'badSave');
    const json = JSON.stringify(canonical);
    const result = previous.revision === data.revision || onlyRift
      ? update.run(json, clock(), id, previous.revision) : null;
    const latest = account(id);
    if (!result?.changes && JSON.stringify(latest.progress) !== json) {
      return send(res, 409, { error: 'conflict', latest });
    }
    return send(res, 200, latest);
  }

  return {
    handle(req, res) {
      return handle(req, res).catch(error => {
        console.error('Account request failed', error.code ?? error.name);
        if (!res.headersSent) send(res, 500, { error: 'unavailable' });
        else res.end();
      });
    },
    close() { db.close(); },
  };
}

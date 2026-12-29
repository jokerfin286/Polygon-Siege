import { randomUUID, createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { blankProgress, readProgress, loginPattern } from '../src/account/progress.ts';
import { COLORS, THEMES, SHOP, REROLL_MAX, RESET_REWARDS } from '../src/game/meta.ts';
import { PRESTIGE } from '../src/game/prestige.ts';
import { readCoreCollection, CORE_CASE_TABLE } from '../src/game/cores.ts';

const winter = {
  medal: ['winter2026', 'winterTitle'], trail: ['winterTrail2026', 'winterTrailEquipped'],
  skin: ['winterColor2026', 'winterColorEquipped'], arena: ['winterArena2026', 'winterArenaEquipped'],
};
const integer = (v, min = 0, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(v) && v >= min && v <= max;
const requestPattern = /^[a-z0-9-]{1,80}$/i;
const bad = { error: 'badAdminAction' };
const conflict = { error: 'playerChanged' };
const missing = { error: 'playerMissing' };
const ranked = ['world_best', 'world_best_build', 'admin_test_best', 'admin_test_best_build'];
const eraseAll = [...ranked,'rift_coin_receipts','main_runs','winter_runs','core_case_receipts',
  'core_score_milestones','shop_reset_receipts','quest_personal','cosmetic_titles','admin_preferences'];
const countRows = (db, table, id) => db.prepare('SELECT count(*) n FROM '+table+' WHERE player_id=?').get(id).n;
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

// Only actions listed here can alter a validated game save. Never accept arbitrary
// progress, arbitrary SQL, authentication details or fabricated ranking results.
function changeProgress(old, action, epoch) {
  const p = structuredClone(old), m = p.meta;
  const {kind, item, value} = action;
  switch(kind) {
    case 'balance': if (!integer(value)) return null; m.coins = value; break;
    case 'rerolls': if (!integer(value,0,REROLL_MAX)) return null; m.rerollStock = value; break;
    case 'upgrade': {
      const def = SHOP.find(d=>d.id===item);
      if (!def || !integer(value,0,def.max)) return null;
      if (value) m.upgrades[item] = value; else delete m.upgrades[item];
      break;
    }
    case 'core': {
      if (!CORE_CASE_TABLE.some(d=>d.id===item) || !integer(value,item==='circle'?1:0,4)) return null;
      const c=readCoreCollection(m.coreCollection);
      if (value) c.copies[item]=value; else delete c.copies[item];
      m.coreCollection=readCoreCollection(c);
      break;
    }
    case 'equipCore': {
      const c=readCoreCollection(m.coreCollection);
      if(!CORE_CASE_TABLE.some(d=>d.id===item)||!c.copies[item]) return null;
      m.coreCollection={...c,equipped:item}; break;
    }
    case 'skin': case 'arena': {
      const defs=kind==='skin'?COLORS:THEMES, def=defs.find(d=>d.id===item);
      if (!def || (typeof value!=='boolean' && value!=='equip') || (!def.cost&&!value)) return null;
      const key=kind==='skin'?'unlockedColors':'unlockedThemes', equipped=kind==='skin'?'colorId':'themeId';
      const owned=new Set(m[key]);
      if (value) owned.add(item); else owned.delete(item);
      m[key]=defs.filter(d=>!d.cost||owned.has(d.id)).map(d=>d.id);
      if (!m[key].includes(m[equipped])) m[equipped]=kind==='skin'?'teal':'nebula';
      if(value==='equip') { m[equipped]=item; delete m[kind==='skin'?'winterColorEquipped':'winterArenaEquipped']; if(m.resetEquipped) delete m.resetEquipped[kind]; }
      break;
    }
    case 'prestige': {
      const def=PRESTIGE.find(d=>d.id===item);
      if (!def||!integer(value,0,def.kind==='upgrade'?2:3)) return null;
      const unlocks=new Set(m.resetUnlocks), owned=new Set(m.resetOwned);
      if (value) unlocks.add(item); else unlocks.delete(item);
      if (value>=2) owned.add(item); else owned.delete(item);
      m.resetUnlocks=[...unlocks]; m.resetOwned=[...owned];
      if (value<2 && m.resetEquipped) for (const k of Object.keys(m.resetEquipped)) if(m.resetEquipped[k]===item) delete m.resetEquipped[k];
      if(value===3) {m.resetEquipped={...m.resetEquipped,[def.kind]:item};if(def.kind==='skin')delete m.winterColorEquipped;if(def.kind==='arena')delete m.winterArenaEquipped;if(def.kind==='trail')delete m.winterTrailEquipped;}
      if (!value && m.lastReset?.unlocks) m.lastReset.unlocks=m.lastReset.unlocks.filter(id=>id!==item);
      break;
    }
    case 'resetMedal': {
      if (!RESET_REWARDS.includes(item)||!integer(value,0,1_000_000)) return null;
      const medals={...m.resetRewards};
      if(value) medals[item]=value; else delete medals[item];
      const tiers=RESET_REWARDS.filter(t=>medals[t]);
      if (!tiers.length) {delete m.resetRewards; delete m.lastReset;}
      else {m.resetRewards=medals; if(!m.lastReset||!medals[m.lastReset.reward]) m.lastReset={id:epoch,reward:tiers[0]};}
      break;
    }
    case 'winter': {
      if(!Object.hasOwn(winter,item)||(typeof value!=='boolean'&&value!=='equip')) return null;
      const [right, equipped]=winter[item];
      if(value) m[right]=true; else {delete m[right];delete m[equipped];}
      if(value==='equip') {m[equipped]=true;if(m.resetEquipped)delete m.resetEquipped[item];}
      break;
    }
    case 'records': p.best=0; p.scores=[]; delete m.lastPayout; break;
    case 'quests': case 'bot': case 'beta': case 'betaTitle': case 'ban': case 'unban': case 'delete': break;
    case 'reset': return blankProgress();
    default: return null;
  }
  // Existing save generations and reset receipts remain consistent. A new
  // generation tells every client to adopt the server-authorized change.
  if(m.lastReset) m.lastReset={...m.lastReset,id:epoch};
  return readProgress(p);
}

export function playerManagement(db, clock, { isOwner, enabled, betaFor, bans }) {
  db.exec(`CREATE TABLE IF NOT EXISTS managed_beta (
    player_id TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
    granted INTEGER NOT NULL CHECK(granted IN (0,1))
  ) STRICT;
  CREATE TABLE IF NOT EXISTS managed_bots (
    player_id TEXT PRIMARY KEY NOT NULL REFERENCES players(id) ON DELETE CASCADE
  ) STRICT;
  CREATE TABLE IF NOT EXISTS player_management_audit (
    actor_id TEXT NOT NULL, target_id TEXT NOT NULL, target_login TEXT NOT NULL,
    request_id TEXT NOT NULL, action TEXT NOT NULL, fingerprint TEXT NOT NULL,
    at INTEGER NOT NULL, before_revision INTEGER NOT NULL, after_revision INTEGER NOT NULL,
    before_progress TEXT, removed TEXT NOT NULL, backup BLOB,
    PRIMARY KEY(actor_id,request_id)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS player_mgmt_latest ON player_management_audit(at DESC);`);
  const select=db.prepare('SELECT id,login,revision,updated_at,progress FROM players WHERE id=?');
  const listCondition = `FROM players p LEFT JOIN account_bans b ON b.player_id=p.id
    WHERE instr(p.login_key,?)>0 AND (?='all' OR (?='banned' AND b.player_id IS NOT NULL) OR (?='active' AND b.player_id IS NULL))`;
  const lookup=db.prepare(`SELECT p.id,p.login,p.revision,p.updated_at,b.player_id IS NOT NULL AS banned ${listCondition} ORDER BY p.login_key LIMIT 31 OFFSET ?`);
  const countList=db.prepare(`SELECT count(*) n ${listCondition}`);
  const countAll=db.prepare('SELECT count(*) n FROM players');
  const countBans=db.prepare('SELECT count(*) n FROM account_bans');
  const audit=db.prepare('SELECT target_id,target_login,action,at,before_revision,after_revision,removed FROM player_management_audit WHERE actor_id=? ORDER BY at DESC,rowid DESC LIMIT 20');
  const receipt=db.prepare('SELECT fingerprint,action,target_id,target_login FROM player_management_audit WHERE actor_id=? AND request_id=?');
  const addAudit=db.prepare('INSERT INTO player_management_audit VALUES(?,?,?,?,?,?,?,?,?,?,?,?)');
  const setBeta=db.prepare('INSERT INTO managed_beta VALUES(?,?) ON CONFLICT(player_id) DO UPDATE SET granted=excluded.granted');
  const grant=db.prepare('SELECT granted FROM managed_beta WHERE player_id=?');
  const bot=db.prepare('SELECT 1 FROM managed_bots WHERE player_id=?');
  const setBot=db.prepare('INSERT OR IGNORE INTO managed_bots(player_id) VALUES(?)');
  const unsetBot=db.prepare('DELETE FROM managed_bots WHERE player_id=?');
  const epochWrite=db.prepare('INSERT INTO full_reset_epochs VALUES(?,?) ON CONFLICT(player_id) DO UPDATE SET reset_id=excluded.reset_id');
  const update=db.prepare('UPDATE players SET progress=?,revision=revision+1,updated_at=? WHERE id=? AND revision=?');
  function detail(id) {
    const row=select.get(id);
    if(!row) return null;
    const p=row.progress?readProgress(JSON.parse(row.progress)):blankProgress();
    if(!p) throw Error('Invalid target progress');
    const record=t=>db.prepare('SELECT score FROM '+t+' WHERE player_id=?').get(id)?.score??null;
    const cases=db.prepare('SELECT count(*) - coalesce(sum(consumed),0) AS n FROM core_score_milestones WHERE player_id=?').get(id).n;
    return {id:row.id,login:row.login,revision:row.revision,updatedAt:row.updated_at,progress:p,
      worldScore:record('world_best_build'),archiveScore:record('world_best'),testScore:record('admin_test_best_build'),
      runs:countRows(db,'main_runs',id),winterRuns:countRows(db,'winter_runs',id),freeCases:cases,
      ban:bans.get(id),bot:!!bot.get(id),beta:betaFor(id),owner:isOwner(id),betaTitle:db.prepare('SELECT title FROM cosmetic_titles WHERE player_id=?').get(id)?.title==='beta'};
  }
  function access(actor) {return isOwner(actor)&&enabled(actor);}
  function list(actor,data) {
    if(!access(actor)) return {error:'forbidden'};
    const q=typeof data.query==='string'?data.query.trim().normalize('NFKC').toLowerCase():null;
    const filter=data.filter??'all';
    if(q===null||q.length>40||!integer(data.offset,0,100000)||!['all','active','banned'].includes(filter)) return bad;
    const matches=countList.get(q,filter,filter,filter).n;
    // Ban/unban or concurrent deletion can shrink the visible list between pages.
    const offset=Math.min(data.offset,Math.max(0,Math.floor((matches-1)/30)*30));
    const rows=lookup.all(q,filter,filter,filter,offset);
    return {players:rows.slice(0,30).map(r=>({...r,banned:!!r.banned})),next:rows.length>30,offset,
      matches,total:countAll.get().n,banned:countBans.get().n,
      journal:audit.all(actor).map(r=>({...r,action:JSON.parse(r.action),removed:JSON.parse(r.removed)}))};
  }
  function get(actor,data) {
    if(!access(actor)) return {error:'forbidden'};
    if(typeof data.targetId!=='string'||data.targetId.length>80) return bad;
    const p=detail(data.targetId); return p?{player:p}:missing;
  }
  function wipeBackup(id,tables) {
    // Per-target, private and transactional. No passwords, session tokens or
    // unrelated accounts in these snapshots. Preserve the linked run children.
    const rows={};
    for(const t of tables) rows[t]=db.prepare('SELECT * FROM '+t+' WHERE player_id=?').all(id);
    if(tables.includes('main_runs')) for(const t of ['world_build_loadouts','admin_test_runs']) {
      rows[t]=db.prepare('SELECT * FROM '+t+' WHERE run_id IN (SELECT id FROM main_runs WHERE player_id=?)').all(id);
    }
    const result=gzipSync(JSON.stringify(rows,(_k,v)=>v instanceof Uint8Array?{bytes:Buffer.from(v).toString('base64')}:v),{level:3});
    if(result.length>8*1024*1024) throw Error('Target backup exceeds limit');
    return result;
  }
  function mutate(actor,data) {
    if(!access(actor)) return {error:'forbidden'};
    if(typeof data.targetId!=='string'||data.targetId.length>80||typeof data.login!=='string'||!loginPattern.test(data.login)||
      !integer(data.revision)||typeof data.requestId!=='string'||!requestPattern.test(data.requestId)||
      !data.action||typeof data.action!=='object'||Array.isArray(data.action)) return bad;
    const action=data.action;
    if(Object.keys(action).some(k=>!['kind','item','value','reason'].includes(k)) ||
      typeof action.kind!=='string'||action.kind.length>24||
      (action.item!==undefined&&(typeof action.item!=='string'||action.item.length>40))||
      (action.value!==undefined&&typeof action.value!=='boolean'&&typeof action.value!=='number'&&action.value!=='equip')) return bad;
    if(action.reason!==undefined&&(action.kind!=='ban'||typeof action.reason!=='string'||action.reason.length>160||/[\u0000-\u001f\u007f]/.test(action.reason)))return bad;
    if(['balance','rerolls','beta','betaTitle','bot','records','quests','reset','ban','unban','delete'].includes(action.kind)&&action.item!==undefined) return bad;
    if(['records','quests','reset','equipCore','ban','unban','delete'].includes(action.kind)&&action.value!==undefined) return bad;
    const destructive=['reset','records','quests','ban','unban','delete','bot'].includes(action.kind);
    if(destructive&&data.confirm!==data.login) return {error:'confirmPlayer'};
    if(['ban','unban','delete'].includes(action.kind)&&isOwner(data.targetId))return {error:'ownerProtected'};
    if(['beta','betaTitle','bot'].includes(action.kind)&&(typeof action.value!=='boolean'||isOwner(data.targetId))) return bad;
    if(action.kind==='betaTitle'&&action.value&&!betaFor(data.targetId))return bad;
    const fingerprint=digest([data.targetId,data.login,data.revision,action,data.confirm??null]);
    db.exec('BEGIN IMMEDIATE');
    try {
      if(!access(actor)) {db.exec('ROLLBACK');return {error:'forbidden'};}
      const prior=receipt.get(actor,data.requestId);
      if(prior) {
        db.exec('COMMIT');
        if(prior.fingerprint!==fingerprint)return conflict;
        return JSON.parse(prior.action).kind==='delete'?{deleted:true,targetId:prior.target_id,login:prior.target_login}:get(actor,data);
      }
      const row=select.get(data.targetId);
      if(!row||row.login!==data.login) {db.exec('ROLLBACK');return missing;}
      if(row.revision!==data.revision) {db.exec('ROLLBACK');return conflict;}
      if(['ban','unban','delete'].includes(action.kind)&&isOwner(row.id)){db.exec('ROLLBACK');return {error:'ownerProtected'};}
      if(action.kind==='ban'&&bans.has(row.id)||action.kind==='unban'&&!bans.has(row.id)){db.exec('ROLLBACK');return conflict;}
      const before=row.progress?readProgress(JSON.parse(row.progress)):blankProgress();
      const epoch='admin-'+randomUUID();
      const after=before&&changeProgress(before,action,epoch);
      if(!after) {db.exec('ROLLBACK');return bad;}
      let removed={}, snapshot=null;
      const del=t=>{removed[t]=db.prepare('DELETE FROM '+t+' WHERE player_id=?').run(row.id).changes;};
      if(action.kind==='delete') {
        // Copy only gameplay and moderation state, not salt/hash or session tokens.
        // Delete ranking FK references first, then cascade the account's rows.
        snapshot=wipeBackup(row.id,[...eraseAll,'full_reset_epochs','managed_beta','managed_bots','account_bans',
          'profile_visibility','competitive_intake','competitive_activity','competitive_restrictions']);
        for(const t of ranked) del(t);
        const now=clock();
        if(db.prepare('DELETE FROM players WHERE id=? AND login=? AND revision=?').run(row.id,row.login,row.revision).changes!==1)throw Error('Target changed');
        removed.account=1;
        addAudit.run(actor,row.id,row.login,data.requestId,JSON.stringify(action),fingerprint,now,row.revision,row.revision+1,row.progress,JSON.stringify(removed),snapshot);
        db.exec('COMMIT');
        return {deleted:true,targetId:row.id,login:row.login,removed};
      } else if(action.kind==='ban') {
        bans.ban(row.id,clock(),(action.reason??'').trim());
        del('sessions');
      } else if(action.kind==='unban') {
        removed.ban=bans.unban(row.id).changes;
      } else if(action.kind==='reset') {
        snapshot=wipeBackup(row.id,[...eraseAll,'full_reset_epochs','managed_beta']);
        for(const t of eraseAll) del(t);
        if(!isOwner(row.id)) setBeta.run(row.id,0);
        // No stale sessions or pre-reset tickets can settle afterward.
        // Keep the initiating owner session for a self-reset only.
        if(actor!==row.id) del('sessions');
      } else if(action.kind==='records') {
        snapshot=wipeBackup(row.id,[...ranked,'main_runs']);
        for(const t of [...ranked,'main_runs']) del(t);
      } else if(action.kind==='quests') {
        snapshot=wipeBackup(row.id,['quest_personal']);del('quest_personal');
      } else if(action.kind==='bot') {
        if(action.value) setBot.run(row.id); else unsetBot.run(row.id);
        // Force a new session and ticket with the server-side reward policy.
        del('sessions');
      } else if(action.kind==='beta') {
        setBeta.run(row.id,action.value?1:0);
        if(!action.value) del('cosmetic_titles');
      } else if(action.kind==='betaTitle') {
        if(action.value)db.prepare("INSERT INTO cosmetic_titles VALUES(?, 'beta') ON CONFLICT(player_id) DO UPDATE SET title=excluded.title").run(row.id);
        else del('cosmetic_titles');
      }
      // An in-flight replay cannot restore or award removed inventory.
      // Closed results remain authoritative unless a record reset was requested.
      removed.openRuns=db.prepare("UPDATE main_runs SET status='reset',config=NULL,journal=NULL WHERE player_id=? AND status='open'").run(row.id).changes;
      removed.openWinter=db.prepare("DELETE FROM winter_runs WHERE player_id=? AND status='open'").run(row.id).changes;
      const now=clock();
      if(update.run(JSON.stringify(after),now,row.id,row.revision).changes!==1) throw Error('Target revision changed');
      epochWrite.run(row.id,epoch);
      addAudit.run(actor,row.id,row.login,data.requestId,JSON.stringify(action),fingerprint,now,row.revision,row.revision+1,row.progress,JSON.stringify(removed),snapshot);
      db.exec('COMMIT');
      return {player:detail(row.id),removed};
    } catch(error) {db.exec('ROLLBACK');throw error;}
  }
  return {list,get,mutate, betaOverride:id=>grant.get(id)?.granted, isBot:id=>!!bot.get(id)};
}

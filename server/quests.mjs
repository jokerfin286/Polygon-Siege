import { DAILY_QUESTS, WEEKLY_QUESTS, WORLD_QUESTS } from './questCatalog.mjs';

const hour = 3_600_000;
const day = 24 * hour;
const offset = 3 * hour;
const week = 7 * day;
export const questDayStart = time => Math.floor((time + offset) / day) * day - offset;
// 1970-01-01 was Thursday. The first epoch week starts Monday 1969-12-29.
export const questWeekStart = time => Math.floor((time + offset + 3 * day) / week) * week - 3 * day - offset;
const integer = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;
const wrap = (index, length) => ((index % length) + length) % length;

function contribution(quest, outcome, stats) {
  const { rule } = quest;
  const duration = Math.floor(integer(outcome.ms) / 1000);
  const score = integer(outcome.score), level = integer(outcome.level), kills = integer(outcome.kills);
  const bosses = new Set(Array.isArray(stats?.bosses) ? stats.bosses.filter(id => typeof id === 'string') : []);
  if ((rule?.core && outcome.shape !== rule.core) || (rule?.boss && !bosses.has(rule.boss)) ||
      (rule?.mode === 'endless' && stats?.endless !== true) || score < (rule?.minScore ?? 0) ||
      level < (rule?.minLevel ?? 0) || kills < (rule?.minKills ?? 0) || duration < (rule?.minDuration ?? 0)) return 0;
  const value = ({
    duration, score, level, kills, bosses: rule?.boss ? 1 : bosses.size, runs: 1,
    combo: integer(stats?.combo), beacons: integer(stats?.beacons),
  })[quest.metric] ?? 0;
  return (quest.metric === 'runs' ? duration : value) >= (rule?.minimum ?? 0) ? Math.min(value, quest.target) : 0;
}
const card = (quest, progress = 0) => {
  const { id, title, description, objective, summary, metric, target } = quest;
  return { id, title, description, objective, summary, ...(metric === 'duration' ? { unit: 'seconds' } : {}), target, progress, completed: progress >= target };
};

export function quests(db, clock = Date.now, {
  daily = DAILY_QUESTS, weekly = WEEKLY_QUESTS, world = WORLD_QUESTS,
} = {}) {
  if (!daily.length || !weekly.length || weekly.length % 3 || !world.length) throw Error('Invalid quest catalog sizes');
  db.exec(`
    CREATE TABLE IF NOT EXISTS quest_season (
      only_row INTEGER PRIMARY KEY CHECK(only_row=1),
      launched_at INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS quest_personal (
      player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      slot INTEGER NOT NULL CHECK(slot BETWEEN 0 AND 3),
      period INTEGER NOT NULL,
      quest_id TEXT NOT NULL,
      progress INTEGER NOT NULL,
      PRIMARY KEY(player_id,slot)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS quest_world (
      round INTEGER PRIMARY KEY CHECK(round>=0),
      progress INTEGER NOT NULL,
      started INTEGER NOT NULL,
      next_at INTEGER
    ) STRICT;
  `);
  db.prepare('INSERT OR IGNORE INTO quest_season VALUES (1,?)').run(clock());
  const launchedAt = db.prepare('SELECT launched_at FROM quest_season WHERE only_row=1').get().launched_at;
  const launchDay = questDayStart(launchedAt), launchWeek = questWeekStart(launchedAt);
  const personal = db.prepare('SELECT slot,period,quest_id,progress FROM quest_personal WHERE player_id=?');
  const save = db.prepare(`INSERT INTO quest_personal VALUES (?,?,?,?,?)
    ON CONFLICT(player_id,slot) DO UPDATE SET period=excluded.period,quest_id=excluded.quest_id,progress=excluded.progress`);
  const worldRow = db.prepare('SELECT round,progress,started,next_at FROM quest_world ORDER BY round DESC LIMIT 1');
  const saveWorld = db.prepare(`INSERT INTO quest_world VALUES (?,?,?,?)
    ON CONFLICT(round) DO UPDATE SET progress=excluded.progress,next_at=excluded.next_at`);
  const discardPreviousWorld = db.prepare('DELETE FROM quest_world WHERE round<?');

  function periods(time) {
    const d = questDayStart(time), w = questWeekStart(time);
    const dailyIndex = wrap(Math.floor((d - launchDay) / day), daily.length);
    const group = wrap(Math.floor((w - launchWeek) / week), weekly.length / 3) * 3;
    return [
      { period: d, endsAt: d + day, items: [daily[dailyIndex]], firstSlot: 0 },
      { period: w, endsAt: w + week, items: weekly.slice(group, group + 3), firstSlot: 1 },
    ];
  }
  function activeWorld(time) {
    const row = worldRow.get();
    if (!row) return { round: 0, progress: 0, nextAt: null, start: launchedAt, quest: world[0] };
    if (row.next_at !== null && time >= row.next_at) {
      return { round: row.round + 1, progress: 0, nextAt: null, start: row.next_at, quest: world[(row.round + 1) % world.length] };
    }
    return { round: row.round, progress: row.progress, nextAt: row.next_at, start: row.started, quest: world[row.round % world.length] };
  }
  function status(playerId, now = clock()) {
    const bySlot = new Map((playerId ? personal.all(playerId) : []).map(row => [row.slot, row]));
    const [currentDaily, currentWeekly] = periods(now).map(({ period, firstSlot, endsAt, items }) => ({
      endsAt,
      quests: items.map((quest, index) => {
        const row = bySlot.get(firstSlot + index);
        return card(quest, row?.period === period && row.quest_id === quest.id ? row.progress : 0);
      }),
    }));
    const currentWorld = activeWorld(now);
    return {
      authenticated: !!playerId, daily: currentDaily, weekly: currentWeekly,
      world: { quest: card(currentWorld.quest, currentWorld.progress), nextAt: currentWorld.nextAt },
      serverTime: now,
    };
  }
  // Called only inside the same transaction that changes a verified, open
  // ranked ticket to accepted. Ticket settlement therefore supplies idempotency.
  function accrue(playerId, started, outcome, stats, now = clock()) {
    if (!playerId || !outcome || !Number.isSafeInteger(started) || started < launchedAt || started > now) return;
    const bySlot = new Map(personal.all(playerId).map(row => [row.slot, row]));
    for (const { period, items, firstSlot } of periods(now)) {
      items.forEach((quest, index) => {
        const amount = contribution(quest, outcome, stats);
        if (!amount) return;
        const slot = firstSlot + index, row = bySlot.get(slot);
        const previous = row?.period === period && row.quest_id === quest.id ? row.progress : 0;
        const best = quest.rule?.single || quest.metric === 'level' || quest.metric === 'combo';
        const progress = Math.min(quest.target, best ? Math.max(previous, amount) : previous + amount);
        if (progress !== previous) save.run(playerId, slot, period, quest.id, progress);
      });
    }
    const state = activeWorld(now);
    if (state.nextAt !== null || started < state.start) return;
    const amount = contribution(state.quest, outcome, stats);
    if (!amount) return;
    const progress = Math.min(state.quest.target, state.progress + amount);
    saveWorld.run(state.round, progress, state.start, progress === state.quest.target ? questDayStart(now) + day : null);
    discardPreviousWorld.run(state.round);
  }
  return { status, accrue };
}

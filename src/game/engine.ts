import { hasEvolution, activeEvolutions, COLD_CIRCUIT_MAX_FREEZE, COLD_CIRCUIT_BOSS_FACTOR, RESERVE_CIRCUIT_RECHARGE, BEACON_AURA_RADIUS, GRAVITY_WELL_RADIUS, MEDEVAC_HP_FRACTION, COVER_FIRE_RADIUS, type EvolutionId } from './buildEvolutions.ts';
import { RIFT_H, RIFT_PORTAL_RADIUS, RIFT_PORTAL_SECONDS, RIFT_SECONDS, RIFT_W, riftStage, riftWalls, touchesRiftWall, type RiftField, type RiftHUD, type RiftPortal, type RiftStatus } from './rift.ts';
import { FROZEN_JUMP_MULTIPLIER, MAX_TOXIC_CLOUDS, TOXIC_CLOUD_INTERVAL, TOXIC_CLOUD_RADIUS, TOXIC_CLOUD_SECONDS } from './elementalPairs.ts';
import {
  WINTER_SECONDS, WINTER_CRYSTAL_GOAL, WINTER_BOSS_TIMES, WINTER_BOSS_VALUES,
  WINTER_BOSS_CRYSTALS, WINTER_BOSS_BREAK, WINTER_KILLS_PER_CRYSTAL, WINTER_BOSS, type WinterModifier,
} from './winterEvent.ts';
import { POLAR_FORGER, EVIL_SANTA, WINTER_BOSS_MINIONS, winterBossPattern } from './winterBosses.ts';
import {
  SHAPES, WEAPONS, ENEMIES, BOSS_IDS, CAMPAIGN_BOSS_IDS, DISTORTER_CAMPAIGN_BOSS_IDS, MIMIC_CAMPAIGN_BOSS_IDS, DESTROYER_CAMPAIGN_BOSS_IDS, MIMIC_ID, DESTROYER_ID, FRACTAL_ID, DISTORTER_ID, DISTORTER_NODE, DISTORTER_NODE_ID, CORE_LEVEL_INTERVAL, CROSS_REGEN_PER_SECOND, UPGRADES, buildPool, canKeepCore,
  type EnemyDef, type WeaponId, type UpgDef, type PoolEntry,
} from './defs.ts';
import { CORE_BONUS } from './cores.ts';
import { FX } from './fx.ts';
import { winterMath } from './winterMath.ts';
import { adminTestRules, balancedComboMainRules, beaconMainRules, elementalPairMainRules, distorterMainRules, evolutionMainRules, mimicMainRules, destroyerMainRules, fractalMainRules, selectedMainRules, isRiftMainRules, buildOfferSize, buildSlotLimit, isBuildMainRules, isChoiceSwapRules, isFixedCoreRules, portableMainRules, progressiveComboMainRules, type AdminTestAction, type Ticket } from '../ranking/run.ts';
import { sfx } from './sfx.ts';
import { savePendingResult, settleResult, type RunResult } from './storage.ts';
import { THEMES, type ThemeDef, type StartConfig } from './meta.ts';
import { t as tr, shapeName, enemyName, type Lang } from '../i18n.ts';
import { adjacentMount, adjacentSlot, aimAngle, segmentDistanceSq, type WeaponMount } from './aim.ts';
import { destroyerField, fieldContains, isDisrupted, type DisruptionField } from './disruption.ts';
import { eclipsePattern, webPattern, mimicPattern, fractalPattern, patternHits, type BossPattern } from './bossPatterns.ts';

const WINTER_BOSSES = [WINTER_BOSS, POLAR_FORGER, EVIL_SANTA] as const;
const WINTER_MINION_DEFS: Readonly<Record<string, EnemyDef | undefined>> = WINTER_BOSS_MINIONS;
const WINTER_MINIONS = ['w_cinder_cog', 'w_tinsel_wraith', 'w_coal_knight'] as const;
const WINTER_HP_PHASES = [[.5], [.5], [.68, .34]] as const;

export interface GuideScene {
  core: string;
  cards?: readonly { id: string; rank: number }[];
  enemy?: string;
  phase?: number;
  winter?: boolean;
  weapon?: WeaponId;
  effect?: string;
}

const silentGuideSound = new Proxy(sfx, { get: () => () => {} });

export type Phase = 'menu' | 'playing' | 'paused' | 'levelup' | 'clear' | 'dead';

export interface Choice { key: string; def: UpgDef; level: number }

interface Enemy {
  active: boolean; id: number;
  x: number; y: number; vx: number; vy: number;
  r: number; sides: number; hp: number; maxHp: number;
  dmg: number; speed: number; xp: number; score: number;
  rot: number; spin: number; flash: number;
  atk: EnemyDef['atk']; atkT: number; windup: number; state: number;
  ax: number; ay: number;
  slow: number; frozen: number; cryoFrozen: number; scale: number; def: EnemyDef;
  hitCd: number; age: number;
  // elemental status
  burn: number; burnDps: number;
  poison: number; poisonDps: number;
  marked: number; voided: number;
  enraged: boolean; auxT: number;
  pattern?: BossPattern;
  disruption?: DisruptionField;
}

interface Proj {
  active: boolean;
  x: number; y: number; vx: number; vy: number;
  r: number; dmg: number; pierce: number; life: number;
  kind: WeaponDef_kind; color: string; rot: number; spin: number;
  homing: number; aoe: number; crit: boolean;
  hits: number[]; bounced: number; split: number; trail: number;
}
type WeaponDef_kind = 'disc' | 'bullet' | 'orb' | 'ring' | 'shell' | 'missile';

interface EBullet {
  active: boolean;
  x: number; y: number; vx: number; vy: number;
  r: number; dmg: number; life: number; color: string; kind: number; rot: number;
}

interface Pickup { active: boolean; x: number; y: number; vx: number; vy: number; v: number; life: number; heal: boolean }

interface Orbital { active: boolean; angle: number; dist: number; r: number; dmg: number; color: string; kind: number; spin: number; x: number; y: number }

interface Helper { active: boolean; x: number; y: number; vx: number; vy: number; cd: number; life: number; dmg: number; kind: number; r: number; rot: number; color: string }

interface Mine { active: boolean; x: number; y: number; t: number; r: number; dmg: number; armed: number; source?: 'mine' | 'bombdrop' }

interface Hazard {
  active: boolean; x: number; y: number; r: number;
  delay: number; windup: number; life: number; dmg: number; color: string;
}

export const BOSS_CLEAR_BONUS_SCORE = 5000;
export const BOSS_CLEAR_BONUS_COINS = 100;

const buildDefinitions = new Map(UPGRADES.map(d => [d.id, d]));
export const BUILD_TOKEN_RADIUS = 13;
// Weapon Bay controls access to the separate weapon track, not a build slot.
const isBuildCard = (d: UpgDef) => d.kind !== 'shape' && d.kind !== 'weapon' && d.id !== 'wslot';
const summonedBy: Readonly<Record<string, number | undefined>> = {
  turret: 0, drone: 1, companion: 2, laserDrone: 3, frostDrone: 4, fireDrone: 5, shockDrone: 6,
  healDrone: 7, shieldDrone: 8, sniper: 9, flamethrower: 10, beacon: 11,
  wolf: 12, golem: 13, prism: 14, tractorDrone: 15, mortarDrone: 16,
};

export interface PublicState {
  phase: Phase;
  score: number;
  best: number;
  level: number;
  kills: number;
  time: number;
  hp: number;
  maxHp: number;
  shapeId: string;
  weapons: WeaponId[];
  choices: Choice[];
  rerolls: number;
  wave: number;
  combo: number;
  owned: Record<string, number>;
  build: { limit: number; slots: readonly { id: string; rank: number; max: number }[]; token: boolean; canReplace: boolean; evolutions?: readonly EvolutionId[] } | null;
  elementalPairs?: boolean;
  buildEvolutions?: boolean;
  rift?: RiftHUD | null;
  cursedBeacon: { canActivate: boolean; active: boolean; seconds: number } | null;
  paused: boolean;
  coinsEarned: number;
  bonusScore: number;
  bonusCoins: number;
  victory: boolean;
  endless: boolean;
  winterCrystals: number;
  winterCrystalGoal: number;
  winterBossDefeated: boolean;
  winterBossesDefeated: number;
  winterBossIndex: number;
  winterBossPhase: number;
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

function segDist(px: number, py: number, x1: number, y1: number, x2: number, y2: number) {
  const dx = x2 - x1, dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - x1) * dx + (py - y1) * dy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const cx = x1 + t * dx, cy = y1 + t * dy;
  const ex = px - cx, ey = py - cy;
  return Math.sqrt(ex * ex + ey * ey);
}

export class Game {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  fx = new FX();
  W = 800; H = 600; dpr = 1;
  // world (arena) can be larger than the viewport; a camera follows the player
  worldW = 1200; worldH = 900;
  camX = 0; camY = 0; viewScale = 1;
  private arenaScale = 1;

  // meta-progression config applied at run start
  startMods: Record<string, number> = {};
  rerollTokens = 0;
  coinMul = 1;
  coinsEarned = 0;
  bonusScore = 0;
  bonusCoins = 0;
  victory = false;
  endless = false;
  playerColor: string | null = null;
  cosmeticSkinId?: string;
  cosmeticPrestigeTrailId?: string;
  cosmeticPrestigeTrail?: readonly string[];
  cosmeticWinterTrail = false; // Render-only; not part of gameplay or replay configuration.
  theme: ThemeDef = THEMES[0];
  lang: Lang = 'en';

  phase: Phase = 'menu';
  onState: (s: PublicState) => void;
  onResult: (result: RunResult) => void = result => { if (!this.usedAdminTest) settleResult(result); };
  onCheckpoint: (result: RunResult) => boolean = savePendingResult;
  onSaveStatus?: (saved: boolean) => void;
  private stateT = 0;
  private runId = '';
  private seed: number | null = null;
  rankedMove: [number, number] | null = null;

  // Only gameplay consumes this per-run stream. Sound, stars and particles
  // use their own randomness and are not required to reproduce a result.
  private random() {
    if (this.seed === null) return Math.random();
    let n = this.seed = (this.seed + 0x6d2b79f5) | 0;
    n = Math.imul(n ^ n >>> 15, n | 1);
    n ^= n + Math.imul(n ^ n >>> 7, n | 61);
    return ((n ^ n >>> 14) >>> 0) / 4294967296;
  }
  private range(a: number, b: number) { return a + this.random() * (b - a); }
  private checkpointTimer = 0;
  private checkpointScore = 0;

  // player
  px = 0; py = 0; pvx = 0; pvy = 0;
  pr = 15; hp = 100; maxHp = 100;
  invuln = 0; shield = 0; shieldMax = 0; shieldT = 0;
  shapeId = 'circle';
  weapons: WeaponId[] = [];
  wcd: number[] = [];
  dashCd = 0; dashT = 0; dashDx = 0; dashDy = 0; hasDash = false;
  aimA = 0;
  private aimTarget: Enemy | null = null;
  private firingTime = 0;
  private panicCd = 0;
  private prestigeShellReadyAt = 0;
  private prestigeVolleyCounts: Partial<Record<WeaponId, number>> = {};
  private interceptCd = 0;

  // progression
  score = 0; level = 1; xp = 0; xpNeed = 8; kills = 0; elapsed = 0;
  combo = 0; comboT = 0; bestCombo = 0;
  mods: Record<string, number> = {};
  owned: Record<string, number> = {};
  private buildMode = false;
  private fixedCore = false;
  private startBotRewardLimit = false;
  private botRewardLimited = false;
  private startCore?: StartConfig['startCore'];
  private choiceReplacement = false;
  private buildOfferSeed = 0;
  private buildTokenSerial = 0;
  private buildSlots: string[] = [];
  private buildStartMods: Record<string, number> = {};
  private buildTokenHeld = false;
  buildTokenDrop: { x: number; y: number } | null = null;
  private beaconRules = false;
  private elementalPairRules = false;
  private distorterRules = false;
  private riftRules = false;
  private evolutionRules = false;
  private mimicRules = false;
  private destroyerRules = false;
  private fractalRules = false;
  private riftStatus: RiftStatus | null = null;
  private portal: RiftPortal | null = null;
  private portalAge = 0;
  private riftAge = 0;
  private riftStartScore = 0;
  private riftStartKills = 0;
  private riftExtraScore = 0;
  private riftExtraCoins = 0;
  private suspendedArena: ReturnType<Game['snapshotArena']> | null = null;
  private get campaignTime() { return this.elapsed - this.riftAge; }
  // Keep the simulation and raw score/coin formulas unchanged. The immutable
  // account ticket determines the earned/visible rewards, including bonuses.
  private rewardAmount(value: number) { return this.botRewardLimited ? Math.floor(value / 10) : value; }
  get displayScore() { return this.rewardAmount(this.score); }
  get riftBonusCoins() { return this.usedAdminTest ? 0 : this.rewardAmount(this.riftExtraCoins); }
  get serverPaysFullRun() { return this.botRewardLimited; }
  get riftField(): RiftField | null {
    if (!this.riftStatus) return null;
    return {
      status: this.riftStatus, stage: riftStage(this.riftAge),
      age: this.riftStatus === 'portal' ? this.portalAge : this.riftAge,
      seconds: this.riftStatus === 'portal' ? Math.ceil(Math.max(0, RIFT_PORTAL_SECONDS - this.portalAge))
        : this.riftStatus === 'active' ? Math.ceil(Math.max(0, RIFT_SECONDS - this.riftAge)) : 0,
      portal: this.portal, walls: this.riftStatus === 'active' || this.riftStatus === 'failed' ? riftWalls(this.riftAge) : [],
      bonusScore: this.rewardAmount(this.riftExtraScore), bonusCoins: this.riftBonusCoins,
    };
  }

  private distorter: { boss: Enemy; id: number; nodes: { enemy: Enemy; id: number }[]; cx: number; cy: number;
    phase: 1 | 2; angle: number; clock: number; contact: number } | null = null;
  private static readonly DISTORTER_WARNING = 1.15;
  private static readonly DISTORTER_LIVE = 2.5;
  private static readonly DISTORTER_CYCLE = 3.5;
  private static readonly DISTORTER_LINK_WIDTH = 8;

  get campaignBossIds(): readonly string[] { return this.fractalRules ? CAMPAIGN_BOSS_IDS : this.destroyerRules ? DESTROYER_CAMPAIGN_BOSS_IDS : this.mimicRules ? MIMIC_CAMPAIGN_BOSS_IDS : this.distorterRules ? DISTORTER_CAMPAIGN_BOSS_IDS : BOSS_IDS; }

  get disruptionField(): DisruptionField | undefined {
    return this.destroyerRules ? this.enemies.find(e => e.active && e.def.id === DESTROYER_ID)?.disruption : undefined;
  }
  isHelperDisrupted(h: {x: number; y: number}) {
    return isDisrupted(this.disruptionField, h.x, h.y);
  }

  get distorterField() {
    const field = this.distorter;
    if (!field || !field.boss.active || field.boss.id !== field.id) return null;
    const nodes = field.nodes.filter(({ enemy, id }) => enemy.active && enemy.id === id)
      .map(({ enemy: { id, x, y, r, hp, maxHp } }) => ({ id, x, y, r, hp, maxHp }));
    const active = field.clock >= Game.DISTORTER_WARNING;
    const links: { a: number; b: number; x: number; y: number; toX: number; toY: number; width: number; active: boolean }[] = [];
    if (field.clock < Game.DISTORTER_LIVE) for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i], b = nodes[j];
        links.push({ a: a.id, b: b.id, x: a.x, y: a.y, toX: b.x, toY: b.y, width: Game.DISTORTER_LINK_WIDTH, active });
      }
    }
    return { phase: field.phase, nodes, links };
  }
  toxicClouds: { x: number; y: number; power: number; expires: number; nextTick: number }[] = [];
  private nextCurseAt = 50;
  cursedBeacon: { x: number; y: number; expires: number; started: number | null; pulses: number } | null = null;
  pool: PoolEntry[] = buildPool();
  choices: Choice[] = []; rerolls = 0; pendingLevels = 0;
  stats: ReturnType<Game['computeStats']> | null = null;

  // entities
  enemies: Enemy[] = [];
  projs: Proj[] = [];
  ebullets: EBullet[] = [];
  pickups: Pickup[] = [];
  orbitals: Orbital[] = [];
  helpers: Helper[] = [];
  mines: Mine[] = [];
  hazards: Hazard[] = [];
  private eid = 1;
  private spawnT = 0; private bossT = 150; private bossCount = 0;
  private turretT = 0; private mineT = 0; private bombT = 0;
  private sniperT = 0; private flameT = 0; private beaconT = 0;
  private bossRotation = 0;
  private defeatedBosses = new Set<string>();
  private completedCursedBeacons = 0;
  /** Read-only snapshot for the authoritative ordinary-run replay. */
  get questStatistics() {
    return {
      bosses: [...this.defeatedBosses],
      combo: this.bestCombo,
      beacons: this.completedCursedBeacons,
      endless: this.endless,
    };
  }
  get bossesCleared() { return this.defeatedBosses.size; }
  private effectBudget = 192;
  wave = 1;

  // input
  keys = new Set<string>();
  touchActive = false; tOx = 0; tOy = 0; tX = 0; tY = 0;
  moveX = 0; moveY = 0;
  wantDash = false;
  timeScale = 1; slowT = 0;
  bannerText = ''; bannerT = 0;

  // background
  stars: { x: number; y: number; z: number }[] = [];

  private readonly guideOnly: boolean;
  constructor(canvas: HTMLCanvasElement, onState: (s: PublicState) => void, guideOnly = false) {
    this.guideOnly = guideOnly;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.onState = onState;
    for (let i = 0; i < 500; i++) this.projs.push({
      active: false, x: 0, y: 0, vx: 0, vy: 0, r: 4, dmg: 1, pierce: 0, life: 0,
      kind: 'bullet', color: '#fff', rot: 0, spin: 0, homing: 0, aoe: 0, crit: false, hits: [], bounced: 0, split: 0, trail: 0,
    });
    for (let i = 0; i < 320; i++) this.ebullets.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, r: 5, dmg: 1, life: 0, color: '#f87171', kind: 0, rot: 0 });
    for (let i = 0; i < 130; i++) this.enemies.push(this.blankEnemy());
    for (let i = 0; i < 260; i++) this.pickups.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, v: 1, life: 0, heal: false });
    for (let i = 0; i < 26; i++) this.orbitals.push({ active: false, angle: 0, dist: 0, r: 10, dmg: 1, color: '#fff', kind: 0, spin: 0, x: 0, y: 0 });
    for (let i = 0; i < 60; i++) this.helpers.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, cd: 0, life: 0, dmg: 1, kind: 0, r: 8, rot: 0, color: '#fff' });
    for (let i = 0; i < 30; i++) this.mines.push({ active: false, x: 0, y: 0, t: 0, r: 0, dmg: 0, armed: 0 });
    for (let i = 0; i < 36; i++) this.hazards.push({ active: false, x: 0, y: 0, r: 0, delay: 0, windup: 1, life: 0, dmg: 0, color: '#ff6b6b' });
    this.resize();
  }

  private get audio() { return this.guideOnly ? silentGuideSound : sfx; }

  /** Isolated, local-only demonstration. The combat code and FX are the
   * same as a normal run; scripted setup only supplies targets and actions. */
  private guideTriggered = false;
  prepareGuide(scene: GuideScene) {
    if (!this.guideOnly) throw new Error('Guide scene requires an isolated game');
    this.guideTriggered = false;
    this.onResult = () => {};
    this.onCheckpoint = () => false;
    this.applyMeta({ mods: {}, startCore: { id: scene.core, rank: 1 }, rerollTokens: 0,
      coinMul: 1, color: SHAPES[scene.core].color, theme: THEMES[0] });
    this.reset(undefined, !!scene.winter, undefined, true);
    // Winter normally starts as Circle; its boss previews use the same core.
    this.seed = 71123;
    this.portableMain = !scene.winter;
    this.worldW = 1600; this.worldH = 1200;
    this.W = 640; this.H = 400; this.dpr = 1;
    this.canvas.width = this.W; this.canvas.height = this.H;
    this.viewScale = .83;
    this.px = 800; this.py = 600;
    this.camX = this.px - this.W / (2 * this.viewScale);
    this.camY = this.py - this.H / (2 * this.viewScale);
    this.bannerT = 0;
    this.invuln = 0;
    this.spawnT = this.bossT = Infinity;
    this.nextCurseAt = Infinity;
    this.nextWinterBoss = Infinity;
    for (const card of scene.cards ?? []) {
      const def = buildDefinitions.get(card.id);
      if (def) for (let rank = 0; rank < card.rank; rank++) this.applyUpgrade(def);
    }
    if (scene.weapon) { this.weapons = [scene.weapon]; this.wcd = [0]; this.recompute(); }
    const effect = scene.effect ?? '';
    if (scene.enemy) {
      this.weapons = []; this.wcd = []; this.recompute();
      const close = ENEMIES[scene.enemy]?.atk === 'slam' || ENEMIES[scene.enemy]?.atk === 'melee';
      const idx = WINTER_BOSSES.findIndex(b => b.id === scene.enemy);
      if (idx >= 0) { this.winterBossIndex = idx; this.winterBossPhase = scene.phase ?? 1; }
      const enemy = this.spawnEnemy(scene.enemy, this.px + (close ? 132 : 220), this.py - 38, 1);
      if (enemy) {
        enemy.atkT = .35;
        if (idx >= 0) {
          const thresholds = WINTER_HP_PHASES[idx];
          if (this.winterBossPhase > 1) enemy.hp = enemy.maxHp * (thresholds[this.winterBossPhase - 2] - .01);
          this.startWinterPhase(enemy, true);
        } else if (enemy.def.boss && scene.phase === 2) enemy.hp = enemy.maxHp * .49;
      }
      if (scene.enemy === 'emender') {
        const wounded = this.spawnEnemy('esquare', this.px + 165, this.py + 80, 2);
        if (wounded) wounded.hp *= .25;
      }
      if (scene.enemy === DESTROYER_ID) this.applyUpgrade(buildDefinitions.get('drone')!);
    } else {
      const near = scene.core === 'cross' || scene.weapon === 'nova' || scene.weapon === 'blades' ||
        ['orbit','shieldorbs','mine','bombdrop','thorns','slowfield','flamethrower','dashNova','panicPulse','shieldPulse','emergency-barrier','crossResonance','hexagonGuard'].includes(effect);
      // Show the actual pair's triggering condition rather than hoping it
      // happens in a random crowd. Only the initial training layout changes.
      const stagedTargets: Record<string, number[][]> = {
        'cold-circuit': [[70,0],[230,0]],
        'defense-perimeter': [[-48,0],[105,0]],
        'cover-fire': [[-48,0],[200,0]],
        'seeking-path': [[75,0],[150,105]],
      };
      if (stagedTargets[effect] || effect === 'reserve-circuit') {
        this.updatePlayer(0); this.updateHelpers(0);
        for (const helper of this.helpers) {
          if (!helper.active) continue;
          helper.x = this.px; helper.y = this.py;
          if (effect === 'cold-circuit') helper.cd = helper.kind === 4 ? .12 : .23;
          else if (effect === 'defense-perimeter') { if (helper.kind === 0) helper.x += 100; helper.cd = .15; }
          else if (effect === 'cover-fire') { if (helper.kind === 13) helper.x += 190; helper.cd = .15; }
          else helper.cd = helper.kind === 7 ? .2 : 5.5;
        }
      }
      const offsets = stagedTargets[effect] ?? (near ? [[effect === 'thorns' ? 28 : 105,0],[0,-135],[-140,42],[100,130],[-30,175],[185,-30]]
        : [[145,0],[245,12],[315,-28],[220,130],[-155,-90],[-255,105]]);
      for (const [i,[x,y]] of offsets.entries()) {
        const enemy = this.spawnEnemy(i % 2 ? 'esquare' : 'ecircle', this.px + x, this.py + y, ['deathbomb','regenkill','leech'].includes(effect) ? 1 : 16);
        if (enemy) { enemy.speed *= effect === 'thorns' || effect === 'slowfield' ? 1 : .12; enemy.atkT = 999; }
      }
      if (['healDrone','regen','circleFlow','crossSanctuary','leech','regenkill','fieldMedicine','waveRepair','levelRepair','medevac','timewarp'].includes(effect)) this.hp = this.maxHp * (effect === 'timewarp' ? .25 : .45);
      if (['shieldDrone','shieldreg','reserve-circuit'].includes(effect)) { this.shield = 0; this.shieldT = 5; }
      else this.shield = this.shieldMax;
      if (['tractorDrone','pickup','fieldMedicine','medevac','xpm'].includes(effect)) {
        for (let i = 0; i < 7; i++) this.dropPickup(this.px + 215 + (i % 3) * 44, this.py - 100 + i * 27, 1, false);
        if (effect === 'fieldMedicine' || effect === 'medevac') this.dropPickup(this.px + (effect === 'fieldMedicine' ? 45 : 285), this.py + 30, 0, true);
      }
      if (effect === 'battleRhythm') { this.combo = 10; this.comboT = 10; }
      if (effect === 'exec') for (const e of this.enemies) if (e.active) e.hp *= .3;
      if (effect === 'bossHunter') this.spawnEnemy('edecagon', this.px + 245, this.py, 10);
      if (effect === 'secondwind') this.hp = 1;
      if (['golem','orbit','shieldorbs','interceptor','dashWake','panicPulse','emergency-barrier'].includes(effect)) {
        for (const e of this.enemies) if (e.active && e.def.atk === 'bullets') e.atkT = .3;
      }
      if (['reserve-circuit','shieldreg'].includes(effect)) this.shieldT = 7;
      if ((stagedTargets[effect] && effect !== 'seeking-path') || effect === 'reserve-circuit') this.wcd = this.weapons.map(() => 1.8);
      if (effect === 'medevac' || effect === 'tractorDrone') this.xpNeed = 1e9;
    }
    this.xpNeed = 1e9;
    this.fx.reset();
    this.fx.setShakeEnabled(false);
  }

  advanceGuide(dt: number, scene: GuideScene) {
    if (!this.guideOnly) throw new Error('Guide scene requires an isolated game');
    const effect = scene.effect ?? '';
    // Movement / damage are initiated only to illustrate the native action.
    const age = this.elapsed;
    if (['mine','dash','dashcd','dashWake','dashNova','spd','haste','circleFlow','triangleSlip','octagonTreads','diamondDrift'].includes(effect)) {
      this.rankedMove = [Math.cos(age * 1.3) * .75, Math.sin(age * 1.3) * .75];
      if (this.hasDash && this.dashCd <= 0 && age > .5) this.tryDash();
    } else if (scene.enemy) {
      this.rankedMove = [Math.cos(age * 1.2) * .22, Math.sin(age * 1.2) * .22];
    }
    if (!this.guideTriggered && age >= .9) {
      this.guideTriggered = true;
      if (['shieldPulse','panicPulse','emergency-barrier','shieldmax','secondwind','thorns','armor','bastion','secondSkin'].includes(effect)) {
        this.invuln = 0; this.hurtPlayer(18, this.px + 110, this.py);
      }
      if (['interceptor','dashWake'].includes(effect)) this.eShoot(this.px + 120,this.py,Math.PI,150,10,5,'#ff6b6b');
      if (['waveRepair'].includes(effect)) this.wave = 0;
      if (['levelRepair','xpwave'].includes(effect)) this.levelUp();
    }
    // Preserve target motion, telegraphs and projectiles; never write a run.
    this.frame(dt);
    this.fx.shakeX = this.fx.shakeY = 0;
    if (this.phase === 'levelup') { this.phase = 'playing'; this.pendingLevels = 0; this.choices = []; }
    if (this.phase === 'dead' || this.elapsed >= (scene.enemy ? 11 : 7)) this.prepareGuide(scene);
  }

  /** Exact base values, using the same stat and weapon calculations as combat. */
  guideMasteryStats() {
    if (!this.guideOnly) throw new Error('Guide stats require an isolated game');
    const st = this.stats!, w = WEAPONS[SHAPES[this.shapeId].weapon];
    return {
      hp: st.maxHp, armor: st.armor, speed: st.speed, regen: st.regen, crit: st.crit * 100,
      shield: this.shieldMax, guards: st.orbit,
      rate: 1 / this.cooldownFor(w, 0),
      damage: w.dmg * st.dmg * this.weaponDamageMultiplier(w),
      width: this.weaponBeamWidth(w) * 2,
      count: this.weaponShotCount(w),
      projectileSpeed: this.weaponSpeed(w), ricochet: st.ricochet + st.circleGyro,
      pierce: w.pierce + st.pierce + st.squareBelt,
      jumps: Math.min(9, w.count + Math.floor(st.multi * .5) + st.heptagonRelay),
      jumpRange: 260 * st.chainRange, radius: w.kind === 'nova' ? this.novaRadius() : this.weaponBlastRadius(w),
      poison: .12 * st.poison * st.poisonMul * 100,
    };
  }

  private blankEnemy(): Enemy {
    return {
      active: false, id: 0, x: 0, y: 0, vx: 0, vy: 0, r: 12, sides: 0, hp: 1, maxHp: 1,
      dmg: 1, speed: 50, xp: 1, score: 1, rot: 0, spin: 0, flash: 0,
      atk: 'melee', atkT: 1, windup: 0, state: 0, ax: 0, ay: 0, slow: 0, frozen: 0, cryoFrozen: 0, scale: 1, hitCd: 0, age: 0,
      burn: 0, burnDps: 0, poison: 0, poisonDps: 0, marked: 0, voided: 0,
      enraged: false, auxT: 1,
      def: ENEMIES.ecircle,
    };
  }

  applyMeta(cfg: StartConfig) {
    this.startMods = { ...cfg.mods };
    this.startCore = cfg.startCore;
    this.startBotRewardLimit = cfg.botRewardLimit === true;
    this.rerollTokens = cfg.rerollTokens;
    this.coinMul = cfg.coinMul;
    this.playerColor = cfg.color;
    this.theme = cfg.theme;
  }

  resize() {
    const c = this.canvas;
    const rect = c.getBoundingClientRect();
    const w = Math.max(320, Math.round(rect.width || globalThis.innerWidth));
    const h = Math.max(320, Math.round(rect.height || globalThis.innerHeight));
    this.dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    if (this.W === w && this.H === h && this.canvas.width === Math.floor(w * this.dpr)) return;
    c.width = Math.floor(w * this.dpr);
    c.height = Math.floor(h * this.dpr);
    this.W = w; this.H = h;

    // Zoom out on small screens so there is room to manoeuvre; the world is
    // always noticeably larger than the visible slice and a camera follows you.
    this.sizeArena();

    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.stars = [];
    const n = Math.floor((w * h) / 8500);
    for (let i = 0; i < n; i++) this.stars.push({ x: Math.random() * w, y: Math.random() * h, z: rnd(0.3, 1) });
    if (this.seed === null) {
      if (this.portal) {
        this.portal.x = clamp(this.portal.x, 40, this.worldW - 40);
        this.portal.y = clamp(this.portal.y, 40, this.worldH - 40);
      }
      this.px = clamp(this.px, 30, this.worldW - 30); this.py = clamp(this.py, 30, this.worldH - 30);
      for (const drop of this.winterDrops) {
        drop.x = clamp(drop.x, 22, this.worldW - 22);
        drop.y = clamp(drop.y, 22, this.worldH - 22);
      }
      if (this.buildTokenDrop) {
        this.buildTokenDrop.x = clamp(this.buildTokenDrop.x, 22, this.worldW - 22);
        this.buildTokenDrop.y = clamp(this.buildTokenDrop.y, 22, this.worldH - 22);
      }
    }
    this.centerCamera();
  }

  private sizeArena() {
    // Keep arena dimensions and spawn distances independent of the camera zoom.
    const zoom = clamp(Math.min(this.W, this.H) / 900, 0.6, 1);
    this.arenaScale = zoom;
    // Resizing the window must not move entities or change ranked spawn points.
    if (this.seed !== null) {
      this.worldW = 2220; this.worldH = 1665;
      this.viewScale = Math.max(zoom, this.W / 1600, this.H / 1200);
    } else {
      this.viewScale = zoom;
      this.worldW = Math.round(Math.max(1200, this.W / zoom * 1.85));
      this.worldH = Math.round(Math.max(900, this.H / zoom * 1.85));
    }
    if (this.riftStatus === 'active' || (this.riftStatus === 'failed' && this.suspendedArena)) {
      this.worldW = RIFT_W; this.worldH = RIFT_H;
      // Preserve the usual view on phones; never show empty space beyond the vault on desktop.
      this.viewScale = Math.max(this.viewScale, 1.08 * this.W / RIFT_W, 1.08 * this.H / RIFT_H);
    }
    this.viewScale /= 1.08; // Show 8% more in each direction without scaling the HUD.
  }

  private centerCamera() {
    const viewW = this.W / this.viewScale, viewH = this.H / this.viewScale;
    this.camX = clamp(this.px - viewW / 2, 0, Math.max(0, this.worldW - viewW));
    this.camY = clamp(this.py - viewH / 2, 0, Math.max(0, this.worldH - viewH));
  }

  private updateCamera(dt: number) {
    const viewW = this.W / this.viewScale, viewH = this.H / this.viewScale;
    const tx = clamp(this.px - viewW / 2, 0, Math.max(0, this.worldW - viewW));
    const ty = clamp(this.py - viewH / 2, 0, Math.max(0, this.worldH - viewH));
    const k = Math.min(1, dt * 9);
    this.camX += (tx - this.camX) * k;
    this.camY += (ty - this.camY) * k;
  }

  /* ------------------------------------------------ setup */

  winterMode = false;
  private canUseAdminTest = false;
  private adminTouched = false;
  private adminPublish = false;
  private adminImmortal = false;
  private adminHit = false;
  private adminMultiplier = 1;

  get adminAllowed() { return this.canUseAdminTest; }
  get usedAdminTest() { return this.adminTouched; }
  get publicAdminTest() { return this.adminPublish; }
  get adminImmortality() { return this.adminImmortal; }
  get adminOneHit() { return this.adminHit; }
  get adminScoreMultiplier() { return this.adminMultiplier; }
  get adminBossAvailable() {
    return this.canUseAdminTest && !this.winterMode && this.riftStatus !== 'active' && (this.phase === 'playing' || this.phase === 'paused') &&
      (this.endless || this.defeatedBosses.size < this.campaignBossIds.length) &&
      !this.enemies.some(e => e.active && e.def.boss) && !!this.freeEnemy();
  }

  private markAdminTest() {
    this.adminTouched = true;
    this.bonusCoins = 0;
  }

  /** Shared command entry for the authorized UI and deterministic server replay. */
  applyAdminTestAction(action: AdminTestAction): boolean {
    if (!this.canUseAdminTest || this.winterMode) return false;
    const round = this.phase === 'playing' || this.phase === 'paused';
    const live = round || this.phase === 'levelup' || this.phase === 'clear';
    if (!live) return false;

    switch (action.kind) {
      case 'immortality':
        if (typeof action.enabled !== 'boolean' || this.adminImmortal === action.enabled) return false;
        this.adminImmortal = action.enabled;
        break;
      case 'oneHit':
        if (typeof action.enabled !== 'boolean' || this.adminHit === action.enabled) return false;
        this.adminHit = action.enabled;
        break;
      case 'publish':
        if (typeof action.enabled !== 'boolean' || this.adminPublish === action.enabled) return false;
        this.adminPublish = action.enabled;
        break;
      case 'multiplier':
        if (!Number.isInteger(action.value) || action.value < 1 || action.value > 10 || this.adminMultiplier === action.value) return false;
        this.adminMultiplier = action.value;
        break;
      case 'boss': {
        if (!this.adminBossAvailable) return false;
        const roster = this.campaignBossIds;
        const eligible = this.endless ? roster : roster.filter(id => !this.defeatedBosses.has(id));
        if (!eligible.length) return false;
        let id: string;
        if (action.index === 'random') id = eligible[Math.floor(this.random() * eligible.length)];
        else {
          if (!Number.isInteger(action.index) || action.index < 0 || action.index >= roster.length) return false;
          id = roster[action.index];
          if (!eligible.includes(id)) return false;
        }
        if (!this.spawnBoss(id)) return false;
        this.bossCount++;
        this.bossT = this.elapsed + (this.endless ? 60 : 90);
        break;
      }
      case 'upgrade':
        if ((!round && this.phase !== 'levelup') || !this.availableChoices().length) return false;
        this.rollChoices();
        this.phase = 'levelup';
        break;
      case 'finish':
        if (!this.usedAdminTest || this.elapsed <= 0) return false;
        this.markAdminTest();
        this.finishRun(false);
        return true;
      default:
        return false;
    }

    this.markAdminTest();
    this.push();
    return true;
  }

  private portableMain = false;
  private smoothCombo = false;
  private comboBonusScale = 1;
  /** Bonus for the next kill in the current chain. */
  get comboScoreBonus() {
    const chain = this.combo * (1 + (this.stats?.comboPow || 0) * 0.5);
    if (!this.smoothCombo) return Math.min(5, this.combo * 0.06 * (1 + (this.stats?.comboPow || 0) * 0.5));
    // Keep +6% per previous kill at first. Beyond the knee, keep growing
    // with diminishing returns, instead of a hard plateau.
    const tail = chain - 80;
    const bonus = tail <= 0 ? chain * 0.06 : 4.8 + (2.4 * tail) / (40 + tail);
    return bonus * this.comboBonusScale;
  }

  get showsFirstComboKill() { return this.smoothCombo; }
  get usesPortableMath() { return this.winterMode || this.portableMain; }
  private get math() { return this.usesPortableMath ? winterMath : Math; }
  winterWon = false;
  winterCrystals = 0;
  winterBossDefeated = false;
  winterBossesDefeated = 0;
  winterBossIndex = 0;
  winterBossPhase = 0;
  winterModifier?: WinterModifier;
  winterDrops: { x: number; y: number; value: number }[] = [];
  private winterMobKills = 0;
  private nextWinterBoss = WINTER_BOSS_TIMES[0] as number;
  private winterCasts = 0;

  reset(ticket?: Ticket, winter = false, modifier?: WinterModifier, enableGuestBuild = false) {
    this.botRewardLimited = !winter && !!ticket && this.startBotRewardLimit;
    this.riftRules = !winter && (ticket ? isRiftMainRules(ticket.rules) : enableGuestBuild);
    this.fractalRules = !winter && (ticket ? ticket.rules === fractalMainRules || ticket.rules === selectedMainRules : enableGuestBuild);
    this.destroyerRules = !winter && (ticket ? ticket.rules === destroyerMainRules || this.fractalRules : enableGuestBuild);
    this.mimicRules = !winter && (ticket ? ticket.rules === mimicMainRules || this.destroyerRules : enableGuestBuild);
    this.evolutionRules = !winter && (ticket ? ticket.rules === evolutionMainRules || this.mimicRules : enableGuestBuild);
    this.riftStatus = null; this.portal = null; this.suspendedArena = null;
    this.portalAge = this.riftAge = this.riftStartScore = this.riftStartKills = 0;
    this.riftExtraScore = this.riftExtraCoins = 0;
    this.distorterRules = !winter && (ticket ? (ticket.rules === distorterMainRules || this.riftRules) : enableGuestBuild);
    this.distorter = null;
    this.portableMain = !winter && (ticket?.rules === portableMainRules || isBuildMainRules(ticket?.rules));
    this.buildMode = !winter && (ticket ? isBuildMainRules(ticket.rules) : enableGuestBuild);
    this.choiceReplacement = this.buildMode && (!ticket || isChoiceSwapRules(ticket.rules));
    this.fixedCore = this.buildMode && (!ticket || isFixedCoreRules(ticket.rules));
    this.smoothCombo = this.buildMode && (!ticket || ticket.rules === progressiveComboMainRules || ticket.rules === balancedComboMainRules || ticket.rules === beaconMainRules || (ticket.rules === elementalPairMainRules || this.distorterRules));
    this.comboBonusScale = this.buildMode && (!ticket || ticket.rules === balancedComboMainRules || ticket.rules === beaconMainRules || (ticket.rules === elementalPairMainRules || this.distorterRules)) ? 5 / 6 : 1;
    this.beaconRules = this.buildMode && (!ticket || ticket.rules === beaconMainRules || (ticket.rules === elementalPairMainRules || this.distorterRules));
    this.elementalPairRules = this.buildMode && (!ticket || (ticket.rules === elementalPairMainRules || this.distorterRules));
    this.toxicClouds.length = 0;
    this.nextCurseAt = 50;
    this.cursedBeacon = null;
    this.buildOfferSeed = ticket?.seed ?? (this.choiceReplacement ? Math.floor(Math.random() * 0x100000000) : 0);
    this.buildTokenSerial = 0;
    this.buildSlots = [];
    this.buildTokenHeld = false;
    this.buildTokenDrop = null;
    this.winterMode = winter;
    this.canUseAdminTest = this.portableMain && ticket?.adminAllowed === true && ticket.adminRules === adminTestRules;
    this.adminTouched = this.adminPublish = this.adminImmortal = this.adminHit = false;
    this.adminMultiplier = 1;
    this.winterModifier = winter ? modifier : undefined;
    this.winterWon = false;
    this.winterCrystals = 0;
    this.winterBossDefeated = false;
    this.winterBossesDefeated = 0;
    this.winterBossIndex = 0;
    this.winterBossPhase = 0;
    this.winterDrops.length = 0;
    this.winterMobKills = 0;
    this.nextWinterBoss = WINTER_BOSS_TIMES[0];
    this.winterCasts = 0;
    this.seed = ticket?.seed ?? null;
    this.rankedMove = null;
    this.eid = 1; this.aimA = this.moveX = this.moveY = this.stateT = 0;
    this.sizeArena();
    this.runId = ticket?.runId ?? globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
    this.checkpointTimer = this.checkpointScore = 0;
    this.fx.reset();
    for (const e of this.enemies) e.active = false;
    for (const p of this.projs) p.active = false;
    for (const b of this.ebullets) b.active = false;
    for (const p of this.pickups) p.active = false;
    for (const o of this.orbitals) o.active = false;
    for (const h of this.helpers) h.active = false;
    for (const m of this.mines) m.active = false;
    for (const h of this.hazards) h.active = false;
    const core = this.fixedCore ? this.startCore : undefined;
    this.shapeId = core && Object.prototype.hasOwnProperty.call(SHAPES, core.id) ? core.id : 'circle';
    this.weapons = [SHAPES[this.shapeId].weapon];
    this.wcd = [0];
    this.mods = { ...this.startMods };
    const bonus = CORE_BONUS[this.shapeId];
    if (core && bonus && core.id === this.shapeId && (core.rank === 2 || core.rank === 3)) {
      this.mods[bonus.stat] = (this.mods[bonus.stat] ?? 0) + bonus.step * (core.rank - 1);
    }
    if (this.buildMode) this.buildStartMods = { ...this.mods };
    this.owned = {};
    this.coinsEarned = 0;
    this.bonusScore = 0;
    this.bonusCoins = 0;
    this.victory = false;
    this.endless = false;
    this.defeatedBosses.clear();
    this.completedCursedBeacons = 0;
    this.px = this.worldW / 2; this.py = this.worldH / 2;
    this.pvx = this.pvy = 0;
    this.keys.clear(); this.touchActive = false; this.wantDash = false;
    this.aimTarget = null; this.firingTime = 0; this.panicCd = 0; this.interceptCd = 0;
    this.prestigeShellReadyAt = 0; this.prestigeVolleyCounts = {};
    this._dmgDepth = 0; this.effectBudget = 192;
    this.score = 0; this.level = 1; this.xp = 0; this.xpNeed = 8;
    this.kills = 0; this.elapsed = 0; this.combo = 0; this.comboT = 0; this.bestCombo = 0;
    this.spawnT = 0.5; this.bossT = 150; this.bossCount = 0; this.wave = 1;
    this.bossRotation = Math.floor(this.random() * BOSS_IDS.length);
    this.invuln = 1; this.dashCd = 0; this.dashT = 0; this.hasDash = false;
    this.pendingLevels = 0; this.choices = []; this.rerolls = this.rerollTokens;
    this.timeScale = 1; this.slowT = 0;
    this.turretT = 0; this.mineT = 0; this.bombT = 0;
    this.sniperT = 0; this.flameT = 0; this.beaconT = 0;
    this.recompute();
    this.hp = this.maxHp;
    this.shield = this.shieldMax; this.shieldT = 0;
    this.centerCamera();
    this.phase = 'playing';
    this.banner(tr(this.lang, 'bnr_survive'), 1.6);
    this.push();
  }

  banner(text: string, t: number) { this.bannerText = text; this.bannerT = t; }

  recompute() {
    this.stats = this.computeStats();
    const m = this.mods;
    const sh = SHAPES[this.shapeId];
    this.pr = sh.size;
    const newMax = this.stats.maxHp;
    if (newMax > this.maxHp) this.hp += newMax - this.maxHp;
    this.maxHp = newMax;
    this.hp = Math.min(this.hp, this.maxHp);
    this.shieldMax = Math.floor(m.shieldmax || 0) + this.stats.heptagonCharge + Math.floor(this.stats.shieldDrone);
    if (this.shield > this.shieldMax) this.shield = this.shieldMax;
    this.rebuildOrbitals();
  }

  computeStats() {
    const m = this.mods;
    const sh = SHAPES[this.shapeId];
    const g = m.glass || 0;
    const extra = Math.max(0, this.weapons.length - 1);
    const syn = 1 + (m.wpower || 0) * extra;
    const rank = (shape: string, id: string) => this.shapeId === shape ? (m[id] || 0) : 0;
    const circleFlow = rank('circle', 'circleFlow');
    const triangleSlip = rank('triangle', 'triangleSlip');
    const squareFortress = rank('square', 'squareFortress');
    const hexagonGuard = rank('hexagon', 'hexagonGuard');
    const octagonTreads = rank('octagon', 'octagonTreads');
    const pentagonVenom = rank('pentagon', 'pentagonVenom');
    const relay = rank('heptagon', 'heptagonRelay');
    const diamondDrift = rank('diamond', 'diamondDrift');
    const sanctuary = rank('cross', 'crossSanctuary');
    const squad = 1 + (m.formation || 0);
    return {
      dmg: sh.dmg * (1 + (m.dmg || 0)) * syn * (1 + 0.35 * g),
      rate: sh.rate * (1 + (m.rate || 0)) * (1 + (m.haste || 0)),
      cdRed: Math.min(0.55, m.cd || 0),
      speed: sh.speed * (1 + (m.spd || 0) + circleFlow * 0.08 + triangleSlip * 0.08 + octagonTreads * 0.10 + diamondDrift * 0.07) * (1 + (m.haste || 0)),
      pspd: 1 + (m.pspd || 0) + (m.focus || 0),
      psize: 1 + (m.psize || 0),
      crit: Math.min(0.95, 0.05 + (m.crit || 0) + (triangleSlip + diamondDrift) * 0.05),
      critd: 1.6 + (m.critd || 0),
      pickup: 265 * (1 + (m.pickup || 0)),
      xpMul: 1 + (m.xpm || 0),
      armor: (m.armor || 0) + squareFortress + octagonTreads,
      regen: (m.regen || 0) + circleFlow * 0.5 + sanctuary * 0.75 +
        (this.beaconRules && sh.id === 'cross' ? CROSS_REGEN_PER_SECOND : 0),
      pierce: m.pierce || 0,
      multi: m.multi || 0,
      knock: 1 + (m.knock || 0),
      thorns: m.thorns || 0,
      leech: m.leech || 0,
      scoreMul: 1 + (m.score || 0),
      life: 1 + (m.lifespan || 0),
      aoe: 1 + (m.aoe || 0),
      homing: m.homing || 0,
      ricochet: m.ricochet || 0,
      explode: m.explode || 0,
      chainhit: m.chainhit || 0,
      exec: m.exec || 0,
      giant: m.giant || 0,
      swarm: m.swarm || 0,
      deathbomb: m.deathbomb || 0,
      bloom: m.bloom || 0,
      freeze: m.freeze || 0,
      slowfield: Math.min(0.75, m.slowfield || 0),
      bombs: m.bombdrop || 0,
      mines: m.mine || 0,
      turret: m.turret || 0,
      drones: m.drone || 0,
      droneDmg: (1 + (m.droneDmg || 0)) * squad,
      droneRate: (1 + (m.droneRate || 0)) * squad,
      orbit: (m.orbit || 0) + hexagonGuard + (sh.id === 'cross' ? 2 : 0),
      orbitSpd: 1 + (m.shieldorbs || 0),
      orbitDmg: 1 + (m.shieldorbs || 0),
      companion: m.companion || 0,
      companionDmg: (1 + (m.companionDmg || 0)) * squad,
      // specialised helpers
      laserDrone: m.laserDrone || 0,
      frostDrone: m.frostDrone || 0,
      fireDrone: m.fireDrone || 0,
      shockDrone: m.shockDrone || 0,
      healDrone: m.healDrone || 0,
      shieldDrone: m.shieldDrone || 0,
      sniper: m.sniper || 0,
      flamethrower: m.flamethrower || 0,
      beacon: m.beacon || 0,
      wolf: m.wolf || 0,
      golem: m.golem || 0,
      prism: m.prism || 0,
      tractorDrone: m.tractorDrone || 0,
      mortarDrone: m.mortarDrone || 0,
      salvage: m.salvage || 0,
      dashNova: m.dashNova || 0,
      // perimeter multi-barrel
      barrels: Math.min(4, Math.floor(m.barrels || 0)), // +0..4 → total 1..5
      focus: m.focus || 0,
      // elemental infusions
      fire: m.fire || 0,
      firedmg: 1 + (m.firedmg || 0),
      frost: m.frost || 0,
      frostpow: 1 + (m.frostpow || 0),
      shock: m.shock || 0,
      shockpow: 1 + (m.shockpow || 0),
      poison: Math.max(m.poison || 0, pentagonVenom > 0 ? 1 : 0),
      poisonMul: 1 + (m.toxinCatalyst || 0) + pentagonVenom * 0.25,
      voidMark: m.void || 0,
      overheat: m.overheat || 0,
      mark: m.mark || 0,
      regenkill: m.regenkill || 0,
      timewarp: m.timewarp || 0,
      xpwave: m.xpwave || 0,
      comboPow: m.combo || 0,
      lucky: m.lucky || 0,
      wslot: 1 + (m.wslot || 0),
      aux: m.aux || 0,
      secondwind: m.secondwind || 0,
      circleGyro: rank('circle', 'circleGyro'),
      trianglePrism: rank('triangle', 'trianglePrism'),
      squareBelt: rank('square', 'squareBelt'),
      pentagonSeek: rank('pentagon', 'pentagonSeek'),
      hexagonBurst: rank('hexagon', 'hexagonBurst'),
      heptagonRelay: relay,
      heptagonCharge: rank('heptagon', 'heptagonCharge'),
      octagonSiege: rank('octagon', 'octagonSiege'),
      diamondLens: rank('diamond', 'diamondLens'),
      starSwarm: rank('star', 'starSwarm'),
      starFlare: rank('star', 'starFlare'),
      crossResonance: rank('cross', 'crossResonance'),
      openingHit: m.openingHit || 0,
      closeQuarters: m.closeQuarters || 0,
      battleRhythm: m.battleRhythm || 0,
      waveRepair: m.waveRepair || 0,
      shieldPulse: m.shieldPulse || 0,
      dashWake: m.dashWake || 0,
      chainRange: 1 + (m.chainReach || 0) + relay * 0.15,
      bossHunter: m.bossHunter || 0,
      damageReduction: Math.min(0.6, m.bastion || 0),
      invulnBonus: m.secondSkin || 0,
      fieldMedicine: m.fieldMedicine || 0,
      panicPulse: m.panicPulse || 0,
      levelRepair: m.levelRepair || 0,
      combustion: m.combustion || 0,
      shatter: m.shatter || 0,
      interceptor: m.interceptor || 0,
      dashCdMul: 1 - Math.min(0.6, m.dashcd || 0),
      shieldReg: 1 - Math.min(0.7, m.shieldreg || 0),
      maxHp: Math.max(1, Math.round(sh.hp * (1 - 0.12 * g)) + (m.hp || 0) + squareFortress * 20 + hexagonGuard * 25 + sanctuary * 15),
      synergy: syn,
    };
  }

  /* ------------------------------------------------ upgrades */

  private defLevels(): Record<string, number> {
    return this.owned;
  }

  availableChoices(replacing?: string): Choice[] {
    const lv = this.defLevels();
    const has = (id: string) => id !== replacing && !!lv[id];
    const out: Choice[] = [];
    for (const p of this.pool) {
      const d = p.def;
      if (this.fixedCore && d.kind === 'shape') continue;
      if ((lv[d.id] || 0) !== p.level - 1) continue;
      if (replacing) {
        if (p.level !== 1 || !isBuildCard(d)) continue;
      } else if (this.buildMode && p.level === 1 && isBuildCard(d) && this.buildSlots.length >= buildSlotLimit) continue;
      if (d.req && !has(d.req)) continue;
      if (d.forShape && d.forShape !== this.shapeId) continue;
      if (d.id === 'shatter' && !(has('frost') || has('freeze') || has('frostDrone'))) continue;
      if (d.id === 'toxinCatalyst' && (!this.stats!.poison || replacing === 'poison' && !(this.shapeId === 'pentagon' && has('pentagonVenom')) ||
          replacing === 'pentagonVenom' && !has('poison'))) continue;
      if (d.id === 'chainReach' && !(has('shock') || has('chainhit') || this.weapons.includes('arc'))) continue;
      if (d.id === 'aux' && this.weapons.length < 2) continue;
      if (d.kind === 'weapon' && d.weapon) {
        if (this.weapons.includes(d.weapon)) continue;
        if (this.weapons.length >= this.stats!.wslot) continue;
      }
      out.push(p);
    }
    return out;
  }

  // Stable slot ordinals let replay encode the clicked slot, not a chosen random result.
  buildCardId(slot: number): string | undefined { return this.buildSlots[slot]; }

  buildReplacementChoices(id: string): Choice[] {
    const slot = this.buildSlots.indexOf(id);
    if (!this.choiceReplacement || this.phase !== 'playing' || !this.buildTokenHeld || slot < 0) return [];
    const candidates = this.availableChoices(id);
    const picked: Choice[] = [];
    // A separate deterministic draw leaves combat RNG alone. Reopening or
    // going back cannot reroll an unchanged build with the same token.
    let seed = this.buildOfferSeed ^ Math.imul(this.buildTokenSerial, 0x85ebca6b) ^ Math.imul(slot + 1, 0xc2b2ae35);
    while (candidates.length && picked.length < buildOfferSize) {
      let n = seed = (seed + 0x6d2b79f5) | 0;
      n = Math.imul(n ^ n >>> 15, n | 1);
      n ^= n + Math.imul(n ^ n >>> 7, n | 61);
      const sample = ((n ^ n >>> 14) >>> 0) / 4294967296;
      picked.push(candidates.splice(Math.floor(sample * candidates.length), 1)[0]);
    }
    return picked;
  }

  replaceBuildCard(id: string, choice?: number): boolean {
    if (!this.buildMode || this.phase !== 'playing' || !this.buildTokenHeld) return false;
    const slot = this.buildSlots.indexOf(id);
    const outgoing = buildDefinitions.get(id);
    if (slot < 0 || !outgoing) return false;
    let next: UpgDef;
    if (this.choiceReplacement) {
      if (choice === undefined || !Number.isInteger(choice) || choice < 0 || choice >= buildOfferSize) return false;
      const selected = this.buildReplacementChoices(id)[choice];
      if (!selected) return false;
      next = selected.def;
    } else {
      if (choice !== undefined) return false;
      const candidates = this.availableChoices(id);
      if (!candidates.length) return false;
      next = candidates[Math.floor(this.random() * candidates.length)].def;
    }
    this.buildTokenHeld = false;
    this.buildSlots.splice(slot, 1);
    delete this.owned[id];
    this.withdrawBuildCard(outgoing);
    this.applyUpgrade(next);
    this.buildSlots.pop();
    this.buildSlots.splice(slot, 0, next.id);
    this.fx.ring(this.px, this.py, 12, 72, 0.4, 4, '#a78bfa');
    this.audio.buy();
    this.push();
    return true;
  }

  private withdrawBuildCard(d: UpgDef) {
    if (d.id === 'frostDrone') {
      // Removing this source must not leave a transferable effect in either arena.
      for (const e of this.enemies) e.cryoFrozen = 0;
      if (this.suspendedArena) for (const e of this.suspendedArena.enemies) e.cryoFrozen = 0;
    }
    if (d.stat) {
      // Rebuild only this stat from its permanent baseline and retained cards.
      // In particular, keep the Armory contribution to a replaced HP/damage card.
      let amount = this.buildStartMods[d.stat] || 0;
      for (const [id, rank] of Object.entries(this.owned)) {
        const def = buildDefinitions.get(id);
        if (def?.stat === d.stat) amount += rank * (def.per || 0);
      }
      if (amount) this.mods[d.stat] = amount;
      else delete this.mods[d.stat];
    }
    if (d.id === 'dash') {
      this.hasDash = false;
      this.dashCd = this.dashT = 0;
    }
    if (d.id === 'fire' || d.id === 'poison') this.toxicClouds.length = 0;
    const kind = summonedBy[d.id];
    if (kind !== undefined) for (const helper of this.helpers) if (helper.kind === kind) helper.active = false;
    if (d.id === 'mine' || d.id === 'bombdrop') {
      for (const mine of this.mines) if (mine.source === d.id) mine.active = false;
    }
    // A build swap made in the side arena is permanent. Do not silently
    // resurrect mines, summons or a removed elemental combination on return.
    if (this.suspendedArena) {
      if (d.id === 'fire' || d.id === 'poison') this.suspendedArena.clouds.length = 0;
      if (kind !== undefined) for (const helper of this.suspendedArena.helpers) if (helper.kind === kind) helper.active = false;
      if (d.id === 'mine' || d.id === 'bombdrop') {
        for (const mine of this.suspendedArena.mines) if (mine.source === d.id) mine.active = false;
      }
    }
    if (d.id === 'mine') this.mineT = 0;
    if (d.id === 'bombdrop') this.bombT = 0;
    if (d.id === 'turret') this.turretT = 0;
    if (d.id === 'sniper') this.sniperT = 0;
    if (d.id === 'flamethrower') this.flameT = 0;
    if (d.id === 'beacon') this.beaconT = 0;
    if (d.id === 'panicPulse') this.panicCd = 0;
    if (d.id === 'interceptor') this.interceptCd = 0;
    this.recompute();
  }

  rollChoices() {
    const bag = this.availableChoices();
    const lucky = this.stats?.lucky || 0;
    const wgt = [100, 58, 26 * (1 + 0.4 * lucky), 9 * (1 + 0.6 * lucky)];
    const picked: Choice[] = [];
    const n = Math.min(3, bag.length);
    // A large XP pickup can queue several levels. Rerolls stay on the same reward.
    const coreLevel = (this.level - this.pendingLevels) % CORE_LEVEL_INTERVAL === 0;
    const reserveCore = coreLevel && bag.some((choice) => choice.def.kind === 'shape');
    for (let i = 0; i < n; i++) {
      const candidates = reserveCore && i === 0 ? bag.filter((choice) => choice.def.kind === 'shape') : bag;
      let total = 0;
      for (const b of candidates) total += wgt[b.def.rarity];
      let r = this.random() * total;
      let choice = candidates[0];
      for (const candidate of candidates) {
        r -= wgt[candidate.def.rarity];
        if (r <= 0) { choice = candidate; break; }
      }
      bag.splice(bag.indexOf(choice), 1);
      picked.push(choice);
    }
    this.choices = picked;
  }

  /** Called when a reroll token is consumed so the shell can persist the loss. */
  onSpendReroll: (() => void) | null = null;

  reroll() {
    if (this.phase !== 'levelup' || this.rerolls <= 0 || this.buildMode && !this.availableChoices().length) return;
    this.rerolls--;
    this.rerollTokens = this.rerolls;
    if (!this.usedAdminTest) this.onSpendReroll?.();
    this.rollChoices();
    this.fx.burst(this.px, this.py, 14, '#c4b5fd', { spd: 240, size: 3, life: 0.4 });
    this.audio.select();
    this.push();
  }

  pick(key: string) {
    if (this.phase !== 'levelup') return;
    const c = this.choices.find((x) => x.key === key);
    if (!c) return;
    this.applyUpgrade(c.def);
    this.audio.buy();
    this.finishLevelChoice();
  }

  keepCore(): boolean {
    if (this.phase !== 'levelup' || !canKeepCore(this.choices)) return false;
    this.audio.select();
    this.finishLevelChoice();
    return true;
  }

  private finishLevelChoice() {
    this.choices = [];
    if (this.pendingLevels > 0 && this.availableChoices().length > 0) {
      this.pendingLevels--;
      this.rollChoices();
      this.phase = 'levelup';
      this.push();
    } else {
      this.pendingLevels = 0;
      this.phase = 'playing';
      this.push();
    }
  }

  applyUpgrade(d: UpgDef) {
    if (this.fixedCore && d.kind === 'shape') return;
    if ((this.owned[d.id] || 0) >= d.max) return;
    if (d.forShape && d.forShape !== this.shapeId) return;
    if (d.kind === 'weapon' && d.weapon && (this.weapons.includes(d.weapon) || this.weapons.length >= this.stats!.wslot)) return;
    if (this.buildMode && !this.owned[d.id] && isBuildCard(d)) {
      if (this.buildSlots.length >= buildSlotLimit) return;
      this.buildSlots.push(d.id);
    }
    this.owned[d.id] = (this.owned[d.id] || 0) + 1;
    if ((d.kind === 'stat' || d.kind === 'helper') && d.stat) {
      this.mods[d.stat] = (this.mods[d.stat] || 0) + (d.per || 0);
    } else if (d.kind === 'weapon' && d.weapon) {
      this.weapons.push(d.weapon);
      this.wcd.push(0);
    } else if (d.kind === 'shape' && d.shape) {
      this.shapeId = d.shape;
      const sh = SHAPES[d.shape];
      const alreadyEquipped = this.weapons.includes(sh.weapon);
      const keep = alreadyEquipped || this.weapons.length < this.stats!.wslot ? this.weapons : this.weapons.slice(1);
      this.weapons = [sh.weapon, ...keep.filter((w) => w !== sh.weapon)].slice(0, this.stats!.wslot);
      this.wcd = this.weapons.map(() => 0);
      this.fx.burst(this.px, this.py, 40, sh.color, { spd: 320, size: 4, life: 0.7 });
      this.fx.ring(this.px, this.py, 10, 130, 0.5, 6, sh.color);
      this.fx.addShake(10);
      this.banner(tr(this.lang, 'bnr_core', { name: shapeName(this.lang, sh.id, sh.name).toUpperCase() }), 1.4);
    } else if (d.kind === 'special' && d.id === 'dash') {
      this.hasDash = true;
    }
    this.recompute();
  }

  /* ------------------------------------------------ loop */

  frame(dtRaw: number) {
    const dt = Math.min(0.05, dtRaw);
    if (this.phase === 'playing') {
      let ts = 1;
      if (this.slowT > 0) { ts = 0.35; this.slowT -= dt; }
      if (this.stats?.timewarp && this.hp < this.maxHp * 0.3) ts = Math.min(ts, 0.55);
      this.timeScale += (ts - this.timeScale) * Math.min(1, dt * 12);
      const sdt = dt * this.timeScale;
      if (this.fx.hitStop > 0) { this.fx.hitStop -= dt; }
      else if (this.riftStatus === 'active') {
        const step = Math.min(sdt, RIFT_SECONDS - this.riftAge);
        this.riftAge += step;
        this.update(step);
        // A lethal final tick takes priority over an award. An upgrade prompt
        // raised by the last pickup is retained on return to the main arena.
        if (this.hp > 0 && this.riftStatus === 'active' && this.riftAge >= RIFT_SECONDS - 1e-9) this.completeRift();
      } else {
        const offered = this.riftStatus === 'portal';
        this.update(this.winterMode ? Math.min(sdt, Math.max(0, WINTER_SECONDS - this.elapsed)) : sdt);
        if (offered) this.advancePortal(sdt);
      }
      if (this.winterMode) {
        if (this.hp > 0) {
          this.winterWon = this.winterBossDefeated && this.winterCrystals >= WINTER_CRYSTAL_GOAL;
          if (this.winterWon || this.elapsed >= WINTER_SECONDS) this.finishRun(false);
        }
      } else if (!this.victory && this.defeatedBosses.size === this.campaignBossIds.length) this.clearCampaign();
      if (this.endless) {
        this.checkpointTimer += dt;
        // All pickups in a frame count, including those queuing more level-ups.
        if (this.phase !== 'playing' || this.checkpointTimer >= 3 ||
            Math.floor(this.score / 100_000) > Math.floor(this.checkpointScore / 100_000)) {
          this.checkpoint();
        }
      }
      this.fx.update(dt);
      this.stateT += dt;
      if (this.stateT > 0.2) { this.stateT = 0; this.push(); }
    } else {
      this.fx.update(dt * 0.35);
      if (this.phase === 'dead' || this.phase === 'menu') {
        // keep world simmering for visual interest
      }
    }
  }

  private update(dt: number) {
    this.effectBudget = 192;
    this.elapsed += dt;
    const newWave = this.riftStatus === 'active' ? this.wave : Math.floor(this.campaignTime / 30) + 1;
    if (newWave !== this.wave) {
      this.wave = newWave;
      const repair = this.stats!.waveRepair;
      if (repair > 0 && this.hp < this.maxHp) {
        this.hp = Math.min(this.maxHp, this.hp + this.maxHp * repair);
        this.fx.ring(this.px, this.py, 12, 72, 0.45, 4, '#77f6ac');
      }
      this.banner(tr(this.lang, 'bnr_wave', { n: this.wave }), 1.3);
      this.audio.buy();
    }
    if (this.bannerT > 0) this.bannerT -= dt;

    this.updatePlayer(dt);
    if (this.phase !== 'playing') return;
    if (this.riftStatus === 'active') {
      this.runRiftDirector(dt);
      if (this.phase !== 'playing') return;
    } else if (!this.guideOnly) this.spawnDirector(dt);
    this.updateEnemies(dt);
    if (this.phase !== 'playing') return;
    this.updateHazards(dt);
    if (this.phase !== 'playing') return;
    this.updateProjs(dt);
    if (this.phase !== 'playing') return;
    this.updateEBullets(dt);
    if (this.phase !== 'playing') return;
    if (this.winterMode) this.updateWinterDrops();
    else if (this.buildTokenDrop) this.updateBuildTokenDrop();
    this.updatePickups(dt);
    if (this.phase !== 'playing') { this.updateCamera(dt); return; }
    this.updateOrbitals(dt);
    this.updateHelpers(dt);
    this.updateMines(dt);
    this.updateWeapons(dt);
    if (this.phase === 'playing' && this.toxicClouds.length) this.updateToxicClouds();
    if (this.phase === 'playing' && this.beaconRules && this.riftStatus !== 'active') this.updateCursedBeacon();
    this.updateCamera(dt);

    // combo decay
    if (this.comboT > 0) {
      this.comboT -= dt;
      if (this.comboT <= 0) { this.combo = 0; }
    }
    if (this.stats!.regen > 0 && this.hp < this.maxHp) {
      this.hp = Math.min(this.maxHp, this.hp + this.stats!.regen * dt);
    }
    if (this.shield < this.shieldMax) {
      this.shieldT += dt;
      const need = 9 * this.stats!.shieldReg;
      if (this.shieldT > need) { this.shield++; this.shieldT = 0; this.fx.ring(this.px, this.py, 20, 44, 0.3, 3, '#7dd3fc'); }
    }
    if (this.invuln > 0) this.invuln -= dt;
    if (this.dashCd > 0) this.dashCd -= dt;
    if (this.dashT > 0) this.dashT -= dt;
    this.panicCd = Math.max(0, this.panicCd - dt);
    this.interceptCd = Math.max(0, this.interceptCd - dt);
    if (this.stats!.interceptor > 0 && this.interceptCd <= 0) {
      const shot = this.ebullets.find((b) => b.active && this.math.hypot(b.x - this.px, b.y - this.py) < 140);
      if (shot) {
        shot.active = false;
        this.interceptCd = 2 / this.stats!.interceptor;
        this.fx.lightning(this.px, this.py, shot.x, shot.y, '#9df7de');
        this.fx.burst(shot.x, shot.y, 4, '#9df7de', { spd: 100, life: 0.2 });
      }
    }
  }

  /* ------------------------------------------------ ordinary arena excursion */

  private offerRift() {
    // Always a reachable, visibly separate choice; never materialize on the
    // player or consume the seeded RNG of someone who ignores the portal.
    const sign = this.px < this.worldW / 2 ? 1 : -1;
    this.portal = { x: clamp(this.px + sign * 170, 45, this.worldW - 45),
      y: clamp(this.py, 45, this.worldH - 45), r: RIFT_PORTAL_RADIUS };
    this.riftStatus = 'portal';
    this.portalAge = 0;
    this.fx.ring(this.portal.x, this.portal.y, 6, 65, .6, 4, '#a78bfa');
    this.push();
  }

  private advancePortal(dt: number) {
    if (!this.portal || this.riftStatus !== 'portal' || this.phase === 'dead') return;
    this.portalAge += dt;
    if (this.portalAge >= RIFT_PORTAL_SECONDS - 1e-9) {
      this.riftStatus = 'expired'; this.portal = null; this.push();
      return;
    }
    const p = this.portal;
    if ((this.px - p.x) ** 2 + (this.py - p.y) ** 2 <= (this.pr + p.r) ** 2 && this.phase === 'playing') this.enterRift();
  }

  private snapshotArena() {
    return {
      x: this.px, y: this.py, spawnT: this.spawnT, enemies: this.enemies, projs: this.projs,
      ebullets: this.ebullets, pickups: this.pickups, helpers: this.helpers, mines: this.mines,
      hazards: this.hazards, clouds: this.toxicClouds, token: this.buildTokenDrop, beacon: this.cursedBeacon,
      distorter: this.distorter,
    };
  }

  private enterRift() {
    if (this.riftStatus !== 'portal') return;
    const saved = this.suspendedArena = this.snapshotArena();
    // Suspend the original pools, including in-flight shots, loot and the
    // boss token. Only one excursion is possible. No per-frame pool copying.
    const empty = <T extends {active: boolean}>(v: T): T => ({...v, active: false});
    this.enemies = saved.enemies.map(() => this.blankEnemy());
    this.projs = saved.projs.map(p => ({...p, active: false, hits: []}));
    this.ebullets = saved.ebullets.map(empty); this.pickups = saved.pickups.map(empty);
    this.helpers = saved.helpers.map(empty); this.mines = saved.mines.map(empty);
    this.hazards = saved.hazards.map(empty); this.toxicClouds = [];
    this.cursedBeacon = null; this.buildTokenDrop = null; this.distorter = null;
    this.portal = null; this.riftStatus = 'active'; this.riftAge = 0;
    this.riftStartScore = this.score; this.riftStartKills = this.kills;
    this.sizeArena(); this.px = RIFT_W / 2; this.py = RIFT_H / 2;
    this.spawnT = .3; this.transitionRiftScene();
  }

  private transitionRiftScene() {
    this.pvx = this.pvy = this.dashT = 0;
    this.aimTarget = null;
    this.invuln = Math.max(this.invuln, 1.15);
    this.fx.reset();
    this.fx.ring(this.px, this.py, 12, 150, .55, 6, '#bd9fff');
    this.centerCamera(); this.push();
  }

  private runRiftDirector(dt: number) {
    const stage = riftStage(this.riftAge);
    // Gates arm only after a two-second warning. They harm on contact and
    // do not trap either the player or enemies in level geometry.
    for (const wall of riftWalls(this.riftAge)) {
      if (touchesRiftWall(wall, this.px, this.py, this.pr)) {
        this.hurtPlayer(13 + 3 * stage,
          clamp(this.px, wall.x, wall.x + wall.w), clamp(this.py, wall.y, wall.y + wall.h));
        break;
      }
    }
    if (this.phase !== 'playing' || (this.spawnT -= dt) > 0) return;
    this.spawnT = 1.35 - .16 * stage;
    const waves = [
      ['ecircle', 'etriangle', 'esquare'],
      ['etriangle', 'esquare', 'elancer'],
      ['eharrier', 'esquare', 'etriangle', 'epentagon'],
    ];
    const pool = waves[stage - 1];
    // Choose a point far from the player on the compact arena's perimeter.
    const corners = [
      [38, this.range(38, RIFT_H - 38)], [RIFT_W - 38, this.range(38, RIFT_H - 38)],
      [this.range(38, RIFT_W - 38), 38], [this.range(38, RIFT_W - 38), RIFT_H - 38],
    ].filter(([x, y]) => (x - this.px) ** 2 + (y - this.py) ** 2 >= 295 ** 2);
    for (let i = 0; i < (stage === 1 ? 2 : 3); i++) {
      const [x, y] = corners[Math.floor(this.random() * corners.length)];
      const id = pool[Math.floor(this.random() * pool.length)];
      this.spawnEnemy(id, x, y, .72 + .09 * stage);
    }
  }

  private completeRift() {
    const saved = this.suspendedArena;
    if (!saved || this.riftStatus !== 'active') return;
    this.riftStatus = 'cleared';
    const raw = Math.max(0, this.score - this.riftStartScore);
    const kills = Math.max(0, this.kills - this.riftStartKills);
    this.riftExtraScore = Math.floor(raw);
    this.riftExtraCoins = this.usedAdminTest ? 0 : Math.floor((raw / 100 + kills * .5) * this.coinMul * (1 + this.stats!.salvage));
    this.score += this.riftExtraScore;
    this.enemies = saved.enemies; this.projs = saved.projs; this.ebullets = saved.ebullets;
    this.pickups = saved.pickups; this.helpers = saved.helpers; this.mines = saved.mines;
    this.hazards = saved.hazards; this.toxicClouds = saved.clouds;
    this.buildTokenDrop = saved.token; this.cursedBeacon = saved.beacon;
    this.distorter = saved.distorter; this.spawnT = saved.spawnT;
    // Boss/beacon/cloud timers use absolute time in the existing game.
    // The global run clock advances; these suspended deadlines must not.
    this.bossT += this.riftAge; this.nextCurseAt += this.riftAge;
    if (this.cursedBeacon) {
      this.cursedBeacon.expires += this.riftAge;
      if (this.cursedBeacon.started !== null) this.cursedBeacon.started += this.riftAge;
    }
    for (const cloud of this.toxicClouds) { cloud.expires += this.riftAge; cloud.nextTick += this.riftAge; }
    this.suspendedArena = null;
    this.sizeArena(); this.px = clamp(saved.x, this.pr + 4, this.worldW - this.pr - 4);
    this.py = clamp(saved.y, this.pr + 4, this.worldH - this.pr - 4);
    this.transitionRiftScene();
  }

  /* ------------------------------------------------ player */

  readMovement(): [number, number] {
    let ix = 0, iy = 0;
    const k = this.keys;
    if (k.has('a') || k.has('arrowleft')) ix -= 1;
    if (k.has('d') || k.has('arrowright')) ix += 1;
    if (k.has('w') || k.has('arrowup')) iy -= 1;
    if (k.has('s') || k.has('arrowdown')) iy += 1;
    if (this.touchActive) {
      const dx = this.tX - this.tOx, dy = this.tY - this.tOy;
      const d = this.math.hypot(dx, dy);
      if (d > 6) { const m = Math.min(1, d / 62); ix = (dx / d) * m; iy = (dy / d) * m; }
    }
    const mag = this.math.hypot(ix, iy);
    if (mag > 1) { ix /= mag; iy /= mag; }
    return [ix, iy];
  }

  private updatePlayer(dt: number) {
    const st = this.stats!;
    const [ix, iy] = this.rankedMove ?? this.readMovement();
    const mag = this.math.hypot(ix, iy);
    this.moveX = ix; this.moveY = iy;

    const accel = 2600;
    const targetVx = ix * st.speed, targetVy = iy * st.speed;
    if (this.dashT > 0) {
      const ds = st.speed * 3.1;
      this.pvx = this.dashDx * ds; this.pvy = this.dashDy * ds;
      if (this.random() < 0.9) {
        this.fx.burst(this.px, this.py, 2, SHAPES[this.shapeId].accent, { spd: 90, size: 3.4, life: 0.3, drag: 0.86 });
      }
    } else {
      this.pvx += (targetVx - this.pvx) * Math.min(1, (accel / st.speed) * dt * 0.6);
      this.pvy += (targetVy - this.pvy) * Math.min(1, (accel / st.speed) * dt * 0.6);
    }
    this.px += this.pvx * dt;
    this.py += this.pvy * dt;

    const pad = this.pr + 4;
    if (this.px < pad) { this.px = pad; this.pvx *= -0.35; }
    if (this.px > this.worldW - pad) { this.px = this.worldW - pad; this.pvx *= -0.35; }
    if (this.py < pad) { this.py = pad; this.pvy *= -0.35; }
    if (this.py > this.worldH - pad) { this.py = this.worldH - pad; this.pvy *= -0.35; }

    if (this.wantDash) {
      this.wantDash = false;
      if (this.hasDash && this.dashCd <= 0 && this.phase === 'playing') {
        let dx = this.moveX, dy = this.moveY;
        if (this.math.hypot(dx, dy) < 0.1) { dx = this.math.cos(this.aimA); dy = this.math.sin(this.aimA); }
        const l = this.math.hypot(dx, dy) || 1;
        this.dashDx = dx / l; this.dashDy = dy / l;
        this.dashT = 0.15; this.dashCd = 1.5 * st.dashCdMul;
        this.invuln = Math.max(this.invuln, 0.28);
        this.fx.ring(this.px, this.py, 8, 62, 0.28, 4, SHAPES[this.shapeId].color);
        this.fx.burst(this.px, this.py, 16, '#ffffff', { spd: 300, size: 3, life: 0.32 });
        this.fx.addShake(3);
        this.audio.dash();
        if (st.dashWake) this.fx.ring(this.px, this.py, 10, this.dashWakeRadius(), 0.2, 3, '#93c5fd');
        if (st.dashNova > 0) this.explode(this.px, this.py, (60 + 15 * st.dashNova) * st.aoe, 22 * st.dashNova * st.dmg, '#72efff');
      }
    }

    // aim
    const tgt = this.nearestEnemy(this.px, this.py, 2400);
    this.aimTarget = tgt;
    if (tgt) this.aimA = this.math.atan2(tgt.y - this.py, tgt.x - this.px);
    else if (mag > 0.1) this.aimA = this.math.atan2(iy, ix);

    // mines trail
    if (st.mines > 0) {
      this.mineT -= dt;
      const moving = this.math.hypot(this.pvx, this.pvy) > 40;
      if (this.mineT <= 0 && moving) {
        this.mineT = this.buildMode ? 0.7 - 0.06 * Math.max(0, st.mines - 1) : 0.7;
        this.dropMine(this.px, this.py);
      }
    }
    if (st.bombs > 0) {
      this.bombT -= dt;
      if (this.bombT <= 0) {
        this.bombT = 3.4 - st.bombs * 0.5;
        for (let i = 0; i < st.bombs; i++) {
          const a = (i / st.bombs) * Math.PI * 2 + this.elapsed;
          this.dropMine(this.px + this.math.cos(a) * 46, this.py + this.math.sin(a) * 46, 0.5, 'bombdrop');
        }
      }
    }
    if (st.turret > 0) {
      this.turretT -= dt;
      if (this.turretT <= 0) {
        this.turretT = 26;
        for (let i = 0; i < st.turret; i++) {
          const h = this.freeHelper();
          if (!h) break;
          const a = this.random() * 6.28;
          h.active = true; h.kind = 0; h.r = 13; h.color = '#fbbf24';
          h.x = clamp(this.px + this.math.cos(a) * 60, 20, this.worldW - 20);
          h.y = clamp(this.py + this.math.sin(a) * 60, 20, this.worldH - 20);
          h.cd = 0; h.life = 26; h.dmg = 9 * st.droneDmg; h.rot = 0;
          this.fx.ring(h.x, h.y, 4, 30, 0.4, 3, '#fbbf24');
        }
      }
    }
  }

  tryDash() { this.wantDash = true; }

  private hurtPlayer(dmg: number, sx: number, sy: number) {
    if (this.adminImmortal || this.invuln > 0 || this.phase !== 'playing') return;
    if (!this.winterMode && !this.victory && this.defeatedBosses.size === this.campaignBossIds.length) return;
    const st = this.stats!;
    let d = Math.max(1, (dmg - st.armor) * (1 - st.damageReduction));
    if (this.shield > 0) {
      this.shield--;
      this.shieldT = 0;
      d = 0;
      this.fx.ring(this.px, this.py, 26, 70, 0.35, 5, '#7dd3fc');
      this.fx.burst(this.px, this.py, 14, '#7dd3fc', { spd: 240, size: 3 });
      this.invuln = 0.6 + st.invulnBonus;
      this.fx.addShake(6);
      if (st.shieldPulse) this.explode(this.px, this.py, 125 * st.aoe, 35 * st.shieldPulse * st.dmg, '#7dd3fc');
      if (this.evolutionRules && hasEvolution('emergency-barrier', this.owned)) this.triggerPanicPulse();
      this.audio.hit();
      this.push();
      return;
    }
    const shell = !this.winterMode && this.mods.prestigeShell;
    if (shell && this.elapsed >= this.prestigeShellReadyAt) {
      this.prestigeShellReadyAt = this.elapsed + 20;
      d = Math.max(0, d - shell);
      this.fx.ring(this.px, this.py, 22, 65, 0.35, 4, '#a6e2bb');
      if (d === 0) {
        this.invuln = 0.62 + st.invulnBonus;
        this.audio.hit();
        this.push();
        return;
      }
    }
    this.hp -= d;
    this.invuln = 0.62 + st.invulnBonus;
    this.combo = 0; this.comboT = 0;
    this.fx.addShake(9 + Math.min(10, d * 0.25));
    this.fx.doFlash('#ff3b5c', 0.36, 0.16);
    this.fx.hitStop = 0.055;
    this.fx.burst(this.px, this.py, 18, '#ff5a72', { spd: 260, size: 3.6 });
    this.fx.text(this.px, this.py - 26, '-' + Math.round(d), '#ff6b81', 16);
    const a = this.math.atan2(this.py - sy, this.px - sx);
    this.pvx += this.math.cos(a) * 190; this.pvy += this.math.sin(a) * 190;
    this.audio.hurt();
    this.triggerPanicPulse();
    if (this.hp <= 0) {
      if (st.secondwind > 0) {
        this.mods.secondwind = 0;
        this.recompute();
        this.hp = this.maxHp * 0.5;
        this.invuln = 2.2;
        this.fx.doFlash('#ffffff', 0.8, 0.5);
        this.fx.ring(this.px, this.py, 10, 300, 0.7, 8, '#ffffff');
        this.fx.addShake(22);
        this.banner(tr(this.lang, 'bnr_secondwind'), 1.6);
        for (const e of this.enemies) {
          if (!e.active) continue;
          const dd = this.math.hypot(e.x - this.px, e.y - this.py);
          if (dd < 260) this.damageEnemy(e, 300, false, 0, 0);
        }
      } else {
        this.die();
      }
    }
    this.push();
  }

  private clearCampaign() {
    this.phase = 'clear';
    this.victory = true;
    this.bonusScore = BOSS_CLEAR_BONUS_SCORE * this.adminMultiplier;
    this.bonusCoins = this.usedAdminTest ? 0 : BOSS_CLEAR_BONUS_COINS;
    this.score += this.bonusScore;
    this.checkpoint();
    this.banner(tr(this.lang, 'bnr_victory'), 3.2);
    this.fx.doFlash('#ffffff', 0.95, 0.65);
    this.fx.addShake(34);
    this.fx.burst(this.px, this.py, 130, '#facc15', { spd: 620, size: 6, life: 1.5 });
    this.fx.ring(this.px, this.py, 12, 460, 1.1, 10, '#facc15');
    this.audio.explode();
    this.push();
  }

  continueEndless() {
    if (this.phase !== 'clear') return;
    this.endless = true;
    this.phase = this.choices.length ? 'levelup' : 'playing';
    this.bossT = this.elapsed + 60;
    this.banner(tr(this.lang, 'endlessMode'), 2.2);
    this.push();
  }

  leaveRun() {
    if (!this.usedAdminTest && (this.phase === 'clear' || (this.endless && this.phase !== 'dead' && this.phase !== 'menu'))) {
      this.finishRun(false);
    }
    this.phase = 'menu';
    this.push();
  }

  private result(): RunResult {
    // The score bonus already appears on the leaderboard. Exclude it from
    // the base wallet formula so it does not mint the same extra coins twice.
    const base = (this.score - this.bonusScore - this.riftExtraScore) / 100 + this.kills * 0.5;
    const coins = Math.max(1, Math.floor(base * this.coinMul * (1 + this.stats!.salvage)));
    return {
      runId: this.runId, name: 'YOU', score: Math.floor(this.displayScore), level: this.level,
      time: this.elapsed, shape: this.shapeId, kills: this.kills, date: Date.now(),
      coins: this.usedAdminTest ? 0 : this.rewardAmount(coins + this.bonusCoins + this.riftExtraCoins),
    };
  }

  get verifiedRunCoins() { return this.serverPaysFullRun && !this.usedAdminTest ? this.result().coins : 0; }

  // A checkpoint never pays out while the run is still in progress.
  checkpoint() {
    if (this.guideOnly || this.usedAdminTest || this.winterMode || !this.victory || this.phase === 'menu' || this.phase === 'dead') return;
    this.checkpointTimer = 0;
    this.checkpointScore = this.score;
    const saved = this.onCheckpoint(this.result());
    this.onSaveStatus?.(saved);
  }

  private finishRun(died: boolean) {
    if (this.phase === 'dead' || this.phase === 'menu') return;
    if (this.riftStatus === 'active') this.riftStatus = 'failed';
    this.phase = 'dead';
    if (this.guideOnly) return;
    const result = this.result();
    this.coinsEarned = this.winterMode ? 0 : result.coins;
    if (!this.usedAdminTest && this.victory) this.onCheckpoint(result);
    this.onResult(result);
    if (!this.usedAdminTest && !this.winterMode) setBestCache(Math.max(getBestCache(), result.score));
    if (died) {
      this.fx.doFlash('#ffffff', 0.9, 0.5);
      this.fx.addShake(30);
      this.fx.burst(this.px, this.py, 90, SHAPES[this.shapeId].color, { spd: 520, size: 5, life: 1.1 });
      this.fx.ring(this.px, this.py, 10, 380, 0.9, 9, SHAPES[this.shapeId].color);
      this.audio.dead();
    }
    this.push();
  }

  /** Both damage paths share the same cooldown and pulse, not a second ability. */
  private triggerPanicPulse() {
    const st = this.stats!;
    if (st.panicPulse && this.panicCd <= 0) {
      this.panicCd = 8;
      const radius = 120 + st.panicPulse * 35;
      for (const b of this.ebullets) {
        if (b.active && this.math.hypot(b.x - this.px, b.y - this.py) < radius) b.active = false;
      }
      for (const e of this.enemies) {
        if (!e.active || this.math.hypot(e.x - this.px, e.y - this.py) > radius) continue;
        const angle = this.math.atan2(e.y - this.py, e.x - this.px);
        e.vx += this.math.cos(angle) * 400; e.vy += this.math.sin(angle) * 400;
      }
      this.fx.ring(this.px, this.py, 15, radius, 0.45, 5, '#9df7de');
    }
  }

  private die() {
    this.hp = 0;
    this.finishRun(true);
  }

  /* ------------------------------------------------ weapons */

  private nearestEnemy(x: number, y: number, max: number, skip?: number, skipHits?: readonly number[]): Enemy | null {
    let best: Enemy | null = null;
    let bd = max * max;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.active || e.id === skip || (skipHits && skipHits.includes(e.id))) continue;
      const dx = e.x - x, dy = e.y - y;
      const d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  private cooldownFor(w: typeof WEAPONS[WeaponId], wi: number) {
    const st = this.stats!;
    let mastery = 0;
    if (w.id === 'disc') mastery = st.circleGyro * 0.15;
    if (w.id === 'volley') mastery = st.hexagonBurst * 0.10;
    if (w.id === 'nova') mastery = st.crossResonance * 0.15;
    const auxiliary = wi > 0 ? st.aux * 0.15 : 0;
    const heat = Math.min(0.4, this.firingTime * 0.06 * st.overheat);
    const rhythm = this.combo >= 10 ? st.battleRhythm : 0;
    return w.cd / (st.rate * (1 + mastery + auxiliary + heat + rhythm)) * (1 - st.cdRed);
  }

  private novaRadius() {
    const st = this.stats!;
    const radius = this.shapeId === 'cross' ? 180 : WEAPONS.nova.radius;
    return radius * st.aoe * (1 + st.crossResonance * 0.15);
  }

  private updateWeapons(dt: number) {
    this.aimTarget = this.nearestEnemy(this.px, this.py, 1600);
    this.firingTime = this.aimTarget ? Math.min(8, this.firingTime + dt) : 0;
    for (let wi = 0; wi < this.weapons.length; wi++) {
      const w = WEAPONS[this.weapons[wi]];
      if (w.kind === 'orbit') continue; // handled by orbitals
      this.wcd[wi] -= dt;
      if (this.wcd[wi] > 0) continue;
      if (!this.aimTarget?.active) this.aimTarget = this.nearestEnemy(this.px, this.py, 1600);
      if (!this.aimTarget) continue;
      if (w.id === 'nova' && this.shapeId === 'cross' &&
          this.math.hypot(this.aimTarget.x - this.px, this.aimTarget.y - this.py) > this.novaRadius() + this.aimTarget.r) continue;
      this.aimA = this.math.atan2(this.aimTarget.y - this.py, this.aimTarget.x - this.px);
      this.wcd[wi] = this.cooldownFor(w, wi);
      this.fireWeapon(w, wi);
    }
  }

  private weaponSpeed(w: typeof WEAPONS[WeaponId]) {
    const st = this.stats!;
    const seeker = w.id === 'orb' || w.id === 'missile' ? st.pentagonSeek * 0.25 : 0;
    const flare = w.id === 'missile' ? st.starFlare * 0.20 : 0;
    return w.speed * st.pspd * (1 + seeker + flare);
  }

  // Rendering and simulation share this geometry, including secondary weapons.
  getWeaponMount(weaponIndex: number, barrelIndex = 0): WeaponMount {
    const target = this.aimTarget?.active ? this.aimTarget : {
      x: this.px + this.math.cos(this.aimA) * 400,
      y: this.py + this.math.sin(this.aimA) * 400,
    };
    const w = WEAPONS[this.weapons[weaponIndex] || 'disc'];
    const speed = w.kind === 'beam' || w.kind === 'chain' ? 0 : this.weaponSpeed(w);
    return adjacentMount(this.px, this.py, this.pr, this.aimA,
      weaponIndex, barrelIndex, 1 + (this.stats?.barrels || 0), target, speed, this.math);
  }

  private elementalColor(base: string): string {
    const st = this.stats!;
    if (st.fire > 0) return '#ff7a45';
    if (st.frost > 0 || st.freeze > 0) return '#7dd3fc';
    if (st.shock > 0) return '#c4b5fd';
    if (st.poison > 0) return '#a3e635';
    if (st.voidMark > 0) return '#e879f9';
    return base;
  }

  private weaponDamageMultiplier(w: typeof WEAPONS[WeaponId]) {
    const st = this.stats!;
    let damageMul = 1;
    if (w.kind === 'beam') damageMul += st.trianglePrism * 0.2 + st.focus;
    if (w.id === 'bullet') damageMul += st.squareBelt * 0.15;
    if (w.id === 'orb' || w.id === 'missile') damageMul += st.pentagonSeek * 0.2;
    if (w.id === 'arc') damageMul += st.heptagonCharge * 0.15;
    if (w.id === 'shell') damageMul += st.octagonSiege * 0.2;
    if (w.id === 'rail') damageMul += st.diamondLens * 0.2;
    return damageMul;
  }

  private weaponShotCount(w: typeof WEAPONS[WeaponId]) {
    const st = this.stats!;
    const extra = w.id === 'missile' ? st.starSwarm : w.kind === 'ring' ? st.hexagonBurst * 2 : 0;
    return Math.min(18, w.count + st.multi + extra);
  }
  private weaponBeamWidth(w: typeof WEAPONS[WeaponId]) {
    const st = this.stats!;
    const lens = w.id === 'rail' ? st.diamondLens : 0;
    return w.radius * st.psize * (1 + (st.trianglePrism + lens) * 0.15);
  }
  private weaponBlastRadius(w: typeof WEAPONS[WeaponId]) {
    const st = this.stats!;
    const blastBonus = w.id === 'shell' ? st.octagonSiege * 0.20 : w.id === 'missile' ? st.starFlare * 0.18 : 0;
    return (w.aoe || 0) * st.aoe * (1 + blastBonus);
  }

  private fireWeapon(w: typeof WEAPONS[WeaponId], wi: number) {
    const st = this.stats!;
    const target = this.aimTarget;
    if (!target?.active) return;
    const aim = { x: target.x, y: target.y, vx: target.vx, vy: target.vy };
    let damageMul = this.weaponDamageMultiplier(w);
    if (!this.winterMode) {
      const coil = this.mods.prestigeCoil;
      if (coil) {
        const count = ((this.prestigeVolleyCounts[w.id] ?? 0) + 1) % 5;
        this.prestigeVolleyCounts[w.id] = count;
        if (count === 0) {
          damageMul *= 1 + coil;
          this.fx.ring(this.px, this.py, this.pr + 4, this.pr + 26, 0.24, 2, '#8de8ff');
        }
      }
      const core = this.mods.prestigeCore;
      if (core && this.pvx ** 2 + this.pvy ** 2 >= (st.speed * 0.7) ** 2) damageMul *= 1 + core;
    }
    const dmgBase = w.dmg * st.dmg * damageMul;
    const count = this.weaponShotCount(w);
    const barrels = wi === 0 ? 1 + st.barrels : 1;
    const col = this.elementalColor(w.color);

    for (let barrel = 0; barrel < barrels; barrel++) {
      const mount = this.getWeaponMount(wi, barrel);
      const { x: ox, y: oy } = mount;
      const baseA = aimAngle(ox, oy, aim, w.kind === 'beam' || w.kind === 'chain' ? 0 : this.weaponSpeed(w), this.math);
      if (w.kind === 'beam') {
        const range = Math.max(this.worldW, this.worldH) * 1.3;
        const bw = this.weaponBeamWidth(w);
        const x2 = ox + this.math.cos(baseA) * range;
        const y2 = oy + this.math.sin(baseA) * range;
        this.fx.beam(ox, oy, x2, y2, bw, col, 0.16);
        for (const e of this.enemies) {
          if (!e.active || segmentDistanceSq(e.x, e.y, ox, oy, x2, y2) > (e.r + bw) ** 2) continue;
          const crit = this.random() < st.crit;
          this.damageEnemy(e, dmgBase * (crit ? st.critd : 1), crit, this.math.cos(baseA) * 40 * st.knock, this.math.sin(baseA) * 40 * st.knock);
        }
      } else if (w.kind === 'chain') {
        const visited = new Set<number>();
        let fx = ox, fy = oy;
        let frozenArc = false;
        const jumps = Math.min(9, w.count + Math.floor(st.multi * 0.5) + st.heptagonRelay);
        for (let j = 0; j < jumps; j++) {
          const next = this.nearestNotIn(fx, fy, (j === 0 ? 580 : 260) * st.chainRange * (frozenArc ? FROZEN_JUMP_MULTIPLIER : 1), visited);
          if (!next) break;
          const nx = next.x, ny = next.y;
          visited.add(next.id);
          this.fx.lightning(fx, fy, nx, ny, col);
          this.damageEnemy(next, dmgBase * this.math.pow(0.88, j), false, 0, 0, j === 0 ? 0 : 1);
          frozenArc = this.canExtendFrozenJump(next.frozen);
          fx = nx; fy = ny;
        }
      } else if (w.kind === 'nova') {
        this.explode(ox, oy, this.novaRadius(), dmgBase, col, this.beaconRules);
      } else {
        for (let i = 0; i < count; i++) {
          const p = this.freeProj();
          if (!p) break;
          const sp = this.weaponSpeed(w);
          const lateral = w.kind === 'ring' ? 0 : adjacentSlot(i) * 3;
          const mx = ox - this.math.sin(this.aimA) * lateral;
          const my = oy + this.math.cos(this.aimA) * lateral;
          const a = w.kind === 'ring'
            ? baseA + (i / count) * Math.PI * 2
            : aimAngle(mx, my, aim, sp, this.math);
          p.active = true;
          p.x = mx; p.y = my;
          p.vx = this.math.cos(a) * sp; p.vy = this.math.sin(a) * sp;
          p.r = w.radius * st.psize;
          p.dmg = dmgBase;
          p.pierce = w.pierce === 99 ? 999 : w.pierce + st.pierce + (w.id === 'bullet' ? st.squareBelt : 0);
          p.life = (w.id === 'disc' ? 1.5 : w.id === 'orb' ? 2.2 : 1.15) * st.life;
          p.kind = w.kind as Proj['kind'];
          p.color = col;
          p.rot = a; p.spin = w.kind === 'disc' ? 22 : 6;
          p.homing = w.kind === 'orb' || w.kind === 'missile' ? 4.2 + st.homing : st.homing * 1.6;
          p.aoe = this.weaponBlastRadius(w);
          p.crit = this.random() < st.crit;
          if (p.crit) p.dmg *= st.critd;
          p.hits.length = 0; p.bounced = st.ricochet + (w.id === 'disc' ? st.circleGyro : 0); p.split = st.bloom;
          p.trail = 0;
        }
      }
      this.fx.burst(ox, oy, w.id === 'shell' ? 6 : 2, col, { spd: 140, size: 2.4, life: 0.16, dir: baseA, spread: 0.7 });
    }
    this.fx.addShake(w.id === 'shell' ? 4 : w.kind === 'beam' ? 1.8 : 0.35);
    this.audio.shoot(w.kind === 'beam' ? 'beam' : w.id);
  }

  private freeProj(): Proj | null {
    for (let i = 0; i < this.projs.length; i++) if (!this.projs[i].active) return this.projs[i];
    return null;
  }
  private freeEB(): EBullet | null {
    for (let i = 0; i < this.ebullets.length; i++) if (!this.ebullets[i].active) return this.ebullets[i];
    return null;
  }
  private freeHelper() {
    for (const h of this.helpers) if (!h.active) return h;
    return null;
  }
  private freeMine() {
    for (const m of this.mines) if (!m.active) return m;
    return null;
  }

  /* ------------------------------------------------ projectiles */

  private updateProjs(dt: number) {
    const st = this.stats!;
    const seekingPath = this.evolutionRules && hasEvolution('seeking-path', this.owned);
    for (let i = 0; i < this.projs.length; i++) {
      const p = this.projs[i];
      if (!p.active) continue;
      const oldX = p.x, oldY = p.y;
      p.life -= dt;
      if (p.homing > 0) {
        // A piercing projectile cannot hit a target twice on this leg.
        // Steer only to fresh targets while the pair is active; a normal
        // ricochet still resets the existing hit list and preserves its rules.
        const t = this.nearestEnemy(p.x, p.y, 420, undefined, seekingPath && p.hits.length ? p.hits : undefined);
        if (t) {
          const want = this.math.atan2(t.y - p.y, t.x - p.x);
          const cur = this.math.atan2(p.vy, p.vx);
          let d = want - cur;
          while (d > Math.PI) d -= Math.PI * 2;
          while (d < -Math.PI) d += Math.PI * 2;
          const na = cur + clamp(d, -p.homing * dt, p.homing * dt);
          const sp = this.math.hypot(p.vx, p.vy);
          p.vx = this.math.cos(na) * sp; p.vy = this.math.sin(na) * sp;
        }
      }
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.rot += p.spin * dt;

      if (p.trail > 0) p.trail -= dt;
      else {
        p.trail = 0.03;
        if (p.kind === 'orb' || p.kind === 'missile' || p.kind === 'shell') {
          this.fx.burst(p.x, p.y, 1, p.color, { spd: 26, size: p.r * 0.7, life: 0.28, drag: 0.85 });
        }
      }

      let dead = p.life <= 0;
      const off = p.x < -60 || p.x > this.worldW + 60 || p.y < -60 || p.y > this.worldH + 60;
      if (!dead) {
        for (let j = 0; j < this.enemies.length; j++) {
          const e = this.enemies[j];
          if (!e.active || p.hits.indexOf(e.id) >= 0) continue;
          const rr = e.r + p.r;
          if (segmentDistanceSq(e.x, e.y, oldX, oldY, p.x, p.y) <= rr * rr) {
            const hitId = e.id;
            const a = this.math.atan2(p.vy, p.vx);
            this.damageEnemy(e, p.dmg, p.crit, this.math.cos(a) * 120 * st.knock, this.math.sin(a) * 120 * st.knock);
            p.hits.push(hitId);
            this.fx.burst(p.x, p.y, 4, p.color, { spd: 190, size: 2.6, life: 0.24, dir: a + Math.PI, spread: 1.6 });
            if (p.aoe > 0) { this.explode(p.x, p.y, p.aoe, p.dmg * 0.85, p.color); dead = true; break; }
            if (p.pierce > 0) { p.pierce--; }
            else { dead = true; break; }
          }
        }
      }

      if (off) dead = true;
      if (dead) {
        if (p.aoe > 0 && p.life <= 0) this.explode(p.x, p.y, p.aoe, p.dmg * 0.85, p.color);
        if (p.split > 0 && !off) {
          p.split--;
          for (let k = 0; k < 4; k++) {
            const np = this.freeProj();
            if (!np) break;
            const a = (k / 4) * Math.PI * 2 + this.random();
            np.active = true;
            np.x = p.x; np.y = p.y;
            np.vx = this.math.cos(a) * 300; np.vy = this.math.sin(a) * 300;
            np.r = Math.max(3, p.r * 0.55); np.dmg = p.dmg * 0.5;
            np.pierce = 0; np.life = 0.4; np.kind = 'bullet'; np.color = p.color;
            np.rot = a; np.spin = 10; np.homing = st.homing; np.aoe = 0; np.crit = false;
            np.hits.length = 0; np.bounced = 0; np.split = 0; np.trail = 0;
          }
        }
        if (p.bounced > 0 && !off) {
          const t = this.nearestEnemy(p.x, p.y, 340, p.hits[p.hits.length - 1]);
          if (t) {
            p.bounced--;
            const a = this.math.atan2(t.y - p.y, t.x - p.x);
            const sp = this.math.hypot(p.vx, p.vy);
            p.vx = this.math.cos(a) * sp; p.vy = this.math.sin(a) * sp;
            p.hits.length = 0;
            p.life = Math.max(p.life, 0.6);
            dead = false;
          }
        }
        if (dead) p.active = false;
      }
    }
  }

  private explode(x: number, y: number, r: number, dmg: number, color: string, infuse = false) {
    if (this._dmgDepth >= Game.MAX_CASCADE || this.effectBudget <= 0) return;
    this.fx.ring(x, y, r * 0.2, r, 0.3, 6, color);
    this.fx.burst(x, y, 16, color, { spd: r * 3.4, size: 3.4, life: 0.4, drag: 0.84 });
    this.fx.addShake(4);
    this.audio.explode();
    this._dmgDepth++;
    try {
      for (const e of this.enemies) {
        if (!e.active) continue;
        const dx = e.x - x, dy = e.y - y;
        if (this.math.hypot(dx, dy) < r + e.r) {
          const a = this.math.atan2(dy, dx);
          this.damageEnemy(e, dmg, false, this.math.cos(a) * 200, this.math.sin(a) * 200, 1, infuse);
        }
      }
    } finally {
      this._dmgDepth--;
    }
  }

  /* ------------------------------------------------ enemies */

  private dashWakeRadius() {
    return this.stats!.dashWake === 2 ? 125 : 85;
  }

  private updateEBullets(dt: number) {
    const wake = this.dashT > 0 && this.stats!.dashWake ? this.dashWakeRadius() : 0;
    for (let i = 0; i < this.ebullets.length; i++) {
      const b = this.ebullets[i];
      if (!b.active) continue;
      b.life -= dt;
      if (b.kind === 2 && b.life > 3.2) {
        const desired = this.math.atan2(this.py - b.y, this.px - b.x);
        const current = this.math.atan2(b.vy, b.vx);
        const delta = this.math.atan2(this.math.sin(desired - current), this.math.cos(desired - current));
        const angle = current + clamp(delta, -dt * 0.85, dt * 0.85);
        const speed = this.math.hypot(b.vx, b.vy);
        b.vx = this.math.cos(angle) * speed; b.vy = this.math.sin(angle) * speed;
      }
      const oldX = b.x, oldY = b.y;
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.rot += dt * 6;
      if (b.life <= 0 || b.x < -40 || b.x > this.worldW + 40 || b.y < -40 || b.y > this.worldH + 40) { b.active = false; continue; }
      if (wake && segmentDistanceSq(this.px, this.py, oldX, oldY, b.x, b.y) <= wake * wake) {
        b.active = false;
        this.fx.burst(b.x, b.y, 4, '#93c5fd', { spd: 100, life: 0.2 });
        continue;
      }
      const blocker = this.helpers.find((h) => h.active && h.kind === 13 && segmentDistanceSq(h.x, h.y, oldX, oldY, b.x, b.y) < (h.r + b.r) ** 2 && !this.isHelperDisrupted(h));
      if (blocker) { b.active = false; this.fx.burst(b.x, b.y, 3, blocker.color, { spd: 110, life: 0.2 }); continue; }
      const rr = this.pr + b.r;
      if (segmentDistanceSq(this.px, this.py, oldX, oldY, b.x, b.y) <= rr * rr) {
        b.active = false;
        this.hurtPlayer(b.dmg, b.x, b.y);
        this.fx.burst(b.x, b.y, 6, b.color, { spd: 180, size: 2.6, life: 0.25 });
      }
    }
  }

  private eShoot(x: number, y: number, a: number, sp: number, dmg: number, r: number, color: string, kind = 0) {
    const b = this.freeEB();
    if (!b) return;
    b.active = true;
    b.x = x; b.y = y;
    b.vx = this.math.cos(a) * sp; b.vy = this.math.sin(a) * sp;
    b.dmg = dmg; b.r = r; b.color = color; b.kind = kind; b.rot = a;
    b.life = 5;
  }

  private addHazard(x: number, y: number, r: number, dmg: number, delay = 1.1, color = '#ff795d') {
    const h = this.hazards.find((item) => !item.active);
    if (!h) return;
    h.active = true; h.x = clamp(x, r, this.worldW - r); h.y = clamp(y, r, this.worldH - r);
    h.r = r; h.dmg = dmg; h.color = color; h.delay = h.windup = delay; h.life = 0.3;
  }

  private updateHazards(dt: number) {
    for (const h of this.hazards) {
      if (!h.active) continue;
      if (h.delay > 0) {
        h.delay -= dt;
        if (h.delay > 0) continue;
        this.fx.ring(h.x, h.y, h.r * 0.25, h.r, 0.35, 6, h.color);
        this.fx.burst(h.x, h.y, 14, h.color, { spd: 270, size: 3, life: 0.4 });
        this.fx.addShake(4);
        this.audio.explode();
        if (this.math.hypot(this.px - h.x, this.py - h.y) <= h.r + this.pr) this.hurtPlayer(h.dmg, h.x, h.y);
      } else {
        h.life -= dt;
        if (h.life <= 0) h.active = false;
      }
    }
  }

  private updateSpecialEnemy(e: Enemy, dt: number, speed: number, ux: number, uy: number, dist: number) {
    const steer = (desired: number, orbit = 0) => {
      const radial = dist > desired + 35 ? 1 : dist < desired - 35 ? -0.65 : 0;
      const response = Math.min(1, dt * 3.5);
      e.vx += (speed * (ux * radial - uy * orbit) - e.vx) * response;
      e.vy += (speed * (uy * radial + ux * orbit) - e.vy) * response;
    };
    const attackDt = dt * (e.frozen > 0 ? 0.3 : 1);
    const bossRate = e.enraged ? 1.35 : 1;
    switch (e.atk) {
      case 'charge':
      case 'siegeBoss': {
        const boss = e.atk === 'siegeBoss';
        const dashSpeed = boss ? 440 : 510;
        if (e.state === 0) {
          steer(280);
          if (e.atkT <= 0 && dist < 640) {
            e.state = 1; e.windup = boss ? 1.05 : 0.75;
            e.ax = this.math.atan2(uy, ux); e.ay = Math.min(boss ? 450 : 340, dist + 70);
          }
        } else if (e.state === 1) {
          e.vx *= this.math.exp(-dt * 12); e.vy *= this.math.exp(-dt * 12);
          e.windup -= attackDt;
          if (e.windup <= 0) { e.state = 2; e.windup = e.ay / dashSpeed; }
        } else {
          e.vx = this.math.cos(e.ax) * dashSpeed * (e.frozen > 0 ? 0.3 : 1);
          e.vy = this.math.sin(e.ax) * dashSpeed * (e.frozen > 0 ? 0.3 : 1);
          e.windup -= attackDt;
          if (e.windup <= 0) {
            e.state = 0; e.atkT = e.def.atkCd / bossRate; e.vx *= 0.12; e.vy *= 0.12;
            if (boss) {
              this.addHazard(e.x, e.y, 140, e.dmg * 0.8, 0.85, e.def.color);
              if (e.enraged) {
                for (let i = -1; i <= 1; i += 2) this.addHazard(this.px + i * 130, this.py, 76, e.dmg * 0.65, 1.15, e.def.color);
              }
            }
          }
        }
        break;
      }
      case 'skirmish': {
        steer(255, e.id % 2 ? 0.9 : -0.9);
        if (e.atkT <= 0 && dist < 570) {
          e.atkT = e.def.atkCd;
          const aim = this.math.atan2(this.py + this.pvy * 0.2 - e.y, this.px + this.pvx * 0.2 - e.x);
          for (let i = -1; i <= 1; i++) this.eShoot(e.x, e.y, aim + i * 0.14, 230, e.dmg * 0.5, 4.5, e.def.color);
        }
        break;
      }
      case 'bulwark': {
        steer(200);
        const desired = this.math.atan2(uy, ux);
        const delta = this.math.atan2(this.math.sin(desired - e.rot), this.math.cos(desired - e.rot));
        e.rot += clamp(delta, -dt * 0.8, dt * 0.8);
        if (e.atkT <= 0 && dist < 490) {
          e.atkT = e.def.atkCd;
          for (let i = -1; i <= 1; i++) this.eShoot(e.x, e.y, e.rot + i * 0.24, 185, e.dmg * 0.45, 6, e.def.color);
        }
        break;
      }
      case 'homing': {
        steer(330, 0.2);
        if (e.atkT <= 0 && dist < 630) {
          e.atkT = e.def.atkCd;
          const aim = this.math.atan2(uy, ux);
          for (let i = -1; i <= 1; i++) this.eShoot(e.x, e.y, aim + i * 0.38, 170, e.dmg * 0.55, 6.5, e.def.color, 2);
          this.fx.ring(e.x, e.y, e.r, e.r + 20, 0.3, 2, e.def.color);
        }
        break;
      }
      case 'mend': {
        steer(390, -0.25);
        if (e.state === 0 && e.atkT <= 0) { e.state = 1; e.windup = 0.85; }
        if (e.state === 1) {
          e.windup -= attackDt;
          if (e.windup <= 0) {
            e.state = 0; e.atkT = e.def.atkCd;
            let healed = 0;
            for (const ally of this.enemies) {
              if (!ally.active || ally.id === e.id || ally.hp >= ally.maxHp || this.math.hypot(ally.x - e.x, ally.y - e.y) > 230) continue;
              ally.hp = Math.min(ally.maxHp, ally.hp + ally.maxHp * (ally.def.boss ? 0.012 : 0.08));
              this.fx.beam(e.x, e.y, ally.x, ally.y, 2, '#ffb0ce', 0.3);
              if (++healed >= 4) break;
            }
            this.fx.ring(e.x, e.y, e.r, 230, 0.45, 2, e.def.color);
          }
        }
        break;
      }
      case 'mortar': {
        steer(490);
        if (e.atkT <= 0 && dist < 720) {
          e.atkT = e.def.atkCd;
          this.addHazard(this.px + this.pvx * 0.3, this.py + this.pvy * 0.3, 85, e.dmg, 1.25, e.def.color);
          this.fx.ring(e.x, e.y, e.r, e.r + 18, 0.25, 3, e.def.color);
        }
        break;
      }
      case 'prismBoss': {
        if (e.state === 0) {
          steer(340, 0.3);
          if (e.atkT <= 0 && dist < 740) { e.state = 1; e.windup = 1.15; e.ax = this.math.atan2(uy, ux); }
        } else {
          e.vx *= this.math.exp(-dt * 9); e.vy *= this.math.exp(-dt * 9);
          e.windup -= attackDt;
          if (e.state === 1 && e.windup <= 0) {
            e.state = 2; e.windup = 0.22;
            const count = e.enraged ? 5 : 3;
            for (let i = 0; i < count; i++) {
              const a = e.ax + i * Math.PI * 2 / count;
              const x2 = e.x + this.math.cos(a) * 900, y2 = e.y + this.math.sin(a) * 900;
              this.fx.beam(e.x, e.y, x2, y2, 7, e.def.color, 0.22);
              if (segmentDistanceSq(this.px, this.py, e.x, e.y, x2, y2) < (this.pr + 7) ** 2) this.hurtPlayer(e.dmg, e.x, e.y);
            }
            this.fx.addShake(5); this.audio.shoot('beam');
          } else if (e.state === 2 && e.windup <= 0) {
            e.state = 0; e.atkT = e.def.atkCd / bossRate;
          }
        }
        break;
      }
      case 'destroyerBoss': {
        steer(300, -0.3);
        if (!e.disruption && e.atkT <= 0 && dist < 720) {
          e.disruption = destroyerField(this.px, this.py, e.enraged);
        }
        const field = e.disruption;
        if (!field) break;
        if (field.warning > 0) {
          field.warning = Math.max(0, field.warning - attackDt);
          if (field.warning === 0) {
            // A single pulse hurts the player who ignored the warning. The
            // lingering field only suppresses nearby allies, never drains HP.
            this.fx.ring(field.x, field.y, 3, field.radius, .45, 5, e.def.color);
            this.audio.shoot('nova');
            if (fieldContains(field, this.px, this.py, this.pr)) this.hurtPlayer(e.dmg * .75, e.x, e.y);
          }
        } else {
          field.active = Math.max(0, field.active - dt);
          if (!field.active) { e.disruption = undefined; e.atkT = e.def.atkCd / bossRate; }
        }
        break;
      }
      case 'fractalBoss':
      case 'mimicBoss':
      case 'eclipseBoss':
      case 'weaverBoss': {
        steer(e.atk === 'eclipseBoss' ? 270 : e.atk === 'mimicBoss' ? 300 : 360, 0.32);
        if (!e.pattern && e.atkT <= 0 && dist < 720) {
          e.pattern = e.atk === 'eclipseBoss'
            ? eclipsePattern(clamp(this.px - ux * 148, 94, this.worldW - 94), clamp(this.py - uy * 148, 94, this.worldH - 94))
            : e.atk === 'mimicBoss'
              ? mimicPattern(this.px, this.py, this.math.atan2(uy, ux), this.shapeId, e.enraged, this.math)
              : e.atk === 'fractalBoss' ? fractalPattern(this.px, this.py, this.math.atan2(uy, ux), e.enraged, this.math)
              : webPattern(this.px, this.py, this.math.atan2(uy, ux), e.enraged, this.portableMain ? this.math : Math);
          e.state = 1;
          e.windup = e.pattern.duration;
        }
        if (!e.pattern) break;
        e.windup -= attackDt;
        if (e.windup > 0) break;

        const pattern = e.pattern;
        e.pattern = undefined;
        e.state = 0;
        e.atkT = e.def.atkCd / bossRate;
        if (pattern.kind === 'eclipse') {
          const { x, y, inner, outer } = pattern;
          const radius = (inner + outer) / 2;
          this.fx.ring(x, y, radius, radius, 0.35, outer - inner, e.def.color);
          if (e.enraged) this.addHazard(x, y, inner, e.dmg * 0.75, 1.15, e.def.color);
          this.audio.shoot('nova');
        } else if (pattern.kind === 'fractal') {
          for (const tile of pattern.tiles) for (let i=0;i<3;i++){
            const a=tile[i], b=tile[(i+1)%3];
            this.fx.beam(a.x,a.y,b.x,b.y,6,e.def.color,.30);
          }
          this.audio.shoot('nova');
        } else {
          for (const line of pattern.strands) {
            this.fx.beam(line.x1, line.y1, line.x2, line.y2, pattern.width, e.def.color, 0.25);
          }
          this.audio.shoot('beam');
        }
        this.fx.addShake(6);
        if (patternHits(pattern, this.px, this.py, this.pr, this.portableMain ? this.math : Math)) this.hurtPlayer(e.dmg, e.x, e.y);
        break;
      }
      case 'gravityBoss': {
        steer(300, -0.22);
        if (e.atkT <= 0 && dist < 780) {
          e.atkT = e.def.atkCd / bossRate;
          const x = this.px + this.pvx * 0.25, y = this.py + this.pvy * 0.25;
          this.addHazard(x, y, 92, e.dmg, 1.15, e.def.color);
          const count = e.enraged ? 6 : 3;
          for (let i = 0; i < count; i++) {
            const a = e.rot + i * Math.PI * 2 / count;
            this.addHazard(x + this.math.cos(a) * 148, y + this.math.sin(a) * 148, 57, e.dmg * 0.75, 1.65, e.def.color);
          }
        }
        break;
      }
      case 'frostBoss': {
        const phase = this.winterBossPhase || 1;
        steer(e.def.id === EVIL_SANTA.id ? 230 : 190, phase > 1 ? 0.42 : 0.30);
        if (e.atkT <= 0 && dist < 820) {
          const cast = this.winterCasts++;
          const widen = this.winterModifier === 'wider-frost' ? 1.10 : 1;
          if (e.def.id === WINTER_BOSS.id) {
            e.atkT = phase === 1 ? 4.1 : 3.2;
            this.addHazard(this.px, this.py, 69 * widen, e.dmg, 0.94, e.def.color);
            if (phase > 1) {
              // Stagger the flank impacts and leave both perpendicular exits.
              const angle = cast % 2 ? Math.PI / 2 : 0;
              const ax = this.math.cos(angle) * 114, ay = this.math.sin(angle) * 114;
              for (const sign of [-1, 1]) this.addHazard(this.px + sign * ax, this.py + sign * ay,
                52 * widen, e.dmg * 0.8, 1.19, e.def.color);
            }
          } else {
            const pattern = winterBossPattern(e.def.id, phase, cast, e.x, e.y, this.px, this.py, this.pvx, this.pvy);
            e.atkT = pattern.interval;
            for (const hit of pattern.hazards) {
              this.addHazard(hit.x, hit.y, hit.r * widen, e.dmg * hit.scale, hit.delay, e.def.color);
            }
            if (cast > 0 && pattern.minionId) this.summonWinterMinion(e, pattern.minionId);
          }
        }
        break;
      }
      case 'distorterBoss': {
        steer(325, 0.25);
        this.updateDistorter(e, dt);
        if (e.state === 0 && e.atkT <= 0) {
          e.state = 1; e.windup = 0.65; e.ax = this.math.atan2(uy, ux);
          this.fx.ring(e.x, e.y, e.r, e.r + 18, 0.65, 3, e.def.color);
        }
        if (e.state === 1 && (e.windup -= attackDt) <= 0) {
          e.state = 0; e.atkT = e.def.atkCd / bossRate;
          for (let i = -1; i <= 1; i++) this.eShoot(e.x, e.y, e.ax + i * 0.25,
            255, e.dmg * 0.57, 6, e.def.color);
        }
        break;
      }
      case 'tempestBoss': {
        steer(380, 0.52);
        if (e.atkT <= 0 && dist < 820) {
          e.atkT = e.def.atkCd / bossRate;
          e.ax = this.math.atan2(uy, ux);
          e.state = 1;
          e.windup = 0.7;
          this.fx.ring(e.x, e.y, e.r, e.r * 1.8, 0.7, 4, e.def.color);
        }
        if (e.state === 1 && (e.windup -= attackDt) <= 0) {
          e.state = 0;
          const spread = e.enraged ? 4 : 2;
          for (let i = -spread; i <= spread; i++) {
            this.eShoot(e.x, e.y, e.ax + i * 0.16, 345, e.dmg * 0.66, 6, e.def.color);
            if (e.enraged) this.eShoot(e.x, e.y, e.ax + Math.PI + i * 0.16, 255, e.dmg * 0.55, 5, e.def.color);
          }
          this.audio.shoot('bullet');
        }
        break;
      }
      case 'broodBoss': {
        steer(360, 0.18);
        e.auxT -= attackDt * bossRate;
        if (e.auxT <= 0 && dist < 850) {
          e.auxT = 0.4;
          const count = e.enraged ? 4 : 3;
          for (let i = 0; i < count; i++) this.eShoot(e.x, e.y, e.age * 1.2 + i * Math.PI * 2 / count, 155, e.dmg * 0.42, 5, e.def.color, 1);
        }
        if (e.atkT <= 0 && dist < 800) {
          e.atkT = e.def.atkCd / bossRate;
          for (let i = 0; i < (e.enraged ? 3 : 2); i++) {
            const angle = e.rot + i * Math.PI;
            const id = i === 2 ? 'eharrier' : i === 1 ? 'elancer' : 'ecircle';
            this.spawnEnemy(id, e.x + this.math.cos(angle) * 68, e.y + this.math.sin(angle) * 68, 0.65);
          }
          this.fx.ring(e.x, e.y, e.r, e.r + 50, 0.5, 4, e.def.color);
        }
        break;
      }
    }
  }

  private clearDistorter() {
    for (const { enemy, id } of this.distorter?.nodes ?? []) {
      if (enemy.active && enemy.id === id) { enemy.active = false; enemy.hp = 0; }
    }
    this.distorter = null;
  }

  private updateDistorter(e: Enemy, dt: number) {
    const phase = e.hp <= e.maxHp * 0.5 ? 2 : 1;
    const radius = 138;
    if (!this.distorter || this.distorter.id !== e.id) {
      this.clearDistorter();
      const f: NonNullable<Game['distorter']> = this.distorter = { boss: e, id: e.id, nodes: [], cx: clamp(e.x, 170, this.worldW - 170),
        cy: clamp(e.y, 170, this.worldH - 170), phase, clock: 0, angle: -Math.PI / 2, contact: 0 };
      for (let i = 0; i < 3; i++) {
        const angle = f.angle + i * Math.PI * 2 / 3;
        const enemy = this.spawnEnemy(DISTORTER_NODE_ID, f.cx + radius * this.math.cos(angle),
          f.cy + radius * this.math.sin(angle), 1);
        if (enemy) f.nodes.push({ enemy, id: enemy.id });
      }
      return;
    }
    const f = this.distorter;
    if (phase !== f.phase) { f.phase = phase; f.clock = 0; }
    else f.clock = (f.clock + dt) % Game.DISTORTER_CYCLE;
    if (f.phase === 2) {
      f.angle += dt * 0.29;
      for (const [i, { enemy, id }] of f.nodes.entries()) {
        if (!enemy.active || enemy.id !== id) continue;
        const angle = f.angle + i * Math.PI * 2 / 3;
        enemy.x = f.cx + radius * this.math.cos(angle); enemy.y = f.cy + radius * this.math.sin(angle);
      }
    }
    f.contact = Math.max(0, f.contact - dt);
    if (f.contact > 0 || f.clock < Game.DISTORTER_WARNING || f.clock >= Game.DISTORTER_LIVE) return;
    const laneRadius = Game.DISTORTER_LINK_WIDTH + this.pr;
    for (let i = 0; i < f.nodes.length; i++) {
      const a = f.nodes[i];
      if (!a.enemy.active || a.enemy.id !== a.id) continue;
      for (let j = i + 1; j < f.nodes.length; j++) {
        const b = f.nodes[j];
        if (!b.enemy.active || b.enemy.id !== b.id) continue;
        if (segmentDistanceSq(this.px, this.py, a.enemy.x, a.enemy.y, b.enemy.x, b.enemy.y) > laneRadius ** 2) continue;
        f.contact = 0.8;
        this.hurtPlayer(e.dmg * 0.61, e.x, e.y);
        return;
      }
    }
  }

  private updateEnemies(dt: number) {
    const st = this.stats!;
    const slowField = st.slowfield;
    for (let i = 0; i < this.enemies.length; i++) {
      if (this.phase !== 'playing') break;
      const e = this.enemies[i];
      if (!e.active || e.def.id === DISTORTER_NODE_ID) continue;
      const oldX = e.x, oldY = e.y;
      if (e.frozen > 0) { e.frozen -= dt; }
      if (e.cryoFrozen > 0) e.cryoFrozen = Math.max(0, e.cryoFrozen - dt);
      const slowed = (slowField > 0 && this.math.hypot(e.x - this.px, e.y - this.py) < GRAVITY_WELL_RADIUS) ? 1 - slowField : 1;
      const spd = e.speed * slowed * (e.frozen > 0 ? 0.12 : 1);
      const dx = this.px - e.x, dy = this.py - e.y;
      const dist = this.math.hypot(dx, dy) || 1;
      const ux = dx / dist, uy = dy / dist;
      e.rot += e.spin * dt;
      if (e.flash > 0) e.flash -= dt;
      if (e.hitCd > 0) e.hitCd -= dt;
      // elemental DoTs
      if (e.burn > 0) {
        e.burn -= dt;
        e.hp -= this.capWinterPhaseDamage(e, e.burnDps * dt);
        if (this.random() < dt * 8) this.fx.burst(e.x, e.y, 1, '#ff7a45', { spd: 40, size: 2, life: 0.25, drag: 0.9 });
        if (e.hp <= 0) { this.killEnemy(e); continue; }
      }
      if (e.poison > 0) {
        e.poison -= dt;
        e.hp -= this.capWinterPhaseDamage(e, e.poisonDps * dt);
        if (this.random() < dt * 5) this.fx.burst(e.x, e.y, 1, '#a3e635', { spd: 30, size: 2.2, life: 0.3, drag: 0.92 });
        if (e.hp <= 0) { this.killEnemy(e); continue; }
      }
      if (e.marked > 0) e.marked -= dt;
      if (e.voided > 0) e.voided = Math.max(0, e.voided - dt * 0.15);
      if (this.winterMode && e.def.id === WINTER_BOSSES[this.winterBossIndex]?.id) {
        const thresholds = WINTER_HP_PHASES[this.winterBossIndex];
        const gate = thresholds?.[this.winterBossPhase - 1];
        if (gate !== undefined && e.hp <= e.maxHp * gate) {
          this.winterBossPhase++;
          this.winterCasts = 0;
          this.startWinterPhase(e);
        }
      } else if (e.def.boss && !e.enraged && e.hp < e.maxHp * 0.5) {
        e.enraged = true;
        // A phase change starts a fresh warning instead of adding surprise rays
        // to an attack whose telegraph is already about to finish.
        e.state = 0; e.windup = 0; e.atkT = 0.9; e.auxT = 0.8;
        e.pattern = undefined;
        if (e.disruption) { e.disruption.active = 0; e.disruption = undefined; }
        e.vx *= 0.25; e.vy *= 0.25;
        this.fx.ring(e.x, e.y, e.r, e.r * 2.6, 0.65, 5, e.def.color);
        this.banner(tr(this.lang, 'bnr_enraged', { name: enemyName(this.lang, e.def.id, e.def.name) }), 1.8);
      }
      e.atkT -= dt * (e.frozen > 0 ? 0.3 : 1);

      switch (e.atk) {
        case 'melee': {
          e.vx += (ux * spd - e.vx) * Math.min(1, dt * 5);
          e.vy += (uy * spd - e.vy) * Math.min(1, dt * 5);
          break;
        }
        case 'bullets': {
          const want = 240;
          const dir = dist > want + 40 ? 1 : dist < want - 40 ? -1 : 0;
          e.vx += (ux * spd * dir - e.vx) * Math.min(1, dt * 3);
          e.vy += (uy * spd * dir - e.vy) * Math.min(1, dt * 3);
          e.vx += -uy * spd * 0.45 * dt * 3; e.vy += ux * spd * 0.45 * dt * 3;
          if (e.atkT <= 0 && dist < 520) {
            e.atkT = e.def.atkCd;
            const a0 = this.math.atan2(dy, dx);
            for (let s = -1; s <= 1; s++) this.eShoot(e.x, e.y, a0 + s * 0.19, 240, e.dmg * 0.55, 5.5, e.def.color);
            this.fx.burst(e.x, e.y, 4, e.def.color, { spd: 120, size: 2.4, life: 0.22 });
          }
          break;
        }
        case 'laser': {
          const want = 300;
          const dir = dist > want ? 1 : -0.4;
          e.vx += (ux * spd * dir - e.vx) * Math.min(1, dt * 3);
          e.vy += (uy * spd * dir - e.vy) * Math.min(1, dt * 3);
          if (e.state === 0) {
            if (e.atkT <= 0 && dist < 560) { e.state = 1; e.windup = 0.62; e.ax = ux; e.ay = uy; }
          } else if (e.state === 1) {
            e.windup -= dt;
            e.ax += (ux - e.ax) * Math.min(1, dt * 1.6);
            e.ay += (uy - e.ay) * Math.min(1, dt * 1.6);
            if (e.windup <= 0) {
              e.state = 0; e.atkT = e.def.atkCd;
              const range = 900;
              const x2 = e.x + e.ax * range, y2 = e.y + e.ay * range;
              this.fx.beam(e.x, e.y, x2, y2, 6, '#ff9a3c', 0.22);
              this.fx.addShake(2);
              this.audio.shoot('beam');
              if (segDist(this.px, this.py, e.x, e.y, x2, y2) < this.pr + 5) this.hurtPlayer(e.dmg, e.x, e.y);
            }
          }
          break;
        }
        case 'radial': {
          const want = 270;
          const dir = dist > want + 30 ? 1 : dist < want - 30 ? -1 : 0;
          e.vx += (ux * spd * dir - e.vx) * Math.min(1, dt * 3);
          e.vy += (uy * spd * dir - e.vy) * Math.min(1, dt * 3);
          if (e.atkT <= 0 && dist < 620) {
            e.atkT = e.def.atkCd / (e.enraged ? 1.35 : 1);
            const n = e.def.boss ? (e.enraged ? 22 : 16) : 9;
            const off = e.age * 0.7;
            for (let s = 0; s < n; s++) {
              this.eShoot(e.x, e.y, off + (s / n) * Math.PI * 2, 195, e.dmg * 0.45, 6, e.def.color, 1);
            }
            this.fx.ring(e.x, e.y, e.r, e.r + 40, 0.3, 3, e.def.color);
            this.audio.shoot('ring');
          }
          break;
        }
        case 'slam': {
          e.vx += (ux * spd - e.vx) * Math.min(1, dt * 3);
          e.vy += (uy * spd - e.vy) * Math.min(1, dt * 3);
          if (e.state === 0 && e.atkT <= 0 && dist < 170) { e.state = 1; e.windup = 0.75; }
          if (e.state === 1) {
            e.windup -= dt;
            e.vx *= 0.9; e.vy *= 0.9;
            if (e.windup <= 0) {
              e.state = 0; e.atkT = e.def.atkCd;
              const R = 175;
              this.fx.ring(e.x, e.y, 20, R, 0.45, 8, e.def.color);
              this.fx.addShake(11);
              this.fx.burst(e.x, e.y, 26, e.def.color, { spd: 380, size: 4, life: 0.5, drag: 0.85 });
              this.audio.explode();
              if (this.math.hypot(this.px - e.x, this.py - e.y) < R + this.pr) this.hurtPlayer(e.dmg, e.x, e.y);
            }
          }
          break;
        }
        case 'spawn': {
          e.vx += (ux * spd - e.vx) * Math.min(1, dt * 3);
          e.vy += (uy * spd - e.vy) * Math.min(1, dt * 3);
          if (e.atkT <= 0 && dist < 620) {
            e.atkT = e.def.atkCd;
            for (let s = 0; s < 2; s++) {
              const a = this.random() * 6.28;
              this.spawnEnemy('ecircle', e.x + this.math.cos(a) * 30, e.y + this.math.sin(a) * 30, 0.6);
            }
            this.fx.ring(e.x, e.y, e.r, e.r + 34, 0.35, 3, e.def.color);
          }
          break;
        }
        default: {
          this.updateSpecialEnemy(e, dt, spd, ux, uy, dist);
        }
      }

      e.age += dt;
      e.x += e.vx * dt; e.y += e.vy * dt;

      // push off arena walls (skipped while still entering)
      if (e.age > 1.2) {
        const pad = e.r;
        if (e.x < pad) { e.x = pad; e.vx = Math.abs(e.vx); }
        if (e.x > this.worldW - pad) { e.x = this.worldW - pad; e.vx = -Math.abs(e.vx); }
        if (e.y < pad) { e.y = pad; e.vy = Math.abs(e.vy); }
        if (e.y > this.worldH - pad) { e.y = this.worldH - pad; e.vy = -Math.abs(e.vy); }
      } else {
        const pad = e.r + 30;
        if (e.x < -pad) e.x = -pad;
        if (e.x > this.worldW + pad) e.x = this.worldW + pad;
        if (e.y < -pad) e.y = -pad;
        if (e.y > this.worldH + pad) e.y = this.worldH + pad;
      }

      // contact with player
      const cr = e.r + this.pr - 3;
      if (segmentDistanceSq(this.px, this.py, oldX, oldY, e.x, e.y) < cr * cr) {
        if (e.hitCd <= 0) {
          e.hitCd = 0.55;
          this.hurtPlayer(e.dmg, e.x, e.y);
          if (st.thorns > 0) this.damageEnemy(e, st.thorns, false, -ux * 200, -uy * 200);
          const a = this.math.atan2(e.y - this.py, e.x - this.px);
          e.vx += this.math.cos(a) * 210; e.vy += this.math.sin(a) * 210;
        }
      }
    }

    // soft enemy separation (grid-free, sampled)
    for (let i = 0; i < this.enemies.length; i += 1) {
      const a = this.enemies[i];
      if (!a.active || a.def.id === DISTORTER_NODE_ID) continue;
      for (let j = i + 1; j < this.enemies.length; j++) {
        const b = this.enemies[j];
        if (!b.active || b.def.id === DISTORTER_NODE_ID) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const rr = (a.r + b.r) * 0.86;
        const d2 = dx * dx + dy * dy;
        if (d2 < rr * rr && d2 > 0.01) {
          const d = Math.sqrt(d2);
          const push = ((rr - d) / d) * 0.28;
          a.x -= dx * push; a.y -= dy * push;
          b.x += dx * push; b.y += dy * push;
        }
      }
    }
  }

  private _dmgDepth = 0;
  private static readonly MAX_CASCADE = 4;

  private nearestNotIn(x: number, y: number, max: number, set: Set<number>): Enemy | null {
    let best: Enemy | null = null;
    let bd = max * max;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.active || e.hp <= 0 || set.has(e.id)) continue;
      const dx = e.x - x, dy = e.y - y;
      const d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  private damageEnemy(e: Enemy, dmg: number, crit: boolean, kx: number, ky: number, chainDepth = 0, infuse = false, toxicCloud = false) {
    if (this.phase === 'dead' || !e.active || e.hp <= 0 || !Number.isFinite(dmg) || dmg <= 0) return;
    if (chainDepth > 0 && this.effectBudget-- <= 0) return;
    if (e.def.id === DISTORTER_NODE_ID) {
      e.hp = Math.max(0, e.hp - dmg);
      e.flash = 0.14;
      if (e.hp === 0) this.killEnemy(e);
      return;
    }
    const st = this.stats!;
    const primary = chainDepth === 0;
    const elemental = primary || infuse;
    const sourceId = e.id, sourceX = e.x, sourceY = e.y;
    let d = dmg;
    if (st.closeQuarters && (e.x - this.px) ** 2 + (e.y - this.py) ** 2 <= 150 ** 2) d *= 1 + st.closeQuarters;
    if (primary) {
      if (e.hp >= e.maxHp) d *= 1 + st.openingHit;
      if (e.hp / e.maxHp < 0.35) d *= 1 + st.exec;
      if (e.r >= 21) d *= 1 + st.giant;
      if (e.r <= 14) d *= 1 + st.swarm;
      if (e.marked > 0) d *= 1.25;
      if (e.voided > 0) d *= 1 + 0.12 * e.voided;
      if (e.burn > 0) d *= 1 + st.combustion;
      if (e.frozen > 0) d *= 1 + st.shatter;
    }
    if (e.def.boss) d *= 1 + st.bossHunter;
    if (primary && e.atk === 'bulwark' && this.math.hypot(kx, ky) > 0) {
      const incoming = (kx * this.math.cos(e.rot) + ky * this.math.sin(e.rot)) / this.math.hypot(kx, ky);
      if (incoming < -0.35) d *= 0.35;
    }
    d = this.capWinterPhaseDamage(e, this.adminHit ? e.hp : d);
    if (d <= 0) return;
    const dealt = Math.min(e.hp, d);
    e.hp -= d;
    e.flash = 0.14;
    e.vx += kx; e.vy += ky;
    if (st.leech > 0) this.hp = Math.min(this.maxHp, this.hp + dealt * st.leech);
    if (elemental && st.fire > 0) {
      e.burn = Math.max(e.burn, (1.6 + st.fire * 0.5) * st.firedmg);
      e.burnDps = Math.max(e.burnDps, d * 0.18 * st.firedmg * st.fire);
      this.fx.burst(e.x, e.y, 2, '#ff7a45', { spd: 80, size: 2.2, life: 0.25 });
    }
    if (elemental && (st.frost > 0 || st.freeze > 0)) {
      const chance = Math.min(0.85, 0.22 * (st.frost || 0) * st.frostpow + (st.freeze || 0));
      if (this.random() < chance) {
        const duration = (0.7 + 0.35 * Math.max(1, st.frost) * st.frostpow) * (e.def.boss ? 0.4 : 1);
        e.frozen = Math.max(e.frozen, duration);
        this.fx.burst(e.x, e.y, 3, '#7dd3fc', { spd: 90, size: 2.4, life: 0.3 });
      }
    }
    if (elemental && st.poison > 0) {
      e.poison = Math.max(e.poison, 2.4 + st.poison * 0.6);
      e.poisonDps = Math.max(e.poisonDps, d * 0.12 * st.poison * st.poisonMul);
    }
    if (primary && st.voidMark > 0) {
      e.voided = Math.min(5, e.voided + 0.5 * st.voidMark);
    }
    if (primary && st.mark > 0 && e.marked <= 0) {
      e.marked = 3.5;
      this.fx.ring(e.x, e.y, e.r, e.r + 18, 0.3, 2, '#ffe066');
    }
    if (crit) {
      this.fx.text(e.x, e.y - e.r - 6, Math.round(d).toString(), '#ffe066', 17);
      this.fx.burst(e.x, e.y, 7, '#ffe066', { spd: 240, size: 3, life: 0.3 });
      this.fx.addShake(2.4);
    } else if (d >= 24) {
      this.fx.text(e.x, e.y - e.r - 4, Math.round(d).toString(), '#ffffff', 13);
    }
    this.audio.hit();
    const sourceFrozen = e.frozen;
    if (e.hp <= 0) this.killEnemy(e, toxicCloud);

    // Secondary hits cannot start fresh proc trees. Each lightning cast visits
    // an enemy only once, and all secondary work shares a bounded frame budget.
    if (!elemental) return;
    if (primary && st.explode > 0 && this.random() < 0.15 * st.explode) this.explode(sourceX, sourceY, 46 * st.aoe, d * 0.6, '#ffb347');
    if (st.shock > 0 || st.chainhit > 0) {
      const visited = new Set<number>([sourceId]);
      const jumps = Math.min(8, st.shock + st.chainhit + st.heptagonRelay);
      const range = (180 + 30 * st.shockpow) * st.chainRange;
      let x = sourceX, y = sourceY;
      let frozenArc = this.canExtendFrozenJump(sourceFrozen);
      for (let i = 0; i < jumps && this.effectBudget > 0; i++) {
        const next = this.nearestNotIn(x, y, range * (frozenArc ? FROZEN_JUMP_MULTIPLIER : 1), visited);
        if (!next) break;
        visited.add(next.id);
        const nx = next.x, ny = next.y;
        this.fx.lightning(x, y, nx, ny, frozenArc ? '#9ceaff' : '#c4b5fd');
        const power = d * 0.45 * st.shockpow * (1 + st.heptagonCharge * 0.15) * this.math.pow(0.75, i);
        frozenArc = this.canExtendFrozenJump(next.frozen);
        this.damageEnemy(next, power, false, 0, 0, 1);
        x = nx; y = ny;
      }
    }
  }

  private canExtendFrozenJump(frozen: number) {
    return this.elementalPairRules && frozen > 0 && !!this.owned.shock && !!(this.owned.frost || this.owned.freeze);
  }

  private updateToxicClouds() {
    this.toxicClouds = this.toxicClouds.filter(cloud => this.elapsed < cloud.expires);
    for (const cloud of this.toxicClouds) {
      if (this.elapsed < cloud.nextTick) continue;
      cloud.nextTick += TOXIC_CLOUD_INTERVAL;
      if (!this.owned.fire || !this.owned.poison) continue;
      for (const e of this.enemies) {
        if (this.effectBudget <= 0) return;
        if (!e.active || (e.x - cloud.x) ** 2 + (e.y - cloud.y) ** 2 > (TOXIC_CLOUD_RADIUS + e.r) ** 2) continue;
        this.damageEnemy(e, cloud.power, false, 0, 0, 1, false, true);
      }
    }
  }

  private killEnemy(enemy: Enemy, toxicCloud = false) {
    if (!enemy.active) return;
    if (enemy.def.id === DISTORTER_NODE_ID) {
      enemy.active = false;
      enemy.hp = 0;
      this.fx.burst(enemy.x, enemy.y, 10, enemy.def.color, { spd: 150, size: 3.1, life: 0.26 });
      return;
    }
    if (this.distorter?.boss === enemy) this.clearDistorter();

    // Snapshot before freeing the pool slot: death effects can spawn new foes.
    const e = { ...enemy };
    if (enemy.disruption) { enemy.disruption.active = 0; enemy.disruption = undefined; }
    enemy.active = false;
    enemy.hp = 0;
    const st = this.stats!;
    if (this.elementalPairRules && !toxicCloud && this.owned.fire && this.owned.poison &&
        e.burn > 0 && e.poison > 0 && e.poisonDps > 0) {
      if (this.toxicClouds.length >= MAX_TOXIC_CLOUDS) this.toxicClouds.shift();
      this.toxicClouds.push({ x: e.x, y: e.y, power: e.poisonDps * .35,
        expires: this.elapsed + TOXIC_CLOUD_SECONDS, nextTick: this.elapsed + .25 });
    }
    this.kills++;
    const comboMul = 1 + this.comboScoreBonus;
    const gain = e.score * comboMul * st.scoreMul * this.adminMultiplier;
    this.score += gain;
    this.combo++;
    this.comboT = 2.1 * (1 + st.comboPow * 0.5);
    if (this.combo > this.bestCombo) this.bestCombo = this.combo;

    this.fx.burst(e.x, e.y, e.def.boss ? 60 : 8 + Math.floor(e.r * 0.5), e.def.color, {
      spd: 220 + e.r * 8, size: 2 + e.r * 0.16, life: 0.5, sides: e.sides,
    });
    this.fx.ring(e.x, e.y, e.r * 0.4, e.r * 2.3, 0.28, 3, e.def.color);
    if (e.def.boss) {
      if (this.buildMode && !this.buildTokenHeld && !this.buildTokenDrop && this.campaignBossIds.includes(e.def.id)) {
        this.buildTokenDrop = { x: e.x, y: e.y };
      }
      this.fx.addShake(24);
      this.fx.doFlash('#ffffff', 0.5, 0.35);
      this.fx.hitStop = 0.14;
      this.audio.explode();
      this.banner(tr(this.lang, 'bnr_bossDown', { name: enemyName(this.lang, e.def.id, e.def.name) }), 1.8);
      for (const b of this.ebullets) b.active = false;
      for (const h of this.hazards) h.active = false;
    } else {
      this.fx.addShake(Math.min(4, 1 + e.r * 0.08));
      this.audio.kill();
    }
    if (this.rewardAmount(gain) >= 60) this.fx.text(e.x, e.y - e.r - 10, '+' + Math.round(this.rewardAmount(gain)), '#7dfcd6', 14);

    // Loot: green XP + heal orbs drop only sometimes, never from every foe.
    if (e.def.boss) {
      // bosses always shower loot
      const shards = 10;
      const per = (e.xp * st.xpMul) / shards;
      for (let i = 0; i < shards; i++) {
        const a = (i / shards) * Math.PI * 2;
        this.dropPickup(e.x + this.math.cos(a) * 22, e.y + this.math.sin(a) * 22, per, false);
      }
      for (let i = 0; i < 3; i++) this.dropPickup(e.x + this.range(-34, 34), e.y + this.range(-34, 34), 0, true);
    } else {
      // XP orb: ~38% of kills, carries the enemy's full XP value
      if (this.random() < 0.38) this.dropPickup(e.x, e.y, e.xp * st.xpMul, false);
      // Heal orb: rare, slightly more likely from bigger shapes
      const healChance = 0.038 + Math.min(0.05, e.r * 0.0016);
      if (this.random() < healChance) this.dropPickup(e.x, e.y, 0, true);
    }

    if (st.regenkill > 0) this.hp = Math.min(this.maxHp, this.hp + st.regenkill);
    if (st.deathbomb > 0) this.explode(e.x, e.y, 60 * st.deathbomb * st.aoe, e.maxHp * 0.18 + 8, '#ff9a3c');

    if (e.def.id === 'epentagon') {
      for (let i = 0; i < 2; i++) {
        const a = this.random() * 6.28;
        this.spawnEnemy('ecircle', e.x + this.math.cos(a) * 20, e.y + this.math.sin(a) * 20, 0.7);
      }
    }

    if (this.winterMode) {
      if (e.def.id === WINTER_BOSSES[this.winterBossIndex]?.id) {
        const value = WINTER_BOSS_VALUES[this.winterBossIndex];
        this.winterBossesDefeated++;
        this.winterBossDefeated = this.winterBossesDefeated === WINTER_BOSSES.length;
        this.winterBossPhase = 0;
        for (let i = 0; i < WINTER_BOSS_CRYSTALS; i++) {
          const a = i * Math.PI * 2 / WINTER_BOSS_CRYSTALS;
          this.dropWinterCrystal(e.x + this.math.cos(a) * 43, e.y + this.math.sin(a) * 43, value);
        }
        if (!this.winterBossDefeated) {
          this.winterBossIndex = this.winterBossesDefeated;
          this.nextWinterBoss = Math.max(this.elapsed + WINTER_BOSS_BREAK, WINTER_BOSS_TIMES[this.winterBossIndex]);
        }
      } else if (!e.def.boss && ++this.winterMobKills % WINTER_KILLS_PER_CRYSTAL === 0) {
        this.dropWinterCrystal(e.x, e.y, this.winterBossesDefeated >= 2 ? 16 : this.winterBossesDefeated === 1 ? 13 : 10);
      }
    } else if (e.def.boss) {
      this.defeatedBosses.add(e.def.id);
      if (!this.guideOnly && this.riftRules && !this.riftStatus && this.defeatedBosses.size === 1 && this.campaignBossIds.includes(e.def.id)) this.offerRift();
    }
  }

  private dropPickup(x: number, y: number, v: number, heal: boolean) {
    for (let i = 0; i < this.pickups.length; i++) {
      const p = this.pickups[i];
      if (p.active) continue;
      p.active = true; p.x = x; p.y = y; p.v = v; p.heal = heal; p.life = 17;
      const a = this.random() * 6.28;
      p.vx = this.math.cos(a) * this.range(30, 110); p.vy = this.math.sin(a) * this.range(30, 110);
      return;
    }
  }

  private capWinterPhaseDamage(e: Enemy, amount: number) {
    if (!this.winterMode || e.def.id !== WINTER_BOSSES[this.winterBossIndex]?.id) return amount;
    // Large hits reach the next phase; they do not skip its encounter.
    const gate = WINTER_HP_PHASES[this.winterBossIndex]?.[this.winterBossPhase - 1];
    return gate === undefined ? amount : Math.min(amount, Math.max(0, e.hp - e.maxHp * gate));
  }

  private summonWinterMinion(boss: Enemy, id: string, newPhase = false) {
    if (!WINTER_MINION_DEFS[id]) return;
    const minions = this.enemies.filter(e => e.active && WINTER_MINION_DEFS[e.def.id]);
    if (minions.length >= 5) {
      // A new phase always introduces its own summon without exceeding the cap.
      // An older summon retreats without dropping loot or awarding a kill.
      const retreat = newPhase && minions.find(e => e.def.id !== id);
      if (!retreat) return;
      retreat.active = false;
    }
    const angle = boss.rot + Math.PI * 0.5;
    this.spawnEnemy(id, boss.x + this.math.cos(angle) * 86, boss.y + this.math.sin(angle) * 86, 1);
    this.fx.ring(boss.x, boss.y, 26, 105, .52, 4, '#a7f3ff');
  }

  private startWinterPhase(e: Enemy, arrival = false) {
    e.atkT = arrival ? 1.1 : .86;
    e.vx *= .32;
    e.vy *= .32;
    if (!arrival) {
      // Clear any still-pending marks at the transition before the new casts.
      for (const hazard of this.hazards) hazard.active = false;
      this.fx.ring(e.x, e.y, e.r, e.r * 2.6, .65, 5, e.def.color);
      this.banner(tr(this.lang, 'bnr_enraged', { name: enemyName(this.lang, e.def.id, e.def.name) }), 1.8);
    }
    if (e.def.id === EVIL_SANTA.id) this.summonWinterMinion(e, WINTER_MINIONS[this.winterBossPhase - 1], true);
  }

  private dropWinterCrystal(x: number, y: number, value: number) {
    this.winterDrops.push({ x: clamp(x, 22, this.worldW - 22), y: clamp(y, 22, this.worldH - 22), value });
  }

  private canActivateCursedBeacon() {
    const b = this.cursedBeacon;
    if (!this.beaconRules || !b || b.started !== null || this.elapsed >= b.expires ||
        this.phase !== 'playing' || this.buildTokenHeld || this.buildTokenDrop) return false;
    return (this.px - b.x) ** 2 + (this.py - b.y) ** 2 <= 100 ** 2;
  }

  activateCursedBeacon(): boolean {
    if (!this.canActivateCursedBeacon()) return false;
    const b = this.cursedBeacon!;
    b.started = this.elapsed;
    b.expires = this.elapsed + 20;
    this.fx.ring(b.x, b.y, 22, 105, .52, 4, '#df9bff');
    this.push();
    return true;
  }

  private updateCursedBeacon() {
    const t = this.elapsed;
    const b = this.cursedBeacon;
    if (b) {
      if (t >= b.expires) {
        this.cursedBeacon = null;
        if (b.started !== null && this.hp > 0) this.completedCursedBeacons++;
        if (b.started !== null && !this.buildTokenHeld && !this.buildTokenDrop) {
          this.buildTokenHeld = true;
          this.buildTokenSerial++;
          this.fx.ring(this.px, this.py, 22, 105, .52, 4, '#ae9bff');
          this.banner(this.lang === 'ru' ? 'Жетон замены получен' : 'Replacement token earned', 2);
          this.audio.buy();
        }
        this.push();
        return;
      }
      if (b.started !== null && b.pulses < 4 && t - b.started >= 1 + b.pulses * 5) {
        const count = this.endless ? 5 : 3 + (b.pulses >= 2 ? 1 : 0);
        const turn = b.pulses++ * 1.24;
        for (let i = 0; i < count; i++) {
          const a = turn + i * (2 * Math.PI / count);
          const x = this.px + this.math.cos(a) * 350;
          const y = this.py + this.math.sin(a) * 350;
          this.spawnEnemy(i % 2 ? 'etriangle' : 'esquare', x, y, 1.12);
          this.fx.ring(clamp(x, 0, this.worldW), clamp(y, 0, this.worldH), 10, 52, .48, 3, '#d48aff');
        }
      }
      return;
    }
    // Keep an offered 22s + 20s challenge away from campaign boss spawns.
    // Entering/leaving the prompt itself never consumes the combat RNG.
    if (t < this.nextCurseAt || this.buildTokenHeld || this.buildTokenDrop ||
        this.bossT - t < 43 || this.enemies.some(e => e.active && e.def.boss)) return;
    const offset = this.px < this.worldW / 2 ? 150 : -150;
    this.cursedBeacon = {
      x: clamp(this.px + offset, 90, this.worldW - 90),
      y: clamp(this.py - 38, 90, this.worldH - 90),
      expires: t + 22, started: null, pulses: 0,
    };
    this.nextCurseAt = t + 95;
    this.push();
  }

  private updateBuildTokenDrop() {
    const drop = this.buildTokenDrop;
    if (!drop || (this.px - drop.x) ** 2 + (this.py - drop.y) ** 2 > (this.pr + BUILD_TOKEN_RADIUS) ** 2) return;
    this.buildTokenHeld = true;
    this.buildTokenSerial++;
    this.buildTokenDrop = null;
    this.fx.ring(drop.x, drop.y, 8, 41, 0.35, 3, '#a78bfa');
    this.push();
  }

  private updateWinterDrops() {
    for (let i = this.winterDrops.length - 1; i >= 0; i--) {
      const crystal = this.winterDrops[i];
      // A physical pickup: no reward just for killing, and no long-range magnet.
      const reach = this.winterModifier === 'close-crystals' ? 9 : 12;
      if (this.math.hypot(this.px - crystal.x, this.py - crystal.y) > this.pr + reach) continue;
      this.winterDrops.splice(i, 1);
      this.winterCrystals += crystal.value;
      this.fx.ring(crystal.x, crystal.y, 8, 33, 0.28, 3, '#b7f3ff');
      this.fx.text(crystal.x, crystal.y - 14, '+' + crystal.value + ' ◇', '#b7f3ff', 13);
    }
  }

  private updatePickups(dt: number) {
    const st = this.stats!;
    const pr = st.pickup;
    for (let i = 0; i < this.pickups.length; i++) {
      const p = this.pickups[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; continue; }
      const dx = this.px - p.x, dy = this.py - p.y;
      const d = this.math.hypot(dx, dy) || 1;
      if (d < pr) {
        const k = 1 - d / pr;
        const acc = 700 + k * k * 3800;
        p.vx += (dx / d) * acc * dt;
        p.vy += (dy / d) * acc * dt;
      }
      p.vx *= this.math.pow(0.92, dt * 60); p.vy *= this.math.pow(0.92, dt * 60);
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (d < this.pr + 8) {
        p.active = false;
        if (p.heal) {
          this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.12 * (1 + st.fieldMedicine));
          this.fx.text(this.px, this.py - 28, '+' + tr(this.lang, 'hp'), '#7dfcd6', 15);
          this.fx.ring(this.px, this.py, 10, 50, 0.3, 3, '#7dfcd6');
        } else {
          this.gainXP(p.v);
          if (p.v >= 30) {
            this.fx.text(this.px, this.py - 30, '+' + Math.round(p.v) + ' ' + tr(this.lang, 'xpShort'), '#5ef07a', 14);
            this.fx.ring(this.px, this.py, 8, 44, 0.26, 3, '#5ef07a');
          }
        }
        this.fx.burst(p.x, p.y, 3, p.heal ? '#8affc0' : '#5ef07a', { spd: 110, size: 2.4, life: 0.24 });
        this.audio.pickup();
      }
    }
  }

  private gainXP(v: number) {
    this.xp += v;
    this.score += v * 2 * this.stats!.scoreMul * this.adminMultiplier;
    while (this.xp >= this.xpNeed) {
      this.xp -= this.xpNeed;
      this.level++;
      this.xpNeed = Math.floor(8 + this.level * 4.5 + this.math.pow(this.level, 1.6));
      this.levelUp();
    }
  }

  private levelUp() {
    this.audio.levelUp();
    this.fx.ring(this.px, this.py, 14, 230, 0.6, 6, '#ffe066');
    this.fx.burst(this.px, this.py, 30, '#ffe066', { spd: 330, size: 3.4, life: 0.7 });
    this.fx.doFlash('#ffe066', 0.22, 0.24);
    this.fx.addShake(5);
    this.hp = Math.min(this.maxHp, this.hp + this.maxHp * (0.06 + this.stats!.levelRepair));
    if (this.stats!.xpwave > 0) {
      for (let i = 0; i < 6 * this.stats!.xpwave; i++) {
        const a = this.random() * 6.28;
        this.dropPickup(this.px, this.py, 1.5 * this.stats!.xpMul, false);
        void a;
      }
    }
    if (this.phase === 'levelup') { this.pendingLevels++; return; }
    this.rollChoices();
    if (this.choices.length === 0) {
      if (!this.buildMode) this.score += 250 * this.stats!.scoreMul * this.adminMultiplier;
      return;
    }
    this.phase = 'levelup';
    this.push();
  }

  /* ------------------------------------------------ orbitals / helpers / mines */

  private rebuildOrbitals() {
    const st = this.stats!;
    const wantBlades = this.weapons.includes('blades') ? 2 + (this.weapons[0] === 'blades' ? st.barrels : 0) : 0;
    const wantGuards = Math.floor(st.orbit);
    const total = wantBlades + wantGuards;
    let count = 0;
    for (const o of this.orbitals) {
      if (count >= total) { o.active = false; continue; }
      o.active = true;
      if (count < wantBlades) {
        o.kind = 1; o.r = 13 * st.psize; o.dist = 78;
        o.dmg = WEAPONS.blades.dmg * st.dmg * 1.1 * st.orbitDmg;
        o.color = this.elementalColor(WEAPONS.blades.color);
      } else {
        o.kind = 0; o.r = 11; o.dist = 100;
        o.dmg = 9 * st.dmg * st.orbitDmg;
        o.color = this.elementalColor('#7dd3fc');
      }
      count++;
    }
  }

  private updateOrbitals(dt: number) {
    const st = this.stats!;
    let base = this.elapsed * 2.1 * st.orbitSpd;
    let idx = 0;
    for (const o of this.orbitals) {
      if (!o.active) continue;
      idx++;
      o.angle = base + (idx / 6) * Math.PI * 2 + idx * 0.4;
      o.spin += dt * 12;
      o.x = 0; o.y = 0;
      const ox = this.px + this.math.cos(o.angle) * o.dist;
      const oy = this.py + this.math.sin(o.angle) * o.dist;
      o.x = ox; o.y = oy;
      void dt;
      for (const e of this.enemies) {
        if (!e.active || e.hitCd > 0) continue;
        const dx = e.x - ox, dy = e.y - oy;
        const rr = e.r + o.r;
        if (dx * dx + dy * dy <= rr * rr) {
          e.hitCd = 0.28;
          const a = this.math.atan2(dy, dx);
          this.damageEnemy(e, o.dmg, this.random() < st.crit, this.math.cos(a) * 180 * st.knock, this.math.sin(a) * 180 * st.knock);
          this.fx.burst(ox, oy, 3, o.color, { spd: 150, size: 2.4, life: 0.22 });
        }
      }
    }
  }

  private updateHelpers(dt: number) {
    const st = this.stats!;
    // ---- ensure desired permanent helpers exist ----
    // kind map:
    // 0 turret, 1 basic drone, 2 companion,
    // 3 laser drone, 4 frost drone, 5 fire drone, 6 shock drone,
    // 7 heal drone, 8 shield drone, 9 sniper, 10 flamethrower,
    // 11 beacon, 12 wolf, 13 golem, 14 prism, 15 collector, 16 mortar
    const wants: { kind: number; n: number; r: number; dmg: number; col: string }[] = [
      { kind: 1,  n: Math.floor(st.drones),      r: 9,  dmg: 7 * st.droneDmg, col: '#8ef7ff' },
      { kind: 2,  n: Math.floor(st.companion),   r: 13 * st.companionDmg, dmg: 12 * st.companionDmg, col: '#7dfcd6' },
      { kind: 3,  n: Math.floor(st.laserDrone),  r: 10, dmg: 11 * st.droneDmg, col: '#5ce1ff' },
      { kind: 4,  n: Math.floor(st.frostDrone),  r: 9,  dmg: 6 * st.droneDmg,  col: '#7dd3fc' },
      { kind: 5,  n: Math.floor(st.fireDrone),   r: 9,  dmg: 7 * st.droneDmg,  col: '#ff7a45' },
      { kind: 6,  n: Math.floor(st.shockDrone),  r: 9,  dmg: 8 * st.droneDmg,  col: '#c4b5fd' },
      { kind: 7,  n: Math.floor(st.healDrone),   r: 10, dmg: 0,                 col: '#6ee7b7' },
      { kind: 8,  n: Math.floor(st.shieldDrone), r: 11, dmg: 0,                 col: '#7dd3fc' },
      { kind: 12, n: Math.floor(st.wolf),        r: 12, dmg: 14 * st.companionDmg, col: '#fb923c' },
      { kind: 13, n: Math.floor(st.golem),       r: 18, dmg: 18 * st.companionDmg, col: '#a8a29e' },
      { kind: 15, n: st.tractorDrone,            r: 10, dmg: 0,                 col: '#a7f36a' },
      { kind: 16, n: st.mortarDrone,             r: 12, dmg: 24 * st.droneDmg, col: '#fb7185' },
      { kind: 14, n: Math.floor(st.prism),       r: 10, dmg: 10 * st.droneDmg,  col: '#fde047' },
    ];
    for (const w of wants) {
      let have = 0;
      for (const h of this.helpers) {
        if (!h.active || h.kind !== w.kind) continue;
        h.dmg = w.dmg; h.r = w.r;
        if (have++ >= w.n) h.active = false;
      }
      for (let i = have; i < w.n; i++) {
        const h = this.freeHelper();
        if (!h) break;
        h.active = true; h.kind = w.kind; h.r = w.r; h.life = Infinity; h.cd = this.range(0, 0.6);
        h.dmg = w.dmg; h.color = w.col; h.x = this.px + this.range(-20, 20); h.y = this.py + this.range(-20, 20);
        h.vx = h.vy = 0; h.rot = 0;
      }
    }
    // drop temporary turrets / snipers / flamethrowers / beacons periodically
    if (st.sniper > 0) {
      this.sniperT -= dt;
      if (this.sniperT <= 0) {
        this.sniperT = 20;
        for (let i = 0; i < st.sniper; i++) {
          const h = this.freeHelper(); if (!h) break;
          const a = this.random() * 6.28;
          h.active = true; h.kind = 9; h.r = 12; h.life = 20; h.color = '#e2e8f0';
          h.x = clamp(this.px + this.math.cos(a) * 70, 20, this.worldW - 20);
          h.y = clamp(this.py + this.math.sin(a) * 70, 20, this.worldH - 20);
          h.cd = 0; h.dmg = 22 * st.droneDmg; h.rot = 0;
          this.fx.ring(h.x, h.y, 4, 28, 0.35, 3, '#e2e8f0');
        }
      }
    }
    if (st.flamethrower > 0) {
      this.flameT -= dt;
      if (this.flameT <= 0) {
        this.flameT = 16;
        for (let i = 0; i < st.flamethrower; i++) {
          const h = this.freeHelper(); if (!h) break;
          const a = this.random() * 6.28;
          h.active = true; h.kind = 10; h.r = 14; h.life = 14; h.color = '#ff7a45';
          h.x = clamp(this.px + this.math.cos(a) * 55, 20, this.worldW - 20);
          h.y = clamp(this.py + this.math.sin(a) * 55, 20, this.worldH - 20);
          h.cd = 0; h.dmg = 9 * st.droneDmg; h.rot = 0;
          this.fx.ring(h.x, h.y, 4, 28, 0.35, 3, '#ff7a45');
        }
      }
    }
    if (st.beacon > 0) {
      this.beaconT -= dt;
      if (this.beaconT <= 0) {
        this.beaconT = 22;
        for (let i = 0; i < st.beacon; i++) {
          const h = this.freeHelper(); if (!h) break;
          const a = this.random() * 6.28;
          h.active = true; h.kind = 11; h.r = 16; h.life = 18; h.color = '#fde047';
          h.x = clamp(this.px + this.math.cos(a) * 80, 20, this.worldW - 20);
          h.y = clamp(this.py + this.math.sin(a) * 80, 20, this.worldH - 20);
          h.cd = 0; h.dmg = 0; h.rot = 0;
          this.fx.ring(h.x, h.y, 6, 40, 0.4, 3, '#fde047');
        }
      }
    }

    // One arena-local reference. Death/phase change invalidates it immediately.
    const interference = this.disruptionField;
    const blocked = (h: Helper) => isDisrupted(interference, h.x, h.y);
    // Let cooldowns become ready, but never stack missed actions.
    const stopAction = (h: Helper) => { if (!blocked(h)) return false; h.cd = Math.max(0, h.cd); return true; };
    // Snapshot only beacons that survive this tick. Shared aura selection
    // must not depend on the ordering of turrets and beacons in the pool.
    const perimeterBeacons = this.evolutionRules && hasEvolution('defense-perimeter', this.owned)
      ? this.helpers.filter(h => h.active && h.kind === 11 && h.life > dt && !blocked(h) &&
          (h.x - this.px) ** 2 + (h.y - this.py) ** 2 < BEACON_AURA_RADIUS ** 2)
      : [];
    // Use positions before updating any helper so pool order cannot change
    // whose position is used for cover fire.
    const coverGolems = this.evolutionRules && hasEvolution('cover-fire', this.owned)
      ? this.helpers.filter(h => h.active && h.kind === 13 && !blocked(h)).map(h => ({ x: h.x, y: h.y })) : [];
    // ---- tick helpers ----
    let orbitIdx = 0;
    let nearBeacon = false;
    for (const h of this.helpers) {
      if (!h.active) continue;
      // temporary helpers expire
      if (h.kind === 0 || h.kind === 9 || h.kind === 10 || h.kind === 11) {
        h.dmg = (h.kind === 9 ? 22 : h.kind === 11 ? 0 : 9) * st.droneDmg;
        h.life -= dt;
        if (h.life <= 0) {
          h.active = false;
          this.fx.burst(h.x, h.y, 8, h.kind === 10 ? '#ff7a45' : '#fbbf24', { spd: 140, size: 3, life: 0.35 });
          continue;
        }
      }

      // Orbiting drones
      if ([1, 3, 4, 5, 6, 7, 8, 14, 15, 16].includes(h.kind)) {
        orbitIdx++;
        const a = this.elapsed * 1.5 * st.orbitSpd + orbitIdx * 0.9;
        const R = 50 + (orbitIdx % 3) * 16 + (h.kind === 14 ? 20 : 0);
        const tx = this.px + this.math.cos(a) * R, ty = this.py + this.math.sin(a) * R;
        h.x += (tx - h.x) * Math.min(1, dt * 8);
        h.y += (ty - h.y) * Math.min(1, dt * 8);
        h.rot = a;
        h.cd -= dt * st.droneRate;
        if (stopAction(h)) continue;

        if (h.kind === 15) {
          if (h.cd > 0) continue;
          h.cd = 2.4;
          let pulled = 0;
          if (this.evolutionRules && this.hp <= this.maxHp * MEDEVAC_HP_FRACTION &&
              hasEvolution('medevac', this.owned)) {
            let closest: Pickup | null = null;
            let closestDistance = Infinity;
            for (const p of this.pickups) {
              if (!p.active || !p.heal) continue;
              const distance = this.math.hypot(this.px - p.x, this.py - p.y);
              if (distance <= st.pickup || distance > st.pickup + 260 || distance >= closestDistance) continue;
              closest = p; closestDistance = distance;
            }
            if (closest) {
              // The ordinary pull budget includes this item; healing still
              // requires physical collection through updatePickups.
              closest.vx = (this.px - closest.x) / closestDistance * 980;
              closest.vy = (this.py - closest.y) / closestDistance * 980;
              this.fx.beam(h.x, h.y, closest.x, closest.y, 1.5, '#8affc0', 0.22);
              pulled++;
            }
          }
          for (const p of this.pickups) {
            if (!p.active || p.heal) continue;
            const dx = this.px - p.x, dy = this.py - p.y;
            const distance = this.math.hypot(dx, dy);
            if (distance <= st.pickup || distance > st.pickup + 260) continue;
            p.vx = dx / distance * 980;
            p.vy = dy / distance * 980;
            this.fx.beam(h.x, h.y, p.x, p.y, 1.5, h.color, 0.22);
            if (++pulled === 4) break;
          }
        } else if (h.kind === 16) {
          if (h.cd > 0) continue;
          let target = this.nearestEnemy(h.x, h.y, 430);
          if (coverGolems.length) {
            let closest = COVER_FIRE_RADIUS ** 2;
            let coverTarget: Enemy | null = null;
            for (const e of this.enemies) {
              if (!e.active || (e.x - h.x) ** 2 + (e.y - h.y) ** 2 >= 430 ** 2) continue;
              for (const golem of coverGolems) {
                const d = (e.x - golem.x) ** 2 + (e.y - golem.y) ** 2;
                if (d < closest) { coverTarget = e; closest = d; }
              }
            }
            // Do not redirect a useful area blast onto an isolated target.
            // Compare only two actual blast centers with the native radius.
            if (coverTarget && coverTarget !== target) {
              const radius = 72 * st.aoe;
              const coverage = (center: Enemy) => this.enemies.reduce((count, e) =>
                count + Number(e.active && this.math.hypot(e.x - center.x, e.y - center.y) < radius + e.r), 0);
              if (!target || coverage(coverTarget) >= coverage(target)) target = coverTarget;
            }
          }
          h.cd = target ? 2.2 : 0.2;
          if (target) {
            this.fx.beam(h.x, h.y, target.x, target.y, 2, h.color, 0.16);
            this.explode(target.x, target.y, 72 * st.aoe, h.dmg * st.dmg, h.color);
          }
        } else if (h.kind === 7) {
          // medic: heal player
          if (h.cd <= 0) {
            h.cd = 1.4;
            if (this.hp < this.maxHp) {
              this.hp = Math.min(this.maxHp, this.hp + 4 + st.droneDmg * 2);
              this.fx.beam(h.x, h.y, this.px, this.py, 2, '#6ee7b7', 0.2);
              this.fx.burst(this.px, this.py, 3, '#6ee7b7', { spd: 60, size: 2, life: 0.3 });
            } else if (this.evolutionRules && hasEvolution('reserve-circuit', this.owned) &&
                this.shield < this.shieldMax) {
              // Consume only an otherwise wasted pulse. The normal recharge
              // tick still grants the shield; never carry credit past its threshold.
              const advance = Math.min(RESERVE_CIRCUIT_RECHARGE, Math.max(0, 9 * st.shieldReg - this.shieldT));
              if (advance > 0) {
                this.shieldT += advance;
                this.fx.beam(h.x, h.y, this.px, this.py, 2, '#7dd3fc', 0.2);
              }
            }
          }
        } else if (h.kind === 8) {
          // aegis: recharge shield
          if (h.cd <= 0) {
            h.cd = 5.5;
            if (this.shield < this.shieldMax) {
              this.shield++;
              this.fx.ring(this.px, this.py, 16, 50, 0.35, 3, '#7dd3fc');
              this.fx.beam(h.x, h.y, this.px, this.py, 2.4, '#7dd3fc', 0.25);
            }
          }
        } else if (h.kind === 14) {
          // prism: fires refracted beams at nearest foe
          if (h.cd <= 0) {
            const t = this.nearestEnemy(h.x, h.y, 480);
            if (t) {
              h.cd = 0.85;
              const ang = this.math.atan2(t.y - h.y, t.x - h.x);
              for (let k = -1; k <= 1; k++) {
                const aa = ang + k * 0.18;
                const x2 = h.x + this.math.cos(aa) * 520, y2 = h.y + this.math.sin(aa) * 520;
                this.fx.beam(h.x, h.y, x2, y2, 2.2, h.color || '#fde047', 0.12);
                for (const e of this.enemies) {
                  if (!e.active) continue;
                  if (segDist(e.x, e.y, h.x, h.y, x2, y2) < e.r + 4) {
                    this.damageEnemy(e, h.dmg * st.dmg * 0.7, false, 0, 0);
                  }
                }
              }
            } else h.cd = 0.2;
          }
        } else if (h.cd <= 0) {
          const t = this.nearestEnemy(h.x, h.y, h.kind === 6 ? 440 * st.chainRange : 440);
          if (t) {
            h.cd = h.kind === 3 ? 0.95 : 0.7;
            const ang = this.math.atan2(t.y - h.y, t.x - h.x);
            if (h.kind === 3) {
              // laser beam
              const x2 = h.x + this.math.cos(ang) * 600, y2 = h.y + this.math.sin(ang) * 600;
              this.fx.beam(h.x, h.y, x2, y2, 3, '#5ce1ff', 0.14);
              for (const e of this.enemies) {
                if (!e.active) continue;
                if (segDist(e.x, e.y, h.x, h.y, x2, y2) < e.r + 5) {
                  this.damageEnemy(e, h.dmg * st.dmg, this.random() < st.crit, 0, 0);
                }
              }
              this.audio.shoot('beam');
            } else if (h.kind === 6) {
              // shock arc
              // Only this helper's native second hit can carry a directly
              // Cryo-Mite-applied freeze. Snapshot before damage may recycle the pool.
              const cryoId = t.id;
              const transfer = this.evolutionRules && hasEvolution('cold-circuit', this.owned)
                ? Math.max(0, Math.min(t.frozen, t.cryoFrozen, COLD_CIRCUIT_MAX_FREEZE)) : 0;
              this.fx.beam(h.x, h.y, t.x, t.y, 2.6, '#c4b5fd', 0.16);
              this.damageEnemy(t, h.dmg * st.dmg, false, 0, 0);
              const t2 = this.nearestEnemy(t.x, t.y, 180 * st.chainRange, t.id);
              if (t2) {
                const carry = transfer > 0 && t.id === cryoId && t2.def.id !== DISTORTER_NODE_ID;
                const targetId = t2.id;
                this.fx.beam(t.x, t.y, t2.x, t2.y, 2, carry ? '#9ceaff' : '#c4b5fd', 0.12);
                this.damageEnemy(t2, h.dmg * st.dmg * 0.55, false, 0, 0);
                if (carry && t2.active && t2.id === targetId) {
                  // Apply after damage, so the transfer itself grants no shatter
                  // bonus and cannot extend itself into a new Cryo source.
                  const duration = transfer * (t2.def.boss ? COLD_CIRCUIT_BOSS_FACTOR : 1);
                  t2.frozen = Math.max(t2.frozen, duration);
                }
              }
              this.audio.shoot('arc');
            } else {
              // projectile drone (basic / frost / fire)
              const p = this.freeProj();
              if (p) {
                p.active = true; p.x = h.x; p.y = h.y;
                p.vx = this.math.cos(ang) * 520; p.vy = this.math.sin(ang) * 520;
                p.r = 3.6; p.dmg = h.dmg * st.dmg; p.pierce = h.kind === 5 ? 1 : 0; p.life = 1.1;
                p.kind = 'bullet';
                p.color = h.kind === 4 ? '#7dd3fc' : h.kind === 5 ? '#ff7a45' : this.elementalColor('#8ef7ff');
                p.rot = ang; p.spin = 8;
                p.homing = st.homing + (h.kind === 4 ? 1.5 : 0); p.aoe = h.kind === 5 ? 22 : 0;
                p.crit = this.random() < st.crit;
                if (p.crit) p.dmg *= st.critd;
                p.hits.length = 0; p.bounced = st.ricochet; p.split = 0; p.trail = 0;
              }
              // frost drone applies freeze via a direct touch
              if (h.kind === 4) {
                t.frozen = Math.max(t.frozen, 0.55);
                if (this.evolutionRules && t.def.id !== DISTORTER_NODE_ID)
                  t.cryoFrozen = Math.max(t.cryoFrozen, 0.55);
              }
              if (h.kind === 5) { t.burn = Math.max(t.burn, 1.2); t.burnDps = Math.max(t.burnDps, h.dmg * 0.3); }
              this.audio.shoot('bullet');
            }
          } else h.cd = 0.2;
        }
      } else if (h.kind === 0 || h.kind === 9) {
        // auto turret / sniper
        h.cd -= dt * st.droneRate;
        if (stopAction(h)) continue;
        if (h.cd <= 0) {
          const range = h.kind === 9 ? 720 : 460;
          let t = this.nearestEnemy(h.x, h.y, range);
          if (h.kind === 0 && perimeterBeacons.length) {
            const shared = perimeterBeacons.filter(b =>
              (b.x - h.x) ** 2 + (b.y - h.y) ** 2 < BEACON_AURA_RADIUS ** 2);
            if (shared.length) {
              let closest = Infinity;
              // Focus only threats in a shared aura AND the normal turret range.
              // Stable pool order breaks ties, just as nearestEnemy does.
              for (const e of this.enemies) {
                if (!e.active || (e.x - h.x) ** 2 + (e.y - h.y) ** 2 >= range ** 2) continue;
                const d = (e.x - this.px) ** 2 + (e.y - this.py) ** 2;
                if (d < closest && shared.some(b =>
                    (e.x - b.x) ** 2 + (e.y - b.y) ** 2 < BEACON_AURA_RADIUS ** 2)) {
                  t = e; closest = d;
                }
              }
            }
          }
          if (t) {
            h.cd = h.kind === 9 ? 1.1 : 0.42;
            const ang = this.math.atan2(t.y - h.y, t.x - h.x);
            h.rot = ang;
            if (h.kind === 9) {
              const x2 = h.x + this.math.cos(ang) * range, y2 = h.y + this.math.sin(ang) * range;
              this.fx.beam(h.x, h.y, x2, y2, 2.4, '#e2e8f0', 0.12);
              for (const e of this.enemies) {
                if (!e.active) continue;
                if (segDist(e.x, e.y, h.x, h.y, x2, y2) < e.r + 4) {
                  this.damageEnemy(e, h.dmg * st.dmg, this.random() < st.crit, 0, 0);
                }
              }
              this.audio.shoot('beam');
            } else {
              const p = this.freeProj();
              if (p) {
                p.active = true; p.x = h.x + this.math.cos(ang) * 12; p.y = h.y + this.math.sin(ang) * 12;
                p.vx = this.math.cos(ang) * 640; p.vy = this.math.sin(ang) * 640;
                p.r = 4; p.dmg = h.dmg * st.dmg; p.pierce = 1; p.life = 1.1;
                p.kind = 'bullet'; p.color = this.elementalColor('#fbbf24'); p.rot = ang; p.spin = 8;
                p.homing = st.homing; p.aoe = 0; p.crit = this.random() < st.crit;
                if (p.crit) p.dmg *= st.critd;
                p.hits.length = 0; p.bounced = st.ricochet; p.split = 0; p.trail = 0;
              }
            }
          } else h.cd = 0.2;
        }
      } else if (h.kind === 10) {
        // flamethrower — cone of fire
        h.cd -= dt * st.droneRate;
        if (stopAction(h)) continue;
        const t = this.nearestEnemy(h.x, h.y, 180);
        if (t) h.rot = this.math.atan2(t.y - h.y, t.x - h.x);
        if (h.cd <= 0) {
          h.cd = 0.12;
          const ang = h.rot;
          // spray particles + damage cone
          this.fx.burst(h.x + this.math.cos(ang) * 14, h.y + this.math.sin(ang) * 14, 3, '#ff7a45', {
            spd: 220, size: 3.5, life: 0.28, dir: ang, spread: 0.7, drag: 0.86,
          });
          for (const e of this.enemies) {
            if (!e.active) continue;
            const dx = e.x - h.x, dy = e.y - h.y;
            const dist = this.math.hypot(dx, dy);
            if (dist > 150 + e.r) continue;
            const ea = this.math.atan2(dy, dx);
            let da = ea - ang;
            while (da > Math.PI) da -= Math.PI * 2;
            while (da < -Math.PI) da += Math.PI * 2;
            if (Math.abs(da) < 0.55) {
              this.damageEnemy(e, h.dmg * st.dmg * 0.35, false, this.math.cos(ea) * 30, this.math.sin(ea) * 30);
              e.burn = Math.max(e.burn, 1.4); e.burnDps = Math.max(e.burnDps, h.dmg * 0.4);
            }
          }
        }
      } else if (h.kind === 11) {
        // aura beacon — buffs player fire rate when nearby
        h.rot += dt * 1.5;
        if (blocked(h)) continue;
        const d = this.math.hypot(h.x - this.px, h.y - this.py);
        if (d < BEACON_AURA_RADIUS) {
          nearBeacon = true;
          if (this.random() < dt * 6) this.fx.burst(h.x, h.y, 1, '#fde047', { spd: 40, size: 2, life: 0.4 });
        }
      } else if (h.kind === 2 || h.kind === 12 || h.kind === 13) {
        // companion / wolf / golem
        const t = this.nearestEnemy(h.x, h.y, 900);
        const speed = h.kind === 12 ? 320 : h.kind === 13 ? 140 : 250;
        const tx = t ? t.x : this.px + this.math.cos(this.elapsed) * 70;
        const ty = t ? t.y : this.py + this.math.sin(this.elapsed) * 70;
        // golem prefers to stay between player and nearest threat
        let ax = tx, ay = ty;
        if (h.kind === 13 && t) {
          ax = this.px + (t.x - this.px) * 0.4;
          ay = this.py + (t.y - this.py) * 0.4;
        }
        const a = this.math.atan2(ay - h.y, ax - h.x);
        h.vx += (this.math.cos(a) * speed - h.vx) * Math.min(1, dt * 3);
        h.vy += (this.math.sin(a) * speed - h.vy) * Math.min(1, dt * 3);
        h.x += h.vx * dt; h.y += h.vy * dt;
        h.rot += dt * (h.kind === 12 ? 5 : 2.5);
        h.cd -= dt * st.droneRate;
        if (stopAction(h)) continue;
        // body damage on contact for wolf/golem
        if (t && this.math.hypot(t.x - h.x, t.y - h.y) < t.r + h.r) {
          if (h.cd <= 0) {
            h.cd = h.kind === 12 ? 0.35 : 0.55;
            const ang = this.math.atan2(t.y - h.y, t.x - h.x);
            this.damageEnemy(t, h.dmg * st.dmg * (h.kind === 13 ? 1.3 : 0.9), false,
              this.math.cos(ang) * (h.kind === 13 ? 260 : 160), this.math.sin(ang) * (h.kind === 13 ? 260 : 160));
            this.fx.burst(h.x, h.y, 4, h.kind === 12 ? '#fb923c' : '#a8a29e', { spd: 140, size: 2.5, life: 0.25 });
          }
        } else if (h.kind === 2 && h.cd <= 0 && t) {
          h.cd = 0.5;
          const ang = this.math.atan2(t.y - h.y, t.x - h.x);
          const p = this.freeProj();
          if (p) {
            p.active = true; p.x = h.x; p.y = h.y;
            p.vx = this.math.cos(ang) * 560; p.vy = this.math.sin(ang) * 560;
            p.r = 4.6; p.dmg = h.dmg * st.dmg; p.pierce = 1; p.life = 1.3;
            p.kind = 'disc'; p.color = this.elementalColor('#7dfcd6'); p.rot = ang; p.spin = 18;
            p.homing = st.homing; p.aoe = 0; p.crit = this.random() < st.crit;
            if (p.crit) p.dmg *= st.critd;
            p.hits.length = 0; p.bounced = st.ricochet; p.split = 0; p.trail = 0;
          }
        }
      }
    }
    // beacon haste buff
    if (nearBeacon) {
      // temporary fire-rate bump via timeScale-like effect on weapon CDs
      for (let i = 0; i < this.wcd.length; i++) this.wcd[i] -= dt * 0.35;
    }
  }


  private dropMine(x: number, y: number, delay = 0.35, source: Mine['source'] = 'mine') {
    const m = this.freeMine();
    if (!m) return;
    m.active = true; m.x = x; m.y = y; m.t = 0; m.armed = delay; m.source = source;
    m.r = 52 * this.stats!.aoe; m.dmg = 20 * this.stats!.dmg;
    this.fx.burst(x, y, 4, '#ffd166', { spd: 70, size: 2.4, life: 0.3 });
  }

  private updateMines(dt: number) {
    for (const m of this.mines) {
      if (!m.active) continue;
      if (m.armed > 0) { m.armed -= dt; continue; }
      m.t += dt;
      for (const e of this.enemies) {
        if (!e.active) continue;
        if (this.math.hypot(e.x - m.x, e.y - m.y) < e.r + 16) {
          this.explode(m.x, m.y, m.r, m.dmg, '#ffd166');
          m.active = false;
          break;
        }
      }
      if (m.t > 9) m.active = false;
    }
  }

  /* ------------------------------------------------ spawning */

  private spawnDirector(dt: number) {
    const t = this.elapsed;
    const bossActive = this.enemies.some((e) => e.active && e.def.boss);
    this.spawnT -= dt;
    const spawnTime = this.winterMode ? Math.min(t, 168) : this.campaignTime;
    const interval = Math.max(0.22, 1.35 - spawnTime * 0.0036) * (bossActive ? 1.45 : 1) * (this.endless ? 0.85 : 1);
    const budget = Math.min(bossActive ? 2 : 5, 1 + Math.floor(spawnTime / 48));
    if (this.spawnT <= 0) {
      this.spawnT = interval * (this.winterMode && this.winterModifier === 'winter-patrol' && t >= 30 && !this.winterBossDefeated ? 0.88 : 1);
      for (let i = 0; i < budget; i++) {
        const id = this.pickEnemyType(this.campaignTime);
        if (id) this.spawnAtEdge(id);
      }
    }
    if (this.winterMode) {
      if (!bossActive && !this.winterBossDefeated && t >= this.nextWinterBoss) {
        const a = this.random() * Math.PI * 2;
        const x = clamp(this.px + this.math.cos(a) * 358, 71, this.worldW - 71);
        const y = clamp(this.py + this.math.sin(a) * 358, 71, this.worldH - 71);
        const e = this.spawnEnemy(WINTER_BOSSES[this.winterBossIndex].id, x, y, 1);
        if (e) {
          this.winterBossPhase = 1;
          this.winterCasts = 0;
          this.startWinterPhase(e, true);
        }
      }
    } else if (t >= this.bossT && !bossActive && this.spawnBoss()) {
      this.bossT = t + (this.endless ? 60 : 90);
      this.bossCount++;
    }
  }

  private pickEnemyType(t: number): string | null {
    let total = 0;
    const list: { id: string; w: number }[] = [];
    for (const key in ENEMIES) {
      const d = ENEMIES[key];
      if (d.boss || d.weight <= 0) continue;
      if (t < d.spawnAfter) continue;
      let w = d.weight;
      // shift weight away from weakest over time
      if (d.id === 'ecircle') w *= Math.max(0.25, 1 - t / 260);
      if (d.id === 'etriangle') w *= Math.min(1.5, 0.6 + t / 200);
      total += w;
      list.push({ id: d.id, w });
    }
    if (!list.length) return null;
    let r = this.random() * total;
    for (const l of list) { r -= l.w; if (r <= 0) return l.id; }
    return list[list.length - 1].id;
  }

  private freeEnemy(): Enemy | null {
    for (let i = 0; i < this.enemies.length; i++) if (!this.enemies[i].active) return this.enemies[i];
    return null;
  }

  private scaleHP(base: number) {
    const t = this.winterMode ? Math.min(185, this.elapsed) : this.campaignTime;
    return base * (1 + (t / 72) * 0.30 + this.math.pow(t / 118, 1.6) * 0.72);
  }

  // Use the original simulation viewport, not the zoomed-out camera.
  private offscreenPoint(extra = 60): { x: number; y: number } {
    const viewW = this.W / this.arenaScale, viewH = this.H / this.arenaScale;
    const rad = (this.seed === null ? this.math.hypot(viewW, viewH) * 0.5 : 750) + extra;
    for (let tries = 0; tries < 8; tries++) {
      const a = this.random() * Math.PI * 2;
      const x = this.px + this.math.cos(a) * rad;
      const y = this.py + this.math.sin(a) * rad;
      if (x > 20 && x < this.worldW - 20 && y > 20 && y < this.worldH - 20) return { x, y };
    }
    // fallback: clamp onto a world edge
    return {
      x: clamp(this.px + (this.random() < 0.5 ? -rad : rad), 20, this.worldW - 20),
      y: clamp(this.py + (this.random() < 0.5 ? -rad : rad), 20, this.worldH - 20),
    };
  }

  private spawnAtEdge(id: string) {
    const p = this.offscreenPoint(50);
    this.spawnEnemy(id, p.x, p.y, 1);
  }

  spawnEnemy(id: string, x: number, y: number, hpMul: number) {
    if (id === FRACTAL_ID && !this.fractalRules) return;
    if (id === DESTROYER_ID && !this.destroyerRules) return;
    if (id === MIMIC_ID && !this.mimicRules) return;
    if ((id === DISTORTER_ID || id === DISTORTER_NODE_ID) && !this.distorterRules) return;
    if (id === DISTORTER_NODE_ID && !this.distorter) return;
    const d = (id === DISTORTER_NODE_ID ? DISTORTER_NODE : undefined) ?? (this.winterMode ? WINTER_BOSSES.find(boss => boss.id === id) ?? WINTER_MINION_DEFS[id] : undefined) ?? ENEMIES[id];
    if (!d) return;
    if (!d.boss && id !== DISTORTER_NODE_ID && this.enemies.filter((e) => e.active).length >= this.enemies.length - 4) return;
    const e = this.freeEnemy();
    if (!e) return;
    e.active = true;
    e.id = this.eid++;
    e.def = d;
    e.x = clamp(x, -50, this.worldW + 50); e.y = clamp(y, -50, this.worldH + 50);
    e.r = d.r; e.sides = d.sides;
    e.hp = e.maxHp = (d.boss ? d.hp * (1 + this.campaignTime / 900) : this.scaleHP(d.hp)) * hpMul;
    e.dmg = d.dmg * (1 + (this.winterMode ? Math.min(this.elapsed, 210) : this.campaignTime) / 400);
    e.speed = d.speed * (1 + Math.min(0.4, this.campaignTime / 600));
    // Winter has no permanent account upgrades and a tight timer.
    if (this.winterMode && !d.boss) { e.dmg *= 0.78; e.speed *= 0.84; }
    e.xp = d.xp; e.score = d.score;
    e.rot = d.atk === 'bulwark' ? this.math.atan2(this.py - y, this.px - x) : this.random() * 6.28;
    e.spin = d.atk === 'bulwark' ? 0 : d.boss ? 0.5 : this.range(-1.4, 1.4);
    e.flash = 0; e.atk = d.atk; e.atkT = d.atkCd * this.range(0.5, 1.2);
    e.windup = 0; e.state = 0; e.slow = 0; e.frozen = 0; e.cryoFrozen = 0; e.hitCd = 0; e.age = 0;
    e.burn = 0; e.burnDps = 0; e.poison = 0; e.poisonDps = 0; e.marked = 0; e.voided = 0;
    e.enraged = false; e.auxT = 1; e.ax = 0; e.ay = 0;
    e.pattern = undefined;
    e.disruption = undefined;
    e.vx = e.vy = 0;
    if (d.boss) {
      this.fx.addShake(16);
      this.fx.doFlash(d.color, 0.22, 0.4);
      this.banner(tr(this.lang, 'bnr_bossIn', { name: enemyName(this.lang, d.id, d.name) }), 2.2);
      this.audio.boss();
    }
    return e;
  }

  private spawnBoss(picked?: string) {
    const roster = this.campaignBossIds;
    const p = this.offscreenPoint(35);
    const start = this.bossRotation + this.bossCount;
    let id = picked ?? roster[start % roster.length];
    if (!picked && this.distorterRules && !this.endless) {
      // Slot three is the first Distorter opportunity; admin summons count toward
      // this slot but never force a second Distorter in the campaign.
      if (this.bossCount >= 2 && !this.defeatedBosses.has(DISTORTER_ID)) id = DISTORTER_ID;
      else if (this.mimicRules && this.bossCount >= 4 && !this.defeatedBosses.has(MIMIC_ID)) id = MIMIC_ID;
      else if (this.destroyerRules && this.bossCount >= 6 && !this.defeatedBosses.has(DESTROYER_ID)) id = DESTROYER_ID;
      else if (this.fractalRules && this.bossCount >= 8 && !this.defeatedBosses.has(FRACTAL_ID)) id = FRACTAL_ID;
      else {
        const oldStart = start - (this.defeatedBosses.has(DISTORTER_ID) ? 1 : 0)
          - (this.mimicRules && this.defeatedBosses.has(MIMIC_ID) ? 1 : 0)
          - (this.destroyerRules && this.defeatedBosses.has(DESTROYER_ID) ? 1 : 0)
          - (this.fractalRules && this.defeatedBosses.has(FRACTAL_ID) ? 1 : 0);
        id = BOSS_IDS[oldStart % BOSS_IDS.length];
        if (this.defeatedBosses.has(id)) {
          for (let offset = 1; offset < BOSS_IDS.length; offset++) {
            const candidate = BOSS_IDS[(oldStart + offset) % BOSS_IDS.length];
            if (!this.defeatedBosses.has(candidate)) { id = candidate; break; }
          }
        }
      }
    } else if (!picked && this.usedAdminTest && !this.endless && this.defeatedBosses.has(id)) {
      for (let offset = 1; offset < roster.length; offset++) {
        const candidate = roster[(start + offset) % roster.length];
        if (!this.defeatedBosses.has(candidate)) { id = candidate; break; }
      }
    }
    return this.spawnEnemy(id, p.x, p.y, 1 + Math.floor(this.bossCount / roster.length) * 0.5);
  }

  /* ------------------------------------------------ state push */

  push() {
    this.onState({
      phase: this.phase,
      score: Math.floor(this.displayScore),
      best: bestCache,
      level: this.phase === 'levelup' ? this.level - this.pendingLevels : this.level,
      kills: this.kills,
      time: this.elapsed,
      hp: Math.max(0, this.hp),
      maxHp: this.maxHp,
      shapeId: this.shapeId,
      weapons: this.weapons.slice(),
      choices: this.choices,
      rerolls: this.rerolls,
      wave: this.wave,
      combo: this.combo,
      owned: this.owned,
      build: this.buildMode ? {
        limit: buildSlotLimit,
        slots: this.buildSlots.map(id => ({ id, rank: this.owned[id], max: buildDefinitions.get(id)!.max })),
        token: this.buildTokenHeld,
        evolutions: this.evolutionRules ? activeEvolutions(this.owned) : [],
        canReplace: this.phase === 'playing' && this.buildTokenHeld && this.buildSlots.some(id => this.availableChoices(id).length > 0),
      } : null,
      elementalPairs: this.elementalPairRules,
      buildEvolutions: this.evolutionRules,
      rift: this.riftField,
      cursedBeacon: this.cursedBeacon ? {
        canActivate: this.canActivateCursedBeacon(),
        active: this.cursedBeacon.started !== null,
        seconds: Math.max(0, Math.ceil(this.cursedBeacon.expires - this.elapsed)),
      } : null,
      paused: this.phase === 'paused',
      coinsEarned: this.coinsEarned,
      bonusScore: this.rewardAmount(this.bonusScore),
      bonusCoins: this.rewardAmount(this.bonusCoins),
      victory: this.victory,
      endless: this.endless,
      winterCrystals: this.winterCrystals,
      winterCrystalGoal: WINTER_CRYSTAL_GOAL,
      winterBossDefeated: this.winterBossDefeated,
      winterBossesDefeated: this.winterBossesDefeated,
      winterBossIndex: this.winterBossIndex,
      winterBossPhase: this.winterBossPhase,
    });
  }

  pause() {
    if (this.phase === 'playing') { this.phase = 'paused'; this.checkpoint(); this.push(); }
  }
  resume() {
    if (this.phase === 'paused') { this.phase = 'playing'; this.push(); }
  }
  togglePause() {
    if (this.phase === 'playing') this.pause();
    else if (this.phase === 'paused') this.resume();
  }
}

let bestCache = 0;
export function setBestCache(v: number) { bestCache = v; }
export function getBestCache() { return bestCache; }

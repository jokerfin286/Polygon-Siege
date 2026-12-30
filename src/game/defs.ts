/* ============================================================
   POLYGON SIEGE — definitions
   ============================================================ */

export type WeaponId =
  | 'disc' | 'laser' | 'bullet' | 'orb' | 'volley'
  | 'arc' | 'shell' | 'blades' | 'nova' | 'missile' | 'rail';

export type AtkKind = 'melee' | 'bullets' | 'laser' | 'homing' | 'radial' | 'slam' | 'spawn'
  | 'charge' | 'skirmish' | 'bulwark' | 'mend' | 'mortar'
  | 'prismBoss' | 'siegeBoss' | 'broodBoss' | 'gravityBoss' | 'tempestBoss'
  | 'eclipseBoss' | 'weaverBoss' | 'frostBoss' | 'distorterBoss' | 'mimicBoss' | 'destroyerBoss' | 'fractalBoss';

export interface ShapeDef {
  id: string;
  name: string;
  sides: number;      // 0 = circle
  outline?: readonly (readonly [number, number])[];
  hp: number;
  speed: number;      // px/s
  dmg: number;        // multiplier
  rate: number;       // multiplier
  size: number;       // radius
  weapon: WeaponId;
  color: string;
  accent: string;
  blurb: string;
}

export const SHAPES: Record<string, ShapeDef> = {
  circle:   { id: 'circle',   name: 'Circle',   sides: 0, hp: 120, speed: 262, dmg: 1.00, rate: 1.00, size: 15, weapon: 'disc',   color: '#38f5e0', accent: '#0ff9d0', blurb: 'Balanced. Throws spinning discs.' },
  triangle: { id: 'triangle', name: 'Triangle', sides: 3, hp: 100, speed: 296, dmg: 1.15, rate: 1.05, size: 16, weapon: 'laser',  color: '#5ce1ff', accent: '#38bdf8', blurb: 'Fast & sharp. Fires piercing lasers.' },
  square:   { id: 'square',   name: 'Square',   sides: 4, hp: 175, speed: 235, dmg: 1.05, rate: 1.10, size: 17, weapon: 'bullet', color: '#a78bfa', accent: '#8b5cf6', blurb: 'Sturdy. Sprays bullet volleys.' },
  pentagon: { id: 'pentagon', name: 'Pentagon', sides: 5, hp: 160, speed: 248, dmg: 1.25, rate: 1.00, size: 18, weapon: 'orb',    color: '#fde047', accent: '#facc15', blurb: 'Aggressive. Hurls homing orbs.' },
  hexagon:  { id: 'hexagon',  name: 'Hexagon',  sides: 6, hp: 200, speed: 222, dmg: 1.35, rate: 1.05, size: 19, weapon: 'volley', color: '#fb923c', accent: '#f97316', blurb: 'Fires hexagonal bolt rings.' },
  heptagon: { id: 'heptagon', name: 'Heptagon', sides: 7, hp: 230, speed: 210, dmg: 1.45, rate: 1.10, size: 20, weapon: 'arc',    color: '#f472b6', accent: '#ec4899', blurb: 'Chains lightning between foes.' },
  octagon:  { id: 'octagon',  name: 'Octagon',  sides: 8, hp: 290, speed: 152, dmg: 1.95, rate: 0.80, size: 23, weapon: 'shell',  color: '#e879f9', accent: '#c026d3', blurb: 'Colossal cannon. VERY slow.' },
  diamond: {
    id: 'diamond', name: 'Diamond', sides: 4, hp: 110, speed: 280, dmg: 1.20, rate: 1.15,
    size: 18, weapon: 'rail', color: '#a5b4fc', accent: '#818cf8', blurb: 'Fast. Pierces rows with a railgun.',
    outline: [[1, 0], [0, 0.62], [-1, 0], [0, -0.62]],
  },
  star: {
    id: 'star', name: 'Star', sides: 10, hp: 115, speed: 252, dmg: 0.95, rate: 0.92,
    size: 19, weapon: 'missile', color: '#ffac72', accent: '#ff795e', blurb: 'Fires pairs of homing missiles.',
    outline: Array.from({ length: 10 }, (_, i) => {
      const a = i * Math.PI / 5, r = i % 2 === 0 ? 1 : 0.53;
      return [Math.cos(a) * r, Math.sin(a) * r] as const;
    }),
  },
  cross: {
    id: 'cross', name: 'Cross', sides: 12, hp: 210, speed: 218, dmg: 1.45, rate: 1.35,
    size: 20, weapon: 'nova', color: '#77f6ac', accent: '#34d399', blurb: 'Wide shockwaves, two orbit guards and +0.75 HP/s in Normal mode.',
    outline: [[0.94, -0.32], [0.94, 0.32], [0.32, 0.32], [0.32, 0.94],
      [-0.32, 0.94], [-0.32, 0.32], [-0.94, 0.32], [-0.94, -0.32],
      [-0.32, -0.32], [-0.32, -0.94], [0.32, -0.94], [0.32, -0.32]],
  },
};

/** Passive sustain for the short-range core in new ordinary runs. */
export const CROSS_REGEN_PER_SECOND = 0.75;

export const SHAPE_ORDER = Object.keys(SHAPES);
export const CORE_LEVEL_INTERVAL = 5;

export interface WeaponDef {
  id: WeaponId;
  name: string;
  icon: string;
  desc: string;
  cd: number;
  dmg: number;
  count: number;
  speed: number;
  pierce: number;
  spread: number;
  kind: 'disc' | 'bullet' | 'orb' | 'ring' | 'beam' | 'chain' | 'shell' | 'orbit' | 'nova' | 'missile';
  color: string;
  radius: number;
  aoe?: number;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  disc:    { id: 'disc',    name: 'Discs',     icon: '◎', desc: 'Spinning discs that punch through 2 foes.', cd: 0.42, dmg: 15, count: 1, speed: 570, pierce: 3, spread: 0,    kind: 'disc',   color: '#38f5e0', radius: 9 },
  laser:   { id: 'laser',   name: 'Laser',     icon: '╱', desc: 'Instant beam, pierces everything in line.', cd: 0.72, dmg: 17, count: 1, speed: 0,   pierce: 99, spread: 0,    kind: 'beam',   color: '#5ce1ff', radius: 5 },
  bullet:  { id: 'bullet',  name: 'Bullets',   icon: '•', desc: 'Twin rapid-fire bullets. Never stops.',      cd: 0.15, dmg: 5.2, count: 2, speed: 780, pierce: 0, spread: 0.12, kind: 'bullet', color: '#a78bfa', radius: 4 },
  orb:     { id: 'orb',     name: 'Orbs',      icon: '❍', desc: 'Heavy homing orbs that hunt targets down.',  cd: 0.85, dmg: 26, count: 1, speed: 235, pierce: 3, spread: 0,    kind: 'orb',    color: '#fde047', radius: 10 },
  volley:  { id: 'volley',  name: 'Volley',    icon: '✳', desc: 'A ring of six bolts in every direction.',    cd: 1.05, dmg: 13, count: 6, speed: 430, pierce: 1, spread: 0,    kind: 'ring',   color: '#fb923c', radius: 6 },
  arc:     { id: 'arc',     name: 'Arc',       icon: '⚡', desc: 'Lightning that chains between enemies.',     cd: 0.78, dmg: 15, count: 3, speed: 0,   pierce: 0, spread: 0,    kind: 'chain',  color: '#f472b6', radius: 4 },
  shell:   { id: 'shell',   name: 'Shell',     icon: '⬣', desc: 'Slow cannon shell with a huge blast.',       cd: 1.30, dmg: 46, count: 1, speed: 390, pierce: 0, spread: 0,    kind: 'shell',  color: '#e879f9', radius: 13, aoe: 78 },
  blades:  { id: 'blades',  name: 'Blades',    icon: '✥', desc: 'Orbiting blades shred anything close.',      cd: 0.30, dmg: 9,  count: 2, speed: 2.6, pierce: 99, spread: 0,   kind: 'orbit',  color: '#7dd3fc', radius: 12 },
  nova:    { id: 'nova',    name: 'Nova',      icon: '◉', desc: 'Pulsing shockwave blasts around you.',       cd: 2.10, dmg: 24, count: 1, speed: 0,   pierce: 99, spread: 0,   kind: 'nova',   color: '#67e8f9', radius: 135 },
  missile: { id: 'missile', name: 'Missiles',  icon: '➤', desc: 'Swarm missiles that explode on impact.',     cd: 0.95, dmg: 19, count: 2, speed: 330, pierce: 0, spread: 0.6,  kind: 'missile',color: '#fca5a5', radius: 7, aoe: 46 },
  rail:    { id: 'rail',    name: 'Railgun',   icon: '⇶', desc: 'Charged slug, obliterates a whole row.',     cd: 1.55, dmg: 58, count: 1, speed: 1500, pierce: 99, spread: 0,   kind: 'beam',   color: '#c4b5fd', radius: 9 },
};

export interface EnemyDef {
  id: string;
  name: string;
  sides: number;
  hp: number;
  speed: number;
  dmg: number;
  r: number;
  xp: number;
  score: number;
  atk: AtkKind;
  atkCd: number;
  color: string;
  boss?: boolean;
  motif?: 'lance' | 'wings' | 'shield' | 'seeker' | 'medic' | 'mortar' | 'prism' | 'maw' | 'brood' | 'gravity' | 'tempest' | 'eclipse' | 'weaver' | 'frost';
  spawnAfter: number; // seconds
  weight: number;
}

export const MIMIC_ID = 'b_mimic';
export const DESTROYER_ID = 'b_destroyer';
export const FRACTAL_ID = 'b_fractal';
export const DISTORTER_ID = 'distorter';
export const DISTORTER_NODE_ID = 'distorter_node';
export const DISTORTER_NODE: EnemyDef = {
  id: DISTORTER_NODE_ID, name: 'Distortion Node', sides: 4, hp: 82, speed: 0, dmg: 0, r: 15,
  xp: 0, score: 0, atk: 'melee', atkCd: 0, color: '#91efff', spawnAfter: Infinity, weight: 0,
};

export const ENEMIES: Record<string, EnemyDef> = {
  ecircle:   { id: 'ecircle',   name: 'Dot',        sides: 0, hp: 9,   speed: 86,  dmg: 8,  r: 12, xp: 3, score: 10,  atk: 'melee',  atkCd: 0.8, color: '#ff5a5a', spawnAfter: 0,    weight: 40 },
  etriangle: { id: 'etriangle', name: 'Wedge',      sides: 3, hp: 17,  speed: 70,  dmg: 11, r: 14, xp: 9, score: 22,  atk: 'laser',  atkCd: 2.4, color: '#ff7a45', spawnAfter: 22,   weight: 26 },
  esquare:   { id: 'esquare',   name: 'Block',      sides: 4, hp: 34,  speed: 62,  dmg: 15, r: 16, xp: 20, score: 38,  atk: 'bullets',atkCd: 2.0, color: '#ff4d6d', spawnAfter: 48,   weight: 22 },
  epentagon: { id: 'epentagon', name: 'Brute',      sides: 5, hp: 78,  speed: 70,  dmg: 22, r: 19, xp: 38, score: 75,  atk: 'melee',  atkCd: 0.9, color: '#e0347a', spawnAfter: 78,   weight: 18 },
  ehexagon:  { id: 'ehexagon',  name: 'Hive',       sides: 6, hp: 120, speed: 48,  dmg: 24, r: 22, xp: 66, score: 120, atk: 'spawn',  atkCd: 3.4, color: '#c026a3', spawnAfter: 105,  weight: 13 },
  eheptagon: { id: 'eheptagon', name: 'Spinner',    sides: 7, hp: 165, speed: 54,  dmg: 26, r: 23, xp: 110,score: 170, atk: 'radial', atkCd: 2.6, color: '#a21caf', spawnAfter: 132,  weight: 11 },
  eoctagon:  { id: 'eoctagon',  name: 'Colossus',   sides: 8, hp: 380, speed: 27,  dmg: 46, r: 30, xp: 200,score: 340, atk: 'slam',   atkCd: 2.8, color: '#7e22ce', spawnAfter: 160,  weight: 8 },
  edecagon:  { id: 'edecagon',  name: 'TYRANT',     sides: 10,hp: 2600,speed: 34,  dmg: 55, r: 46, xp: 900,score: 2200,atk: 'radial', atkCd: 1.5, color: '#ff2d55', boss: true, spawnAfter: 190, weight: 0 },
  elancer:   { id: 'elancer', name: 'Lancer', sides: 3, hp: 25, speed: 94, dmg: 16, r: 15, xp: 14, score: 34, atk: 'charge', atkCd: 3.3, color: '#ff8059', motif: 'lance', spawnAfter: 32, weight: 12 },
  eskimmer:  { id: 'eskimmer', name: 'Skimmer', sides: 4, hp: 46, speed: 108, dmg: 16, r: 16, xp: 26, score: 54, atk: 'skirmish', atkCd: 1.9, color: '#fb557e', motif: 'wings', spawnAfter: 58, weight: 10 },
  ebulwark:  { id: 'ebulwark', name: 'Bulwark', sides: 6, hp: 115, speed: 40, dmg: 26, r: 24, xp: 82, score: 145, atk: 'bulwark', atkCd: 2.7, color: '#ec6171', motif: 'shield', spawnAfter: 92, weight: 8 },
  eharrier:  { id: 'eharrier', name: 'Harrier', sides: 5, hp: 84, speed: 63, dmg: 24, r: 20, xp: 52, score: 95, atk: 'homing', atkCd: 3.1, color: '#ff765f', motif: 'seeker', spawnAfter: 80, weight: 9 },
  emender:   { id: 'emender', name: 'Mender', sides: 7, hp: 145, speed: 54, dmg: 20, r: 22, xp: 135, score: 210, atk: 'mend', atkCd: 3.5, color: '#ff8ba4', motif: 'medic', spawnAfter: 118, weight: 6 },
  emortar:   { id: 'emortar', name: 'Mortar', sides: 8, hp: 205, speed: 32, dmg: 34, r: 26, xp: 240, score: 300, atk: 'mortar', atkCd: 3.8, color: '#f45f49', motif: 'mortar', spawnAfter: 142, weight: 7 },
  b_prism:   { id: 'b_prism', name: 'PRISM ARCHON', sides: 3, hp: 2000, speed: 62, dmg: 34, r: 47, xp: 1000, score: 2500, atk: 'prismBoss', atkCd: 3.2, color: '#ff668d', motif: 'prism', boss: true, spawnAfter: 150, weight: 0 },
  b_maw:     { id: 'b_maw', name: 'IRON MAW', sides: 8, hp: 3100, speed: 46, dmg: 44, r: 53, xp: 1200, score: 2900, atk: 'siegeBoss', atkCd: 3.8, color: '#ff895b', motif: 'maw', boss: true, spawnAfter: 150, weight: 0 },
  b_brood:   { id: 'b_brood', name: 'BROODMOTHER', sides: 6, hp: 2400, speed: 40, dmg: 32, r: 49, xp: 1100, score: 2700, atk: 'broodBoss', atkCd: 4.8, color: '#ed508b', motif: 'brood', boss: true, spawnAfter: 150, weight: 0 },
  b_gravity: { id: 'b_gravity', name: 'GRAVITY WARDEN', sides: 5, hp: 2550, speed: 57, dmg: 38, r: 49, xp: 1100, score: 2650, atk: 'gravityBoss', atkCd: 4.9, color: '#b28cff', motif: 'gravity', boss: true, spawnAfter: 150, weight: 0 },
  b_tempest: { id: 'b_tempest', name: 'TEMPEST CORE', sides: 4, hp: 2300, speed: 69, dmg: 34, r: 45, xp: 1100, score: 2700, atk: 'tempestBoss', atkCd: 3.6, color: '#48e4aa', motif: 'tempest', boss: true, spawnAfter: 150, weight: 0 },
  b_eclipse: {
    id: 'b_eclipse', name: 'ECLIPSE', sides: 12, hp: 2850, speed: 52, dmg: 37, r: 51,
    xp: 1200, score: 2850, atk: 'eclipseBoss', atkCd: 4.8, color: '#ffb440',
    motif: 'eclipse', boss: true, spawnAfter: 150, weight: 0,
  },
  [DISTORTER_ID]: {
    id: DISTORTER_ID, name: 'DISTORTER', sides: 7, hp: 2780, speed: 49, dmg: 36, r: 49,
    xp: 1180, score: 2820, atk: 'distorterBoss', atkCd: 3.8, color: '#d397ff',
    boss: true, spawnAfter: 150, weight: 0,
  },
  [MIMIC_ID]: {
    id: MIMIC_ID, name: 'MIMIC', sides: 4, hp: 2520, speed: 59, dmg: 34, r: 48,
    xp: 1120, score: 2680, atk: 'mimicBoss', atkCd: 4.2, color: '#ff96c7',
    boss: true, spawnAfter: 150, weight: 0,
  },
  [DESTROYER_ID]: {
    id: DESTROYER_ID, name: 'DESTROYER', sides: 6, hp: 2680, speed: 47, dmg: 32, r: 51,
    xp: 1160, score: 2780, atk: 'destroyerBoss', atkCd: 3.8, color: '#f99bff',
    boss: true, spawnAfter: 150, weight: 0,
  },
  [FRACTAL_ID]: {
    id: FRACTAL_ID, name: 'FRACTAL', sides: 3, hp: 2750, speed: 54, dmg: 34, r: 50,
    xp: 1180, score: 2800, atk: 'fractalBoss', atkCd: 4.1, color: '#67f0cd',
    boss: true, spawnAfter: 150, weight: 0,
  },
  b_weaver: {
    id: 'b_weaver', name: 'THE WEAVER', sides: 7, hp: 2450, speed: 66, dmg: 33, r: 47,
    xp: 1150, score: 2800, atk: 'weaverBoss', atkCd: 4.0, color: '#6edbff',
    motif: 'weaver', boss: true, spawnAfter: 150, weight: 0,
  },
};

// The old eight and nine-boss rosters are replay ABI: never derive them from
// all future boss definitions.
export const BOSS_IDS = ['edecagon', 'b_prism', 'b_maw', 'b_brood', 'b_gravity', 'b_tempest', 'b_eclipse', 'b_weaver'];
export const DISTORTER_CAMPAIGN_BOSS_IDS = [...BOSS_IDS, DISTORTER_ID];
export const MIMIC_CAMPAIGN_BOSS_IDS = [...DISTORTER_CAMPAIGN_BOSS_IDS, MIMIC_ID];
export const DESTROYER_CAMPAIGN_BOSS_IDS = [...MIMIC_CAMPAIGN_BOSS_IDS, DESTROYER_ID];
export const CAMPAIGN_BOSS_IDS = [...DESTROYER_CAMPAIGN_BOSS_IDS, FRACTAL_ID];

/* ---------------- Upgrade pool ---------------- */

export type UpgKind = 'stat' | 'weapon' | 'shape' | 'helper' | 'special';

/** Skipping is only a way to decline a full choice of three new cores. */
export function canKeepCore(choices: readonly { def: Pick<UpgDef, 'kind'> }[]): boolean {
  return choices.length === 3 && choices.every(({ def }) => def.kind === 'shape');
}

export interface UpgDef {
  id: string;
  name: string;
  kind: UpgKind;
  max: number;
  rarity: 0 | 1 | 2 | 3;
  icon: string;
  desc: string;
  stat?: string;
  per?: number;
  weapon?: WeaponId;
  shape?: string;
  req?: string;
  forShape?: string;
  isNew?: boolean;
}

const S = (
  id: string, name: string, stat: string, per: number, max: number,
  rarity: 0 | 1 | 2 | 3, icon: string, desc: string
): UpgDef => ({ id, name, kind: 'stat', stat, per, max, rarity, icon, desc });

const M = (id: string, name: string, forShape: string, desc: string): UpgDef => ({
  id, name, forShape, desc, kind: 'stat', stat: id, per: 1, max: 3, rarity: 1, icon: 'M', isNew: true,
});

export const EXPANSION_UPGRADES: UpgDef[] = [
  M('circleGyro', 'Gyroscopic Discs', 'circle', 'Discs: +15% fire rate and +1 ricochet per rank.'),
  M('circleFlow', 'Fluid Motion', 'circle', '+8% movement speed and +0.5 HP/sec per rank.'),
  M('trianglePrism', 'Prismatic Optics', 'triangle', 'Beams: +20% damage and +15% width per rank.'),
  M('triangleSlip', 'Slipstream', 'triangle', '+8% movement speed and +5% critical chance per rank.'),
  M('squareBelt', 'Belt-Fed Battery', 'square', 'Bullets: +15% damage and +1 pierce per rank.'),
  M('squareFortress', 'Fortress Core', 'square', '+20 max HP and +1 armor per rank.'),
  M('pentagonSeek', 'Seeker Matrix', 'pentagon', 'Orbs and missiles: +25% speed and +20% damage per rank.'),
  M('pentagonVenom', 'Venom Reactor', 'pentagon', 'Unlock poison; +25% poison damage per rank.'),
  M('hexagonBurst', 'Starburst Array', 'hexagon', 'Volley: +2 bolts and +10% fire rate per rank.'),
  M('hexagonGuard', 'Bastion Orbit', 'hexagon', '+25 max HP and +1 orbit guard per rank.'),
  M('heptagonRelay', 'Storm Relay', 'heptagon', 'Lightning: +1 jump and +15% jump range per rank.'),
  M('heptagonCharge', 'Live Capacitor', 'heptagon', 'Lightning: +15% damage; +1 shield capacity per rank.'),
  M('octagonSiege', 'Siege Engineering', 'octagon', 'Shells: +20% damage and +20% blast radius per rank.'),
  M('octagonTreads', 'Titan Treads', 'octagon', '+10% movement speed and +1 armor per rank.'),
  M('diamondLens', 'Crystal Lens', 'diamond', 'Railgun gains 20% damage and 15% beam width per rank.'),
  M('diamondDrift', 'Light Step', 'diamond', '+7% movement speed and +5% critical chance per rank.'),
  M('starSwarm', 'Meteor Swarm', 'star', 'Launch one extra missile per volley per rank.'),
  M('starFlare', 'Solar Flare', 'star', 'Missiles gain 20% speed and 18% blast radius per rank.'),
  M('crossResonance', 'Resonance', 'cross', 'Nova gains 15% radius and 15% fire rate per rank.'),
  M('crossSanctuary', 'Sanctuary', 'cross', '+15 max HP and +0.75 HP per second per rank.'),
  { ...S('openingHit', 'First Strike', 'openingHit', 0.25, 3, 1, '✧', '+25% direct damage per rank against targets at full health.'), isNew: true },
  { ...S('closeQuarters', 'Close Quarters', 'closeQuarters', 0.18, 3, 1, '⊙', '+18% damage per rank to enemies within 150 units.'), isNew: true },
  { ...S('battleRhythm', 'Battle Rhythm', 'battleRhythm', 0.12, 3, 2, '♫', 'At a combo of 10 or more, weapons fire 12% faster per rank.'), isNew: true },
  { ...S('waveRepair', 'Pit Stop', 'waveRepair', 0.06, 3, 1, '✚', 'Recover 6% max HP per rank at the start of each new wave.'), isNew: true },
  { ...S('shieldPulse', 'Discharge', 'shieldPulse', 1, 3, 2, '↯', 'Losing a shield charge releases a shockwave for 35 damage per rank, scaled by your damage.'), req: 'shieldmax', isNew: true },
  { ...S('dashWake', 'Slip Phase', 'dashWake', 1, 2, 1, '»', 'Erase enemy shots within 85 units throughout a dash. Rank 2 extends the radius to 125.'), req: 'dash', isNew: true },
  { ...S('bossHunter', 'Kingslayer', 'bossHunter', 0.20, 3, 2, 'K', '+20% damage against bosses per rank.'), isNew: true },
  { ...S('bastion', 'Reactive Plating', 'bastion', 0.08, 3, 1, 'A', 'Take 8% less damage per rank.'), isNew: true },
  { ...S('secondSkin', 'Phase Lining', 'secondSkin', 0.10, 3, 1, 'P', '+0.10 seconds of invulnerability after a hit per rank.'), isNew: true },
  { ...S('fieldMedicine', 'Field Medicine', 'fieldMedicine', 0.20, 3, 0, '+', 'HP pickups restore 20% more health per rank.'), isNew: true },
  { ...S('panicPulse', 'Emergency Pulse', 'panicPulse', 1, 2, 2, 'O', 'Taking damage clears nearby bullets and repels foes. 8s cooldown; rank 2 increases radius.'), isNew: true },
  { ...S('levelRepair', 'Recovery Matrix', 'levelRepair', 0.04, 3, 1, '+', 'Restore an extra 4% max HP on level-up per rank.'), isNew: true },
  { ...S('combustion', 'Combustion', 'combustion', 0.25, 3, 2, 'F', '+25% direct damage against burning enemies per rank.'), req: 'fire', isNew: true },
  { ...S('shatter', 'Brittle Ice', 'shatter', 0.25, 3, 2, 'I', '+25% direct damage against frozen enemies per rank.'), isNew: true },
  { ...S('toxinCatalyst', 'Toxin Catalyst', 'toxinCatalyst', 0.30, 3, 2, 'V', '+30% poison damage per rank.'), isNew: true },
  { ...S('chainReach', 'Long-Range Relay', 'chainReach', 0.25, 3, 1, 'L', '+25% lightning jump range per rank.'), isNew: true },
  { ...S('formation', 'Squad Link', 'formation', 0.12, 3, 1, 'S', '+12% helper damage and fire rate per rank.'), kind: 'helper', isNew: true },
  { ...S('interceptor', 'Point Defense', 'interceptor', 1, 2, 2, 'X', 'Intercept a nearby enemy shot every 2s; every 1s at rank 2.'), isNew: true },
  { ...S('dashNova', 'Kinetic Burst', 'dashNova', 1, 3, 1, 'K', 'Starting a dash releases a damaging pulse. Each rank adds damage and radius.'), req: 'dash', isNew: true },
  { ...S('salvage', 'Salvage Contract', 'salvage', 0.12, 3, 1, '$', '+12% base coins at the end of a run per rank.'), isNew: true },
  { ...S('tractorDrone', 'Collector Drone', 'tractorDrone', 1, 2, 1, 'C', 'Each drone periodically pulls up to four distant XP shards toward you.'), kind: 'helper', isNew: true },
  { ...S('mortarDrone', 'Mortar Drone', 'mortarDrone', 1, 2, 2, 'M', 'Each drone bombards a nearby enemy and damages enemies around it.'), kind: 'helper', isNew: true },
];

export const UPGRADES: UpgDef[] = [
  // ---- core stats ----
  S('dmg',    'Damage Amp',   'dmg',    0.16, 5, 1, '⚔', '+16% damage on every weapon'),
  S('rate',   'Rapid Fire',   'rate',   0.13, 5, 1, '⚡', '+13% fire rate'),
  S('hp',     'Reinforce',    'hp',     22,   5, 0, '🛡', '+22 max HP (and heals it)'),
  S('spd',    'Thrusters',    'spd',    0.08, 5, 0, '⛸', '+8% movement speed'),
  S('pspd',   'Ballistics',   'pspd',   0.12, 5, 0, '➹', '+12% projectile speed'),
  S('crit',   'Precision',    'crit',   0.05, 5, 1, '✦', '+5% critical chance'),
  S('critd',  'Brutality',    'critd',  0.25, 4, 2, '☄', '+25% critical damage'),
  S('pickup', 'Magnetize',    'pickup', 0.35, 4, 0, '🧲', '+35% gem magnet radius'),
  S('xpm',    'Insight',      'xpm',    0.15, 4, 1, '📘', '+15% XP gained'),
  S('armor',  'Plating',      'armor',  1,    5, 1, '🧱', '-1 damage from every hit'),
  S('regen',  'Nanorepair',   'regen',  0.6,  5, 1, '✚', '+0.6 HP regenerated / sec'),
  S('psize',  'Big Shot',     'psize',  0.10, 4, 0, '◉', '+10% projectile size'),
  S('pierce', 'Piercer',      'pierce', 1,    4, 2, '⤍', '+1 pierce on projectiles'),
  S('multi',  'Splitfire',    'multi',  1,    3, 3, '⦻', '+1 projectile per shot'),
  S('cd',     'Overclock',    'cd',     0.06, 5, 2, '⏱', '-6% cooldown on everything'),
  S('knock',  'Impact',       'knock',  0.35, 3, 0, '💥', '+35% knockback force'),
  S('thorns', 'Spikes',       'thorns', 4,    4, 1, '🌵', 'Reflect 4 damage on contact'),
  S('leech',  'Vampirism',    'leech',  0.012,3, 2, '🩸', 'Heal 1.2% of damage dealt'),
  S('score',  'Fame',         'score',  0.10, 5, 0, '★', '+10% score from all sources'),
  S('lifespan','Long Shot',   'lifespan',0.20,3, 0, '⌇', '+20% projectile lifetime'),
  S('aoe',    'Blast Radius', 'aoe',    0.15, 4, 2, '✺', '+15% explosion sizes'),
  S('haste',  'Adrenaline',   'haste',  0.08, 4, 1, '🌬', '+8% move & fire speed'),

  // ---- perimeter multi-barrels (shape-native weapon arrays) ----
  // Each level adds +1 barrel around the shape's rim (max 5 total).
  S('barrels', 'Rim Mounts',  'barrels', 1, 4, 2, '⬡', '+1 adjacent, independently aimed barrel (up to 5)'),
  S('focus',   'Focus Fire',  'focus',   0.08, 3, 1, '◎', '+8% projectile speed and beam damage per rank'),

  // ---- elemental weapon infusions ----
  S('fire',    'Incendiary',  'fire',    1, 3, 2, '🔥', 'Hits ignite foes — burn DoT stacks'),
  S('firedmg', 'Hellfire',    'firedmg', 0.30, 3, 2, '🌋', '+30% burn damage & duration'),
  S('frost',   'Cryo Core',   'frost',   1, 3, 2, '❄', 'Hits freeze enemies solid'),
  S('frostpow','Absolute Zero','frostpow',0.25, 3, 2, '🧊', '+25% freeze chance & duration'),
  S('shock',   'Storm Core',  'shock',   1, 3, 2, '⚡', 'Hits arc lightning to nearby foes'),
  S('shockpow','Overcharge',  'shockpow',0.30, 3, 2, 'ϟ', '+30% lightning damage & jump range'),
  S('poison',  'Venom Tips',  'poison',  1, 3, 2, '☠', 'Hits apply lingering poison'),
  S('void',    'Void Mark',   'void',    1, 3, 3, '◉', 'Hits shred armor — foes take +dmg'),

  // ---- weapons ----
  { id: 'w_disc',    name: 'Discs',    kind: 'weapon', max: 1, rarity: 2, icon: '◎', weapon: 'disc',    desc: 'Equip: spinning piercing discs' },
  { id: 'w_laser',   name: 'Laser',    kind: 'weapon', max: 1, rarity: 2, icon: '╱', weapon: 'laser',   desc: 'Equip: instant piercing beam' },
  { id: 'w_bullet',  name: 'Bullets',  kind: 'weapon', max: 1, rarity: 2, icon: '•', weapon: 'bullet',  desc: 'Equip: rapid twin bullets' },
  { id: 'w_orb',     name: 'Orbs',     kind: 'weapon', max: 1, rarity: 2, icon: '❍', weapon: 'orb',     desc: 'Equip: heavy homing orbs' },
  { id: 'w_volley',  name: 'Volley',   kind: 'weapon', max: 1, rarity: 2, icon: '✳', weapon: 'volley',  desc: 'Equip: 6-bolt ring shot' },
  { id: 'w_arc',     name: 'Arc',      kind: 'weapon', max: 1, rarity: 2, icon: '⚡', weapon: 'arc',     desc: 'Equip: chaining lightning' },
  { id: 'w_shell',   name: 'Shell',    kind: 'weapon', max: 1, rarity: 2, icon: '⬣', weapon: 'shell',   desc: 'Equip: explosive cannon shell' },
  { id: 'w_blades',  name: 'Blades',   kind: 'weapon', max: 1, rarity: 2, icon: '✥', weapon: 'blades',  desc: 'Equip: orbiting shredder blades' },
  { id: 'w_nova',    name: 'Nova',     kind: 'weapon', max: 1, rarity: 2, icon: '◉', weapon: 'nova',    desc: 'Equip: pulsing shockwaves' },
  { id: 'w_missile', name: 'Missiles', kind: 'weapon', max: 1, rarity: 2, icon: '➤', weapon: 'missile', desc: 'Equip: exploding homing swarm' },
  { id: 'w_rail',    name: 'Railgun',  kind: 'weapon', max: 1, rarity: 3, icon: '⇶', weapon: 'rail',    desc: 'Equip: row-erasing charged slug' },
  { id: 'wslot',     name: 'Weapon Bay', kind: 'stat', max: 3, rarity: 3, icon: '🧰', stat: 'wslot', per: 1, desc: '+1 weapon slot (carry more weapons)' },
  { id: 'wpower',    name: 'Synergy',  kind: 'stat', stat: 'wpower', per: 0.15, max: 4, rarity: 2, icon: '🔗', desc: '+15% damage per extra weapon' },
  { id: 'aux',       name: 'Auxiliary Fire', kind: 'stat', stat: 'aux', per: 1, max: 2, rarity: 2, icon: '⟳', desc: '+15% fire rate for all secondary weapons per rank' },

  // ---- shape cores ----
  { id: 'shape_triangle', name: 'Core: Triangle', kind: 'shape', shape: 'triangle', max: 1, rarity: 2, icon: '▲', desc: 'Become a Triangle — fast, fragile, lasers' },
  { id: 'shape_square',   name: 'Core: Square',   kind: 'shape', shape: 'square',   max: 1, rarity: 2, icon: '■', desc: 'Become a Square — tanky bullet sprayer' },
  { id: 'shape_pentagon', name: 'Core: Pentagon', kind: 'shape', shape: 'pentagon', max: 1, rarity: 2, icon: '⬟', req: 'shape_triangle', desc: 'Become a Pentagon — homing orbs, +DMG' },
  { id: 'shape_hexagon',  name: 'Core: Hexagon',  kind: 'shape', shape: 'hexagon',  max: 1, rarity: 3, icon: '⬢', req: 'shape_square',   desc: 'Become a Hexagon — bolt volleys, +HP' },
  { id: 'shape_heptagon', name: 'Core: Heptagon', kind: 'shape', shape: 'heptagon', max: 1, rarity: 3, icon: '⬡', req: 'shape_pentagon', desc: 'Become a Heptagon — chain lightning' },
  { id: 'shape_octagon',  name: 'Core: Octagon',  kind: 'shape', shape: 'octagon',  max: 1, rarity: 3, icon: '8', req: 'shape_hexagon',  desc: 'Become an Octagon — cannon. Slow but devastating' },
  { id: 'shape_diamond', name: 'Core: Diamond', kind: 'shape', shape: 'diamond', max: 1, rarity: 2, icon: '♦', isNew: true, desc: 'Fast and fragile. Fire a railgun through entire rows.' },
  { id: 'shape_star', name: 'Core: Star', kind: 'shape', shape: 'star', max: 1, rarity: 2, icon: '★', isNew: true, desc: 'Fire twin homing missiles that explode on impact.' },
  { id: 'shape_cross', name: 'Core: Cross', kind: 'shape', shape: 'cross', max: 1, rarity: 2, icon: '✚', isNew: true, desc: 'Gain two orbit guards and send out wide shockwaves at close range.' },

  // ---- helpers ----
  S('drone',     'Helper Drone',  'drone',     1,    5, 1, '👾', '+1 orbiting drone that shoots for you'),
  S('droneDmg',  'Drone Ammo',    'droneDmg',  0.25, 4, 1, '🔩', '+25% drone & turret damage'),
  S('droneRate', 'Drone Servos',  'droneRate', 0.15, 3, 1, '⚙', '+15% drone fire rate'),
  S('orbit',     'Orbit Guard',   'orbit',     1,    4, 2, '◌', '+1 orbiting guard orb (blocks & hurts)'),
  S('turret',    'Sentinel Kit',  'turret',    1,    4, 2, '🗼', 'Drop an extra auto-turret each wave'),
  S('mine',      'Mine Layer',    'mine',      1,    4, 1, '⚓', 'Drop mines behind you as you move'),
  S('companion', 'Ally Shape',    'companion', 1,    3, 3, '◈', 'A friendly shape fights at your side'),
  S('companionDmg','Ally Power',  'companionDmg', 0.30, 3, 2, '💠', '+30% ally damage & size'),
  S('shieldorbs','Guard Frenzy',  'shieldorbs',0.20, 3, 1, '🌀', '+20% orbit speed & orbit damage'),
  // new specialised helpers
  S('laserDrone',  'Laser Wasp',    'laserDrone',  1, 3, 2, '◈', '+1 laser drone that fires piercing beams'),
  S('frostDrone',  'Cryo Mite',     'frostDrone',  1, 3, 2, '❄', '+1 cryo drone that freezes on hit'),
  S('fireDrone',   'Ember Scout',   'fireDrone',   1, 3, 2, '🔥', '+1 flame drone that scorches foes'),
  S('shockDrone',  'Spark Bug',     'shockDrone',  1, 3, 2, '⚡', '+1 spark drone that chains lightning'),
  S('healDrone',   'Medic Pod',     'healDrone',   1, 3, 2, '✚', '+1 medic drone that regenerates you'),
  S('shieldDrone', 'Aegis Bit',     'shieldDrone', 1, 2, 3, '⬤', '+1 aegis drone that recharges your shield'),
  S('sniper',      'Sniper Nest',   'sniper',      1, 3, 2, '◎', 'Deploy a long-range sniper turret'),
  S('flamethrower','Incinerator',   'flamethrower',1, 3, 2, '♨', 'Deploy a short-range flamethrower turret'),
  S('beacon',      'Aura Beacon',   'beacon',      1, 2, 3, '✧', 'Beacon boosts fire rate while nearby'),
  S('wolf',        'Pack Leader',   'wolf',        1, 3, 2, '▲', '+1 aggressive wolf-shape companion'),
  S('golem',       'Stone Golem',   'golem',       1, 2, 3, '■', '+1 tanky golem that draws fire'),
  S('prism',       'Light Prism',   'prism',       1, 3, 2, '◆', '+1 orbiting prism that refracts beams'),

  // ---- mobility & defence ----
  { id: 'dash',    name: 'Dash Drive', kind: 'special', max: 1, rarity: 2, icon: '»', desc: 'UNLOCK DASH — burst forward (Space / button)' },
  S('dashcd',   'Dash Coils',    'dashcd',   0.25, 3, 1, '⇴', '-25% dash cooldown'),
  S('shieldmax','Barrier',       'shieldmax',1,    3, 2, '⬤', '+1 shield charge that blocks a hit'),
  S('shieldreg','Barrier Coil',  'shieldreg',0.35, 3, 2, '⟲', '-35% shield recharge time'),
  S('secondwind','Second Wind',  'secondwind',1,    1, 3, '♥', 'Revive once at 50% HP'),
  S('regenkill','Kill Repair',   'regenkill',0.35, 3, 1, '⊕', 'Heal 0.35 HP per kill'),

  // ---- offensive specials ----
  S('homing',   'Homing Field',  'homing',   0.5,  3, 2, '🧭', 'Projectiles curve toward enemies'),
  S('ricochet', 'Ricochet',      'ricochet', 1,    3, 3, '⤡', 'Projectiles bounce to a new target'),
  S('explode',  'Volatile Hits', 'explode',  1,    3, 2, '🧨', '15% chance hits explode'),
  S('chainhit', 'Chain Reaction','chainhit', 1,    3, 2, '⛓', 'Hits arc to 1 nearby enemy'),
  S('exec',     'Executioner',   'exec',     0.18, 3, 1, '☠', '+18% damage to enemies below 35% HP'),
  S('giant',    'Giant Slayer',  'giant',    0.22, 3, 1, '🗡', '+22% damage to large enemies'),
  S('swarm',    'Swarm Slayer',  'swarm',    0.25, 3, 1, '🐝', '+25% damage to small enemies'),
  S('deathbomb','Corpse Burst',  'deathbomb',1,    3, 1, '☄', 'Enemies explode on death'),
  S('bloom',    'Bullet Bloom',  'bloom',    1,    3, 1, '✹', 'Projectiles split once on expiry'),
  S('freeze',   'Cryo Hits',     'freeze',   0.25, 3, 2, '❄', '25% chance to freeze enemies'),
  S('slowfield','Gravity Well',  'slowfield',0.22, 3, 2, '◎', 'Nearby enemies are slowed 22%'),
  S('bombdrop', 'Carpet Bomb',   'bombdrop', 1,    3, 2, '💣', 'Auto-drop bombs around you'),
  S('glass',    'Glass Cannon',  'glass',    1,    3, 2, '🔮', '+35% damage, -12% max HP'),
  S('timewarp', 'Time Dilation', 'timewarp', 1,    2, 2, '⌛', 'Time slows when you are below 30% HP'),
  S('xpwave',   'Wisdom Burst',  'xpwave',   1,    2, 1, '✧', 'Level-ups blast XP gems outward'),
  S('combo',    'Combo Engine',  'combo',    0.5,  3, 2, '🔥', '+50% combo window & score scaling'),
  S('lucky',    'Lucky Draw',    'lucky',    0.4,  3, 1, '🍀', 'Better upgrade rarities appear'),
  S('overheat', 'Overheat',      'overheat', 1,    2, 2, '♨', 'Fire rate ramps up while continuously shooting'),
  S('mark',     'Hunter Mark',   'mark',     1,    3, 2, '◎', 'First hit marks foes for +25% damage'),
  ...EXPANSION_UPGRADES,
];

function countTiers(): number {
  let n = 0;
  for (const u of UPGRADES) n += u.max;
  return n;
}
export const TOTAL_TIERS = countTiers();

export interface PoolEntry {
  key: string;
  def: UpgDef;
  level: number; // 1-based tier
}

export function buildPool(): PoolEntry[] {
  const pool: PoolEntry[] = [];
  for (const def of UPGRADES) {
    for (let l = 1; l <= def.max; l++) pool.push({ key: def.id + ':' + l, def, level: l });
  }
  return pool;
}

/* ---------------- helpers ---------------- */

export function polyPath(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, sides: number, rot: number) {
  ctx.beginPath();
  if (sides <= 2) {
    ctx.arc(x, y, r, 0, Math.PI * 2);
    return;
  }
  for (let i = 0; i < sides; i++) {
    const a = rot + (i / sides) * Math.PI * 2;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

export function shapeVertices(x: number, y: number, r: number, sides: number, rot: number, outline?: ShapeDef['outline']) {
  const v: number[] = [];
  if (outline) {
    const cos = Math.cos(rot) * r, sin = Math.sin(rot) * r;
    for (const [dx, dy] of outline) v.push(x + dx * cos - dy * sin, y + dx * sin + dy * cos);
    return v;
  }
  if (sides <= 2) {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      v.push(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    return v;
  }
  for (let i = 0; i < sides; i++) {
    const a = rot + (i / sides) * Math.PI * 2;
    v.push(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  return v;
}

import { Game } from './engine';
import { ENEMIES, SHAPES, type EnemyDef } from './defs';
import { render } from './render';
import { THEMES, WINTER_ARENA } from './meta';
import { WINTER_BOSS } from './winterEvent';
import { EVIL_SANTA, POLAR_FORGER, WINTER_BOSS_MINIONS } from './winterBosses';
import type { CoopView } from './coopWire';
import type { Lang } from '../i18n';

type Point = { x: number; y: number };
type Motion = { obj: Point; from: Point; to: Point };
export type CoopTouch = { x0: number; y0: number; x: number; y: number };
type Pilot = CoopView['pilots'][number];
type Seat = 0 | 1;
const enemyDefs: Record<string, EnemyDef> = { ...ENEMIES, [WINTER_BOSS.id]: WINTER_BOSS, [EVIL_SANTA.id]: EVIL_SANTA,
  [POLAR_FORGER.id]: POLAR_FORGER, ...WINTER_BOSS_MINIONS };
const themeDefs = new Map([...THEMES, WINTER_ARENA].map(theme => [theme.id, theme]));
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
const lerp = (a: number, b: number, p: number) => a + (b - a) * p;

/** Native draw context only. A Game instance supplies render helpers/visual
 * defaults; neither resize nor draw here advances a tick, issues a command,
 * changes persistence, or computes any authoritative outcome. */
export function createCoopRenderer(canvas: HTMLCanvasElement) {
  const game = new Game(canvas, () => {});
  const partner = new Game(canvas, () => {});
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let current: CoopView | null = null;
  let previous: CoopView | null = null;
  let incomingAt = 0;
  let interpolatingFor = 90;
  let currentSeat: Seat | null = null;
  let motions: Motion[] = [];
  let oldPositions = new Map<string, Point>();
  let positions = new Map<string, Point>();
  let lastFrame = 0;
  let snapCamera = true;
  let stageWidth = -1, stageHeight = -1, stageDpr = -1;

  function move<T extends Point>(key: string, obj: T, maxJump = 100): T {
    const target = { x: obj.x, y: obj.y };
    positions.set(key, target);
    const from = oldPositions.get(key);
    if (from && Math.abs(from.x - obj.x) < maxJump && Math.abs(from.y - obj.y) < maxJump) {
      motions.push({ obj, from, to: target });
    }
    return obj;
  }

  function unpack(view: CoopView) {
    oldPositions = positions;
    positions = new Map();
    motions = [];
    game.theme = themeDefs.get(view.theme) ?? THEMES[0];
    game.buildTokenDrop = view.token ? { x: view.token[0], y: view.token[1] } : null;
    const color = (str: number) => view.colors[str] ?? '#ffffff';
    // Cast compact, renderer-only projections to the engine's full entity types.
    // These are never passed to step/frame/reset or a gameplay method.
    game.enemies = view.enemies.map(([id, name, x, y, r, sides, hp, maxHp, rot, flash, age, state, windup, ax, ay, flags, frozen, atk, pattern]) =>
      move('enemy' + id, { active: true, x, y, r, sides, hp, maxHp, rot, flash, age, state, windup, ax, ay,
        enraged: Boolean(flags & 1), burn: flags & 2, poison: flags & 4, marked: flags & 8, voided: flags & 16, frozen, atk, pattern,
        def: enemyDefs[name] ?? ENEMIES.ecircle })) as Game['enemies'];
    game.ebullets = view.enemyBullets.map(([id, x, y, vx, vy, r, ink, kind, rot]) =>
      move('bullet' + id + ':' + kind, { active: true, x, y, vx, vy, r, color: color(ink), kind, rot })) as Game['ebullets'];
    game.projs = view.projectiles.map(([id, x, y, vx, vy, r, ink, kind, rot, crit]) =>
      move('shot' + id + ':' + kind, { active: true, x, y, vx, vy, r, color: color(ink), kind, rot, crit })) as Game['projs'];
    game.pickups = view.pickups.map(([id, x, y, v, life, heal]) =>
      move('pickup' + id + ':' + v + ':' + heal, { active: true, x, y, v, life, heal })) as Game['pickups'];
    game.orbitals = view.orbitals.map(([id, x, y, r, kind, ink, spin]) =>
      move('orb' + id + ':' + kind, { active: true, x, y, r, kind, color: color(ink), spin })) as Game['orbitals'];
    game.helpers = view.helpers.map(([id, x, y, r, kind, ink, rot, life]) =>
      move('helper' + id + ':' + kind, { active: true, x, y, r, kind, color: color(ink), rot, life })) as Game['helpers'];
    game.mines = view.mines.map(([x, y, t, armed]) => ({ active: true, x, y, t, armed })) as Game['mines'];
    game.hazards = view.hazards.map(([x, y, r, delay, windup, life, ink]) => ({
      active: true, x, y, r, delay, windup, life, color: color(ink),
    })) as Game['hazards'];
    game.toxicClouds = view.clouds.map(([x, y, expires]) => ({ x, y, expires, nextTick: 0, power: 0 }));
    game.fx.parts = view.particles.map(([x, y, life, max, size, sides, rot, ink]) => ({
      active: true, x, y, life, max, size, sides, rot, color: color(ink),
    })) as Game['fx']['parts'];
    game.fx.rings = view.rings.map(([x, y, r, life, max, w, ink]) => ({
      active: true, x, y, r, life, max, w, color: color(ink),
    })) as Game['fx']['rings'];
    game.fx.beams = view.beams.map(([x1, y1, x2, y2, life, max, w, ink]) => ({
      active: true, x1, y1, x2, y2, life, max, w, color: color(ink),
    }));
    game.fx.floats = view.floats.map(([x, y, life, max, size, ink, text]) => ({
      active: true, x, y, life, max, size, color: color(ink), text,
    })) as Game['fx']['floats'];
  }

  function resize() {
    const bounds = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(bounds.width));
    const h = Math.max(1, Math.round(bounds.height));
    if (w === stageWidth && h === stageHeight && dpr === stageDpr) return;
    stageWidth = w; stageHeight = h; stageDpr = dpr;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    game.W = partner.W = w;
    game.H = partner.H = h;
    game.dpr = partner.dpr = dpr;
    // Keep the original ranked arena and 8% camera zoom-out; viewport changes
    // are purely local and never alter authoritative world coordinates.
    const zoom = clamp(Math.min(w, h) / 900, .6, 1);
    game.viewScale = Math.max(zoom, w / 1600, h / 1200) / 1.08;
    game.stars = Array.from({ length: Math.floor(w * h / 8500) }, (_, i) => ({
      x: (i * .61803398875 % 1) * w, y: (i * .41421356237 % 1) * h, z: .3 + (i * .73205080757 % 1) * .7,
    }));
    snapCamera = true;
  }

  function setPilot(g: Game, p: Pilot, old: Pilot, factor: number, lang: Lang, view: CoopView) {
    const blend = p.down === old.down && Math.hypot(p.x - old.x, p.y - old.y) < 120 ? factor : 1;
    g.px = lerp(old.x, p.x, blend);
    g.py = lerp(old.y, p.y, blend);
    g.pvx = p.vx;
    g.pvy = p.vy;
    g.aimA = p.aim;
    g.hp = p.hp; g.maxHp = p.maxHp; g.invuln = p.invuln; g.shield = p.shield;
    g.shapeId = Object.prototype.hasOwnProperty.call(SHAPES, p.shape) ? p.shape : 'circle';
    g.weapons = p.weapons;
    g.playerColor = p.color; g.cosmeticSkinId = p.skin; g.cosmeticPrestigeTrailId = p.trailId;
    g.cosmeticPrestigeTrail = p.trail; g.cosmeticWinterTrail = p.winterTrail;
    g.score = p.score; g.level = p.level; g.xp = p.xp; g.xpNeed = p.xpNeed; g.combo = p.combo; g.comboT = p.comboT;
    g.lang = lang;
    g.phase = p.down ? 'dead' : 'playing';
    g.elapsed = lerp(previous?.time ?? view.time, view.time, factor);
    g.wave = p.wave; g.endless = p.endless;
    g.bannerText = p.banner ?? ''; g.bannerT = p.bannerT;
    // Render uses only these two stats, not any latent simulation internals.
    g.stats = { barrels: Math.max(0, (p.mounts[0]?.length ?? 1) - 1), comboPow: p.comboPow } as Game['stats'];
    Object.defineProperties(g, {
      bossesCleared: { configurable: true, value: p.bosses },
      showsFirstComboKill: { configurable: true, value: p.firstCombo },
    });
    g.getWeaponMount = (weapon, barrel) => {
      const mount = p.mounts[weapon]?.[barrel ?? 0];
      return mount ? { x: mount.x + g.px - p.x, y: mount.y + g.py - p.y, angle: mount.angle }
        : { x: g.px, y: g.py, angle: g.aimA };
    };
  }

  function draw(view: CoopView | null | undefined, seat: Seat, lang: Lang, nowMs: number, touch?: CoopTouch, shakeEnabled = true) {
    if (!view || view.v !== 1) return;
    resize();
    if (view !== current || seat !== currentSeat) {
      const reset = !current || seat !== currentSeat || view.time < current.time;
      if (reset) { positions.clear(); snapCamera = true; }
      previous = reset ? view : current;
      interpolatingFor = reset ? 1 : clamp(nowMs - incomingAt, 45, 130);
      current = view;
      currentSeat = seat;
      incomingAt = nowMs;
      unpack(view);
    }
    const factor = clamp((nowMs - incomingAt) / interpolatingFor, 0, 1);
    for (const { obj, from, to } of motions) {
      obj.x = lerp(from.x, to.x, factor); obj.y = lerp(from.y, to.y, factor);
    }
    const other = seat === 0 ? 1 : 0;
    const localPilot = view.pilots[seat], remotePilot = view.pilots[other];
    setPilot(game, localPilot, previous?.pilots[seat] ?? localPilot, factor, lang, view);
    setPilot(partner, remotePilot, previous?.pilots[other] ?? remotePilot, factor, lang, view);
    game.worldW = view.width;
    game.worldH = view.height;
    const canShake = shakeEnabled && !reducedMotion?.matches;
    game.fx.shakeX = canShake ? localPilot.shake[0] : 0;
    game.fx.shakeY = canShake ? localPilot.shake[1] : 0;
    const flash = localPilot.flash;
    game.fx.flash = flash && canShake
      ? { active: true, life: flash[0], max: flash[1], color: view.colors[flash[2]] ?? '#fff', power: flash[3] }
      : { active: false, life: 0, max: 1, color: '#fff', power: 0 };
    game.touchActive = !!touch && !localPilot.down;
    if (touch) { game.tOx = touch.x0; game.tOy = touch.y0; game.tX = touch.x; game.tY = touch.y; }
    // A fallen pilot follows the surviving pilot until the room ends.
    const focus = localPilot.down && !remotePilot.down ? partner : game;
    const vw = game.W / game.viewScale, vh = game.H / game.viewScale;
    const tx = clamp(focus.px - vw / 2, 0, Math.max(0, view.width - vw));
    const ty = clamp(focus.py - vh / 2, 0, Math.max(0, view.height - vh));
    const f = snapCamera ? 1 : clamp((nowMs - lastFrame) * .009, 0, 1);
    game.camX = lerp(game.camX, tx, f); game.camY = lerp(game.camY, ty, f);
    snapCamera = false;
    lastFrame = nowMs;
    render(game, nowMs / 1000, { partner, localSeat: seat, down: localPilot.down, partnerDown: remotePilot.down });
  }

  return { draw };
}

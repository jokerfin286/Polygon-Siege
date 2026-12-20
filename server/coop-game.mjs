const WIDTH = 960;
const HEIGHT = 600;
const TOTAL_WAVES = 4;
const LIGHTNING_CHAIN_RADIUS = 170;
const FROZEN_CHAIN_MULTIPLIER = 1.35;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function card(id, ru, en) { return Object.freeze({ id, ru, en }); }
const common = [
  card('damage', 'Мощь: +20% к урону', 'Power: +20% damage'),
  card('vitality', 'Стойкость: +25 ОЗ и лечение', 'Vitality: +25 max HP and heal'),
];
const options = [
  [...common, card('deep-freeze', 'Глубокая заморозка: +0,6 с', 'Deep freeze: +0.6s')],
  [...common, card('fast-arc', 'Быстрая дуга: +20% к темпу атаки', 'Quick arc: +20% fire rate')],
];

export function createCoopGame() {
  let wave = 1, comboCount = 0, id = 0, status = 'playing';
  let effects = [], enemies = [], countdown = null;
  const players = [0, 1].map(i => ({
    x: 445 + 70 * i, y: 310, hp: 100, maxHp: 100, level: 1,
    element: i === 0 ? 'ice' : 'lightning', build: [], choices: null,
    dx: 0, dy: 0, shot: i === 0 ? 0 : 0.22, dashCooldown: 0, dashTime: 0, dashHeld: false,
    dashX: 0, dashY: 0, damage: i === 0 ? 13 : 20, rate: i === 0 ? 0.8 : 0.68, freeze: 1.2,
  }));

  function spawn() {
    const n = 4 + wave;
    for (let i = 0; i < n; i++) {
      const angle = 2 * Math.PI * i / n - Math.PI / 2;
      const boss = i === 0 && wave === TOTAL_WAVES;
      const hp = boss ? 270 : 27 + wave * 7;
      enemies.push({ id: ++id, x: 480 + Math.cos(angle) * 315,
        y: 300 + Math.sin(angle) * 235, hp, maxHp: hp, boss,
        freezeTime: 0, frozenBy: null, hit: 0,
        speed: boss ? 48 : 65 + wave * 5 + i % 3 * 8 });
    }
  }
  spawn();

  function input(slot, packet) {
    if ((slot !== 0 && slot !== 1) || status !== 'playing' || !packet || typeof packet !== 'object') return;
    const p = players[slot];
    if (p.hp <= 0) return;
    if (Number.isFinite(packet.x)) p.dx = clamp(packet.x, -1, 1);
    if (Number.isFinite(packet.y)) p.dy = clamp(packet.y, -1, 1);
    if (typeof packet.dash === 'boolean') {
      const length = Math.hypot(p.dx, p.dy);
      if (packet.dash && !p.dashHeld && p.dashCooldown <= 0 && length > 0) {
        p.dashX = p.dx / length; p.dashY = p.dy / length;
        p.dashCooldown = 2.8; p.dashTime = 0.17;
      }
      p.dashHeld = packet.dash;
    }
    const choice = p.choices?.find(c => c.id === packet.choice);
    if (!choice) return;
    p.choices = null;
    p.build.push(choice.id);
    if (choice.id === 'damage') p.damage *= 1.2;
    if (choice.id === 'vitality') {
      p.maxHp += 25; p.hp = Math.min(p.maxHp, p.hp + 45);
    }
    if (choice.id === 'deep-freeze') p.freeze += 0.6;
    if (choice.id === 'fast-arc') p.rate /= 1.2;
  }

  function nearest(origin, candidates, radius) {
    let candidate = null, best = radius;
    for (const e of candidates) {
      if (e.hp <= 0) continue;
      const distance = dist(origin, e);
      if (distance < best) { best = distance; candidate = e; }
    }
    return candidate;
  }

  function shot(p, slot, target) {
    effects.push({ kind: p.element, x: p.x, y: p.y, toX: target.x, toY: target.y, ttl: 0.21 });
    const frozenByTeammate = target.freezeTime > 0 && target.frozenBy === 1 - slot;
    target.hp -= p.damage;
    if (p.element === 'ice') {
      target.freezeTime = p.freeze * (target.boss ? 0.45 : 1);
      target.frozenBy = slot;
    } else {
      const reach = LIGHTNING_CHAIN_RADIUS * (frozenByTeammate ? FROZEN_CHAIN_MULTIPLIER : 1);
      const second = nearest(target, enemies.filter(e => e.id !== target.id), reach);
      if (second) {
        second.hp -= p.damage * 0.35;
        if (frozenByTeammate) comboCount++;
        effects.push({ kind: frozenByTeammate ? 'combo' : 'lightning', x: target.x, y: target.y, toX: second.x, toY: second.y, ttl: 0.39 });
      }
    }
  }

  function tick(dt) {
    if (status !== 'playing') return;
    effects = effects.filter(e => (e.ttl -= dt) > 0);
    for (const [slot, p] of players.entries()) {
      if (p.hp <= 0) continue;
      p.dashCooldown -= dt;
      const norm = Math.max(1, Math.hypot(p.dx, p.dy));
      const dashing = p.dashTime > 0;
      const speed = dashing ? 520 : 205;
      p.x = clamp(p.x + (dashing ? p.dashX : p.dx / norm) * speed * dt, 18, WIDTH - 18);
      p.y = clamp(p.y + (dashing ? p.dashY : p.dy / norm) * speed * dt, 18, HEIGHT - 18);
      p.dashTime -= dt;
      p.shot = Math.max(0, p.shot - dt);
      const frozen = slot === 1 && p.shot <= 0
        ? enemies.filter(e => e.freezeTime > 0 && e.frozenBy === 0)
        : [];
      const target = p.shot <= 0 && (nearest(p, frozen, 275) ?? nearest(p, enemies, 275));
      if (target) { p.shot = p.rate; shot(p, slot, target); }
    }

    for (const e of enemies) {
      if (e.hp <= 0) continue;
      e.freezeTime -= dt;
      if (e.freezeTime > 0 && !e.boss) continue;
      const target = nearest(e, players, Infinity);
      if (!target) break;
      const distance = dist(e, target);
      const radius = e.boss ? 36 : 22;
      e.hit -= dt;
      if (distance > radius) {
        const travel = Math.min(distance - radius, dt * e.speed * (e.freezeTime > 0 ? 0.45 : 1));
        e.x += (target.x - e.x) * travel / distance;
        e.y += (target.y - e.y) * travel / distance;
      } else if (e.hit <= 0 && target.dashTime <= 0) {
        target.hp = Math.max(0, target.hp - (e.boss ? 17 : 7));
        e.hit = e.boss ? 0.8 : 1.05;
      }
    }
    if (players.every(p => p.hp <= 0)) { status = 'lost'; return; }
    enemies = enemies.filter(e => e.hp > 0);
    if (enemies.length) return;
    if (wave === TOTAL_WAVES) { status = 'won'; return; }
    if (countdown === null) {
      countdown = 2.5;
      for (const [slot, p] of players.entries()) {
        if (p.hp <= 0) continue;
        p.level++;
        // Take any unspent previous choice before offering the next one.
        if (p.choices) input(slot, { choice: p.choices[0].id });
        p.choices = options[slot];
        p.hp = Math.min(p.maxHp, p.hp + 20);
      }
    }
    countdown -= dt;
    if (countdown <= 0) { countdown = null; wave++; spawn(); }
  }

  function step(dt) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    let left = Math.min(dt, 0.25);
    while (left > 1e-8 && status === 'playing') {
      const part = Math.min(left, 1 / 60);
      tick(part); left -= part;
    }
  }

  function snapshot() {
    return {
      status, wave, totalWaves: TOTAL_WAVES, comboCount,
      players: players.map(({ x, y, hp, maxHp, element, level, build, choices }) =>
        ({ x, y, hp, maxHp, element, level, build: [...build], choices: choices?.map(c => ({ ...c })) ?? null })),
      enemies: enemies.map(({ id, x, y, hp, maxHp, freezeTime, boss }) =>
        ({ id, x, y, hp, maxHp, frozen: freezeTime > 0, boss })),
      effects: effects.map(({ ttl, ...e }) => e),
    };
  }
  return { step, input, snapshot, get status() { return status; } };
}

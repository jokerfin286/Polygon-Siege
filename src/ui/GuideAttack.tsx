import { useEffect, useMemo, useRef, useState } from 'react';
import { Game, type GuideScene } from '../game/engine';
import { guideUpgradeScene, guideHasScene } from '../game/guideScenes';
import { render } from '../game/render';
import { SHAPES, UPGRADES, WEAPONS, type UpgDef } from '../game/defs';
import { shapeName, upgName, weaponName, type Lang } from '../i18n';

const copy = {
  ru: { demo: 'Демонстрация в игре', play: 'Воспроизвести', pause: 'Пауза', restart: 'Повторить', scene: 'Учебная сцена на движке игры. Учебные цели и начальные позиции заданы для наглядности; забег не сохраняется.', rank: 'Ранг мастерства', no: 'Без мастерства', yes: 'С мастерством', effect: 'Эффект на выбранном ранге', base: 'База', phase: 'Фаза', passive: 'Числовой эффект', mastery: 'Мастерство — две разные карты на каждое ядро, а не новые ядра. Выпадают при повышении уровня, по 1 из 6 слотов, до 3 рангов. Можно взять обе карты. После забега эффекты сбрасываются. Ранг ядра из кейсов — отдельная постоянная прокачка.', metrics: 'Сравнение без других улучшений (ядро 1-го ранга)', ordinary: 'Атака не меняет форму ядра. Если меняются только параметры, смотри числа ниже.', notAttack: 'У этого улучшения нет отдельной атаки. Эффект применяется к характеристикам или наградам, как описано ниже.', legacy: 'Смена ядра в забеге доступна в старых правилах и событии. В обычном режиме ядро выбирается до старта.', phaseHelp: 'Выбери фазу, чтобы увидеть предупреждения и атаки.', requires: 'В сцене также включены необходимые улучшения:', rankWord: 'Ранг' },
  en: { demo: 'Live game demonstration', play: 'Play', pause: 'Pause', restart: 'Replay', scene: 'Training scene using the actual game engine. Practice targets and starting positions are staged for clarity; no run is saved.', rank: 'Mastery rank', no: 'Without mastery', yes: 'With mastery', effect: 'Effect at selected rank', base: 'Base', phase: 'Phase', passive: 'Numerical effect', mastery: 'Mastery means two different cards for each core, not additional cores. They appear on level-up, use one of six slots each and have up to three ranks. You can equip both cards. Effects reset after a run. Core ranks from cases are separate permanent progression.', metrics: 'Comparison without other upgrades (rank 1 core)', ordinary: 'The core keeps its shape. When only stats change, check the numbers below.', notAttack: 'This upgrade has no distinct attack. Its effect applies to stats or rewards as described below.', legacy: 'Changing cores mid-run is available under old rules and in the event. In Normal mode, select your core before starting.', phaseHelp: 'Choose a phase to see its warnings and attacks.', requires: 'This scene also includes prerequisite upgrades:', rankWord: 'Rank' },
} as const;

const prefersReduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function GuideAttack({ lang, scene }: { lang: Lang; scene: GuideScene }) {
  const x = copy[lang];
  const canvas = useRef<HTMLCanvasElement>(null);
  const game = useRef<Game | null>(null);
  const [playing, setPlaying] = useState(!prefersReduced());
  const [generation, restart] = useState(0);
  // A plain data spec keeps parent clocks (e.g. event countdown) from
  // resetting the canvas. One active demo at a time; no listeners on game input.
  const key = JSON.stringify(scene);
  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    const spec = JSON.parse(key) as GuideScene;
    const g = game.current = new Game(node, () => {}, true);
    g.lang = lang;
    g.prepareGuide(spec);
    // Initial still contains actual projectiles/telegraphs even with reduced motion.
    for (let i = 0; i < (spec.enemy ? 39 : 4); i++) g.advanceGuide(1 / 60, spec);
    render(g, g.elapsed, true);
    return () => { game.current = null; };
  }, [key, generation, lang]);
  useEffect(() => {
    const node = canvas.current;
    const g = game.current;
    if (!node || !g || !playing) return;
    let visible = true, last = 0, acc = 0, frame = 0;
    const observer = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(entries => {
      visible = entries[0]?.isIntersecting ?? false;
      last = 0; acc = 0;
    }) : undefined;
    observer?.observe(node);
    const spec = JSON.parse(key) as GuideScene;
    const tick = (now: number) => {
      if (visible && !document.hidden) {
        if (last) acc += Math.min(.09, (now - last) / 1000);
        last = now;
        while (acc >= 1 / 60) { g.advanceGuide(1 / 60, spec); acc -= 1 / 60; }
        render(g, g.elapsed, true);
      } else { last = 0; acc = 0; }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); observer?.disconnect(); };
  }, [key, generation, lang, playing]);
  return <div className="ps-guide-live" data-guide-scene={scene.enemy ?? scene.effect ?? scene.core}>
    <div className="ps-guide-live-top"><strong>{x.demo}</strong><div>
      <button type="button" onClick={() => setPlaying(v => !v)} aria-pressed={!playing}>{playing ? 'Ⅱ ' + x.pause : '▶ ' + x.play}</button>
      <button type="button" onClick={() => restart(v => v + 1)}>↻ {x.restart}</button>
    </div></div>
    <canvas ref={canvas} width={640} height={400} role="img" aria-label={x.demo} />
    <p>{x.scene}</p>
  </div>;
}

export function GuideEnemyAttack({ lang, core, id, phases = 1, winter = false }: { lang: Lang; core: string; id: string; phases?: number; winter?: boolean }) {
  const [phase, setPhase] = useState(1);
  const x = copy[lang];
  return <div>
    {phases > 1 && <div className="ps-guide-segment" aria-label={x.phase}>
      {Array.from({ length: phases }, (_, i) => <button key={i} type="button" aria-pressed={phase === i + 1} onClick={() => setPhase(i + 1)}>{x.phase} {i + 1}</button>)}
    </div>}
    <GuideAttack lang={lang} scene={{ core: winter ? 'circle' : core, enemy: id, phase, winter }} />
    {phases > 1 && <p className="ps-guide-note">{x.phaseHelp}</p>}
  </div>;
}

type Metrics = ReturnType<Game['guideMasteryStats']>;
type Metric = keyof Metrics;
const masteryMetrics: Record<string, Metric[]> = {
  circleGyro: ['rate','ricochet'], circleFlow: ['speed','regen'],
  trianglePrism: ['damage','width'], triangleSlip: ['speed','crit'],
  squareBelt: ['damage','pierce'], squareFortress: ['hp','armor'],
  pentagonSeek: ['projectileSpeed','damage'], pentagonVenom: ['poison'],
  hexagonBurst: ['count','rate'], hexagonGuard: ['hp','guards'],
  heptagonRelay: ['jumps','jumpRange'], heptagonCharge: ['damage','shield'],
  octagonSiege: ['damage','radius'], octagonTreads: ['speed','armor'],
  diamondLens: ['damage','width'], diamondDrift: ['speed','crit'],
  starSwarm: ['count'], starFlare: ['projectileSpeed','radius'],
  crossResonance: ['radius','rate'], crossSanctuary: ['hp','regen'],
};
const metricLabels: Record<Metric, [string,string]> = {
  hp: ['Макс. здоровье','Max HP'], armor: ['Броня','Armor'], speed: ['Скорость (ед./с)','Speed (units/s)'], regen: ['Лечение (ХП/с)','Healing (HP/s)'], crit: ['Шанс крита, %','Crit chance, %'],
  shield: ['Заряды щита','Shield charges'], guards: ['Орбитальные стражи','Orbit guards'], rate: ['Атак/с','Attacks/s'], damage: ['Базовый урон за попадание','Base damage per hit'],
  width: ['Ширина зоны попадания луча','Beam hit width'], count: ['Снарядов за залп','Shots per volley'], projectileSpeed: ['Скорость снаряда','Projectile speed'], ricochet: ['Доп. рикошетов','Extra ricochets'],
  pierce: ['Доп. пробитий','Extra pierces'], jumps: ['Целей в цепи (макс.)','Max chain targets'], jumpRange: ['Дальность прыжка молнии','Chain jump range'],
  radius: ['Радиус атаки','Attack radius'], poison: ['Урон яда/с от попадания, %','Poison damage/s per hit, %'],
};
function fmt(n: number, lang: Lang, metric: Metric) {
  if (metric === 'poison') return n ? n.toLocaleString(lang, { maximumFractionDigits: 2 }) + '%' : lang === 'ru' ? 'Нет яда' : 'No poison';
  return n.toLocaleString(lang, { maximumFractionDigits: 2 });
}
export function GuideMastery({ lang, upgrade }: { lang: Lang; upgrade: UpgDef }) {
  const x = copy[lang];
  const core = upgrade.forShape!;
  const [rank, setRank] = useState(1);
  const [enhanced, setEnhanced] = useState(true);
  const scene: GuideScene = { core, effect: upgrade.id, cards: enhanced ? [{ id: upgrade.id, rank }] : [] };
  const comparison = useMemo(() => {
    const g = new Game(document.createElement('canvas'), () => {}, true);
    g.prepareGuide({ core }); const before = g.guideMasteryStats();
    g.prepareGuide({ core, cards: [{ id: upgrade.id, rank }] }); const after = g.guideMasteryStats();
    return { before, after };
  }, [core, upgrade.id, rank]);
  return <div className="ps-guide-mastery">
    <strong className="ps-guide-context">{shapeName(lang, core, SHAPES[core].name)} · {weaponName(lang, SHAPES[core].weapon, WEAPONS[SHAPES[core].weapon].name)}</strong>
    <p>{x.mastery}</p>
    <p className="ps-guide-note">{x.metrics}</p>
    <div className="ps-guide-segment" aria-label={x.rank}>
      {[1,2,3].map(n => <button type="button" key={n} aria-pressed={rank===n} onClick={() => {setRank(n);setEnhanced(true);}}>{x.rankWord} {n}</button>)}
    </div>
    <table className="ps-guide-comparison"><thead><tr><th>{x.effect}</th><th>{x.base}</th><th>{x.rankWord} {rank}</th></tr></thead>
      <tbody>{masteryMetrics[upgrade.id].map(metric => <tr key={metric} data-metric={metric}>
        <th>{metricLabels[metric][lang === 'ru' ? 0 : 1]}</th><td>{fmt(comparison.before[metric], lang, metric)}</td><td>{fmt(comparison.after[metric], lang, metric)}</td>
      </tr>)}</tbody>
    </table>
    <div className="ps-guide-segment" aria-label={x.demo}>
      <button type="button" aria-pressed={!enhanced} onClick={() => setEnhanced(false)}>{x.no}</button>
      <button type="button" aria-pressed={enhanced} onClick={() => setEnhanced(true)}>{x.yes}</button>
    </div>
    <GuideAttack lang={lang} scene={scene} />
    <p className="ps-guide-note">{x.ordinary}</p>
  </div>;
}

export function GuideUpgradeAttack({ lang, upgrade }: { lang: Lang; upgrade: UpgDef }) {
  const x = copy[lang];
  const [rank, setRank] = useState(1);
  const { scene, req } = guideUpgradeScene(upgrade, rank);
  if (!guideHasScene(upgrade)) return <p className="ps-guide-note">{x.notAttack}</p>;
  return <div>
    {upgrade.kind === 'shape' && <p className="ps-guide-note">{x.legacy}</p>}
    {upgrade.max > 1 && <div className="ps-guide-segment" aria-label={x.rankWord}>
      {Array.from({length: upgrade.max}, (_,i) => <button key={i} type="button" aria-pressed={rank===i+1} onClick={() => setRank(i+1)}>{i+1}</button>)}
    </div>}
    {req.length > 0 && <p className="ps-guide-note">{x.requires} {req.map(id => {const u=UPGRADES.find(u=>u.id===id)!;return upgName(lang,id,u.name);}).join(', ')}.</p>}
    <GuideAttack lang={lang} scene={scene} />
  </div>;
}

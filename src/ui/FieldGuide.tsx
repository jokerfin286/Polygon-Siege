import { GuideAttack, GuideEnemyAttack, GuideMastery, GuideUpgradeAttack } from './GuideAttack';
import { EVOLUTIONS } from '../game/buildEvolutions';
import { HelperGlyph } from './HelperGlyph';
import { helperPortrait } from '../game/helperArt';
import { RiftGuide } from './Rift';
import { buildUpgradeDescription } from './BuildMode';
import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { CAMPAIGN_BOSS_IDS, ENEMIES, SHAPES, SHAPE_ORDER, UPGRADES, shapeVertices, type EnemyDef, type ShapeDef, type UpgDef } from '../game/defs';
import { paintFractal } from '../game/fractalArt';
import { paintMimic } from '../game/mimicArt';
import { paintDestroyer } from '../game/destroyerArt';
import { paintDistorter } from '../game/distorterArt';
import { t, enemyName, enemyTactic, shapeBlurb, shapeName, upgName, upgDesc, type Lang } from '../i18n';

import { WinterGuide, type WinterGuideState } from './WinterEvent';
import './field-guide.css';

const tabs = ['cores', 'masteries', 'upgrades', 'evolutions', 'enemies', 'bosses', 'rift', 'event'] as const;
type Tab = typeof tabs[number];
interface Entry {
  id: string; name: string; desc: string; color: string; sides: number;
  enemy?: EnemyDef; upgrade?: UpgDef; core?: ShapeDef;
}

function SpecialBossPortrait({ large, mimic = false, destroyer = false, fractal = false, core = 'circle' }: { large: boolean; mimic?: boolean; destroyer?: boolean; fractal?: boolean; core?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const size = large ? 166 : 36;
  useLayoutEffect(() => {
    const element = canvas.current;
    const ctx = element?.getContext('2d');
    if (!element || !ctx) return;
    const resolution = Math.ceil(size * Math.max(2, Math.min(3, window.devicePixelRatio || 1)));
    element.width = resolution;
    element.height = resolution;
    const center = resolution / 2;
    const body = { x: center, y: center, r: resolution * .34, hp: 1, maxHp: 1, flash: 0, frozen: 0, enraged: false };
    if (fractal) paintFractal(ctx, body, 0, false);
    else if (destroyer) paintDestroyer(ctx, body, 0, false);
    else if (mimic) paintMimic(ctx, body, core, 0, false);
    else paintDistorter(ctx, { ...body, r: resolution * .36 }, 1, 0, false);
  }, [size, mimic, destroyer, fractal, core]);
  return <canvas ref={canvas} aria-hidden="true" width={size} height={size} style={large ? undefined : { width: size, height: size }}
    className={large ? 'guide-portrait' : 'shrink-0'} />;
}

function Portrait({ entry, large = false, core = 'circle' }: { entry: Entry; large?: boolean; core?: string }) {
  if (entry.id === 'distorter') return <SpecialBossPortrait large={large} />;
  if (entry.id === 'b_fractal') return <SpecialBossPortrait large={large} fractal />;
  if (entry.id === 'b_destroyer') return <SpecialBossPortrait large={large} destroyer />;
  if (entry.id === 'b_mimic') return <SpecialBossPortrait large={large} mimic core={core} />;
  const sides = entry.sides || 16;
  const shape = entry.upgrade?.forShape ?? entry.upgrade?.shape;
  const points = shapeVertices(50, 50, 27, sides, -Math.PI / 2, entry.core?.outline ?? (shape ? SHAPES[shape].outline : undefined)).join(' ');
  const motif = entry.enemy?.motif;
  return (
    <svg aria-hidden="true" viewBox="0 0 100 100" width={large ? 116 : 36} height={large ? 116 : 36} className={large ? 'guide-portrait' : 'shrink-0'}>
      <circle cx="50" cy="50" r="43" fill={entry.color} opacity="0.045" />
      {entry.enemy?.boss && <circle cx="50" cy="50" r="39" fill="none" stroke={entry.color} opacity="0.4" strokeDasharray="4 5" />}
      {entry.core?.sides === 0 ? <circle cx="50" cy="50" r="27" fill={`${entry.color}18`} stroke={entry.color} strokeWidth="2" />
        : <polygon points={points} fill={`${entry.color}18`} stroke={entry.color} strokeWidth="2" />}
      {motif === 'shield' ? <path d="M76 16 A43 43 0 0 1 76 84" stroke={entry.color} strokeWidth="4" fill="none" />
        : motif === 'medic' ? <path d="M50 37 V63 M37 50 H63" stroke={entry.color} strokeWidth="4" />
        : motif === 'eclipse' ? <circle cx="50" cy="50" r="17" fill="#141127" stroke={entry.color} strokeWidth="3" />
        : motif === 'weaver' ? <path d="M35 32 L70 60 L27 50 L70 40 L35 68 L50 25 L50 75 Z" fill="none" stroke={entry.color} strokeWidth="1.8" />
        : motif === 'maw' ? <path d="M20 25 L72 35 L66 42 M20 75 L72 65 L66 58" fill="none" stroke={entry.color} strokeWidth="3" />
        : !entry.core && <circle cx="50" cy="50" r="8" fill={entry.color} opacity="0.7" />}
      {['prism', 'brood', 'seeker'].includes(motif || '') && [0, 1, 2].map((i) => (
        <circle key={i} cx={50 + Math.cos(i * Math.PI * 2 / 3) * 37} cy={50 + Math.sin(i * Math.PI * 2 / 3) * 37} r="3" fill={entry.color} />
      ))}
      {motif === 'lance' && <path d="M12 36 L23 50 L12 64" stroke={entry.color} strokeWidth="3" fill="none" />}
      {motif === 'wings' && <path d="M13 32 L23 50 L13 68 M87 32 L77 50 L87 68" stroke={entry.color} strokeWidth="3" fill="none" />}
      {motif === 'mortar' && <circle cx="50" cy="50" r="16" fill="none" stroke={entry.color} strokeWidth="2" />}
    </svg>
  );
}

const sectionCopy = {
  ru: { title: 'Справочник', brand: 'ОСАДА ПОЛИГОНОВ', cores: 'Ядра', equipped: 'Выбрано', coreTip: 'Выбирай ядро в Арсенале перед обычным забегом. Новые ядра выпадают из кейсов.', speed: 'Скорость', attack: 'Атака', masteries: 'Мастерство', upgrades: 'Улучшения', evolutions: 'Эволюции', enemies: 'Враги', bosses: 'Боссы', rift: 'Разлом', event: 'Событие', records: 'Найдено записей', collection: 'Кампания', allForms: 'Все фигуры', search: 'Поиск в справочнике' },
  en: { title: 'Field Guide', brand: 'POLYGON SIEGE', cores: 'Cores', equipped: 'Equipped', coreTip: 'Equip a core in the Armory before a Normal run. Discover new cores in Core Cases.', speed: 'Speed', attack: 'Attack', masteries: 'Mastery', upgrades: 'Upgrades', evolutions: 'Evolutions', enemies: 'Enemies', bosses: 'Bosses', rift: 'Rift', event: 'Event', records: 'Entries found', collection: 'Campaign', allForms: 'All shapes', search: 'Search the guide' },
} as const;

export function FieldGuide({ lang, equippedCore, initialTab = 'bosses', onClose, event }: { lang: Lang; equippedCore: string; initialTab?: Tab; onClose: () => void; event: WinterGuideState }) {
  const x = sectionCopy[lang];
  const [tab, setTab] = useState<Tab>(initialTab);
  const [shape, setShape] = useState('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('b_eclipse');
  const panel = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const detail = useRef<HTMLElement>(null);
  const id = useId();

  useLayoutEffect(() => {
    const dialog = panel.current;
    const previous = document.activeElement;
    if (!dialog) return;
    dialog.showModal();
    closeButton.current?.focus({ preventScroll: true });
    return () => {
      dialog.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);

  const entries = useMemo<Entry[]>(() => {
    const search = query.trim().toLocaleLowerCase(lang);
    const matches = (entry: Entry) => {
      const form = entry.upgrade?.forShape;
      return `${entry.name} ${entry.desc} ${form ? shapeName(lang, form, SHAPES[form].name) : ''}`.toLocaleLowerCase(lang).includes(search);
    };
    if (tab === 'event' || tab === 'rift' || tab === 'evolutions') return [];
    if (tab === 'cores') return SHAPE_ORDER.map(id => {
      const core = SHAPES[id];
      return { id, core, name: shapeName(lang, id, core.name), desc: shapeBlurb(lang, id, core.blurb), color: core.color, sides: core.sides };
    }).filter(matches);
    if (tab === 'enemies' || tab === 'bosses') {
      const roster = tab === 'bosses' ? CAMPAIGN_BOSS_IDS.map(id => ENEMIES[id])
        : Object.values(ENEMIES).filter(e => !e.boss && e.id !== 'distorter_node');
      return roster.map((enemy) => ({
        id: enemy.id, name: enemyName(lang, enemy.id, enemy.name), desc: enemyTactic(lang, enemy.id),
        color: enemy.color, sides: enemy.sides, enemy,
      })).filter(matches);
    }
    return UPGRADES.filter(u => Boolean(u.forShape) === (tab === 'masteries'))
      .filter(u => shape === 'all' || !u.forShape || u.forShape === shape)
      .map((upgrade) => {
        const form = upgrade.forShape ?? upgrade.shape;
        return {
          id: upgrade.id, name: upgName(lang, upgrade.id, upgrade.name), desc: upgDesc(lang, upgrade.id, upgrade.desc),
          color: form ? SHAPES[form].color : '#a5b4fc',
          sides: form ? SHAPES[form].sides : 6, upgrade,
        };
      }).filter(matches);
  }, [lang, tab, query, shape]);
  const evolutionEntries = useMemo(() => {
    const search = query.trim().toLocaleLowerCase(lang);
    return EVOLUTIONS.map(evolution => ({
      evolution, cards: evolution.cards.map(card => UPGRADES.find(u => u.id === card)!),
    })).filter(({ evolution, cards }) =>
      [evolution[lang].name, evolution[lang].description, ...cards.map(c => upgName(lang, c.id, c.name))]
        .join(' ').toLocaleLowerCase(lang).includes(search));
  }, [lang, query]);
  const active = entries.find((entry) => entry.id === selected) || entries[0];
  const requirement = active?.upgrade?.req ? UPGRADES.find((u) => u.id === active.upgrade!.req) : undefined;
  const activeShape = active?.upgrade?.forShape;
  const activeShapeName = activeShape ? shapeName(lang, activeShape, SHAPES[activeShape].name) : x.allForms;
  const portraitGrid = tab === 'enemies' || tab === 'bosses';
  const [shownEvolution, setShownEvolution] = useState<string | null>(null);

  function activate(next: Tab) {
    if (tab === next) return;
    setTab(next);
    setShownEvolution(null);
    setQuery('');
    setShape('all');
    setSelected(next === 'bosses' ? 'b_eclipse' : next === 'cores' ? equippedCore : '');
  }

  function keyboard(event: KeyboardEvent<HTMLButtonElement>, current: Tab) {
    const i = tabs.indexOf(current);
    const target = event.key === 'ArrowRight' ? tabs[(i + 1) % tabs.length] :
      event.key === 'ArrowLeft' ? tabs[(i + tabs.length - 1) % tabs.length] :
      event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs[tabs.length - 1] : null;
    if (!target) return;
    event.preventDefault();
    event.stopPropagation();
    activate(target);
    document.getElementById(id + '-' + target)?.focus();
  }

  useLayoutEffect(() => {
    const selectedButton = list.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    const viewport = list.current;
    if (selectedButton && viewport) {
      const a = selectedButton.getBoundingClientRect(), b = viewport.getBoundingClientRect();
      if (a.bottom > b.bottom) viewport.scrollTop += a.bottom - b.bottom;
      if (a.top < b.top) viewport.scrollTop -= b.top - a.top;
    }
    if (detail.current) detail.current.scrollTop = 0;
  }, [active?.id, tab]);

  return (
    <dialog ref={panel} aria-labelledby={id + '-title'} aria-modal="true" className="ps-guide"
      onCancel={event => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault(); event.stopPropagation(); onClose();
      }}
      onPointerDown={event => {
        if (event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onClose();
      }}>
      <div className="ps-guide-shell">
        <header className="ps-guide-head">
          <svg width="32" height="32" viewBox="0 0 32 32" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none" aria-hidden="true">
            <path d="M16 8Q9 4 2 7V26Q9 23 16 27Q23 23 30 26V7Q23 4 16 8V27"/>
          </svg>
          <h2 id={id + '-title'}>{x.title}</h2>
          <small>{x.brand}</small>
          <button ref={closeButton} type="button" onClick={onClose} aria-label={t(lang, 'guideClose')}>×</button>
        </header>
        <div className="ps-guide-tabs" role="tablist" aria-label={x.title}>
          {tabs.map(key => <button key={key} type="button" id={id + '-' + key} role="tab" tabIndex={key === tab ? 0 : -1}
            aria-selected={tab === key} aria-controls={id + '-content'} onClick={() => activate(key)} onKeyDown={event => keyboard(event, key)}>
            {x[key]}
          </button>)}
        </div>
        {tab !== 'event' && tab !== 'rift' && <div className="ps-guide-filter">
          <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={x.search} aria-label={x.search} />
          {tab === 'masteries' && <select aria-label={t(lang, 'shape')} value={shape} onChange={event => setShape(event.target.value)}>
            <option value="all">{x.allForms}</option>
            {SHAPE_ORDER.map(key => <option key={key} value={key}>{shapeName(lang, key, SHAPES[key].name)}</option>)}
          </select>}
        </div>}
        {tab === 'evolutions' ? <section ref={detail} id={id + '-content'} role="tabpanel"
          aria-labelledby={id + '-' + tab} className="ps-guide-evolutions scroll-thin" tabIndex={0}>
          <div className="ps-guide-evolution-intro">
            <h3>{lang === 'ru' ? 'Сочетай улучшения' : 'Combine upgrades'}</h3>
            <p>{lang === 'ru' ? 'Эволюция активируется автоматически, когда в сборке есть оба улучшения. Новый слот не нужен. Работает в обычном режиме и Разломе, но не в Новогодней осаде. При замене одного из двух улучшений эффект исчезает.' : 'An evolution activates automatically when your build contains both upgrades. No extra slot. Available in Normal mode and Rift, not New Year Siege. Replacing either upgrade removes the effect.'}</p>
          </div>
          <div className="ps-guide-evolution-grid">
            {evolutionEntries.map(({evolution: e, cards}) => <article key={e.id} data-guide-evolution={e.id} data-tone={e.tone}>
              <h4>◆ {e[lang].name}</h4>
              <div className="ps-guide-evolution-pair">
                {cards.map((card, i) => <div key={card.id} className="ps-guide-evolution-card">
                  {i > 0 && <span className="ps-guide-evolution-plus" aria-hidden="true">+</span>}
                  {helperPortrait(card.id) ? <HelperGlyph id={card.id} size={36} /> : <span aria-hidden="true" className="ps-guide-evolution-glyph">{card.icon}</span>}
                  <span>{upgName(lang, card.id, card.name)}</span>
                </div>)}
              </div>
              <p>{e[lang].description}</p>
              <button className="ps-guide-demo-toggle" type="button" aria-expanded={shownEvolution === e.id} onClick={() => setShownEvolution(v => v === e.id ? null : e.id)}>{shownEvolution === e.id ? (lang === 'ru' ? 'Скрыть демонстрацию' : 'Hide demo') : (lang === 'ru' ? 'Показать в игре' : 'Show in game')}</button>
              {shownEvolution === e.id && <GuideAttack lang={lang} scene={{ core: 'circle', effect: e.id, cards: e.cards.map(id => ({ id, rank: 1 })) }} />}

            </article>)}
          </div>
          {!evolutionEntries.length && <p className="ps-guide-list-label" role="status">{t(lang, 'guideNone')}</p>}
        </section> : tab === 'event' || tab === 'rift' ? <div ref={detail as React.RefObject<HTMLDivElement>} id={id + '-content'} role="tabpanel"
          aria-labelledby={id + '-' + tab} className="ps-guide-event scroll-thin" tabIndex={0}>{tab === 'rift' ? <RiftGuide lang={lang} /> : <WinterGuide lang={lang} event={event} />}</div> : (
          <div className="ps-guide-catalog scroll-thin" role="tabpanel" id={id + '-content'} aria-labelledby={id + '-' + tab}>
            <div ref={list} className="ps-guide-list scroll-thin" data-portraits={portraitGrid}>
              {tab === 'bosses' && entries.length > 0 && <p className="ps-guide-list-label">{x.collection}</p>}
              {entries.map(entry => <button type="button" key={entry.id} onClick={() => setSelected(entry.id)}
                aria-pressed={active?.id === entry.id} aria-label={entry.core && entry.id === equippedCore ? entry.name + ' · ' + x.equipped : entry.name} title={entry.name}>
                {entry.upgrade?.forShape ? <span className="ps-guide-list-icon ps-guide-mastery-mark" aria-hidden="true">M</span> : helperPortrait(entry.id) ? <HelperGlyph id={entry.id} size={36} /> : entry.upgrade && !entry.upgrade.forShape ? <span className="ps-guide-list-icon" aria-hidden="true">{entry.upgrade.icon}</span>
                  : <Portrait core={equippedCore} entry={entry} />}
                {!portraitGrid && <strong>{entry.name}{entry.upgrade?.forShape && <small className="ps-guide-equipped">{shapeName(lang, entry.upgrade.forShape, SHAPES[entry.upgrade.forShape].name)}</small>}{entry.core && entry.id === equippedCore && <small className="ps-guide-equipped">{x.equipped}</small>}</strong>}
              </button>)}
              {!entries.length && <p className="ps-guide-list-label">{t(lang, 'guideNone')}</p>}
            </div>
            {active ? <section ref={detail} className="ps-guide-detail scroll-thin" tabIndex={0} aria-live="polite">
              <h3>{active.name}</h3>
              {active.core && <GuideAttack key={active.id} lang={lang} scene={{ core: active.id }} />}
              {active.enemy && <GuideEnemyAttack key={active.id} lang={lang} core={active.id === 'b_mimic' ? equippedCore : 'circle'} id={active.id} phases={active.enemy.boss ? 2 : 1} />}
              {active.core ? <dl className="ps-guide-stats" data-core-stats>
                <div><dt>{t(lang, 'guideBaseHp')}</dt><dd>{active.core.hp}</dd></div>
                <div><dt>{x.speed}</dt><dd>{active.core.speed.toFixed(0)}</dd></div>
              </dl> : active.enemy ? <dl className="ps-guide-stats">
                <div><dt>{t(lang, 'guideBaseHp')}</dt><dd>{active.enemy.hp}</dd></div>
                <div><dt>{t(lang, 'guideDamage')}</dt><dd>{active.enemy.dmg}</dd></div>
                <div><dt>{t(lang, 'xpShort')}</dt><dd>{active.enemy.xp}</dd></div>
              </dl> : active.upgrade && <dl className="ps-guide-stats">
                <div><dt>{lang === 'ru' ? 'Ранги' : 'Ranks'}</dt><dd>{active.upgrade.max}</dd></div>
                <div><dt>{t(lang, 'shape')}</dt><dd>{activeShapeName}</dd></div>
                <div><dt>{lang === 'ru' ? 'Редкость' : 'Rarity'}</dt><dd>{t(lang, 'rarity_' + active.upgrade.rarity)}</dd></div>
              </dl>}
              {active.enemy && <p>{x.attack}: {t(lang, 'atk_' + active.enemy.atk)}</p>}
              <strong className="ps-guide-context">{active.core ? x.coreTip : active.enemy ? active.enemy.boss ? t(lang, 'guideBossRule')
                : t(lang, 'guideAppear', { n: active.enemy.spawnAfter })
                : requirement ? `${t(lang, 'guideRequirements')}: ${upgName(lang, requirement.id, requirement.name)}`
                : t(lang, activeShape ? 'guideShapeOnly' : 'guideEveryShape')}</strong>
              {tab === 'bosses' && <p className="ps-guide-context">{t(lang, 'guideEndless', { n: CAMPAIGN_BOSS_IDS.length })}</p>}
              {active.id === 'distorter' && <p className="text-xs text-slate-400">{t(lang, 'guideDistorterDiagram')}</p>}
              <p>{active.id === 'mine' ? buildUpgradeDescription(lang, active.id, active.desc) : active.desc}</p>
              {active.id === 'mine' && <p className="ps-guide-context">{lang === 'ru' ? 'В «Новогодней осаде» интервал не меняется: 0,70 с.' : 'In New Year Siege, the interval stays at 0.70 s.'}</p>}
              {active.upgrade && (tab === 'masteries' ? <GuideMastery key={active.id} lang={lang} upgrade={active.upgrade} /> : <GuideUpgradeAttack key={active.id} lang={lang} upgrade={active.upgrade} />)}

            </section> : <section className="ps-guide-detail"><p>{t(lang, 'guideNone')}</p></section>}
          </div>
        )}
        <footer className="ps-guide-foot">
          <span>{tab === 'event' || tab === 'rift' ? x[tab] : x.records + ' · ' + (tab === 'evolutions' ? evolutionEntries.length : entries.length)}</span>
          <span>Polygon Siege</span>
        </footer>
      </div>
    </dialog>
  );
}

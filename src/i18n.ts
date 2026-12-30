/* ============================================================
   Localisation — English / Русский
   ============================================================ */

export type Lang = 'en' | 'ru';

const LANG_KEY = 'polygon-siege-lang-v1';

export function loadLang(): Lang {
  try {
    const v = localStorage.getItem(LANG_KEY);
    if (v === 'ru' || v === 'en') return v;
    // auto-detect from browser
    const nav = (navigator.language || '').toLowerCase();
    if (nav.startsWith('ru') || nav.startsWith('uk') || nav.startsWith('be') || nav.startsWith('kk')) return 'ru';
  } catch { /* ignore */ }
  return 'en';
}

export function saveLang(l: Lang) {
  try { localStorage.setItem(LANG_KEY, l); } catch { /* ignore */ }
}

/* ------------------------- UI strings ------------------------- */

type Dict = Record<string, string>;

const EN: Dict = {
  // start screen
  tagline: 'GEOMETRIC SURVIVAL · {n} UPGRADES',
  title1: 'POLYGON',
  title2: 'SIEGE',
  intro: "You are a shape. The red ones are coming. Choose your shape, mount new weapons, recruit helpers — and out-shape them all.",
  play: '▶ PLAY',
  best: 'BEST {n}',
  firstRun: 'FIRST RUN',
  armory: '🛒 ARMORY',
  settings: 'SETTINGS',
  screenShake: 'Screen shake',
  sound: 'Sound effects',
  done: 'DONE',
  coreInterval: 'Every {n} levels, one of your choices is a random core if any are available.',
  hud_bosses: 'BOSSES  {n}/{total}',
  move: 'move',
  dash: 'dash',
  pause: 'pause',
  touchHint: 'TOUCH: drag anywhere to move',
  hp: 'HP',
  spd: 'spd',
  xpShort: 'XP',

  // enemy attack blurbs
  atk_melee: 'charges',
  atk_laser: 'lasers',
  atk_bullets: 'bullets',
  atk_radial: 'bullet ring',
  atk_slam: 'shockwave',
  atk_spawn: 'spawns',
  atk_homing: 'seeking missiles',
  atk_charge: 'telegraphed dash',
  atk_skirmish: 'strafe volleys',
  atk_bulwark: 'directional shield',
  atk_mend: 'heals nearby enemies',
  atk_mortar: 'targeted bombardment',
  atk_prismBoss: 'prismatic crossfire',
  atk_siegeBoss: 'charge and shockwaves',
  atk_broodBoss: 'spirals and reinforcements',
  atk_gravityBoss: 'delayed blast zones',
  atk_tempestBoss: 'fan volleys',
  atk_eclipseBoss: 'ring blast',
  atk_weaverBoss: 'laser lattice',
  atk_distorterBoss: 'linked discharges',
  atk_mimicBoss: 'mirror cuts',
  atk_destroyerBoss: 'suppression field',
  atk_fractalBoss: 'fractal tiles',
  fieldGuide: 'FIELD GUIDE',
  guideTitle: 'KNOW YOUR ENEMY',
  guideIntro: 'Build for your shape. Learn the patterns. Survive the next wave.',
  guideMasteries: 'SHAPE MASTERY',
  guideUpgrades: 'NEW UPGRADES',
  guideEnemies: 'ENEMIES',
  guideBosses: 'BOSSES',
  guideSearch: 'Search the field guide...',
  guideAllShapes: 'All shapes',
  guideNone: 'No matching entries.',
  guideTiers: '{n} upgrade ranks',
  guideShapeOnly: 'Active only while using this shape.',
  guideEveryShape: 'Available to every shape.',
  guideRequirements: 'Requires',
  guideClose: 'Close field guide',
  guideAppear: 'Appears after {n}s',
  guideBaseHp: 'Base HP',
  guideDamage: 'Contact damage',
  guideCampaignRoster: 'New Normal runs: {n} bosses. Older runs keep their original roster.',
  guideEndless: 'Defeat all {n} campaign bosses to unlock Endless mode.',
  guideDistorterDiagram: 'The nodes light up before their links deal damage.',
  guideBossRule: 'First encounter at 2:30, then at 90s intervals when no boss is active (60s in Endless mode). At 50% HP, the boss enters phase 2.',
  guideAimTitle: 'SIDE BY SIDE. ON TARGET.',
  guideAimText: 'The main cannon stays centered. Extra mounts sit beside it and independently track the same target, even with two or four barrels.',
  kind_mastery: 'SHAPE MASTERY',
  grp_mastery: 'SHAPE MASTERY',
  masteryInactive: 'Requires {name}',
  newLabel: 'NEW',
  bnr_bossIn: '{name} INBOUND',
  bnr_bossDown: '{name} DEFEATED',
  bnr_enraged: '{name}: PHASE 2',
  bossPhase: 'PHASE {n}',

  // high scores
  highScores: 'HIGH SCORES',
  local: 'LOCAL',
  noRuns: 'No runs yet. Make history.',

  // level up
  levelN: 'LEVEL {n}',
  evolve: 'EVOLVE',
  keepCore: 'Keep current core',
  reroll: '⟳ REROLL',
  rerollEmpty: 'NO REROLLS — BUY IN ARMORY',
  kind_stat: 'UPGRADE',
  kind_weapon: 'WEAPON',
  kind_shape: 'SHAPE CORE',
  kind_helper: 'HELPER',
  kind_special: 'SPECIAL',
  rarity_0: 'COMMON',
  rarity_1: 'RARE',
  rarity_2: 'EPIC',
  rarity_3: 'LEGENDARY',
  lv: 'LV',

  // pause
  paused: 'PAUSED',
  escResume: 'ESC TO RESUME',
  score: 'SCORE',
  level: 'LEVEL',
  kills: 'KILLS',
  tiers: 'TIERS',
  shape: 'SHAPE',
  yourBuild: 'YOUR BUILD',
  picked: '{n} picked',
  resume: '▶ RESUME',
  restart: '⟲ RESTART',
  menu: '⌂ MENU',
  mainMenu: '⌂ MAIN MENU',
  noUpgradesYet: 'No upgrades yet — level up to pick some.',
  more: '+{n} more…',
  grp_stat: 'UPGRADES',
  grp_weapon: 'WEAPONS',
  grp_shape: 'SHAPE CORES',
  grp_helper: 'HELPERS',
  grp_special: 'SPECIALS',

  // game over
  runTerminated: 'RUN TERMINATED',
  endlessMode: 'Endless mode',
  endlessHelp: 'Keep your current build and face stronger bosses. You can save the full run and return to the menu from the pause or upgrade screen.',
  cashOut: 'Save rewards and return to menu',
  recoveredRun: 'Your interrupted run has been credited',
  saveUnavailable: 'Browser storage is unavailable. Progress may be lost if you close the game.',
  runInterrupted: 'The game stopped. You can try to continue or collect your rewards.',
  victoryTitle: 'SIEGE CONQUERED',
  victorySubtitle: 'ALL BOSS TYPES DEFEATED',
  shattered: 'SHATTERED',
  finalScore: 'FINAL SCORE',
  newBest: '★ NEW PERSONAL BEST',
  coinsEarned: '+{n} coins earned',
  bonusScore: '+{n} BONUS SCORE',
  bonusCoins: '+{n} BONUS COINS',
  wave: 'WAVE',
  time: 'TIME',
  fellAs: 'FELL AS',
  finalBuild: 'FINAL BUILD',
  retry: '⟲ RETRY',
  spaceKey: '[SPACE]',

  // shop
  shopTitle: 'ARMORY',
  tab_shop: 'UPGRADES',
  tab_reroll: 'REROLLS',
  tab_color: 'COLOR',
  tab_location: 'LOCATION',
  tab_style: 'STYLE',
  tab_reset: 'RESET',
  maxed: 'MAXED',
  buyLv: 'LV {n}',
  colorHint: "Choose your shape's colour. Unlock premium tints with coins.",
  locationHint: 'Pick your battleground. Each arena has its own style, backdrop and hazardous mood.',
  active: '✓ ACTIVE',
  select: 'SELECT',

  // rerolls tab
  rerollTitle: 'REROLL TOKENS',
  rerollDesc: 'Spend a token during a level-up to redraw all three upgrade cards. Tokens are consumed permanently — stock up before a run.',
  rerollStock: 'IN STOCK',
  rerollMax: 'MAX {n}',
  rerollBuy: 'BUY TOKEN',
  rerollFull: 'STOCK FULL',
  rerollNote: 'You can hold at most {n} tokens at a time.',

  // in-canvas HUD & banners
  bnr_survive: 'SURVIVE',
  bnr_victory: 'ALL BOSSES DEFEATED',
  bnr_wave: 'WAVE {n}',
  bnr_core: '{name} CORE',
  bnr_secondwind: 'SECOND WIND!',
  bnr_tyrantDown: 'TYRANT DOWN',
  bnr_tyrantIn: '⚠ TYRANT INBOUND',
  hud_score: 'SCORE',
  hud_wave: 'WAVE {n}',
  hud_lv: 'LV {n}',
  hud_combo: '×{n} COMBO',
  hint_dodge: 'DODGE THE RED SHAPES',
  hint_controls: 'DRAG anywhere · or WASD / Arrows',
  language: 'LANGUAGE',
  close: '✕',
};

const RU: Dict = {
  tagline: 'ГЕОМЕТРИЧЕСКОЕ ВЫЖИВАНИЕ · {n} УЛУЧШЕНИЙ',
  title1: 'ОСАДА',
  title2: 'ПОЛИГОНОВ',
  intro: 'Ты — фигура. Красные наступают. Выбирай фигуру, ставь оружие, нанимай помощников — и переиграй их всех.',
  play: '▶ ИГРАТЬ',
  best: 'РЕКОРД {n}',
  firstRun: 'ПЕРВЫЙ ЗАБЕГ',
  armory: '🛒 АРСЕНАЛ',
  settings: 'НАСТРОЙКИ',
  screenShake: 'Тряска экрана',
  sound: 'Звуковые эффекты',
  done: 'ГОТОВО',
  coreInterval: 'Каждые {n} уровней среди карточек появится случайное ядро, если ещё есть доступные.',
  hud_bosses: 'БОССЫ  {n}/{total}',
  move: 'движение',
  dash: 'рывок',
  pause: 'пауза',
  touchHint: 'СЕНСОР: веди пальцем в любом месте',
  hp: 'ХП',
  spd: 'скор',
  xpShort: 'ОП',

  atk_melee: 'таранит',
  atk_laser: 'лазеры',
  atk_bullets: 'пули',
  atk_radial: 'кольцо пуль',
  atk_slam: 'ударная волна',
  atk_spawn: 'плодит',
  atk_homing: 'самонаводящиеся ракеты',
  atk_charge: 'рывок с предупреждением',
  atk_skirmish: 'обход и залпы',
  atk_bulwark: 'направленный щит',
  atk_mend: 'лечит ближайших врагов',
  atk_mortar: 'прицельный обстрел',
  atk_prismBoss: 'перекрёстные лучи',
  atk_siegeBoss: 'таран и ударные волны',
  atk_broodBoss: 'спирали и подкрепления',
  atk_gravityBoss: 'отложенные взрывы',
  atk_tempestBoss: 'залпы веером',
  atk_eclipseBoss: 'кольцевой взрыв',
  atk_weaverBoss: 'лазерная решётка',
  atk_distorterBoss: 'разряды между узлами',
  atk_mimicBoss: 'зеркальные разрезы',
  atk_destroyerBoss: 'поле подавления',
  atk_fractalBoss: 'треугольные зоны',
  fieldGuide: 'СПРАВОЧНИК',
  guideTitle: 'ЗНАЙ СВОЕГО ВРАГА',
  guideIntro: 'Развивай свою фигуру. Изучай атаки. Переживи следующую волну.',
  guideMasteries: 'МАСТЕРСТВО',
  guideUpgrades: 'НОВЫЕ УЛУЧШЕНИЯ',
  guideEnemies: 'ВРАГИ',
  guideBosses: 'БОССЫ',
  guideSearch: 'Поиск в справочнике...',
  guideAllShapes: 'Все фигуры',
  guideNone: 'Ничего не найдено.',
  guideTiers: 'Рангов улучшения: {n}',
  guideShapeOnly: 'Действует только при использовании этой фигуры.',
  guideEveryShape: 'Доступно всем фигурам.',
  guideRequirements: 'Требуется',
  guideClose: 'Закрыть справочник',
  guideAppear: 'Появляется после {n} с',
  guideBaseHp: 'Базовые ХП',
  guideDamage: 'Контактный урон',
  guideCampaignRoster: 'В новых обычных забегах боссов: {n}. В начатых ранее забегах состав не меняется.',
  guideEndless: 'Победи всех боссов кампании ({n}), чтобы открыть бесконечный режим.',
  guideDistorterDiagram: 'Узлы загораются перед тем, как линии между ними начинают наносить урон.',
  guideBossRule: 'Первый босс на 2:30, затем каждые 90 с, если предыдущий побеждён (60 с в бесконечном режиме). При 50% ХП начинается вторая фаза.',
  guideAimTitle: 'РЯДОМ. ТОЧНО В ЦЕЛЬ.',
  guideAimText: 'Главный ствол остаётся по центру. Дополнительные стоят рядом и независимо целятся в того же врага, даже если стволов два или четыре.',
  kind_mastery: 'МАСТЕРСТВО ФИГУРЫ',
  grp_mastery: 'МАСТЕРСТВО ФИГУРЫ',
  masteryInactive: 'Нужна фигура: {name}',
  newLabel: 'НОВОЕ',
  bnr_bossIn: 'ПРИБЛИЖАЕТСЯ {name}',
  bnr_bossDown: '{name}: ПОБЕДА',
  bnr_enraged: '{name}: ФАЗА 2',
  bossPhase: 'ФАЗА {n}',

  highScores: 'РЕКОРДЫ',
  local: 'ЛОКАЛЬНО',
  noRuns: 'Забегов ещё нет. Впиши себя в историю.',

  levelN: 'УРОВЕНЬ {n}',
  evolve: 'ЭВОЛЮЦИЯ',
  keepCore: 'Оставить текущее ядро',
  reroll: '⟳ ПЕРЕБРОС',
  rerollEmpty: 'НЕТ ЖЕТОНОВ — КУПИ В АРСЕНАЛЕ',
  kind_stat: 'УЛУЧШЕНИЕ',
  kind_weapon: 'ОРУЖИЕ',
  kind_shape: 'ЯДРО ФИГУРЫ',
  kind_helper: 'ПОМОЩНИК',
  kind_special: 'ОСОБОЕ',
  rarity_0: 'ОБЫЧНОЕ',
  rarity_1: 'РЕДКОЕ',
  rarity_2: 'ЭПИЧЕСКОЕ',
  rarity_3: 'ЛЕГЕНДАРНОЕ',
  lv: 'УР',

  paused: 'ПАУЗА',
  escResume: 'ESC — ПРОДОЛЖИТЬ',
  score: 'ОЧКИ',
  level: 'УРОВЕНЬ',
  kills: 'УБИЙСТВ',
  tiers: 'РАНГОВ',
  shape: 'ФИГУРА',
  yourBuild: 'ТВОЯ СБОРКА',
  picked: 'выбрано: {n}',
  resume: '▶ ПРОДОЛЖИТЬ',
  restart: '⟲ ЗАНОВО',
  menu: '⌂ МЕНЮ',
  mainMenu: '⌂ ГЛАВНОЕ МЕНЮ',
  noUpgradesYet: 'Улучшений пока нет — повышай уровень.',
  more: '+{n} ещё…',
  grp_stat: 'УЛУЧШЕНИЯ',
  grp_weapon: 'ОРУЖИЕ',
  grp_shape: 'ЯДРА ФИГУР',
  grp_helper: 'ПОМОЩНИКИ',
  grp_special: 'ОСОБЫЕ',

  runTerminated: 'ЗАБЕГ ОКОНЧЕН',
  endlessMode: 'Бесконечный режим',
  endlessHelp: 'Сохрани текущий билд и сразись с усиленными боссами. Очки и монеты за весь забег можно забрать через паузу или экран улучшений.',
  cashOut: 'Забрать награды и выйти в меню',
  recoveredRun: 'Результат прерванного забега засчитан',
  saveUnavailable: 'Не удалось сохранить данные в браузере. При закрытии игры прогресс может потеряться.',
  runInterrupted: 'Игра остановилась. Можно попробовать продолжить или забрать награды.',
  victoryTitle: 'ОСАДА ПОБЕЖДЕНА',
  victorySubtitle: 'ВСЕ ТИПЫ БОССОВ УНИЧТОЖЕНЫ',
  shattered: 'РАЗБИТ',
  finalScore: 'ИТОГОВЫЙ СЧЁТ',
  newBest: '★ НОВЫЙ ЛИЧНЫЙ РЕКОРД',
  coinsEarned: '+{n} монет получено',
  bonusScore: '+{n} БОНУСНЫХ ОЧКОВ',
  bonusCoins: '+{n} БОНУСНЫХ МОНЕТ',
  wave: 'ВОЛНА',
  time: 'ВРЕМЯ',
  fellAs: 'ПАЛ КАК',
  finalBuild: 'ИТОГОВАЯ СБОРКА',
  retry: '⟲ ЗАНОВО',
  spaceKey: '[ПРОБЕЛ]',

  shopTitle: 'АРСЕНАЛ',
  tab_shop: 'УЛУЧШЕНИЯ',
  tab_reroll: 'ПЕРЕБРОСЫ',
  tab_color: 'ЦВЕТ',
  tab_location: 'АРЕНА',
  tab_style: 'СТИЛЬ',
  tab_reset: 'СБРОС',
  maxed: 'МАКСИМУМ',
  buyLv: 'УР {n}',
  colorHint: 'Выбери цвет своей фигуры. Премиум-оттенки открываются за монеты.',
  locationHint: 'Выбери поле боя. У каждой арены свой стиль, фон и настроение.',
  active: '✓ АКТИВНА',
  select: 'ВЫБРАТЬ',

  rerollTitle: 'ЖЕТОНЫ ПЕРЕБРОСА',
  rerollDesc: 'Потрать жетон при повышении уровня, чтобы заново разыграть все три карты. Жетоны расходуются безвозвратно — запасайся перед забегом.',
  rerollStock: 'В ЗАПАСЕ',
  rerollMax: 'МАКС {n}',
  rerollBuy: 'КУПИТЬ ЖЕТОН',
  rerollFull: 'ЗАПАС ПОЛОН',
  rerollNote: 'Одновременно можно хранить не больше {n} жетонов.',

  bnr_survive: 'ВЫЖИВАЙ',
  bnr_victory: 'ВСЕ БОССЫ УНИЧТОЖЕНЫ',
  bnr_wave: 'ВОЛНА {n}',
  bnr_core: 'ЯДРО: {name}',
  bnr_secondwind: 'ВТОРОЕ ДЫХАНИЕ!',
  bnr_tyrantDown: 'ТИРАН ПОВЕРЖЕН',
  bnr_tyrantIn: '⚠ ПРИБЛИЖАЕТСЯ ТИРАН',
  hud_score: 'ОЧКИ',
  hud_wave: 'ВОЛНА {n}',
  hud_lv: 'УР {n}',
  hud_combo: '×{n} КОМБО',
  hint_dodge: 'УВОРАЧИВАЙСЯ ОТ КРАСНЫХ',
  hint_controls: 'ВЕДИ ПАЛЬЦЕМ · или WASD / Стрелки',
  language: 'ЯЗЫК',
  close: '✕',
};

const TABLES: Record<Lang, Dict> = { en: EN, ru: RU };

export function t(lang: Lang, key: string, params?: Record<string, string | number>): string {
  let s = TABLES[lang][key] ?? TABLES.en[key] ?? key;
  if (params) {
    for (const k in params) s = s.replace(new RegExp(`\\{${k}\\}`, 'g'), String(params[k]));
  }
  return s;
}

/* ------------------------- game data ------------------------- */

interface NameDesc { name: string; desc?: string }

export const RU_SHAPES: Record<string, NameDesc> = {
  circle:   { name: 'Круг',        desc: 'Сбалансирован. Метает диски.' },
  triangle: { name: 'Треугольник', desc: 'Быстрый и острый. Пробивные лазеры.' },
  square:   { name: 'Квадрат',     desc: 'Крепкий. Поливает очередями пуль.' },
  pentagon: { name: 'Пятиугольник',desc: 'Агрессивный. Самонаводящиеся сферы.' },
  hexagon:  { name: 'Шестиугольник', desc: 'Стреляет кольцами болтов.' },
  heptagon: { name: 'Семиугольник',desc: 'Цепная молния между врагами.' },
  octagon:  { name: 'Восьмиугольник', desc: 'Колоссальная пушка. ОЧЕНЬ медленный.' },
  diamond:  { name: 'Ромб', desc: 'Быстрый. Прошивает ряды врагов рельсотроном.' },
  star:     { name: 'Звезда', desc: 'Выпускает самонаводящиеся ракеты парами.' },
  cross:    { name: 'Крест', desc: 'Ударные волны, два орбитальных стража и +0,75 ХП/с в обычном режиме.' },
};

export const RU_ENEMIES: Record<string, string> = {
  ecircle: 'Точка', etriangle: 'Клин', esquare: 'Блок', epentagon: 'Громила',
  ehexagon: 'Улей', eheptagon: 'Вертун', eoctagon: 'Колосс', edecagon: 'ТИРАН',
  elancer: 'Копейщик', eskimmer: 'Летун', ebulwark: 'Бастион',
  eharrier: 'Преследователь', emender: 'Восстановитель', emortar: 'Мортира',
  b_gravity: 'СТРАЖ ГРАВИТАЦИИ', b_tempest: 'ЯДРО БУРИ',
  b_eclipse: 'ЗАТМЕНИЕ', b_weaver: 'ТКАЧ', b_mimic: 'МИМИК', b_destroyer: 'РАЗРУШИТЕЛЬ', b_fractal: 'ФРАКТАЛ',
  distorter: 'Искажатель', distorter_node: 'Узел Искажателя',
  b_frost: 'ЛЕДЯНОЙ СТРАЖ',
  b_polar_forger: 'ПОЛЯРНЫЙ КУЗНЕЦ',
  b_evil_santa: 'ЗЛОЙ САНТА',
  w_cinder_cog: 'Угольная шестерня',
  w_tinsel_wraith: 'Призрак мишуры',
  w_coal_knight: 'Угольный рыцарь',
  b_prism: 'ПРИЗМЕННЫЙ АРХОНТ', b_maw: 'ЖЕЛЕЗНАЯ ПАСТЬ', b_brood: 'МАТКА РОЯ',
};

export const RU_WEAPONS: Record<string, NameDesc> = {
  disc:    { name: 'Диски',   desc: 'Вращающиеся диски пробивают 2 врагов.' },
  laser:   { name: 'Лазер',   desc: 'Мгновенный луч, прошивает всех в линии.' },
  bullet:  { name: 'Пули',    desc: 'Две скорострельные пули. Без остановки.' },
  orb:     { name: 'Сферы',   desc: 'Тяжёлые самонаводящиеся сферы.' },
  volley:  { name: 'Залп',    desc: 'Кольцо из шести болтов во все стороны.' },
  arc:     { name: 'Дуга',    desc: 'Молния, скачущая между врагами.' },
  shell:   { name: 'Снаряд',  desc: 'Медленный снаряд с огромным взрывом.' },
  blades:  { name: 'Клинки',  desc: 'Орбитальные клинки рубят всё рядом.' },
  nova:    { name: 'Нова',    desc: 'Пульсирующая ударная волна вокруг тебя.' },
  missile: { name: 'Ракеты',  desc: 'Рой ракет, взрывающихся при попадании.' },
  rail:    { name: 'Рельсотрон', desc: 'Заряженный слиток стирает целый ряд.' },
};

export const RU_UPGRADES: Record<string, NameDesc> = {
  dmg:      { name: 'Усилитель урона', desc: '+16% урона всему оружию' },
  rate:     { name: 'Скорострельность', desc: '+13% скорости стрельбы' },
  hp:       { name: 'Укрепление', desc: '+22 к макс. ХП (и лечит их)' },
  spd:      { name: 'Двигатели', desc: '+8% скорости передвижения' },
  pspd:     { name: 'Баллистика', desc: '+12% скорости снарядов' },
  crit:     { name: 'Точность', desc: '+5% шанса крита' },
  critd:    { name: 'Жестокость', desc: '+25% урона от критов' },
  pickup:   { name: 'Магнетизм', desc: '+35% радиуса притяжения сфер' },
  xpm:      { name: 'Прозрение', desc: '+15% получаемого опыта' },
  armor:    { name: 'Броня', desc: '−1 урона от каждого удара' },
  regen:    { name: 'Наноремонт', desc: '+0.6 ХП восстановления в секунду' },
  psize:    { name: 'Крупный калибр', desc: '+10% размера снарядов' },
  pierce:   { name: 'Пробитие', desc: '+1 пробитие снарядов' },
  multi:    { name: 'Раздвоение', desc: '+1 снаряд за выстрел' },
  cd:       { name: 'Разгон', desc: '−6% перезарядки всему' },
  knock:    { name: 'Импульс', desc: '+35% силы отбрасывания' },
  thorns:   { name: 'Шипы', desc: 'Отражает 4 урона при контакте' },
  leech:    { name: 'Вампиризм', desc: 'Лечит 1.2% от нанесённого урона' },
  score:    { name: 'Слава', desc: '+10% очков из всех источников' },
  lifespan: { name: 'Дальний выстрел', desc: '+20% времени жизни снарядов' },
  aoe:      { name: 'Радиус взрыва', desc: '+15% размера взрывов' },
  haste:    { name: 'Адреналин', desc: '+8% скорости бега и стрельбы' },

  w_disc:    { name: 'Диски',    desc: 'Взять: вращающиеся пробивные диски' },
  w_laser:   { name: 'Лазер',    desc: 'Взять: мгновенный пробивной луч' },
  w_bullet:  { name: 'Пули',     desc: 'Взять: парные скорострельные пули' },
  w_orb:     { name: 'Сферы',    desc: 'Взять: тяжёлые самонаводящиеся сферы' },
  w_volley:  { name: 'Залп',     desc: 'Взять: кольцо из 6 болтов' },
  w_arc:     { name: 'Дуга',     desc: 'Взять: цепная молния' },
  w_shell:   { name: 'Снаряд',   desc: 'Взять: взрывной пушечный снаряд' },
  w_blades:  { name: 'Клинки',   desc: 'Взять: орбитальные клинки-шредеры' },
  w_nova:    { name: 'Нова',     desc: 'Взять: пульсирующие ударные волны' },
  w_missile: { name: 'Ракеты',   desc: 'Взять: взрывной самонаводящийся рой' },
  w_rail:    { name: 'Рельсотрон', desc: 'Взять: заряженный слиток, стирающий ряд' },
  wslot:     { name: 'Оружейный отсек', desc: '+1 слот оружия (носи больше)' },
  wpower:    { name: 'Синергия',  desc: '+15% урона за каждое доп. оружие' },
  aux:       { name: 'Вспомогательный огонь', desc: '+15% скорострельности дополнительного оружия за ранг' },

  shape_triangle: { name: 'Ядро: Треугольник', desc: 'Стань Треугольником — быстрый, хрупкий, лазеры' },
  shape_square:   { name: 'Ядро: Квадрат',     desc: 'Стань Квадратом — крепкий стрелок пулями' },
  shape_pentagon: { name: 'Ядро: Пятиугольник',desc: 'Стань Пятиугольником — сферы, +урон' },
  shape_hexagon:  { name: 'Ядро: Шестиугольник', desc: 'Стань Шестиугольником — залпы, +ХП' },
  shape_heptagon: { name: 'Ядро: Семиугольник',desc: 'Стань Семиугольником — цепная молния' },
  shape_octagon:  { name: 'Ядро: Восьмиугольник', desc: 'Стань Восьмиугольником — пушка. Медленно, но убойно' },
  shape_diamond: { name: 'Ядро: Ромб', desc: 'Быстрый и хрупкий. Рельсотрон пробивает целый ряд врагов.' },
  shape_star: { name: 'Ядро: Звезда', desc: 'Выпускает две самонаводящиеся ракеты, которые взрываются при попадании.' },
  shape_cross: { name: 'Ядро: Крест', desc: 'Получает двух орбитальных стражей и поражает врагов вокруг себя ударной волной.' },

  drone:        { name: 'Дрон-помощник', desc: '+1 орбитальный дрон, стреляющий за тебя' },
  droneDmg:     { name: 'Боезапас дронов', desc: '+25% урона дронов и турелей' },
  droneRate:    { name: 'Приводы дронов', desc: '+15% скорострельности дронов' },
  orbit:        { name: 'Орбитальный страж', desc: '+1 орбитальная сфера (блокирует и бьёт)' },
  turret:       { name: 'Набор часового', desc: 'Ставит доп. автотурель каждую волну' },
  mine:         { name: 'Минёр', desc: 'Оставляет мины при движении' },
  companion:    { name: 'Союзная фигура', desc: 'Дружественная фигура сражается рядом' },
  companionDmg: { name: 'Мощь союзника', desc: '+30% урона и размера союзника' },
  shieldorbs:   { name: 'Ярость стражей', desc: '+20% скорости и урона орбит' },

  dash:      { name: 'Привод рывка', desc: 'ОТКРЫТЬ РЫВОК — бросок вперёд (Пробел / кнопка)' },
  dashcd:    { name: 'Катушки рывка', desc: '−25% перезарядки рывка' },
  shieldmax: { name: 'Барьер', desc: '+1 заряд щита, блокирующий удар' },
  shieldreg: { name: 'Катушка барьера', desc: '−35% времени перезарядки щита' },
  secondwind:{ name: 'Второе дыхание', desc: 'Одно воскрешение с 50% ХП' },
  regenkill: { name: 'Ремонт с убийств', desc: 'Лечит 0.35 ХП за убийство' },

  homing:    { name: 'Поле наведения', desc: 'Снаряды подкручиваются к врагам' },
  ricochet:  { name: 'Рикошет', desc: 'Снаряды отскакивают к новой цели' },
  explode:   { name: 'Нестабильные попадания', desc: '15% шанс взрыва при попадании' },
  chainhit:  { name: 'Цепная реакция', desc: 'Попадания бьют молнией по соседям' },
  exec:      { name: 'Палач', desc: '+18% урона врагам ниже 35% ХП' },
  giant:     { name: 'Убийца гигантов', desc: '+22% урона крупным врагам' },
  swarm:     { name: 'Истребитель роя', desc: '+25% урона мелким врагам' },
  deathbomb: { name: 'Посмертный взрыв', desc: 'Враги взрываются при смерти' },
  bloom:     { name: 'Цветение пуль', desc: 'Снаряды раскалываются в конце пути' },
  freeze:    { name: 'Крио-удары', desc: '25% шанс заморозить врага' },
  slowfield: { name: 'Гравитационный колодец', desc: 'Враги рядом замедлены на 22%' },
  bombdrop:  { name: 'Ковровая бомбардировка', desc: 'Автоматически роняет бомбы вокруг' },
  glass:     { name: 'Хрустальная пушка', desc: '+35% урона, −12% макс. ХП' },
  timewarp:  { name: 'Замедление времени', desc: 'Время замедляется ниже 30% ХП' },
  xpwave:    { name: 'Всплеск мудрости', desc: 'Повышение уровня разбрасывает опыт' },
  combo:     { name: 'Двигатель комбо', desc: '+50% окна комбо и роста очков' },
  lucky:     { name: 'Удачный расклад', desc: 'Чаще выпадают редкие улучшения' },
  barrels:    { name: 'Обоймы на грани', desc: '+1 соседний ствол с независимым наведением (до 5)' },
  focus:      { name: 'Сосредоточенный огонь', desc: '+8% скорости снарядов и урона лучей за ранг' },
  fire:       { name: 'Зажигательные', desc: 'Попадания поджигают врагов — урон со временем' },
  firedmg:    { name: 'Адский огонь', desc: '+30% урона и длительности горения' },
  frost:      { name: 'Крио-ядро', desc: 'Попадания замораживают врагов' },
  frostpow:   { name: 'Абсолютный ноль', desc: '+25% шанса и длительности заморозки' },
  shock:      { name: 'Грозовое ядро', desc: 'Попадания бьют молнией по соседям' },
  shockpow:   { name: 'Перезаряд', desc: '+30% урона молнии и дальности прыжка' },
  poison:     { name: 'Ядовитые наконечники', desc: 'Попадания накладывают яд' },
  void:       { name: 'Метка Пустоты', desc: 'Попадания срывают броню — враги получают больше урона' },
  laserDrone: { name: 'Лазерная оса', desc: '+1 лазерный дрон с пробивными лучами' },
  frostDrone: { name: 'Крио-клещ', desc: '+1 крио-дрон, замораживающий при попадании' },
  fireDrone:  { name: 'Угольный разведчик', desc: '+1 огненный дрон, обжигающий врагов' },
  shockDrone: { name: 'Искровая букашка', desc: '+1 искровой дрон с цепной молнией' },
  healDrone:  { name: 'Мед-под', desc: '+1 дрон-медик, восстанавливающий здоровье' },
  shieldDrone:{ name: 'Эгида', desc: '+1 дрон-эгида, заряжающий щит' },
  sniper:     { name: 'Снайперское гнездо', desc: 'Ставит дальнобойную снайперскую турель' },
  flamethrower:{ name: 'Испепелитель', desc: 'Ставит огнемётную турель ближнего боя' },
  beacon:     { name: 'Маяк ауры', desc: 'Маяк ускоряет стрельбу, пока ты рядом' },
  wolf:       { name: 'Вожак стаи', desc: '+1 агрессивный волк-компаньон' },
  golem:      { name: 'Каменный голем', desc: '+1 танк-голем, притягивающий огонь' },
  prism:      { name: 'Световая призма', desc: '+1 орбитальная призма, преломляющая лучи' },
  overheat:   { name: 'Перегрев', desc: 'Скорострельность растёт при непрерывной стрельбе' },
  mark:       { name: 'Метка охотника', desc: 'Первый удар помечает врага: +25% урона' },
  circleGyro: { name: 'Гироскопические диски', desc: 'Диски: +15% скорострельности и +1 рикошет за ранг.' },
  circleFlow: { name: 'Плавное движение', desc: '+8% скорости и +0.5 ХП/сек за ранг.' },
  trianglePrism: { name: 'Призменная оптика', desc: 'Лучи: +20% урона и +15% ширины за ранг.' },
  triangleSlip: { name: 'Воздушный поток', desc: '+8% скорости и +5% шанса крита за ранг.' },
  squareBelt: { name: 'Ленточная батарея', desc: 'Пули: +15% урона и +1 пробитие за ранг.' },
  squareFortress: { name: 'Ядро крепости', desc: '+20 макс. ХП и +1 броня за ранг.' },
  pentagonSeek: { name: 'Матрица наведения', desc: 'Сферы и ракеты: +25% скорости и +20% урона за ранг.' },
  pentagonVenom: { name: 'Ядовитый реактор', desc: 'Открывает яд; +25% урона ядом за ранг.' },
  hexagonBurst: { name: 'Звёздная батарея', desc: 'Залп: +2 болта и +10% скорострельности за ранг.' },
  hexagonGuard: { name: 'Защитная орбита', desc: '+25 макс. ХП и +1 орбитальный страж за ранг.' },
  heptagonRelay: { name: 'Грозовое реле', desc: 'Молнии: +1 прыжок и +15% дальности прыжка за ранг.' },
  heptagonCharge: { name: 'Живой конденсатор', desc: 'Молнии: +15% урона; +1 заряд щита за ранг.' },
  octagonSiege: { name: 'Осадная инженерия', desc: 'Снаряды: +20% урона и +20% радиуса взрыва за ранг.' },
  octagonTreads: { name: 'Гусеницы титана', desc: '+10% скорости и +1 броня за ранг.' },
  diamondLens: { name: 'Гранёная линза', desc: 'За каждый ранг рельсотрон наносит на 20% больше урона, а луч становится на 15% шире.' },
  diamondDrift: { name: 'Лёгкий шаг', desc: '+7% скорости движения и +5% к шансу критического удара за ранг.' },
  starSwarm: { name: 'Метеорный рой', desc: 'Каждый ранг добавляет одну ракету к залпу.' },
  starFlare: { name: 'Солнечная вспышка', desc: '+20% к скорости ракет и +18% к радиусу их взрыва за ранг.' },
  crossResonance: { name: 'Резонанс', desc: 'Каждый ранг увеличивает радиус и частоту импульсов Новы на 15%.' },
  crossSanctuary: { name: 'Убежище', desc: '+15 к максимальному здоровью и +0,75 ХП в секунду за ранг.' },
  openingHit: { name: 'Первый удар', desc: '+25% прямого урона за ранг по врагам с полным здоровьем.' },
  closeQuarters: { name: 'Ближний бой', desc: '+18% урона за ранг по врагам в радиусе 150 единиц.' },
  battleRhythm: { name: 'Боевой ритм', desc: 'При комбо от 10 каждый ранг повышает скорострельность на 12%.' },
  waveRepair: { name: 'Передышка', desc: 'В начале новой волны восстанавливай 6% максимального здоровья за ранг.' },
  shieldPulse: { name: 'Разряд', desc: 'При потере заряда щита ударная волна наносит 35 урона за ранг с учётом твоего множителя урона.' },
  dashWake: { name: 'Фазовый след', desc: 'Во время рывка исчезают вражеские пули в радиусе 85 единиц. На втором ранге радиус вырастает до 125.' },
  bossHunter: { name: 'Убийца королей', desc: '+20% урона боссам за ранг.' },
  bastion: { name: 'Реактивная обшивка', desc: 'На 8% меньше входящего урона за ранг.' },
  secondSkin: { name: 'Фазовая подкладка', desc: '+0.10 с неуязвимости после удара за ранг.' },
  fieldMedicine: { name: 'Полевая медицина', desc: 'Подбор ХП лечит на 20% больше за ранг.' },
  panicPulse: { name: 'Аварийный импульс', desc: 'При уроне уничтожает пули рядом и отталкивает врагов. Перезарядка 8 с; ранг 2 увеличивает радиус.' },
  levelRepair: { name: 'Матрица восстановления', desc: 'Повышение уровня лечит дополнительно 4% макс. ХП за ранг.' },
  combustion: { name: 'Полное сгорание', desc: '+25% прямого урона горящим врагам за ранг.' },
  shatter: { name: 'Хрупкий лёд', desc: '+25% прямого урона замороженным врагам за ранг.' },
  toxinCatalyst: { name: 'Катализатор токсина', desc: '+30% урона ядом за ранг.' },
  chainReach: { name: 'Дальнобойное реле', desc: '+25% дальности прыжков молнии за ранг.' },
  dashNova: { name: 'Кинетический импульс', desc: 'Рывок выпускает ударную волну. Каждый ранг увеличивает урон и радиус.' },
  salvage: { name: 'Контракт сборщика', desc: '+12% к базовой награде монетами за ранг.' },
  tractorDrone: { name: 'Дрон-сборщик', desc: 'Каждый дрон периодически притягивает до четырёх дальних осколков опыта.' },
  mortarDrone: { name: 'Дрон-миномёт', desc: 'Каждый дрон обстреливает ближайшую цель и наносит урон по области.' },
  formation: { name: 'Связь отряда', desc: '+12% урона и скорострельности помощников за ранг.' },
  interceptor: { name: 'Точечная оборона', desc: 'Перехватывает пулю врага рядом раз в 2 с; на ранге 2 раз в 1 с.' },
};

const ENEMY_TACTICS: Record<string, [string, string]> = {
  ecircle: ['Weak pursuer. Keep moving and collect its green XP drops.', 'Слабый преследователь. Двигайся и собирай зелёный опыт.'],
  etriangle: ['Locks a laser line before firing. Step sideways after the warning appears.', 'Намечает линию лазера перед выстрелом. Уходи в сторону после предупреждения.'],
  esquare: ['Keeps its distance and fires three bullets. Slip between the gaps.', 'Держит дистанцию и стреляет тремя пулями. Проходи между ними.'],
  epentagon: ['A durable pursuer that splits into two circles on death.', 'Крепкий преследователь. После смерти распадается на два круга.'],
  ehexagon: ['Spawns small reinforcements. Destroy the hive before the swarm grows.', 'Создаёт мелкое подкрепление. Уничтожь улей до разрастания роя.'],
  eheptagon: ['Fires radial bullet rings. Find a gap instead of running straight away.', 'Выпускает кольца пуль. Ищи промежуток, а не беги прямо назад.'],
  eoctagon: ['Slow, heavily armored threat with a close-range shockwave. Leave its warning circle.', 'Медленная и крепкая угроза с ударной волной. Покинь круг предупреждения.'],
  elancer: ['Paints a charge lane, then dashes through it. Dodge sideways, not along the lane.', 'Показывает полосу тарана и делает рывок. Уклоняйся поперёк полосы.'],
  eskimmer: ['Circles the player while firing predictive volleys. Reverse direction to break its aim.', 'Кружит вокруг игрока и стреляет на упреждение. Меняй направление.'],
  ebulwark: ['Its front shield blocks 65% of incoming direct fire. Flank its slow-turning shield or use area damage.', 'Лобовой щит блокирует 65% прямого урона. Обойди медленно поворачивающийся щит или используй взрывы.'],
  eharrier: ['Launches three missiles that track briefly, then fly straight. Bait the turn before changing direction.', 'Выпускает три ракеты. Они недолго следуют за тобой, затем летят прямо. Вымани поворот и смени курс.'],
  emender: ['Channels a healing pulse for nearby allies. Eliminate this support enemy first.', 'Готовит лечебный импульс для союзников рядом. Уничтожай этого врага поддержки первым.'],
  emortar: ['Marks your predicted position with a blast circle. You have 1.25 seconds to escape.', 'Помечает твою будущую позицию кругом взрыва. У тебя есть 1.25 с, чтобы уйти.'],
  edecagon: ['Rotating rings of bullets. At half health, fires denser rings more frequently.', 'Вращающиеся кольца пуль. При половине здоровья кольца становятся плотнее и чаще.'],
  b_prism: ['Telegraphs three intersecting laser rays. Move into the gaps. Phase 2 adds two more rays and faster volleys.', 'Намечает три пересекающихся луча. Уходи в промежутки. Во второй фазе лучей пять, а залпы быстрее.'],
  b_maw: ['Locks a charge lane, then slams the ground. Phase 2 adds flanking mortar strikes. Stay out of marked zones.', 'Таранит по намеченной полосе, затем бьёт по земле. Во второй фазе добавляет боковые взрывы. Избегай отмеченных зон.'],
  b_gravity: ['Marks your predicted position and surrounds it with delayed blasts. Phase 2 closes more escape routes.', 'Помечает предполагаемую позицию игрока и окружает её замедленными взрывами. Во второй фазе перекрывает больше путей отхода.'],
  b_tempest: ['Telegraphs a forward fan of projectiles before firing. Phase 2 widens the fan and fires backward too.', 'Предупреждает о залпе веером, затем стреляет в зафиксированном направлении. Во второй фазе веер шире и добавляется залп назад.'],
  b_eclipse: ['Only the bright ring explodes. Move into the dark center or beyond the outer edge. In phase 2, leave the center before the second blast.', 'Взрывается светлое кольцо. Уйди в тёмный центр или за внешний край. Во второй фазе после взрыва быстро покинь центр, по нему последует второй удар.'],
  b_weaver: ['Three parallel beams lock onto the arena. Move between the lines. In phase 2, another three beams cross them. Aim for the center of a cell.', 'Три параллельных луча фиксируются на арене. Встань между линиями. Во второй фазе появятся ещё три поперечных луча. Держись в центре ячейки.'],
  b_fractal: ['Splits its projection into four marked triangular tiles. Leave the filled regions before the flash; gaps are safe. Below half HP, seven tiles mark the arena, but always deal at most one hit per cast. The facets share one health bar and reward.', 'Разделяет проекцию на четыре отмеченных треугольника. Выйди из залитых областей до вспышки: промежутки безопасны. Ниже половины HP уже семь областей, но за атаку наносится не более одного удара. У всех граней одна шкала HP и одна награда.'],
  b_destroyer: ['An amber circle warns of a single damaging pulse. The violet field then suppresses drones, companions, turrets and beacons inside it. Move allies out: they keep moving and recover immediately outside. Below half HP the zone becomes larger and lasts 3 seconds. Your core, weapons and orbit guards remain active.', 'Янтарный круг предупреждает об одном ударе. Затем фиолетовое поле подавляет способности дронов, спутников, турелей и маяков внутри. Выводи союзников из зоны: они продолжают двигаться и сразу восстанавливаются снаружи. Ниже половины HP поле больше и держится 3 секунды. Ядро, оружие и орбитальные стражи не отключаются.'],
  b_mimic: ['Copies your core outline and projects a mirror cut at your position. Move off the marked lines before they flash. Below half HP, two cuts intersect inside the outline; the gaps and outside remain safe.', 'Копирует форму твоего ядра и проецирует зеркальный разрез на твою позицию. Уйди с отмеченных линий до вспышки. Ниже половины HP два разреза пересекаются; промежутки и пространство снаружи безопасны.'],
  distorter: [
    'Three destructible nodes link together. Get clear when a line lights up, and destroy a node to break its links. Below half health the nodes start moving. Aim for open space rather than standing in a gap.',
    'Три разрушаемых узла соединяются линиями. Уходи с подсвеченной линии до удара и уничтожай узлы, чтобы разорвать связи. Ниже половины здоровья босса узлы начинают двигаться: держись открытого пространства, не стой в зазоре.',
  ],
  distorter_node: [
    'A destructible node placed by the Distorter. Destroy it to break the links attached to it.',
    'Разрушаемый узел Искажателя. Уничтожь его, чтобы разорвать связанные с ним линии.',
  ],
  b_brood: ['Spins spirals of bullets and hatches reinforcements. Phase 2 adds a fourth spiral arm and missile carriers.', 'Создаёт спирали пуль и подкрепление. Во второй фазе добавляет четвёртую спираль и носителей ракет.'],
};

export function enemyTactic(lang: Lang, id: string): string {
  return ENEMY_TACTICS[id]?.[lang === 'ru' ? 1 : 0] || '';
}

export const RU_SHOP: Record<string, NameDesc> = {
  s_dmg:    { name: 'Боеголовка',   desc: 'Начинать забег с +8% урона' },
  s_hp:     { name: 'Оплот',        desc: 'Начинать с +20 макс. ХП' },
  s_regen:  { name: 'Нанокровь',    desc: 'Начинать с +0.5 ХП/сек регенерации' },
  s_spd:    { name: 'Форсаж',       desc: 'Начинать с +5% скорости бега' },
  s_crit:   { name: 'Наведение',    desc: 'Начинать с +3% шанса крита' },
  s_rate:   { name: 'Автозарядка',  desc: 'Начинать с +6% скорострельности' },
  s_pickup: { name: 'Магнитная катушка', desc: 'Начинать с +25% магнита сфер' },
  s_xp:     { name: 'Нейролинк',    desc: 'Начинать с +8% опыта' },
  s_armor:  { name: 'Активная броня', desc: 'Начинать с +1 брони (плоский блок)' },
  s_luck:   { name: 'Фортуна',      desc: 'Чаще выпадают редкие улучшения' },
  s_coin:   { name: 'Инвестор',     desc: '+15% монет за забег' },
};

export const RU_THEMES: Record<string, NameDesc> = {
  nebula:  { name: 'Туманность',  desc: 'Звёздная пыль и далёкие светила' },
  void:    { name: 'Глубокая Пустота', desc: 'Дрейфующие обломки в тишине' },
  sunset:  { name: 'Солнечная Вспышка', desc: 'Жаркие дюны и восходящие угли' },
  toxic:   { name: 'Токсичное Болото', desc: 'Сотовая топь и пузыри газа' },
  ice:     { name: 'Крио-Поле',   desc: 'Ледяные осколки и метель' },
  crimson: { name: 'Багровая Война', desc: 'Руины, пепел и сирены' },
  gold:    { name: 'Золотой Зал', desc: 'Древние кольца и парящая пыльца' },
};

export const RU_COLORS: Record<string, string> = {
  teal: 'Бирюза', sky: 'Небо', violet: 'Фиалка', lime: 'Лайм',
  rose: 'Роза', amber: 'Янтарь', coral: 'Коралл', pink: 'Пурпур',
  mint: 'Мята', white: 'Жемчуг', gold: 'Золото', crimson: 'Багрянец',
};

/* ------------------------- accessors ------------------------- */

export function shapeName(lang: Lang, id: string, fallback: string) {
  return lang === 'ru' ? (RU_SHAPES[id]?.name ?? fallback) : fallback;
}
export function shapeBlurb(lang: Lang, id: string, fallback: string) {
  return lang === 'ru' ? (RU_SHAPES[id]?.desc ?? fallback) : fallback;
}
export function enemyName(lang: Lang, id: string, fallback: string) {
  return lang === 'ru' ? (RU_ENEMIES[id] ?? fallback) : fallback;
}
export function weaponName(lang: Lang, id: string, fallback: string) {
  return lang === 'ru' ? (RU_WEAPONS[id]?.name ?? fallback) : fallback;
}
export function weaponDesc(lang: Lang, id: string, fallback: string) {
  return lang === 'ru' ? (RU_WEAPONS[id]?.desc ?? fallback) : fallback;
}
export function upgName(lang: Lang, id: string, fallback: string) {
  return lang === 'ru' ? (RU_UPGRADES[id]?.name ?? fallback) : fallback;
}
export function upgDesc(lang: Lang, id: string, fallback: string) {
  return lang === 'ru' ? (RU_UPGRADES[id]?.desc ?? fallback) : fallback;
}
export function shopName(lang: Lang, id: string, fallback: string) {
  return lang === 'ru' ? (RU_SHOP[id]?.name ?? fallback) : fallback;
}
export function shopDesc(lang: Lang, id: string, fallback: string) {
  return lang === 'ru' ? (RU_SHOP[id]?.desc ?? fallback) : fallback;
}
export function themeName(lang: Lang, id: string, fallback: string) {
  return lang === 'ru' ? (RU_THEMES[id]?.name ?? fallback) : fallback;
}
export function colorName(lang: Lang, id: string, fallback: string) {
  return lang === 'ru' ? (RU_COLORS[id] ?? fallback) : fallback;
}

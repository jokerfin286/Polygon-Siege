/** Public quest definitions. Targets and per-run cutoffs use raw verified replay units. */
const bi = (ru, en) => ({ ru, en });
const make = (id, metric, target, title, description, rule) => ({ id, metric, target, title, description, ...(rule && { rule }) });
const number = (n, locale) => new Intl.NumberFormat(locale).format(n);
function time(seconds, lang) {
  const min = Math.floor(seconds / 60), sec = seconds % 60;
  const unit = lang === 'ru' ? ['мин','с'] : ['min','sec'];
  return [min && min + ' ' + unit[0], sec && sec + ' ' + unit[1]].filter(Boolean).join(' ');
}
const names = {
  score: bi('очки', 'points'), kills: bi('победы над врагами', 'enemy defeats'), bosses: bi('победы над боссами', 'boss defeats'),
  runs: bi('забеги', 'runs'), duration: bi('время в бою', 'time in combat'), level: bi('уровень', 'level'),
  combo: bi('комбо', 'combo'), beacons: bi('выдержанные маяки', 'survived beacons'),
};
const actions = {
  score: [n => 'Набери ' + n + ' очков', n => 'Score ' + n + ' points'],
  kills: [n => 'Победи врагов: ' + n, n => 'Defeat ' + n + ' enemies'],
  bosses: [n => 'Победи боссов: ' + n, n => 'Defeat ' + n + (n === '1' ? ' boss' : ' bosses')],
  runs: [n => 'Заверши забеги: ' + n, n => 'Finish ' + n + (n === '1' ? ' run' : ' runs')],
  duration: [n => 'Проведи в бою ' + n, n => 'Spend ' + n + ' in combat'],
  level: [n => 'Достигни уровня ' + n, n => 'Reach level ' + n],
  combo: [n => 'Достигни комбо ×' + n, n => 'Reach a ×' + n + ' combo'],
  beacons: [n => 'Выдержи усиленные волны маяков: ' + n, n => 'Survive ' + n + (n === '1' ? ' cursed beacon' : ' cursed beacons')],
};
const tips = {
  score: [
    bi('Держи серию, чтобы получать больше очков за следующие победы.', 'Keep your streak to earn more points from later defeats.'),
    bi('При плотной волне ищи окно для разворота, а не уходи к краю вслепую.', 'Look for a gap to turn during dense waves instead of fleeing blindly to the edge.'),
  ],
  kills: [
    bi('Бей по плотным группам, когда у тебя появился урон по площади.', 'Use area damage on tight groups once your build offers it.'),
    bi('Не позволяй врагам окружить тебя: освобождай путь раньше, чем он закроется.', 'Clear an exit before the horde closes around you.'),
  ],
  bosses: [
    bi('Сохраняй рывок на предупреждение босса, а не трать его для сближения.', 'Save your dash for a boss warning instead of using it to close in.'),
    bi('После перехода во вторую фазу сначала найди безопасный участок.', 'Find safe space as soon as the boss changes phase.'),
  ],
  runs: [
    bi('Для зачёта нужен подтверждённый итог, а не просто вход на арену.', 'A verified finish counts; entering the arena is not enough.'),
    bi('Каждый забег — шанс проверить другую сборку.', 'Use each run to try a different build.'),
  ],
  duration: [
    bi('Когда противники преграждают путь, смещайся в открытый сектор.', 'Rotate into open space when enemies cut off your route.'),
    bi('Сохраняй дистанцию и возвращайся к скоплению опыта, когда путь свободен.', 'Keep your distance and loop back for XP once the route clears.'),
  ],
  level: [
    bi('Делай небольшие петли, чтобы подбирать опыт сокрушённых волн.', 'Make short loops to collect XP from defeated waves.'),
    bi('Не бросай кристаллы далеко позади: подбирай их после того, как волна рассеется.', 'Come back for dropped crystals when the wave disperses.'),
  ],
  combo: [
    bi('Продлевай серию небольшими группами врагов между плотными волнами.', 'Keep the streak alive with small groups between heavier waves.'),
    bi('Распределяй атаки по целям рядом, чтобы серия не оборвалась на одном крепком враге.', 'Spread attacks across nearby targets instead of stalling on a durable enemy.'),
  ],
  beacons: [
    bi('Прежде чем задействовать маяк, оставь себе свободный путь отступления.', 'Leave yourself an escape route before activating a beacon.'),
    bi('От активации до зачёта нужно выдержать усиленную волну.', 'Activation alone does not count: survive the amplified wave.'),
    bi('При усилении волны держись свободных проходов, а не самого маяка.', 'When the wave intensifies, stay near open lanes rather than the beacon itself.'),
  ],
};

// Ten locations, each with a vignette that applies to any build or map.
const sectors = [
  [bi('У ворот', 'At the Gate'), bi('Первая волна проверяет, как быстро ты займёшь свободное пространство.', 'The first wave tests how fast you find open ground.')],
  [bi('В проломе', 'Through the Breach'), bi('Под давлением полезно заранее увидеть путь назад.', 'Under pressure, spot your retreat route before you need it.')],
  [bi('На бастионе', 'On the Bastion'), bi('Веди бой так, чтобы свободный сектор оставался сбоку.', 'Fight with a clear lane on one side.')],
  [bi('У обелиска', 'By the Obelisk'), bi('Если маршрут к опыту закрыт, вернись за ним на следующем круге.', 'If the route to XP is blocked, come back on your next pass.')],
  [bi('На рассвете', 'At First Light'), bi('Не спеши в центр новой волны, пока не видно, куда уйти.', 'Wait for an escape route before entering the center of a new wave.')],
  [bi('В сумерках', 'At Dusk'), bi('Не позволяй одному преследователю увести тебя в тупик.', 'Do not let one pursuer bait you into a dead end.')],
  [bi('На внешнем кольце', 'On the Outer Ring'), bi('Один широкий круг иногда даёт больше пространства, чем частые развороты.', 'A wide loop can buy more space than repeated sharp turns.')],
  [bi('У последнего рубежа', 'At the Last Line'), bi('Меняй направление до того, как дальняя волна подойдёт вплотную.', 'Change direction before the far wave closes in.')],
  [bi('Под сигнальными огнями', 'Under Signal Lights'), bi('Сигналы атак важнее кристаллов: сначала уклонись.', 'Attack warnings take priority over crystals: dodge first.')],
  [bi('После тишины', 'After the Quiet'), bi('В паузе между волнами собери опыт, пока подход открыт.', 'Between waves, collect experience while the path is clear.')],
];

// Titles and routing are stable; rotate by array index, never shuffle on request.
const dailyHeadings = [
  bi('Разведка', 'Recon'), bi('Открытая дорога', 'Open Road'), bi('Дальний дозор', 'Long Watch'),
  bi('Ударный темп', 'Strike Tempo'), bi('Дорога к опыту', 'Experience Trail'), bi('Живой периметр', 'Living Perimeter'),
  bi('Плотный строй', 'Tight Formation'), bi('Бой без передышки', 'Unbroken Fight'), bi('Знак отличия', 'Distinction'), bi('Линия отхода', 'Fallback Line'),
];
const weeklyHeadings = [
  bi('Разведгруппа', 'Recon Team'), bi('Кольцо прикрытия', 'Cover Ring'), bi('Глубокий обход', 'Wide Flank'),
  bi('План осады', 'Siege Plan'), bi('Учения гарнизона', 'Garrison Drill'), bi('Сдерживание', 'Containment'),
  bi('Наступление', 'Advance'), bi('Испытание рубежа', 'Line Trial'), bi('Контрнаступление', 'Counteroffensive'), bi('Последний караул', 'Last Watch'),
];
const qualificationLabels = {
  minScore: bi('очки', 'points'), minKills: bi('враги', 'enemy defeats'),
  minDuration: bi('время в бою', 'time in combat'), minLevel: bi('уровень', 'level'),
};
const qualifierPatterns = [
  [], ['minDuration'], ['minKills'], ['minLevel'], ['minScore'], ['minKills','minDuration'],
  ['minScore','minLevel'], ['minDuration','minLevel'], ['minKills','minLevel'], ['minScore','minKills','minDuration'],
];
const rawQualifier = { minScore:'score',minKills:'kills',minDuration:'duration',minLevel:'level' };
const qualifierGroups = {
  score: ['minKills','minDuration','minLevel'], kills: ['minScore','minDuration','minLevel'],
  duration: ['minScore','minKills','minLevel'], level: ['minScore','minKills','minDuration'],
  combo: Object.keys(rawQualifier), bosses: Object.keys(rawQualifier), runs: Object.keys(rawQualifier), beacons: Object.keys(rawQualifier),
};
function qualificationRules(metric, chapter, variant, existing, weekly = false) {
  const pattern = qualifierPatterns[(chapter + variant) % qualifierPatterns.length];
  const base = weekly ? { minScore: 7500, minKills:90, minDuration:135, minLevel:7 }
    : { minScore:3500,minKills:46,minDuration:75,minLevel:5 };
  const pace = weekly ? {minScore:400,minKills:5,minDuration:12,minLevel:1}
    : {minScore:160,minKills:2,minDuration:5,minLevel:1};
  const compatible = pattern.filter(key => qualifierGroups[metric].includes(key)
    && !(metric === 'runs' && existing?.minimum && key === 'minDuration'));
  const paired = Object.fromEntries(compatible.map(key=>[key,base[key] + pace[key] * (chapter % (key==='minLevel' ? 5 : 10))]));
  if (!Object.keys(paired).length) return existing;
  return { ...existing, ...paired };
}
function describe(metric, target, rule) {
  return Object.fromEntries(['ru','en'].map((lang, i) => {
    const qty = metric === 'duration' ? time(target, lang) : number(target, lang);
    const single = rule?.single || metric === 'combo' || metric === 'level';
    let qualification = single ? (i ? ' in a single run' : ' за один забег') : (metric === 'runs' ? '' : (i ? ' in total' : ' суммарно'));
    if (rule?.minimum) {
      if (metric === 'runs') {
        qualification = i ? ' lasting at least ' + time(rule.minimum, lang) + ' each' : ' длительностью не меньше ' + time(rule.minimum, lang) + ' каждый';
      } else {
        const unit = metric === 'duration' ? time(rule.minimum, lang) : number(rule.minimum, lang);
        qualification += i ? '. Only runs with at least ' + unit + ' (' + names[metric].en + ') count'
          : '. Минимум за забег: ' + unit + ' (' + names[metric].ru + ')';
      }
    }
    const filters = Object.keys(qualificationLabels).filter(key=>rule?.[key]).map(key=>
      (key==='minDuration'?time(rule[key],lang):number(rule[key],lang)) + ' (' + qualificationLabels[key][lang] + ')');
    const filterSentence = filters.length ? (i ? ' Each qualifying run must meet all of these: ' : ' В каждом зачётном забеге выполни все условия: ') + filters.join(' · ') + '.' : '';
    const bossRule = metric === 'bosses' ? (i ? ' Each boss type counts once per run.' : ' Каждый тип босса считается один раз за забег.') : '';
    const action = metric === 'runs' && i === 0
      ? 'Заверши ' + qty + (target === 1 ? ' забег' : target < 5 ? ' забега' : ' забегов')
      : actions[metric][i](qty);
    return [lang, action + qualification + '.' + filterSentence + bossRule];
  }));
}
const plurals = {
  kills: ['врага', 'врагов', 'врагов'], bosses: ['босса', 'боссов', 'боссов'],
  runs: ['забег', 'забега', 'забегов'], beacons: ['маяк', 'маяка', 'маяков'],
};
const plural = (n, forms) => forms[n % 100 >= 11 && n % 100 <= 14 ? 2 : n % 10 === 1 ? 0 : n % 10 >= 2 && n % 10 <= 4 ? 1 : 2];
function summarize(metric, target, rule, world = false) {
  const ru = number(target, 'ru'), en = number(target, 'en');
  const count = (verb, word) => verb + ' ' + en + ' ' + word + (target === 1 ? '' : 's');
  if (metric === 'runs' && target === 1 && rule?.minimum && !world) {
    return bi('Забег от ' + time(rule.minimum, 'ru'), 'Run of at least ' + time(rule.minimum, 'en'));
  }
  switch (metric) {
    case 'score': return bi((world ? 'Вместе наберите ' : 'Набери ') + ru + ' очков', (world ? 'Together, score ' : 'Score ') + en + ' points');
    case 'kills': return bi((world ? 'Вместе победите ' : 'Победи ') + ru + ' ' + plural(target, plurals.kills), (world ? 'Together, defeat ' : 'Defeat ') + en + (target === 1 ? ' enemy' : ' enemies'));
    case 'bosses': return bi((world ? 'Вместе одолейте ' : 'Победи ') + ru + ' ' + plural(target, plurals.bosses), (world ? 'Together, defeat ' : 'Defeat ') + en + (target === 1 ? ' boss' : ' bosses'));
    case 'runs': return bi((world ? 'Вместе завершите ' : 'Заверши ') + ru + ' ' + plural(target, plurals.runs), count(world ? 'Together, finish' : 'Finish', 'run'));
    case 'duration': return bi((world ? 'Проведите в бою ' : 'Проведи в бою ') + time(target, 'ru'), (world ? 'Together, spend ' : 'Spend ') + time(target, 'en') + ' in combat');
    case 'level': return bi('Достигни уровня ' + ru, 'Reach level ' + en);
    case 'combo': return bi('Достигни комбо ×' + ru, 'Reach a ×' + en + ' combo');
    case 'beacons': return bi((world ? 'Вместе выдержите ' : 'Выдержи ') + ru + ' ' + plural(target, plurals.beacons), count(world ? 'Together, survive' : 'Survive', 'cursed beacon'));
    default: throw new Error('Unknown quest metric');
  }
}
const heading = (head, place, annotation) => Object.fromEntries(['ru','en'].map(lang =>
  [lang, head[lang] + ' · ' + place[lang] + (annotation ? ' · ' + annotation[lang] : '')]));
function personal(id, metric, target, title, tipIndex, rule, vignette) {
  const tip = tips[metric][tipIndex % tips[metric].length];
  const advice = vignette ? bi(tip.ru + ' ' + vignette.ru, tip.en + ' ' + vignette.en) : tip;
  const objective = describe(metric, target, rule);
  const description = bi(objective.ru + ' ' + advice.ru, objective.en + ' ' + advice.en);
  return { ...make(id, metric, target, title, description, rule), objective, summary: summarize(metric, target, rule) };
}
function dailyObjective(index, column) {
  // Interleave objectives across days so arena-entry quests and mastery quests do not bunch together.
  switch (index % 10) {
    case 0: return ['runs', column % 3 + 1, { minimum: 60 + column * 15 }];
    case 1: return ['kills', 90 + column * 22, column % 2 ? { single: true } : undefined];
    case 2: return ['level', 7 + column * 2];
    case 3: return ['score', 8500 + column * 2200, column % 2 ? { single: true } : { minimum: 2000 + column * 500 }];
    case 4: return ['duration', 240 + column * 55, column % 3 === 1 ? { single: true } : undefined];
    case 5: return ['beacons', column % 3 + 1];
    case 6: return ['combo', 10 + column * 3];
    case 7: return ['kills', 160 + column * 25, { minimum: 35 + column * 5 }];
    case 8: return ['bosses', 1 + column % 3, column % 3 === 2 ? { single: true } : undefined];
    default: return ['score', 12500 + column * 2400, column % 2 ? undefined : { single: true }];
  }
}
export const DAILY_QUESTS = Object.freeze(Array.from({ length: 100 }, (_, i) => {
  const chapter = Math.floor(i / 10), at = i % 10;
  const sector = sectors[(chapter + at) % 10];
  const [metric, target, rule] = dailyObjective(at, chapter);
  return personal('daily-' + (i + 1), metric, target, heading(dailyHeadings[at], sector[0]), chapter + at, qualificationRules(metric,chapter,at,rule), sector[1]);
}));

const weeklyDoctrine = [
  bi('Проверяй урон по одиночной цели, а не только по плотной волне.', 'Test single-target damage as well as crowd clearing.'),
  bi('Попробуй сборку с контролем: заморозка даёт время сменить направление.', 'Try crowd control: freezing a target buys time to change direction.'),
  bi('Поддерживай темп атаками, которые не вынуждают стоять на месте.', 'Keep momentum with attacks that do not force you to stand still.'),
  bi('Подбирай улучшения, которые усиливают основное оружие ядра.', 'Pick upgrades that complement your core’s main weapon.'),
  bi('Слабость сборки лучше обнаружить на первой тяжёлой волне, чем у финального босса.', 'Find your build’s weak spot on an early heavy wave, not at the final boss.'),
  bi('Урон по площади ценнее, когда ты можешь провести за собой несколько групп.', 'Area damage pays off when you can lead several groups into one cluster.'),
  bi('Быстрое ядро даёт свободу уклонения, но слабый урон затягивает схватку.', 'A fast core buys room to dodge, but low damage drags out the fight.'),
  bi('Корректируй сборку, если пришлось отказаться от желанной карты.', 'Adapt the build when the card you hoped for does not appear.'),
  bi('Защита помогает только там, где ты успеваешь выйти из-под следующей атаки.', 'Defenses help most when you still leave before the next attack.'),
  bi('Если опыта хватает на два решения подряд, не трать оба на одну слабость сборки.', 'If XP gives you two choices in quick succession, do not spend both on the same weakness.'),
];
const weeklyMetrics = [
  ['score','kills','runs'], ['duration','level','beacons'], ['kills','bosses','combo'], ['score','duration','level'],
  ['kills','beacons','runs'], ['bosses','duration','score'], ['combo','runs','kills'], ['level','bosses','beacons'],
  ['duration','runs','score'], ['kills','combo','level'],
];
const weeklyType = {
  score: bi('Счёт', 'Score'), kills: bi('Зачистка', 'Sweep'), bosses: bi('Вызов', 'Challenge'), runs: bi('Вылазки', 'Sorties'),
  duration: bi('Выдержка', 'Endurance'), level: bi('Рост', 'Growth'), combo: bi('Серия', 'Streak'), beacons: bi('Маяки', 'Beacons'),
};
function weeklyObjective(metric, chapter, num) {
  const j = (chapter * 7 + num * 3) % 17;
  const single = (chapter + num) % 4 === 2;
  switch (metric) {
    case 'score': return single ? [42_000 + j * 3700, { single }] : [110_000 + j * 20_000, j % 3 ? undefined : { minimum: 5000 + j * 500 }];
    case 'kills': return single ? [430 + 41 * j, { single }] : [830 + 122 * j, j % 3 ? undefined : { minimum: 60 + 8 * j }];
    case 'duration': return single ? [420 + j * 24, { single }] : [900 + j * 132, j % 3 ? undefined : { minimum: 120 + 8 * j }];
    case 'runs': return [4 + j % 7, { minimum: 90 + j * 14 }];
    case 'level': return [16 + j];
    case 'combo': return [21 + j * 3];
    case 'bosses': return single ? [2 + j % 4, {single}] : [4 + j % 8];
    default: return [2 + j % 5, j % 5 === 3 ? { minimum: 2 } : undefined];
  }
}
// Hand-tuned conditions for selected weeks where otherwise similar missions recur.
const weeklyExtras = {
  153: { minKills: 105 },
  162: { minDuration: 210 },
  216: { minLevel: 11 },
  243: { minScore: 9500 },
  245: { minKills: 175 },
  273: { minKills: 130 },
};
export const WEEKLY_QUESTS = Object.freeze(Array.from({ length: 100 }, (_, i) => {
  const chapter = Math.floor(i / 10), at = i % 10;
  const sector = sectors[(chapter + at) % 10];
  return weeklyMetrics[at].map((metric, slot) => {
    const [target, rule] = weeklyObjective(metric, chapter, at);
    const number = i * 3 + slot + 1;
    const qualifiers = qualificationRules(metric, chapter, at + slot, rule, true);
    const vignette = bi(sector[1].ru + ' ' + weeklyDoctrine[chapter].ru, sector[1].en + ' ' + weeklyDoctrine[chapter].en);
    return personal('weekly-' + number, metric, target,
      heading(weeklyHeadings[at], sector[0], weeklyType[metric]), chapter + slot,
      weeklyExtras[number] ? { ...qualifiers, ...weeklyExtras[number] } : qualifiers, vignette);
  });
}).flat());

const worldCampaigns = [
  [bi('Первый ответ', 'First Response'), [['kills', 1000], ['score', 110_000], ['runs', 20], ['duration', 7200], ['bosses', 20]]],
  [bi('Возвращение дозора', 'Watch Returns'), [['duration', 9000], ['kills', 2600], ['beacons', 18], ['score', 300_000], ['bosses', 30]]],
  [bi('Пылающие рубежи', 'Frontier Ablaze'), [['score', 420_000], ['kills', 4400], ['runs', 34], ['beacons', 25], ['bosses', 43]]],
  [bi('Подкрепление', 'Reinforcements'), [['runs', 42], ['duration', 15_000], ['kills', 6200], ['score', 610_000], ['bosses', 52]]],
  [bi('Свет на стенах', 'Lights on the Walls'), [['beacons', 32], ['duration', 18_000], ['kills', 7700], ['score', 760_000], ['bosses', 65]]],
  [bi('Сомкнутый строй', 'The Line Holds'), [['runs', 48], ['kills', 9300], ['beacons', 42], ['score', 930_000], ['bosses', 78]]],
  [bi('Осадная неделя', 'Siege Week'), [['duration', 22_000], ['score', 1_100_000], ['runs', 60], ['kills', 11_300], ['bosses', 90]]],
  [bi('Память караула', 'Remember the Watch'), [['beacons', 56], ['duration', 24_000], ['kills', 13_100], ['score', 1_250_000], ['bosses', 105]]],
  [bi('Общее дело', 'Common Cause'), [['runs', 73], ['kills', 15_000], ['score', 1_450_000], ['beacons', 70], ['bosses', 120]]],
  [bi('Новый бастион', 'The New Bastion'), [['duration', 29_000], ['score', 1_700_000], ['runs', 84], ['kills', 18_000], ['bosses', 145]]],
];
const worldFinishes = {
  score: bi('Наберите вместе', 'Score together'), kills: bi('Вместе победите врагов', 'Together, defeat enemies'), bosses: bi('Вместе одолейте боссов', 'Together, defeat bosses'),
  runs: bi('Завершите вместе забеги', 'Together, finish runs'), duration: bi('Общее время на арене', 'Combined time in combat'),
  beacons: bi('Вместе выдержите волны маяков', 'Together, survive cursed beacons'),
};
export const WORLD_QUESTS = Object.freeze(worldCampaigns.flatMap(([arc, quests], chapter) =>
  quests.map(([metric, target], slot) => {
    const rule = metric === 'runs' ? { minimum: 90 } : undefined;
    const goal = (lang) => metric === 'duration' ? time(target,lang) : number(target,lang);
    const metricName = slot === 4 ? bi('Разгром командиров', 'Break the Command') : weeklyType[metric];
    const title = bi(arc.ru + ' · ' + metricName.ru, arc.en + ' · ' + metricName.en);
    const description = bi(
      worldFinishes[metric].ru + ': ' + goal('ru') + (metric === 'score' ? ' очков' : '') + (rule ? ' длительностью не меньше 1 мин 30 с каждый' : '') + '. Вклад игроков складывается.' + (metric === 'bosses' ? ' Каждый тип босса считается один раз за забег.' : ''),
      worldFinishes[metric].en + ': ' + goal('en') + (metric === 'score' ? ' points' : '') + (rule ? ' lasting at least 1 min 30 sec each' : '') + '. Player contributions add up.' + (metric === 'bosses' ? ' Each boss type counts once per run.' : ''),
    );
    const objective = bi(description.ru.replace(' Вклад игроков складывается.', ''), description.en.replace(' Player contributions add up.', ''));
    return { ...make('world-' + (chapter * 5 + slot + 1), metric, target, title, description, rule), objective, summary: summarize(metric, target, rule, true) };
  }),
));

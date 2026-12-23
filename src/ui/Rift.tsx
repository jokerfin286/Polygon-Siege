import { useEffect, useState } from 'react';
import type { PublicState } from '../game/engine';
import type { Lang } from '../i18n';
import './rift.css';

type Rift = NonNullable<PublicState['rift']>;

const copy = {
  ru: {
    title: 'Разлом', guideTitle: 'Разлом в обычном забеге', portal: 'Портал открыт', enter: 'Войди ядром в портал',
    active: 'Выживи в Разломе', stage: 'Фаза', cleared: 'Разлом пройден', expired: 'Портал закрылся',
    failed: 'Разлом не пройден', noBonus: 'Множитель ×2 не сработал.', back: 'Ты снова на основной арене.',
    settlement: 'Очки входят в итог забега. Бонусные монеты аккаунта начисляются после проверки сервером.', testOnly: 'В тестовом забеге монеты не начисляются.',
    bonus: 'Бонус Разлома', score: 'Очки', coins: 'Монеты',
    intro: 'После первого босса на карте откроется портал. Его можно пройти мимо: обычный забег продолжится.',
    enterTitle: '15 секунд на вход', enterText: 'Коснись портала ядром, пока он не исчез. Ты войдёшь с текущим здоровьем и сборкой.',
    arenaTitle: '90 секунд на выживание', arenaText: 'Основная арена ждёт. Внутри каждые 30 секунд меняется рисунок опасных полос. Следи за предупреждением на полу и успей уйти с линии.',
    rewardTitle: '×2 за успешный выход', rewardText: 'Удваиваются только очки и монеты, заработанные внутри. Если выживешь, вернёшься в тот же забег с бонусом. Если погибнешь, забег закончится без удвоения.',
    rank: 'В рейтинговом забеге очки Разлома входят в результат для мирового рейтинга после проверки сервером. Гостевой результат остаётся на устройстве.',
    modes: 'ОБЫЧНЫЙ РЕЖИМ', lanes: ['Вертикальные полосы', 'Горизонтальные полосы', 'Пересечение полос'],
  },
  en: {
    title: 'Rift', guideTitle: 'The Rift in a normal run', portal: 'Portal open', enter: 'Move your core into the portal',
    active: 'Survive the Rift', stage: 'Phase', cleared: 'Rift cleared', expired: 'Portal closed',
    failed: 'Rift not cleared', noBonus: 'The ×2 bonus did not apply.', back: 'Back in the main arena.',
    settlement: 'Points are included in the run score. Account bonus coins are credited after server verification.', testOnly: 'Test runs do not credit coins.',
    bonus: 'Rift bonus', score: 'Score', coins: 'Coins',
    intro: 'After the first boss, a portal opens on the map. You can pass it by and continue your normal run.',
    enterTitle: '15 seconds to enter', enterText: 'Touch the portal with your core before it closes. You enter with your current health and build.',
    arenaTitle: 'Survive for 90 seconds', arenaText: 'The main arena waits. Inside, the hazard lanes change pattern every 30 seconds. Watch the floor warning and move off the line before it strikes.',
    rewardTitle: '×2 for making it out', rewardText: 'Only points and coins earned inside are doubled. Survive and return to the same run with the bonus. If you die, the run ends without the multiplier.',
    rank: 'In ranked runs, Rift points count towards the world leaderboard after server verification. Guest results stay on your device.',
    modes: 'NORMAL MODE', lanes: ['Vertical lanes', 'Horizontal lanes', 'Crossed lanes'],
  },
} as const;

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

function RiftMark() {
  return <svg className="rift-mark" viewBox="0 0 42 46" fill="none" stroke="currentColor" strokeLinejoin="round" aria-hidden="true">
    <path d="M22 2 38 12 35 33 20 44 5 34 8 13Z" strokeWidth="1.5" opacity=".6" />
    <path d="M24 7 32 16 28 31 18 39 10 29 14 15Z" strokeWidth="2" />
    <path d="m25 11-9 12 6 1-5 11 12-15-6-1Z" stroke="none" fill="#9ef7ed" />
  </svg>;
}

/** Counts are read from the simulation; a paused/level-up game never loses portal time. */
export function RiftHud({ lang, rift, playing }: { lang: Lang; rift: PublicState['rift']; playing: boolean }) {
  const x = copy[lang];
  const status = rift?.status;
  const [dismissed, setDismissed] = useState<Rift['status'] | null>(null);
  useEffect(() => {
    setDismissed(null);
    if (status !== 'cleared' && status !== 'expired') return;
    const id = window.setTimeout(() => setDismissed(status), status === 'cleared' ? 5100 : 2400);
    return () => window.clearTimeout(id);
  }, [status]);
  if (!playing || !rift || status === 'failed' || status === dismissed) return null;
  const portal = status === 'portal', active = status === 'active';
  const ticking = portal || active;
  const seconds = Math.max(0, Math.ceil(rift.seconds));
  const title = portal ? x.portal : active ? x.active : status === 'cleared' ? x.cleared : x.expired;
  const hint = portal ? x.enter : active ? x.lanes[rift.stage - 1] : status === 'cleared' ? x.back : '';
  return <aside className="rift-hud" data-rift-hud={status} aria-label={x.title}>
    <RiftMark />
    <div className="rift-hud-copy">
      <strong role="status">{title}{active && <span className="sr-only">. {x.stage} {rift.stage}/3. {hint}</span>}</strong>
      {hint && <small aria-hidden={active || undefined}>{hint}</small>}
    </div>
    {ticking && <div className="rift-hud-meter">
      <span role="timer" aria-live="off">{clock(seconds)}</span>
      {active && <small>{x.stage} {rift.stage}/3</small>}
    </div>}
  </aside>;
}

export function RiftOutcome({ lang, rift, test = false, ranked = false }: { lang: Lang; rift: PublicState['rift']; test?: boolean; ranked?: boolean }) {
  if (!rift || (rift.status !== 'cleared' && rift.status !== 'failed')) return null;
  const x = copy[lang], won = rift.status === 'cleared';
  return <div className="rift-recap" data-rift-outcome={rift.status}>
    <RiftMark />
    <div><strong>{won ? x.cleared : x.failed}</strong>
      <p>{!won ? x.noBonus : test ? x.testOnly : `${x.bonus}: ${x.score.toLowerCase()} +${rift.bonusScore.toLocaleString(lang)} · ${x.coins.toLowerCase()} +${rift.bonusCoins.toLocaleString(lang)}`}</p>
      {won && ranked && !test && <p className="rift-settlement">{x.settlement}</p>}
    </div>
  </div>;
}

export function RiftGuide({ lang }: { lang: Lang }) {
  const x = copy[lang];
  return <article className="rift-guide">
    <header><RiftMark /><div><small>{x.modes}</small><h3>{x.guideTitle}</h3></div></header>
    <p>{x.intro}</p>
    <ol>{[[x.enterTitle,x.enterText], [x.arenaTitle,x.arenaText], [x.rewardTitle,x.rewardText]].map(([heading, body], i) =>
      <li key={heading}><span aria-hidden="true">{i + 1}</span><div><h4>{heading}</h4><p>{body}</p></div></li>)}</ol>
    <p className="rift-guide-rank">{x.rank}</p>
  </article>;
}

import { PRESTIGE } from '../game/prestige';
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { canReset, resetOdds, RESET_REWARDS, shopSpent, type Meta, type ResetReward } from '../game/meta';
import { sfx } from '../game/sfx';
import type { Lang } from '../i18n';

const copy = {
  ru: {
    title: 'Сброс покупок', spent: 'Потрачено с прошлого сброса',
    rules: 'Обменяйте все покупки на один случайный знак. Чем больше потрачено, тем выше шанс редкого знака, но всегда может выпасть обычный. Также откроется одна случайная новинка для покупки в Арсенале, если в коллекции ещё остались закрытые предметы.',
    access: 'Откроется один случайный предмет из оставшихся. Его можно будет купить в Арсенале.',
    lose: 'Баланс монет обнулится. Купленные скины, арены, следы, уровни улучшений и жетоны переброса исчезнут вместе с историей забегов и личными рекордами.',
    keep: 'Знаки и награды событий сохранятся. Ранее открытые предметы останутся доступны для покупки.',
    guest: 'Сброс затронет только гостевой профиль в этом браузере. Другие аккаунты и мировой рейтинг не изменятся.',
    account: 'Ваша запись в мировом рейтинге будет удалена. Остальные игроки не затронуты. Для сброса нужен интернет.',
    collection: 'Коллекция и шансы', count: 'Получено', note: 'Знаки можно собирать повторно. Они не влияют на игру.',
    names: { common: 'Искра', rare: 'Орбита', epic: 'Пульсар', legendary: 'Сверхновая' },
    rarity: { common: 'Обычный', rare: 'Редкий', epic: 'Эпический', legendary: 'Легендарный' },
    start: 'Сбросить покупки', warning: 'Сброс необратим', empty: 'Нет покупок для сброса', confirm: 'Сбросить все покупки?',
    agree: 'Я понимаю, что монеты, покупки, история и рекорды будут удалены без возможности восстановления.', cancel: 'Отмена', reset: 'Сбросить навсегда',
    newItems: 'Открыто для покупки в Арсенале', saving: 'Сохраняем…', won: 'Знак в коллекции', done: 'Готово',
    error: 'Сброс не подтверждён. Обновите страницу и проверьте синхронизацию профиля перед повтором.',
  },
  en: {
    title: 'Shop reset', spent: 'Spent since last reset',
    rules: 'Trade all purchases for one random badge. Spending more improves your odds of a rare badge, but you can always get a common one. The reset also unlocks one random item for purchase, until the collection is complete.',
    access: 'One random remaining item will unlock for purchase in the Armory.',
    lose: 'Your coin balance will be set to zero. Purchased skins, arenas, trails, upgrade levels, reroll tokens, run history, and personal records will be erased.',
    keep: 'Badges and event rewards stay. Previously unlocked items remain available to buy.',
    guest: 'Only the guest profile in this browser is affected. Other accounts and the world leaderboard are unchanged.',
    account: 'Your world leaderboard entry will be removed. Other players are not affected. The reset requires an internet connection.',
    collection: 'Collection & odds', count: 'Owned', note: 'You can collect duplicates. Badges do not affect gameplay.',
    names: { common: 'Spark', rare: 'Orbit', epic: 'Pulsar', legendary: 'Supernova' },
    rarity: { common: 'Common', rare: 'Rare', epic: 'Epic', legendary: 'Legendary' },
    start: 'Reset purchases', warning: 'Reset cannot be undone', empty: 'No purchases to reset', confirm: 'Reset all purchases?',
    agree: 'I understand that my coins, purchases, run history, and records will be permanently deleted.', cancel: 'Cancel', reset: 'Reset permanently',
    newItems: 'Unlocked for purchase in the Armory', saving: 'Saving…', won: 'Badge collected', done: 'Done',
    error: 'Reset not confirmed. Reload the page and check that your profile is synced before trying again.',
  },
};

const colors = { common: '#b7d4ee', rare: '#55e6f4', epic: '#c4a4ff', legendary: '#ffce67' };

function Badge({ id }: { id: ResetReward }) {
  return <svg aria-hidden="true" viewBox="0 0 48 48" className="mx-auto h-12 w-12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
    <path d="M24 2 43 13v22L24 46 5 35V13Z" fill="currentColor" fillOpacity=".08" strokeOpacity=".5" />
    {id === 'common' && <path d="M24 11 27 21 37 24 27 27 24 37 21 27 11 24 21 21Z" fill="currentColor" fillOpacity=".4" />}
    {id === 'rare' && <>
      <circle cx="24" cy="24" r="8" fill="currentColor" fillOpacity=".4" />
      <ellipse cx="24" cy="24" rx="17" ry="5" transform="rotate(-32 24 24)" />
    </>}
    {id === 'epic' && <>
      <circle cx="24" cy="24" r="12" strokeDasharray="13 6" />
      <path d="M21 21 26 6 27 21 34 24 27 27 22 42 21 27 14 24Z" fill="currentColor" />
    </>}
    {id === 'legendary' && <>
      <path d="M24 6 27 17 36 12 31 21 41 24 31 27 36 36 27 31 24 42 21 31 12 36 17 27 7 24 17 21 12 12 21 17Z" fill="currentColor" fillOpacity=".3" />
      <circle cx="24" cy="24" r="4" fill="currentColor" />
    </>}
  </svg>;
}

const button = 'min-h-11 rounded-xl border px-3 py-2 text-sm font-bold disabled:opacity-50';
const primary = button + ' w-full border-cyan-300/50 bg-cyan-400/15 text-cyan-100 enabled:hover:bg-cyan-400/25';

export function ResetPanel({ lang, meta, signedIn, onReset, actionTarget, blocked }: {
  lang: Lang; meta: Meta; signedIn: boolean; actionTarget: HTMLElement | null; blocked: boolean; onReset: () => Promise<ResetReward | null>;
}) {
  const x = copy[lang];
  const spent = shopSpent(meta);
  const odds = resetOdds(spent);
  const eligible = canReset(meta);
  const dialog = useRef<HTMLDialogElement>(null);
  const busy = useRef(false);
  const [agreed, setAgreed] = useState(false);
  const [stage, setStage] = useState<'confirm' | 'saving' | 'error' | ResetReward>('confirm');

  async function submit() {
    if (busy.current || blocked || !eligible || !agreed || stage !== 'confirm') return;
    busy.current = true;
    setStage('saving');
    try {
      const reward = await onReset();
      setStage(reward ?? 'error');
      if (reward) sfx.levelUp();
    } catch { setStage('error'); }
    finally { busy.current = false; }
  }

  const resetAction = <button type="button" className="shop-reset-start" disabled={blocked || !eligible} onClick={() => {
    sfx.select(); setAgreed(false); setStage('confirm'); dialog.current?.showModal();
  }}>{eligible ? x.start : x.empty}</button>;

  return <section className="shop-reset">
    <div>
      <h3>{x.title}</h3>
      <p className="shop-spent"><span>{x.spent}</span><strong>
        <svg aria-hidden="true" className="shop-coin" viewBox="0 0 24 24" fill="none" stroke="currentColor">
          <circle cx="12" cy="12" r="10" strokeWidth="1.5" /><circle cx="12" cy="12" r="7" strokeWidth="1" opacity=".65" />
        </svg>{spent.toLocaleString(lang)}
      </strong></p>
      <p>{x.rules}</p>
    </div>

    <div>
      <h4>{x.collection}</h4>
      <ul className="shop-reset-odds">
        {RESET_REWARDS.map(id => <li key={id} style={{ color: colors[id] }} className="shop-card">
          <Badge id={id} />
          <div className="shop-reset-name">{x.names[id]}</div>
          <div className="tnum" aria-label={x.rarity[id] + ' ' + odds[id].toLocaleString(lang) + '%'}>{odds[id].toLocaleString(lang)}%</div>
          <div className="tnum shop-reset-meta">{x.count}: {meta.resetRewards?.[id] ?? 0}</div>
        </li>)}
      </ul>
      <p className="shop-reset-note">{x.note}</p>
    </div>

    <div className="shop-reset-warning">
      <svg aria-hidden="true" viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M18 5a2 2 0 0 1 4 0l15 27a2 2 0 0 1-2 3H5a2 2 0 0 1-2-3Z M20 14v10m0 5v.5" />
      </svg>
      <div><strong>{x.warning}</strong><p>{x.lose}</p></div>
    </div>
    <p>{x.keep}</p>
    <p className="shop-reset-note">{signedIn ? x.account : x.guest}</p>
    {actionTarget ? createPortal(resetAction, actionTarget) : resetAction}

    <dialog ref={dialog} aria-label={x.title} onCancel={e => { if (busy.current) e.preventDefault(); }}
      className="m-auto max-h-[92dvh] w-[min(26rem,92vw)] overflow-y-auto rounded-2xl border border-white/20 bg-slate-950 p-5 text-sm text-slate-200 shadow-xl backdrop:bg-black/80">
      {stage === 'confirm' ? <div className="space-y-3">
        <h3 className="font-display text-lg font-bold text-rose-200">{x.confirm}</h3>
        <p>{x.lose}</p>
        <p>{signedIn ? x.account : x.guest}</p>
        <p>{x.keep}</p>
        {PRESTIGE.some(item => !meta.resetUnlocks?.includes(item.id)) && <p>{x.access}</p>}
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-rose-200">
          <input type="checkbox" className="size-5 shrink-0 accent-rose-400" checked={agreed} onChange={e => setAgreed(e.target.checked)} />
          {x.agree}
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button + ' grow border-white/30 bg-white/10'} onClick={() => dialog.current?.close()}>{x.cancel}</button>
          <button type="button" className={button + ' grow border-rose-400/50 bg-rose-400/15 text-rose-100'} disabled={blocked || !agreed || !eligible} onClick={submit}>{x.reset}</button>
        </div>
      </div> : <div className="space-y-4 text-center">
        {stage === 'saving' ? <p role="status">{x.saving}</p> : stage === 'error'
          ? <p role="alert" className="text-amber-200">{x.error}</p>
          : <div role="status" style={{ color: colors[stage] }}>
              <p>{x.won}</p><Badge id={stage} />
              <h3 className="font-display text-xl font-bold">{x.names[stage]}</h3>
              <p>{x.rarity[stage]}</p>
            </div>}
        {stage !== 'saving' && stage !== 'error' && !!meta.lastReset?.unlocks?.length && <div>
          <strong>{x.newItems}</strong>
          <ul>{meta.lastReset.unlocks.map(id => <li key={id}>{PRESTIGE.find(item => item.id === id)?.[lang]}</li>)}</ul>
        </div>}
        {stage !== 'saving' && <button type="button" className={primary} onClick={() => dialog.current?.close()}>{x.done}</button>}
      </div>}
    </dialog>
  </section>;
}

import { useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import type { Lang } from '../i18n';
import type { AdminRankRecord, AdminRankingBoard } from '../account/progress';
import './admin-menu.css';

export type AdminMenuJournalEntry = {
  at: number;
  kind: 'coins' | 'testRemoved';
  amount?: number;
};

type Props = {
  lang: Lang;
  eligible: boolean;
  balance: number;
  maxCredit: number;
  testScore: number | null;
  restoredScore: number | null;
  testVersion: string | null;
  archive?: AdminRankRecord;
  journal: readonly AdminMenuJournalEntry[];
  busy?: boolean;
  message?: { text: string; error?: boolean };
  onCredit: (amount: number) => void;
  onRemoveTest: (version: string, board: AdminRankingBoard) => void;
  onClose: () => void;
  returnFocus?: HTMLElement | null | (() => HTMLElement | null);
};

const copy = {
  ru: { title: 'Панель администратора', close: 'Закрыть панель администратора', balance: 'Баланс монет', credit: 'Начислить монеты',
    amount: 'Количество монет', max: 'За одну операцию', maxed: 'Достигнут предел баланса.', add: 'Начислить себе', preview: 'Баланс после начисления', changed: 'Результат изменился. Отмени удаление и открой подтверждение снова.', remove: 'Удалить тестовый результат',
    noTest: 'У тебя нет опубликованного тестового результата.', test: 'Тестовый результат',
    world: 'Мир', archive: 'Архив', removeArchive: 'Удалить тестовый результат из Архива',
    confirm: 'Удалить тестовый результат?', restore: 'Вернётся обычный результат',
    noRestore: 'Сохранённого обычного результата нет. Строка исчезнет из этой таблицы.',
    keep: 'Действие не удаляет обычные результаты и личную историю.', cancel: 'Отмена',
    journal: 'Последние действия', empty: 'Пока нет действий.', credited: 'Начислено монет', removed: 'Удалён тестовый результат',
    working: 'Выполняется…' },
  en: { title: 'Admin panel', close: 'Close admin panel', balance: 'Coin balance', credit: 'Add coins',
    amount: 'Coin amount', max: 'Per action', maxed: 'The balance limit has been reached.', add: 'Add to my balance', preview: 'Balance after credit', changed: 'The result changed. Cancel and reopen confirmation to review it again.', remove: 'Remove test score',
    noTest: 'You do not have a published test score.', test: 'Test score',
    world: 'World', archive: 'Archive', removeArchive: 'Remove test score from Archive',
    confirm: 'Remove this test score?', restore: 'The regular score will return',
    noRestore: 'There is no saved regular score. The row will disappear from this table.',
    keep: 'This will not delete regular scores or personal history.', cancel: 'Cancel',
    journal: 'Recent actions', empty: 'No actions yet.', credited: 'Coins added', removed: 'Test score removed',
    working: 'Working…' },
} as const;

export function AdminMenu({ lang, eligible, balance, maxCredit, testScore, restoredScore, testVersion, archive, journal, busy, message,
  onCredit, onRemoveTest, onClose, returnFocus }: Props) {
  const x = copy[lang];
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const confirmDialog = useRef<HTMLDialogElement>(null);
  const remove = useRef<HTMLButtonElement | null>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const focusTarget = useRef(returnFocus);
  const [amount, setAmount] = useState('');
  const [confirmation, setConfirmation] = useState<{ score: number; restored: number | null; version: string; board: AdminRankingBoard } | null>(null);
  const confirming = confirmation !== null;
  const confirmedTarget = confirmation?.board === 'archive'
    ? archive : { testScore, officialScore: restoredScore, testVersion };
  const changed = confirmation !== null && (confirmedTarget?.testVersion !== confirmation.version ||
    confirmedTarget?.testScore !== confirmation.score || confirmedTarget?.officialScore !== confirmation.restored);
  const valid = /^[0-9]+$/.test(amount) && Number.isSafeInteger(Number(amount)) && Number(amount) >= 1 && Number(amount) <= maxCredit;
  const format = (n: number) => n.toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US');
  const date = new Intl.DateTimeFormat(lang === 'ru' ? 'ru-RU' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' });
  const recent = [...journal].sort((a, b) => b.at - a.at).slice(0, 10);

  useLayoutEffect(() => { focusTarget.current = returnFocus; }, [returnFocus]);
  useLayoutEffect(() => {
    const node = dialog.current;
    if (!eligible || !node) return;
    const previouslyFocused = document.activeElement;
    if (!node.open) node.showModal();
    close.current?.focus({ preventScroll: true });
    return () => {
      if (node.open) node.close();
      const requested = focusTarget.current;
      const target = (typeof requested === 'function' ? requested() : requested) ?? previouslyFocused;
      if (target instanceof HTMLElement && target.isConnected) target.focus({ preventScroll: true });
    };
  }, [eligible]);
  useLayoutEffect(() => {
    const node = confirmDialog.current;
    if (!eligible || !confirming || !node) return;
    if (!node.open) node.showModal();
    cancel.current?.focus({ preventScroll: true });
    return () => {
      if (node.open) node.close();
      if (dialog.current?.open) {
        const target = remove.current;
        (target?.isConnected && !target.matches(':disabled') ? target : close.current)?.focus({ preventScroll: true });
      }
    };
  }, [eligible, confirming]);
  useLayoutEffect(() => {
    const node = dialog.current;
    if (node?.open && !confirming && !busy && !node.contains(document.activeElement)) {
      close.current?.focus({ preventScroll: true });
    }
  }, [busy, confirming, testVersion, archive?.testVersion]);

  if (!eligible) return null;
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!busy && valid) onCredit(Number(amount));
  }
  return <>
    <dialog ref={dialog} className="ps-admin-menu" aria-labelledby={id + '-title'}
      onCancel={e => { e.preventDefault(); e.stopPropagation(); if (!busy) onClose(); }}
      onKeyDown={e => e.stopPropagation()} onKeyUp={e => e.stopPropagation()}
      onPointerDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
      <header className="ps-admin-menu-head">
        <h2 id={id + '-title'}>{x.title}</h2>
        <button ref={close} type="button" className="ps-admin-menu-close" aria-label={x.close} onClick={onClose} disabled={busy}>×</button>
      </header>
      <p className="ps-admin-menu-balance"><span>{x.balance}</span><strong>{format(balance)}</strong></p>
      <section aria-labelledby={id + '-credit'} className="ps-admin-menu-section">
        <h3 id={id + '-credit'}>{x.credit}</h3>
        <form onSubmit={submit} className="ps-admin-menu-credit">
          <label>{x.amount}
            <input type="text" inputMode="numeric" autoComplete="off" maxLength={String(maxCredit).length}
              aria-describedby={id + '-limit'} value={amount} onChange={e => setAmount(e.currentTarget.value)} disabled={busy || maxCredit < 1} />
          </label>
          <button type="submit" disabled={busy || !valid}>{x.add}</button>
        </form>
        {valid && <p className="ps-admin-menu-help">{x.preview}: <strong>{format(balance + Number(amount))}</strong></p>}
        <p id={id + '-limit'} className="ps-admin-menu-help">{maxCredit > 0 ? x.max + ': 1–' + format(maxCredit) : x.maxed}</p>
      </section>
      <section aria-labelledby={id + '-remove'} className="ps-admin-menu-section">
        <h3 id={id + '-remove'}>{x.world} · {x.test}</h3>
        {testScore === null ? <p className="ps-admin-menu-help">{x.noTest}</p> : <>
          <p>{x.test}: <strong>{format(testScore)}</strong></p>
          <button className="ps-admin-menu-danger" type="button" disabled={busy || !testVersion} onClick={event => {
            remove.current = event.currentTarget;
            if (testVersion) setConfirmation({ score: testScore, restored: restoredScore, version: testVersion, board: 'build' });
          }}>{x.remove}</button>
        </>}
      </section>
      {archive?.testVersion && archive.testScore !== null && <section aria-labelledby={id + '-archive'} className="ps-admin-menu-section">
        <h3 id={id + '-archive'}>{x.archive} · {x.test}</h3>
        <p>{x.test}: <strong>{format(archive.testScore)}</strong></p>
        <button className="ps-admin-menu-danger" type="button" disabled={busy} onClick={event => {
          remove.current = event.currentTarget;
          if (archive.testVersion && archive.testScore !== null) {
            setConfirmation({ score: archive.testScore, restored: archive.officialScore, version: archive.testVersion, board: 'archive' });
          }
        }}>{x.removeArchive}</button>
      </section>}
      <p role="status" className="ps-admin-menu-status" data-error={message?.error || undefined}>{busy ? x.working : message?.text}</p>
      <section aria-labelledby={id + '-journal'} className="ps-admin-menu-section">
        <h3 id={id + '-journal'}>{x.journal}</h3>
        {recent.length ? <ol className="ps-admin-menu-journal">{recent.map(({ at, kind, amount: delta }, i) => <li key={i}>
          <span>{kind === 'coins' ? x.credited : x.removed}{kind === 'coins' && typeof delta === 'number' ? ': +' + format(delta) : ''}</span>
          {Number.isFinite(at) && Math.abs(at) <= 8_640_000_000_000_000 && <time dateTime={new Date(at).toISOString()}>{date.format(at)}</time>}
        </li>)}</ol> : <p className="ps-admin-menu-help">{x.empty}</p>}
      </section>
    </dialog>
    {confirmation && <dialog ref={confirmDialog} className="ps-admin-menu ps-admin-menu-confirm"
      aria-labelledby={id + '-confirm'} aria-describedby={id + '-detail'}
      onCancel={e => { e.preventDefault(); e.stopPropagation(); setConfirmation(null); }}
      onKeyDown={e => e.stopPropagation()} onKeyUp={e => e.stopPropagation()}
      onPointerDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
      <h2 id={id + '-confirm'}>{x.confirm}</h2>
      <div id={id + '-detail'}>
        <p>{confirmation.board === 'archive' ? x.archive : x.world} · {x.test}: <strong>{format(confirmation.score)}</strong></p>
        <p>{confirmation.restored === null ? x.noRestore : <>{x.restore}: <strong>{format(confirmation.restored)}</strong></>}</p>
        {changed && <p role="status">{x.changed}</p>}
        <p className="ps-admin-menu-help">{x.keep}</p>
      </div>
      <footer>
        <button ref={cancel} type="button" onClick={() => setConfirmation(null)}>{x.cancel}</button>
        <button className="ps-admin-menu-danger" type="button" disabled={busy || changed} onClick={() => {
          if (!busy && !changed) { setConfirmation(null); onRemoveTest(confirmation.version, confirmation.board); }
        }}>{confirmation.board === 'archive' ? x.removeArchive : x.remove}</button>
      </footer>
    </dialog>}
  </>;
}

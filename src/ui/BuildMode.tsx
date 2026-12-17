import { useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { UPGRADES, WEAPONS } from '../game/defs';
import type { Choice } from '../game/engine';
import { t, upgDesc, upgName, type Lang } from '../i18n';
import './build-mode.css';

type Slot = { id: string; rank: number; max?: number };
export type BuildView = { limit: number; slots: readonly Slot[]; token: boolean; canReplace: boolean };

const text = {
  ru: {
    title: 'Сборка', empty: 'Пусто', slot: 'Слот', token: 'Жетон замены',
    ready: 'Жетон замены подобран', open: 'Заменить улучшение', close: 'Закрыть',
    dialog: 'Заменить улучшение',
    instruction: 'Выбери, какое улучшение заменить. Старое останется, пока не выберешь новое.',
    next: 'Показать варианты', choose: 'Выбери новое улучшение', back: 'Назад',
    replacing: 'На замену', offerInfo: 'Новое улучшение начнётся с 1-го ранга. Нажми на карту, чтобы потратить жетон.',
    frozen: 'Бой на паузе, пока это окно открыто.',
    waiting: 'Сначала получи хотя бы одно улучшение.',
    replace: 'Заменить', cancel: 'Отмена',
    unavailable: 'Не удалось заменить улучшение. Жетон не потрачен.',
  },
  en: {
    title: 'Build', empty: 'Empty', slot: 'Slot', token: 'Replacement token',
    ready: 'Replacement token picked up', open: 'Replace upgrade', close: 'Close',
    dialog: 'Replace upgrade',
    instruction: 'Choose an upgrade to replace. It stays until you pick a new one.',
    next: 'Show options', choose: 'Choose a new upgrade', back: 'Back',
    replacing: 'Replacing', offerInfo: 'The new upgrade starts at rank one. Select a card to spend the token.',
    frozen: 'Combat is paused while this window is open.',
    waiting: 'Get an upgrade before using the token.',
    replace: 'Replace', cancel: 'Cancel',
    unavailable: 'Could not replace the upgrade. The token was not spent.',
  },
} as const;

const mobileSwap = { ru: 'Замена', en: 'Swap' } as const;

const UPG_BY_ID = new Map(UPGRADES.map(def => [def.id, def]));
const maximum = (slot: Slot) => slot.max ?? UPG_BY_ID.get(slot.id)?.max ?? slot.rank;
const name = (lang: Lang, slot: Slot) => upgName(lang, slot.id, UPG_BY_ID.get(slot.id)?.name ?? slot.id);
export function buildUpgradeNote(lang: Lang, id: string) {
  if (id !== 'mine') return '';
  return lang === 'ru'
    ? 'Интервал по рангам: 0,70 / 0,64 / 0,58 / 0,52 с.'
    : 'Interval by rank: 0.70 / 0.64 / 0.58 / 0.52 s.';
}
export function buildUpgradeDescription(lang: Lang, id: string, fallback: string) {
  if (id !== 'mine') return upgDesc(lang, id, fallback);
  return (lang === 'ru' ? 'Ставит мины на ходу. ' : 'Lays mines while moving. ') + buildUpgradeNote(lang, id);
}
const desc = (lang: Lang, slot: Slot) => buildUpgradeDescription(lang, slot.id, UPG_BY_ID.get(slot.id)?.desc ?? '');

function UpgradeGlyph({ slot }: { slot: Slot }) {
  const def = UPG_BY_ID.get(slot.id);
  const w = def?.weapon ? WEAPONS[def.weapon] : null;
  return <span aria-hidden="true" className="build-slot-glyph" style={{ color: w?.color }}>
    {w?.icon ?? def?.icon ?? '◇'}
  </span>;
}

function TokenIcon() {
  return <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M7 2.5h10L21.5 7v10L17 21.5H7L2.5 17V7Z" />
    <path d="M7 13v3h10v-3M8 9v1m4-1v1m4-1v1" strokeWidth="1.6" />
  </svg>;
}

function Slots({ lang, build }: { lang: Lang; build: BuildView }) {
  const x = text[lang];
  return <ol className="build-slots" aria-label={x.title}>
    {Array.from({ length: build.limit }, (_, index) => {
      const item = build.slots[index];
      const rank = item ? item.rank + '/' + maximum(item) : undefined;
      const label = item ? name(lang, item) : x.empty;
      return <li key={index} data-build-slot={index + 1} data-build-card={item?.id} data-build-rank={item?.rank}
        aria-label={x.slot + ' ' + (index + 1) + ': ' + label + (rank ? ', ' + t(lang, 'lv') + ' ' + rank : '') + (item ? ' ' + desc(lang, item) : '')}
        title={label + (rank ? ' · ' + rank : '') + (item ? ' · ' + desc(lang, item) : '')}>
        {item ? <UpgradeGlyph slot={item} /> : <span aria-hidden="true" className="build-slot-glyph">◇</span>}
        <span aria-hidden="true" className="build-slot-name">{label}</span>
        {rank && <span aria-hidden="true" className="build-slot-rank">{rank}</span>}
      </li>;
    })}
  </ol>;
}

export function BuildSummary({ lang, build }: { lang: Lang; build: BuildView }) {
  const x = text[lang];
  const miner = build.slots.find(slot => slot.id === 'mine');
  const interval = miner ? (0.70 - 0.06 * (miner.rank - 1)).toLocaleString(lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : null;
  return <aside className="build-summary" data-build-summary aria-label={x.title}>
    <div className="build-heading"><strong>{x.title}</strong><span>{build.slots.length}/{build.limit}</span></div>
    <Slots lang={lang} build={build} />
    {interval && <p className="build-footnote" title={buildUpgradeNote(lang, 'mine')}>
      {lang === 'ru' ? `Минёр · интервал ${interval} с` : `Mine Layer · ${interval} s interval`}
    </p>}
  </aside>;
}

export function BuildHud({ lang, build, onOpen, open, triggerRef }: {
  lang: Lang; build: BuildView; onOpen: () => void; open: boolean; triggerRef?: RefObject<HTMLButtonElement | null>;
}) {
  const x = text[lang];
  return <div className="build-hud" data-build-hud tabIndex={-1} aria-label={x.title}>
    <BuildSummary lang={lang} build={build} />
    {build.token && <>
      <span className="sr-only" role="status">{x.ready}</span>
      <button ref={triggerRef} type="button" className="build-token" data-build-open disabled={!build.canReplace}
        aria-haspopup="dialog" aria-expanded={open} aria-label={x.open} title={build.canReplace ? x.token : x.waiting} onClick={onOpen}>
        <TokenIcon /> <span className="build-token-full">{x.open}</span>
        <span className="build-token-short" aria-hidden="true">{mobileSwap[lang]}</span>
      </button>
    </>}
  </div>;
}

export function BuildReplacementDialog({ lang, build, onClose, onPreview, onReplace, returnFocus }: {
  lang: Lang; build: BuildView; onClose: () => void; onPreview: (id: string) => readonly Choice[]; onReplace: (id: string, choice: number) => boolean;
  returnFocus?: HTMLElement | null | (() => HTMLElement | null);
}) {
  const x = text[lang];
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(returnFocus);
  useLayoutEffect(() => { restoreFocus.current = returnFocus; }, [returnFocus]);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [picked, setPicked] = useState('');
  const [offers, setOffers] = useState<readonly Choice[] | null>(null);
  const [failed, setFailed] = useState(false);
  const selected = build.slots.find(slot => slot.id === picked);
  const choose = (index: number) => {
    if (!offers?.[index] || !selected || !build.canReplace) return;
    if (!onReplace(selected.id, index)) setFailed(true);
  };
  useLayoutEffect(() => {
    if (!offers) return;
    if (dialogRef.current) dialogRef.current.scrollTop = 0;
    headingRef.current?.focus({ preventScroll: true });
  }, [offers]);
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previous = document.activeElement;
    if (!dialog.open) dialog.showModal();
    cancelRef.current?.focus({ preventScroll: true });
    return () => {
      if (dialog.open) dialog.close();
      // Spend consumes the trigger in the same commit that removes the dialog.
      // Resolve the fallback only after React finishes that DOM commit.
      queueMicrotask(() => {
        if (dialog.isConnected && dialog.open) return;
        const candidate = restoreFocus.current;
        const target = (typeof candidate === 'function' ? candidate() : candidate) ?? previous;
        if (target instanceof HTMLElement && target.isConnected && !target.matches(':disabled')) target.focus({ preventScroll: true });
        else document.querySelector<HTMLElement>('[data-build-hud]')?.focus({ preventScroll: true });
      });
    };
  }, []);

  return <dialog ref={dialogRef} className={offers ? 'build-replace build-replace-offering' : 'build-replace'} data-build-replace-dialog aria-labelledby={id + '-title'}
    aria-describedby={id + '-instructions'}
    onCancel={event => { event.preventDefault(); event.stopPropagation(); onClose(); }}
    onKeyDown={event => {
      event.stopPropagation();
      if (event.key === 'Escape') { event.preventDefault(); onClose(); }
      if (offers && !event.repeat && /^[1-3]$/.test(event.key)) { event.preventDefault(); choose(Number(event.key) - 1); }
    }}
    onKeyUp={event => event.stopPropagation()}
    onPointerDown={event => event.stopPropagation()}
    onPointerUp={event => event.stopPropagation()}
    onClick={event => event.stopPropagation()}>
    <header>
      <TokenIcon />
      <h2 ref={headingRef} tabIndex={-1} id={id + '-title'}>{offers ? x.choose : x.dialog}</h2>
      <button type="button" className="build-cancel build-x" aria-label={x.close} onClick={onClose}>×</button>
    </header>
    <div id={id + '-instructions'} className="build-instructions">
      <p>{offers ? x.offerInfo : x.instruction}</p>
      <p>{x.frozen}</p>
    </div>
    {offers && selected ? <>
      <p className="build-replacing">{x.replacing}: <strong>{name(lang, selected)}</strong></p>
      <div className="build-offers" data-build-offers>
        {offers.map(({ def }, index) => (
          <button type="button" className="build-offer" key={def.id} data-build-offer={def.id}
            data-rarity={def.rarity} onClick={() => choose(index)}>
            <span className="build-offer-icon"><UpgradeGlyph slot={{ id: def.id, rank: 1 }} /></span>
            <span className="build-offer-info">
              <small>{t(lang, 'rarity_' + def.rarity)} · {t(lang, 'lv')} 1/{def.max}</small>
              <strong>{upgName(lang, def.id, def.name)}</strong>
              <span>{buildUpgradeDescription(lang, def.id, def.desc)}</span>
            </span>
            <kbd aria-hidden="true">{index + 1}</kbd>
          </button>
        ))}
      </div>
    </> : <fieldset className="build-targets">
      <legend className="sr-only">{x.slot}</legend>
      {build.slots.map((slot, index) => <label key={slot.id} className="build-target" data-selected={slot.id === selected?.id}>
        <input type="radio" name={id} value={slot.id} checked={slot.id === selected?.id} data-build-target={slot.id}
          onChange={() => { setPicked(slot.id); setFailed(false); }} />
        <UpgradeGlyph slot={slot} />
        <span><strong>{name(lang, slot)}</strong><small>{desc(lang, slot)}</small></span>
        <span className="build-target-rank">{x.slot} {index + 1}<br />{t(lang, 'lv')} {slot.rank}/{maximum(slot)}</span>
      </label>)}
    </fieldset>}
    {failed && <p className="build-error" role="alert">{x.unavailable}</p>}
    <footer>
      {offers && <button className="build-cancel build-back" type="button" onClick={() => {
        setOffers(null); setFailed(false);
        queueMicrotask(() => dialogRef.current?.querySelector<HTMLElement>('[data-build-confirm]')?.focus());
      }}>{x.back}</button>}
      <button ref={cancelRef} className="build-cancel" type="button" onClick={onClose}>{x.cancel}</button>
      {!offers && <button className="build-confirm" type="button" data-build-confirm disabled={!selected || !build.canReplace}
        onClick={() => {
          if (!selected || !build.canReplace) return;
          const choices = onPreview(selected.id);
          setFailed(choices.length === 0);
          if (choices.length) setOffers(choices);
        }}>
        {x.next}
      </button>}
    </footer>
  </dialog>;
}

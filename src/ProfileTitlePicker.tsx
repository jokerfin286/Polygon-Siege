import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { TitleText, type TitleVariant } from './TitleText';
import './profile-title-picker.css';

type TitleOption = { value: string; label: string; variant?: TitleVariant };
type Props = {
  label: string;
  description: string;
  value: string;
  options: readonly TitleOption[];
  disabled?: boolean;
  onChange: (value: string) => void | Promise<void>;
};

export function ProfileTitlePicker({ label, description, value, options, disabled, onChange }: Props) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<(HTMLLIElement | null)[]>([]);
  const pendingFocus = useRef<number | null>(null);
  const [open, setOpen] = useState(false);
  const selected = options.findIndex(option => option.value === value);
  const selectedOption = options[selected];
  const unavailable = disabled || options.length === 0;
  const expanded = open && !unavailable;

  useEffect(() => {
    if (!expanded) return;
    if (pendingFocus.current !== null) {
      optionRefs.current[pendingFocus.current]?.focus();
      pendingFocus.current = null;
    }
    const dismissOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismissOutside, true);
    return () => document.removeEventListener('pointerdown', dismissOutside, true);
  }, [expanded]);

  function reveal(fallback: number) {
    if (unavailable) return;
    pendingFocus.current = selected >= 0 ? selected : fallback;
    setOpen(true);
  }

  function dismiss() {
    setOpen(false);
    trigger.current?.focus();
  }

  function choose(option: TitleOption) {
    if (!expanded) return;
    dismiss();
    if (value !== option.value) void onChange(option.value);
  }

  function handleOptionKey(event: KeyboardEvent<HTMLLIElement>, index: number, option: TitleOption) {
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
      case 'Home':
      case 'End': {
        event.preventDefault();
        event.stopPropagation();
        const next = event.key === 'Home' ? 0
          : event.key === 'End' ? options.length - 1
            : (index + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
        optionRefs.current[next]?.focus();
        break;
      }
      case 'Escape':
      case 'Enter':
      case ' ':
        event.preventDefault();
        event.stopPropagation();
        if (event.key === 'Escape') dismiss();
        else choose(option);
        break;
    }
  }

  return <div ref={root} className="ps-title-picker" data-open={expanded}
    onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
    <span id={id + '-label'} className="sr-only">{label}</span>
    <button type="button" ref={trigger} className="ps-title-picker-trigger"
      aria-haspopup="listbox" aria-expanded={expanded} aria-controls={id + '-list'}
      aria-labelledby={id + '-label ' + id + '-value'} aria-describedby={id + '-desc'}
      aria-disabled={unavailable || undefined}
      onClick={() => expanded ? dismiss() : reveal(0)}
      onKeyDown={event => {
        if (event.key === 'Escape' && expanded) {
          event.preventDefault();
          event.stopPropagation();
          dismiss();
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          if (unavailable) return;
          event.preventDefault();
          event.stopPropagation();
          if (expanded) optionRefs.current[Math.max(0, selected)]?.focus();
          else reveal(event.key === 'ArrowDown' ? 0 : options.length - 1);
        } else if (event.key === 'Enter' || event.key === ' ') {
          event.stopPropagation();
        }
      }}>
      <TitleGlyph equipped={!!value} variant={selectedOption?.variant} />
      <span id={id + '-value'}><TitleText variant={selectedOption?.variant}>{selectedOption?.label ?? label}</TitleText></span>
      <svg className="ps-title-picker-chevron" aria-hidden="true" viewBox="0 0 16 16" fill="none">
        <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
    <span id={id + '-desc'} className="sr-only">{description}</span>
    <ul className="ps-title-picker-list" id={id + '-list'} role="listbox"
      aria-labelledby={id + '-label'} aria-hidden={!expanded}>
      {options.map((option, index) => <li key={option.value} ref={node => { optionRefs.current[index] = node; }}
        role="option" aria-selected={value === option.value} tabIndex={expanded ? -1 : undefined}
        onMouseDown={event => event.preventDefault()}
        onKeyDown={event => handleOptionKey(event, index, option)}
        onClick={() => choose(option)}>
        <TitleGlyph equipped={!!option.value} variant={option.variant} />
        <span><TitleText variant={option.variant}>{option.label}</TitleText></span>
        {value === option.value && <svg className="ps-title-picker-check" aria-hidden="true" viewBox="0 0 16 16" fill="none">
          <path d="m3.5 8 3 3 6-6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>}
      </li>)}
    </ul>
  </div>;
}

const specialGlyphs: Record<TitleVariant, string> = {
  admin: 'M10 2.5c2.2 1.6 4.2 2 6 2.3v4c0 3.8-2.5 6.4-6 8.7-3.5-2.3-6-4.9-6-8.7v-4c1.8-.3 3.8-.7 6-2.3Z',
  creator: 'm3 6 3.8 3.3L10 4l3.2 5.3L17 6l-1.6 8.6H4.6L3 6Zm2 11h10',
  beta: 'm11.4 2.5-7 9h5.3l-1.1 6 7-9H10l1.4-6Z',
};

function TitleGlyph({ equipped, variant }: { equipped: boolean; variant?: TitleVariant }) {
  if (variant) return <svg className="ps-title-picker-glyph" data-variant={variant} aria-hidden="true" viewBox="0 0 20 20" fill="none">
    <path d={specialGlyphs[variant]} stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
  return <svg className="ps-title-picker-glyph" aria-hidden="true" viewBox="0 0 20 20" fill="none">
    {equipped ? <path d="M10 2v16M3.1 6l13.8 8M3.1 14l13.8-8M7.8 3.8 10 6l2.2-2.2M7.8 16.2 10 14l2.2 2.2M3.3 8.8l3-.8-.8-3M14.5 15l-.8-3 3-.8M5.5 15l.8-3-3-.8M16.7 8.8l-3-.8.8-3" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round" />
      : <path d="M5 10h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />}
  </svg>;
}

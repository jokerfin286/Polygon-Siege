import type { Lang } from '../i18n';

export function TestRunBadge({ lang, compact = false }: { lang: Lang; compact?: boolean }) {
  const full = lang === 'ru' ? 'Тестовый забег' : 'Test run';
  return <span className="inline-flex shrink-0 align-middle rounded-full border border-violet-300/60 bg-violet-950 px-1.5 py-0.5 text-[10px] font-bold leading-tight text-violet-100"
    title={compact ? full : undefined}>
    {compact ? (lang === 'ru' ? 'Тест' : 'Test') : full}
  </span>;
}

import type { ReactNode } from 'react';
import './title-text.css';

export type TitleVariant = 'admin' | 'creator' | 'beta';

export function TitleText({ variant, children }: { variant?: TitleVariant; children: ReactNode }) {
  if (!variant) return <>{children}</>;

  return <span className="ps-title-text" data-variant={variant}>
    <span className="ps-title-text-value">{children}</span>
    {variant === 'beta' && <>
      <svg className="ps-title-text-bolt ps-title-text-bolt-start" aria-hidden="true" focusable="false" viewBox="0 0 20 24" fill="none">
        <path d="m13 2-8 9 6 1-4 9 9-11-6-1z" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" />
      </svg>
      <svg className="ps-title-text-bolt ps-title-text-bolt-end" aria-hidden="true" focusable="false" viewBox="0 0 20 24" fill="none">
        <path d="m10 3-5 8 6 1-3 9 7-11-6-1z" stroke="currentColor" strokeWidth="1.15" strokeLinejoin="round" />
      </svg>
    </>}
  </span>;
}

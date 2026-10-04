// The pieces every Settings section is made of: a titled section and a row with its control.
import type { Settings } from '@snipster/shared';
import type { ReactNode } from 'react';
import type { SectionId } from '../../lib/screens.ts';

// The part of the settings the form edits, and how a section changes it.
export type Edit = {
  readonly draft: Settings;
  readonly change: (update: (draft: Settings) => Settings) => void;
};

export function Section({
  id,
  title,
  children,
}: {
  readonly id: SectionId;
  readonly title?: string;
  readonly children: ReactNode;
}) {
  return (
    <section id={`set-${id}`} className="mb-10 scroll-mt-[72px]">
      {title && <h2 className="mb-2.5 px-1 font-semibold text-[13px]">{title}</h2>}
      {children}
    </section>
  );
}

export function Row({
  label,
  hint,
  children,
}: {
  readonly label: string;
  readonly hint?: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-8 border-line border-b px-5 py-3.5 last:border-0">
      <div className="min-w-0">
        <div className="font-medium">{label}</div>
        {hint && <div className="mt-0.5 text-[12px] text-fg3">{hint}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

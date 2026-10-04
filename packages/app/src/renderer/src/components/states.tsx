// Empty, error and loading states, and the creator avatar.
import type { ReactNode } from 'react';
import { Icon, type IconName } from './icons.tsx';

export function EmptyState({
  icon,
  title,
  children,
  actions,
}: {
  readonly icon: IconName;
  readonly title: string;
  readonly children: ReactNode;
  readonly actions?: ReactNode;
}) {
  return (
    <div className="card flex flex-col items-center border-dashed px-8 py-16 text-center">
      <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-fg/5 text-fg2">
        <Icon name={icon} className="size-6" />
      </span>
      <h2 className="mt-5 font-semibold text-[17px]">{title}</h2>
      <p className="mt-1.5 max-w-[420px] text-fg2 leading-relaxed">{children}</p>
      {actions && <div className="mt-6 flex gap-2">{actions}</div>}
    </div>
  );
}

export function ErrorState({
  title,
  children,
  onRetry,
}: {
  readonly title: string;
  readonly children: ReactNode;
  readonly onRetry?: (() => void) | undefined;
}) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-bad/25 bg-bad/4 px-8 py-14 text-center">
      <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-bad/10 text-bad">
        <Icon name="alert" className="size-6" />
      </span>
      <h2 className="mt-5 font-semibold text-[17px]">{title}</h2>
      <p className="mt-1.5 max-w-[440px] text-fg2 leading-relaxed">{children}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="btn-shadow mt-6 inline-flex h-8 items-center gap-1.5 rounded-[7px] bg-btn px-3.5 font-medium text-[13px] hover:bg-btn-hover"
        >
          <Icon name="refresh" />
          Try again
        </button>
      )}
    </div>
  );
}

// Placeholder rows while data loads.
export function Skeleton({ rows = 3 }: { readonly rows?: number }) {
  return (
    <div className="space-y-3" role="status" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: identical placeholders that never reorder
        <div key={i} className="skel h-16" />
      ))}
    </div>
  );
}

const hash = (text: string) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

const initials = (name: string) =>
  name
    .replace(/[^A-Za-z0-9 ]/g, '')
    .split(/\s+/)
    .map((word) => word[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();

// A creator's initials on a color picked from their name (the same name, the same color).
export function Avatar({
  name,
  className = 'size-7 text-[11px]',
}: {
  readonly name: string;
  readonly className?: string;
}) {
  const hue = hash(name) % 360;
  return (
    <span
      aria-hidden="true"
      className={`${className} inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white`}
      style={{
        background: `linear-gradient(180deg, hsl(${hue} 18% 46%), hsl(${hue} 20% 30%))`,
        boxShadow: 'inset 0 1px 0 rgb(255 255 255 / .18), 0 0 0 .5px rgb(0 0 0 / .3)',
      }}
    >
      {initials(name)}
    </span>
  );
}

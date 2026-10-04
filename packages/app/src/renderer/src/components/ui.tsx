// The app's small component kit, styled after the redesign mockup (no component library).
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import type { Tone } from '../lib/alerts.ts';
import type { Load } from '../lib/use-load.ts';
import { Icon, type IconName } from './icons.tsx';
import { ErrorState, Skeleton } from './states.tsx';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'icon';

const BASE =
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap select-none font-medium text-[13px] transition-[filter,background-color,color] duration-150 disabled:pointer-events-none disabled:opacity-40';
const SOLID = `${BASE} h-8 rounded-[7px] px-3.5 btn-shadow`;

const VARIANTS: Record<Variant, string> = {
  primary: `${SOLID} sheen bg-accent text-on-accent hover:brightness-110 active:brightness-90`,
  secondary: `${SOLID} bg-btn text-fg hover:bg-btn-hover active:brightness-95`,
  ghost: `${BASE} h-8 rounded-[7px] px-2.5 text-fg2 hover:bg-hover hover:text-fg`,
  danger: `${SOLID} sheen bg-bad text-white hover:brightness-110 active:brightness-90`,
  icon: `${BASE} size-8 rounded-[7px] text-fg2 hover:bg-hover hover:text-fg`,
};
const SMALL = '!h-7 !px-2.5 !text-[12.5px] !rounded-[6px]';

export function Button({
  variant = 'secondary',
  small = false,
  icon,
  className = '',
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  readonly variant?: Variant;
  readonly small?: boolean;
  readonly icon?: IconName;
}) {
  return (
    <button
      type="button"
      className={`${VARIANTS[variant]} ${small ? SMALL : ''} ${className}`}
      {...props}
    >
      {icon && <Icon name={icon} className={variant === 'icon' ? 'size-[18px]' : 'size-4'} />}
      {children}
    </button>
  );
}

const TONES: Record<Tone, string> = {
  ok: 'bg-ok/14 text-ok ring-ok/10',
  warn: 'bg-warn/14 text-warn ring-warn/10',
  bad: 'bg-bad/14 text-bad ring-bad/10',
  accent: 'bg-accent/16 text-accent-ink ring-accent/10',
  neutral: 'bg-fg/7 text-fg2 ring-fg/4',
};

export function Badge({
  tone,
  icon,
  children,
}: {
  readonly tone: Tone;
  readonly icon?: IconName;
  readonly children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex h-5 items-center gap-1 whitespace-nowrap rounded-full px-2 font-medium text-[11.5px] ring-1 ring-inset ${TONES[tone]}`}
    >
      {icon && <Icon name={icon} className="size-3" />}
      {children}
    </span>
  );
}

const FILLS: Record<Tone, string> = {
  ok: 'bg-ok',
  warn: 'bg-warn',
  bad: 'bg-bad',
  accent: 'bg-accent',
  neutral: 'bg-fg3',
};

// A progress bar, 0–100; an unknown amount (null) pulses instead.
export function Bar({
  percent,
  tone = 'accent',
  thin = false,
}: {
  readonly percent: number | null;
  readonly tone?: Tone;
  readonly thin?: boolean;
}) {
  return (
    <div
      className={`${thin ? 'h-1' : 'h-1.5'} w-full overflow-hidden rounded-full bg-fg/8`}
      role="progressbar"
      aria-valuenow={percent === null ? undefined : Math.round(percent)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={`bar-fill h-full rounded-full ${FILLS[tone]} ${percent === null ? 'w-full animate-pulse opacity-40' : ''}`}
        style={percent === null ? undefined : { width: `${percent}%` }}
      />
    </div>
  );
}

export const Kbd = ({ children }: { readonly children: ReactNode }) => (
  <kbd className="kbd">{children}</kbd>
);

// Renders a loaded value, or its loading / error state.
export function Loaded<T>({
  load,
  children,
  onRetry,
}: {
  readonly load: Load<T>;
  readonly children: (data: T) => ReactNode;
  readonly onRetry?: (() => void) | undefined;
}) {
  if (load.kind === 'loading') {
    return <Skeleton />;
  }
  if (load.kind === 'error') {
    return (
      <ErrorState title="Couldn't reach Snipster's background service" onRetry={onRetry}>
        {load.message}
      </ErrorState>
    );
  }
  return <>{children(load.data)}</>;
}

export function ErrorText({ message }: { readonly message: string | null }) {
  return message ? <p className="text-[12.5px] text-bad">{message}</p> : null;
}

// A section heading above a card, with optional controls on the right.
export function SectionTitle({
  children,
  right,
}: {
  readonly children: ReactNode;
  readonly right?: ReactNode;
}) {
  return (
    <div className="mt-9 mb-2.5 flex items-center justify-between px-1 first:mt-0">
      <h2 className="font-semibold text-[13px] text-fg">{children}</h2>
      {right}
    </div>
  );
}

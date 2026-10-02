import type { ButtonHTMLAttributes, ReactNode } from 'react';
import type { Load } from '../lib/use-load.ts';

type Tone = 'primary' | 'plain' | 'good' | 'bad';

const TONES: Record<Tone, string> = {
  primary: 'bg-sky-600 text-white hover:bg-sky-500',
  plain: 'border border-neutral-700 text-neutral-200 hover:bg-neutral-800',
  good: 'bg-emerald-700 text-white hover:bg-emerald-600',
  bad: 'bg-red-800 text-white hover:bg-red-700',
};

export function Button({
  tone = 'plain',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { readonly tone?: Tone }) {
  return (
    <button
      type="button"
      className={`rounded-md px-3 py-1.5 font-medium text-sm disabled:opacity-40 ${TONES[tone]} ${className}`}
      {...props}
    />
  );
}

export const inputClass =
  'w-full rounded-md border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-100';

export function Field({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: `children` is always the input this label wraps
    <label className="block space-y-1">
      <span className="text-neutral-400 text-xs uppercase tracking-wide">{label}</span>
      {children}
    </label>
  );
}

// Renders a loaded value, or its loading / error state.
export function Loaded<T>({
  load,
  children,
}: {
  readonly load: Load<T>;
  readonly children: (data: T) => ReactNode;
}) {
  if (load.kind === 'loading') {
    return <p className="text-neutral-400">Loading…</p>;
  }
  if (load.kind === 'error') {
    return <p className="text-red-300">Daemon unavailable: {load.message}</p>;
  }
  return <>{children(load.data)}</>;
}

export function ErrorText({ message }: { readonly message: string | null }) {
  return message ? <p className="text-red-300 text-sm">{message}</p> : null;
}

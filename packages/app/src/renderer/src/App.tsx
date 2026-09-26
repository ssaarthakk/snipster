import type { CheckResult } from '@snipster/shared';
import { useEffect, useState } from 'react';

type Load =
  | { readonly kind: 'loading' }
  | { readonly kind: 'error'; readonly message: string }
  | { readonly kind: 'ready'; readonly checks: readonly CheckResult[] };

function badge(check: CheckResult): { label: string; className: string } {
  if (check.ok) {
    return { label: 'ok', className: 'bg-emerald-900 text-emerald-200' };
  }
  return check.required
    ? { label: 'missing', className: 'bg-red-900 text-red-200' }
    : { label: 'optional', className: 'bg-amber-900 text-amber-200' };
}

function CheckRow({ check }: { readonly check: CheckResult }) {
  const { label, className } = badge(check);
  return (
    <li className="flex items-baseline gap-3 border-neutral-800 border-b py-2">
      <span className={`w-20 shrink-0 rounded px-2 py-0.5 text-center text-xs ${className}`}>
        {label}
      </span>
      <span className="w-44 shrink-0 font-medium">{check.name}</span>
      <span className="truncate text-neutral-400 text-sm">{check.detail}</span>
    </li>
  );
}

export function App() {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });

  useEffect(() => {
    const fetchStatus = async () => {
      try {
        const status = await window.api.status();
        setLoad({ kind: 'ready', checks: status.checks });
      } catch (error) {
        setLoad({ kind: 'error', message: error instanceof Error ? error.message : String(error) });
      }
    };
    void fetchStatus();
  }, []);

  return (
    <main className="min-h-screen bg-neutral-950 p-8 text-neutral-100">
      <h1 className="font-semibold text-2xl">Snipster</h1>
      <h2 className="mt-6 mb-2 text-neutral-400 text-sm uppercase tracking-wide">Startup checks</h2>
      {load.kind === 'loading' && <p className="text-neutral-400">Checking tools…</p>}
      {load.kind === 'error' && <p className="text-red-300">Daemon unavailable: {load.message}</p>}
      {load.kind === 'ready' && (
        <ul data-testid="checks">
          {load.checks.map((check) => (
            <CheckRow key={check.name} check={check} />
          ))}
        </ul>
      )}
    </main>
  );
}

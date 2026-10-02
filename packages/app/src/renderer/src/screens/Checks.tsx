import type { CheckResult } from '@snipster/shared';
import { Loaded } from '../components/ui.tsx';
import { useLoad } from '../lib/use-load.ts';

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

const fetchChecks = async () => (await window.api.status()).checks;

export function Checks() {
  const { load } = useLoad(fetchChecks);
  return (
    <Loaded load={load}>
      {(checks) => (
        <ul data-testid="checks">
          {checks.map((check) => (
            <CheckRow key={check.name} check={check} />
          ))}
        </ul>
      )}
    </Loaded>
  );
}

// "Setting up Snipster" (Phase 12): shown over the whole window while the installed app's first-run
// setup builds the worker, until it's ready. Development is always ready, so it never shows there.
import type { SetupState } from '@snipster/shared';
import { useEffect, useState } from 'react';
import { Icon } from './icons.tsx';
import { Bar, Button } from './ui.tsx';

const STEPS: readonly [NonNullable<SetupState['step']>, string][] = [
  ['tools', 'Preparing the download tools'],
  ['worker', 'Downloading Python and the AI models (several GB, once)'],
  ['check', 'Checking the GPU and the models'],
];

// Setup's state, live; null until known (or when the daemon can't say, which never blocks the app).
export function useSetup(): SetupState | null {
  const [state, setState] = useState<SetupState | null>(null);
  useEffect(() => {
    window.api.setup().then(setState, () => setState(null));
    return window.api.onEvent((event) => {
      if (event.type === 'setup') {
        setState(event.state);
      }
    });
  }, []);
  return state;
}

// Installing with no step yet is the daemon's quick check that the worker is already built: showing
// the screen then would flash it on every start.
export const showsSetup = (state: SetupState | null): state is SetupState =>
  state !== null &&
  (state.status === 'failed' || (state.status === 'installing' && state.step !== null));

function Step({
  label,
  state,
}: {
  readonly label: string;
  readonly state: 'done' | 'now' | 'later';
}) {
  return (
    <li className={`flex items-center gap-3 ${state === 'later' ? 'text-fg3' : ''}`}>
      <span className={state === 'done' ? 'text-ok' : state === 'now' ? 'text-accent-ink' : ''}>
        <Icon name={state === 'done' ? 'okc' : state === 'now' ? 'refresh' : 'clock'} />
      </span>
      {label}
    </li>
  );
}

export function SetupScreen({ state }: { readonly state: SetupState }) {
  const at = STEPS.findIndex(([step]) => step === state.step);
  const failed = state.status === 'failed';
  return (
    <div className="flex h-full items-center justify-center p-10">
      <div className="card w-[520px] max-w-full p-8">
        <span className="app-icon inline-flex size-12 items-center justify-center rounded-[12px] text-white">
          <Icon name="scissors" className="size-6" />
        </span>
        <h1 className="mt-5 font-semibold text-[20px]">
          {failed ? 'Setup stopped' : 'Setting up Snipster'}
        </h1>
        <p className="mt-1.5 text-fg2 leading-relaxed">
          {failed
            ? 'Something went wrong. Check your internet connection and free disk space, then try again. It carries on where it stopped.'
            : 'This happens once. It can take a while on a slow connection; you can leave it running.'}
        </p>
        <ol className="mt-6 flex flex-col gap-2.5">
          {STEPS.map(([step, label], i) => (
            <Step key={step} label={label} state={i < at ? 'done' : i === at ? 'now' : 'later'} />
          ))}
        </ol>
        {!failed && (
          <div className="mt-6">
            <Bar percent={null} />
          </div>
        )}
        {state.detail && (
          <p
            className={`mt-3 break-words font-mono text-[12px] ${failed ? 'text-bad' : 'text-fg3'}`}
          >
            {state.detail}
          </p>
        )}
        {failed && (
          <Button
            variant="primary"
            icon="refresh"
            className="mt-6"
            onClick={() => void window.api.retrySetup()}
          >
            Try again
          </Button>
        )}
      </div>
    </div>
  );
}

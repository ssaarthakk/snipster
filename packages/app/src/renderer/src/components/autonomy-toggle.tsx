// The autonomous mode switch (Home and Settings): saved at once, not with the Settings form.
import { updateSettings } from '../lib/use-load.ts';
import { Toggle } from './controls.tsx';
import { useRun } from './toast.tsx';

export function AutonomyToggle({ enabled }: { readonly enabled: boolean }) {
  const run = useRun();
  const set = (on: boolean) =>
    run(
      () => updateSettings((s) => ({ ...s, autonomy: { ...s.autonomy, enabled: on } })),
      on ? 'Autonomous mode on' : 'Autonomous mode off',
      'settings',
    );
  return <Toggle on={enabled} label="Autonomous mode" onChange={(on) => void set(on)} />;
}

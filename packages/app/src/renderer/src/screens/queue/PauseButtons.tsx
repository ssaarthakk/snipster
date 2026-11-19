// The Queue's two pause buttons: all clipping, and live clips alone. Each is saved at once.
import { useRun } from '../../components/toast.tsx';
import { Button } from '../../components/ui.tsx';
import { updateSettings } from '../../lib/use-load.ts';

// Pause or resume clipping (saved at once). A running job goes back in the queue and resumes from
// its finished steps.
export function PauseClipping({ paused }: { readonly paused: boolean }) {
  const run = useRun();
  const set = (pause: boolean) =>
    run(
      () => updateSettings((s) => ({ ...s, clippingPaused: pause })),
      pause ? 'Clipping paused' : 'Clipping resumed',
      'settings',
    );
  return (
    <Button
      icon={paused ? 'play' : 'pause'}
      variant={paused ? 'primary' : 'secondary'}
      onClick={() => void set(!paused)}
    >
      {paused ? 'Resume clipping' : 'Pause clipping'}
    </Button>
  );
}

// Pause or resume live clips (the Settings › Live clips switch, saved at once): every recording and
// chat watch stops now and their recordings are deleted. Live cuts already queued still run.
export function PauseLive({ on }: { readonly on: boolean }) {
  const run = useRun();
  const set = (enabled: boolean) =>
    run(
      () => updateSettings((s) => ({ ...s, live: { ...s.live, enabled } })),
      enabled ? 'Live clips resumed: recording starts within a minute' : 'Live clips paused',
      'settings',
    );
  return (
    <Button
      icon={on ? 'pause' : 'play'}
      variant={on ? 'secondary' : 'primary'}
      title={
        on
          ? 'Stop recording and watching every live stream.'
          : 'Watch and record live streams again.'
      }
      onClick={() => void set(!on)}
    >
      {on ? 'Pause live clips' : 'Resume live clips'}
    </Button>
  );
}

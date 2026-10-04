// Autonomous mode (Phase 7): new streams from allowed sources are found and clipped overnight.
import type { Settings } from '@snipster/shared';
import { AutonomyToggle } from '../../components/autonomy-toggle.tsx';
import { Icon } from '../../components/icons.tsx';
import { Badge, Button } from '../../components/ui.tsx';
import type { Go } from '../../lib/screens.ts';

export function AutonomyCard({
  autonomy,
  allowedSources,
  go,
}: {
  readonly autonomy: Settings['autonomy'];
  readonly allowedSources: number;
  readonly go: Go;
}) {
  const on = autonomy.enabled;
  return (
    <section className="card mt-4 flex items-center gap-5 p-5" aria-label="Autonomous mode">
      <span
        className={`inline-flex size-10 items-center justify-center rounded-[10px] ${on ? 'bg-accent/14 text-accent-ink' : 'bg-fg/6 text-fg3'}`}
      >
        <Icon name="moon" className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2.5">
          <h2 className="font-semibold">Autonomous mode</h2>
          <Badge tone={on ? 'accent' : 'neutral'}>{on ? 'On' : 'Off'}</Badge>
        </div>
        <p className="mt-0.5 text-[13.5px] text-fg2">
          {on
            ? `Checks ${allowedSources} allowed sources every ${autonomy.checkEveryHours} hours and clips new streams between ${autonomy.windowStart} and ${autonomy.windowEnd}, up to ${autonomy.jobsPerNight} per channel each night.`
            : 'Snipster only clips the links you give it.'}
        </p>
      </div>
      <Button variant="ghost" small onClick={() => go('settings', 'automation')}>
        Edit schedule
      </Button>
      <AutonomyToggle enabled={on} />
    </section>
  );
}

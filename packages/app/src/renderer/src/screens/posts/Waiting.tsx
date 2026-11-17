// Cleared Shorts the poster has no slot for yet (it plans only today and tomorrow), and a button
// that gives them the free slots up to two weeks out.
import { useState } from 'react';
import { Icon } from '../../components/icons.tsx';
import { useRun } from '../../components/toast.tsx';
import { Button } from '../../components/ui.tsx';
import { fetches, useLiveLoad } from '../../lib/use-live.ts';
import { loaded } from '../../lib/use-load.ts';

const shorts = (n: number) => `${n} ${n === 1 ? 'Short' : 'Shorts'}`;

const scheduledText = (n: number) =>
  n ? `${shorts(n)} scheduled` : 'No free slot in the next two weeks';

export function Waiting() {
  const waiting = loaded(useLiveLoad(fetches.waiting, 'posts').load) ?? {};
  const channels = loaded(useLiveLoad(fetches.channels, 'channels').load) ?? [];
  const run = useRun();
  const [busy, setBusy] = useState(false);
  const counts = Object.entries(waiting);
  const total = counts.reduce((sum, [, n]) => sum + n, 0);
  if (!total) {
    return null;
  }
  const title = (niche: string) => channels.find((c) => c.niche === niche)?.title ?? niche;
  const schedule = async () => {
    setBusy(true);
    await run(() => window.api.scheduleWaiting(), scheduledText, 'posts');
    setBusy(false);
  };
  return (
    <div
      role="status"
      className="mb-6 flex items-center gap-4 rounded-xl border border-accent/30 bg-accent/7 px-5 py-4"
    >
      <Icon name="calendar" className="size-5 text-accent-ink" />
      <div className="flex-1">
        <div className="font-medium">{shorts(total)} waiting for a slot</div>
        <div className="text-[13.5px] text-fg2">
          {counts.map(([niche, n]) => `${n} on ${title(niche)}`).join(', ')}. Normally they wait
          until a slot in the next two days frees up.
        </div>
      </div>
      <Button variant="primary" disabled={busy} onClick={() => void schedule()}>
        Schedule them
      </Button>
    </div>
  );
}

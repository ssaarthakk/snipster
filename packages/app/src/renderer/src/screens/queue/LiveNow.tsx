// The Queue's Live now (15c): the focus streams being watched, their chat, recording and the
// moments found, and the live ones over the recording limit. Asked again every few seconds.
import type { LiveNow as LiveNowData } from '@snipster/shared';
import { useEffect } from 'react';
import { Avatar } from '../../components/states.tsx';
import { Badge, Bar, SectionTitle } from '../../components/ui.tsx';
import { loaded, useLoad } from '../../lib/use-load.ts';

const fetchLive = () => window.api.liveNow();
const EVERY_MS = 5000;
const WARMUP_S = 5 * 60;

const compact = (n: number) => new Intl.NumberFormat('en', { notation: 'compact' }).format(n);

type Watch = LiveNowData['watching'][number];

function WatchRow({ watch: w }: { readonly watch: Watch }) {
  return (
    <div className="border-line border-b px-5 py-3 last:border-0">
      <div className="flex items-center gap-4">
        <Avatar name={w.name} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">
            {w.name}: {w.title}
          </div>
          <div className="tnum text-[12.5px] text-fg3">
            {compact(w.viewers)} watching · chat {w.perMin}/min · {w.moments} moments found
          </div>
        </div>
        <Badge tone={w.recording ? 'bad' : 'warn'} icon={w.recording ? 'play' : 'alert'}>
          {w.recording ? 'Recording' : 'Starting recording'}
        </Badge>
      </div>
      {w.warmupLeftS > 0 && (
        <div className="mt-2.5 flex items-center gap-3 text-[12px] text-fg3">
          <span className="whitespace-nowrap">
            Learning chat’s usual pace, {Math.ceil(w.warmupLeftS / 60)} min
          </span>
          <Bar thin percent={(100 * (WARMUP_S - w.warmupLeftS)) / WARMUP_S} />
        </div>
      )}
    </div>
  );
}

export function LiveNow() {
  const { load, reload } = useLoad(fetchLive);
  useEffect(() => {
    const timer = setInterval(() => void reload(), EVERY_MS);
    return () => clearInterval(timer);
  }, [reload]);
  const live = loaded(load);
  if (!live || (!live.watching.length && !live.skipped.length)) {
    return null;
  }
  return (
    <div className="mb-6">
      <SectionTitle>
        Live now <span className="tnum ml-1 font-normal text-fg3">{live.watching.length}</span>
      </SectionTitle>
      <div className="card overflow-hidden">
        {live.watching.map((w) => (
          <WatchRow key={w.url} watch={w} />
        ))}
        {live.skipped.length > 0 && (
          <div className="px-5 py-3 text-[12.5px] text-fg3">
            Also live, not recorded (Settings › Live clips › Streams recorded at once):{' '}
            {live.skipped.map((s) => `${s.name} (${compact(s.viewers)})`).join(', ')}
          </div>
        )}
      </div>
    </div>
  );
}

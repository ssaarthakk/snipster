// The Queue's Live now (15c): the focus streams being watched, their chat, recording and the
// moments found and cut; the ones you stopped; and the live ones over the recording limit. Asked
// again every few seconds.
import type { LiveNow as LiveNowData } from '@snipster/shared';
import { useEffect } from 'react';
import { Avatar } from '../../components/states.tsx';
import { useRun } from '../../components/toast.tsx';
import { Badge, Bar, Button, SectionTitle } from '../../components/ui.tsx';
import { loaded, useLoad } from '../../lib/use-load.ts';

const fetchLive = () => window.api.liveNow();
const EVERY_MS = 5000;
const WARMUP_S = 5 * 60;

const compact = (n: number) => new Intl.NumberFormat('en', { notation: 'compact' }).format(n);

type Watch = LiveNowData['watching'][number];
type Stopped = LiveNowData['stopped'][number];
// Stops or starts one stream's recording, then asks for the list again.
type Act = (action: () => Promise<void>, done: string) => void;

const momentsText = (w: Watch) =>
  [
    `${w.moments} moments found`,
    w.cuts > 0 && `${w.cuts} cut`,
    w.waiting > 0 && `${w.waiting} waiting`,
  ]
    .filter(Boolean)
    .join(' · ');

function WatchRow({ watch: w, act }: { readonly watch: Watch; readonly act: Act }) {
  return (
    <div className="border-line border-b px-5 py-3 last:border-0">
      <div className="flex items-center gap-4">
        <Avatar name={w.name} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">
            {w.name}: {w.title}
          </div>
          <div className="tnum text-[12.5px] text-fg3">
            {compact(w.viewers)} watching · chat {w.perMin}/min · {momentsText(w)}
          </div>
        </div>
        <Badge tone={w.recording ? 'bad' : 'warn'} icon={w.recording ? 'play' : 'alert'}>
          {w.recording ? 'Recording' : 'Starting recording'}
        </Badge>
        <Button
          small
          icon="xc"
          title="Stop recording this stream until it ends. Its recording is deleted."
          onClick={() => act(() => window.api.stopStream(w.id), `Stopped recording ${w.name}`)}
        >
          Stop
        </Button>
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

function StoppedRow({ stream: s, act }: { readonly stream: Stopped; readonly act: Act }) {
  return (
    <div className="flex items-center gap-4 border-line border-b px-5 py-3 last:border-0">
      <Avatar name={s.name} />
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium text-fg2">{s.name}</div>
        <div className="text-[12.5px] text-fg3">Stopped by you. Not recorded until it ends.</div>
      </div>
      <Button
        small
        icon="play"
        title="Record this stream again. It starts within a minute."
        onClick={() => act(() => window.api.recordStream(s.id), `Recording ${s.name} again`)}
      >
        Record
      </Button>
    </div>
  );
}

export function LiveNow() {
  const { load, reload } = useLoad(fetchLive);
  const run = useRun();
  useEffect(() => {
    const timer = setInterval(() => void reload(), EVERY_MS);
    return () => clearInterval(timer);
  }, [reload]);
  const live = loaded(load);
  if (!live || (!live.watching.length && !live.skipped.length && !live.stopped.length)) {
    return null;
  }
  const act: Act = (action, done) => void run(action, done).then(() => reload());
  return (
    <div className="mb-6">
      <SectionTitle>
        Live now <span className="tnum ml-1 font-normal text-fg3">{live.watching.length}</span>
      </SectionTitle>
      <div className="card overflow-hidden">
        {live.watching.map((w) => (
          <WatchRow key={w.url} watch={w} act={act} />
        ))}
        {live.stopped.map((s) => (
          <StoppedRow key={s.id} stream={s} act={act} />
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

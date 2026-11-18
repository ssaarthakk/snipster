// Trim and nudge (16f): the Short's start or end a second earlier or later, snapped to a word by
// the daemon, which renders it again. Only before you decide, while its source video is on disk.
import type { Clip, TrimEdit } from '@snipster/shared';
import { useRun } from '../../components/toast.tsx';

export function TrimControls({ clip }: { readonly clip: Clip }) {
  const run = useRun();
  const locked = clip.healing || clip.decision !== null || clip.videoDeleted;
  const trim = (edit: TrimEdit) =>
    void run(
      () => window.api.trimClip(clip.jobId, clip.nn, edit),
      'Rendering the trimmed Short.',
      'clips',
    );
  return (
    <div className="mt-5 text-[13px]">
      <div className="text-fg3">{clip.healing ? 'Rendering…' : 'Trim'}</div>
      <div className="mt-1.5 flex gap-4">
        {(['start', 'end'] as const).map((edge) => (
          <div key={edge} className="flex items-center gap-1.5">
            <span className="w-9 text-fg2">{edge === 'start' ? 'Start' : 'End'}</span>
            {([-1, 1] as const).map((by) => (
              <button
                key={by}
                type="button"
                disabled={locked}
                className="rounded-lg border border-line px-2.5 py-1 hover:bg-fg/5 disabled:cursor-default disabled:opacity-60"
                onClick={() => trim({ edge, by })}
              >
                {by < 0 ? '−1 s' : '+1 s'}
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

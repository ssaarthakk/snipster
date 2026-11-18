// The Short's on-screen hook and the other options Claude wrote (16c). Picking one renders the Short
// again with it, while you haven't decided and its source video is still on disk.
import type { Clip } from '@snipster/shared';
import { useRun } from '../../components/toast.tsx';

export function HookPicker({ clip }: { readonly clip: Clip }) {
  const run = useRun();
  if (!clip.hookOptions.length) {
    return null;
  }
  const locked = clip.healing || clip.decision !== null || clip.videoDeleted;
  return (
    <div className="mt-5 text-[13px]">
      <div className="text-fg3">{clip.healing ? 'Rendering…' : 'Hook on screen'}</div>
      <div className="mt-1.5 flex flex-col gap-1.5">
        {clip.hookOptions.map((option) => {
          const current = option === clip.hookText;
          return (
            <button
              key={option}
              type="button"
              disabled={locked || current}
              className={`rounded-lg border px-3 py-2 text-left disabled:cursor-default ${
                current ? 'border-accent/40 bg-accent/10 font-medium' : 'border-line hover:bg-fg/5'
              } ${locked && !current ? 'opacity-60' : ''}`}
              onClick={() =>
                void run(
                  () => window.api.pickHook(clip.jobId, clip.nn, option),
                  'Rendering the Short with that hook.',
                  'clips',
                )
              }
            >
              {option}
            </button>
          );
        })}
      </div>
    </div>
  );
}

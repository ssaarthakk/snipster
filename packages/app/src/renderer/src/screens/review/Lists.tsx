// The filmstrip under the player, and the grid view.
import type { Clip } from '@snipster/shared';
import { useEffect, useRef } from 'react';
import { Icon } from '../../components/icons.tsx';
import { Button, Kbd } from '../../components/ui.tsx';
import { shortMedia } from '../../lib/media.ts';
import { clock } from '../../lib/review.ts';
import { VerdictBadge } from './verdict.tsx';

export const Thumb = ({ clip }: { readonly clip: Clip }) => (
  <img src={shortMedia(clip, 'jpg')} alt="" className="size-full bg-raised object-cover" />
);

const RING = 'ring-2 ring-accent ring-offset-2 ring-offset-bg';

export function Filmstrip({
  clips,
  index,
  onPick,
}: {
  readonly clips: readonly Clip[];
  readonly index: number;
  readonly onPick: (index: number) => void;
}) {
  const current = useRef<HTMLButtonElement>(null);
  // A block body: scrollIntoView returns a promise, which React would take for a cleanup function.
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll the new current Short into view
  useEffect(() => {
    current.current?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [index]);
  return (
    <div className="mt-8">
      <div className="mb-2.5 flex items-center justify-between text-[12px] text-fg3">
        <span className="text-[12.5px]">Up next</span>
        <span className="flex items-center gap-1.5">
          <Kbd>←</Kbd>
          <Kbd>→</Kbd> or <Kbd>J</Kbd>
          <Kbd>K</Kbd> to move
        </span>
      </div>
      <div className="flex gap-2.5 overflow-x-auto pb-2">
        {clips.map((clip, i) => (
          <button
            key={`${clip.jobId}/${clip.nn}`}
            ref={i === index ? current : undefined}
            type="button"
            aria-label={clip.title}
            aria-current={i === index}
            onClick={() => onPick(i)}
            className={`relative aspect-[9/16] w-[58px] shrink-0 overflow-hidden rounded-lg transition ${i === index ? RING : 'opacity-60 ring-1 ring-line hover:opacity-100'}`}
          >
            <Thumb clip={clip} />
            {clip.verdict === 'hold' && (
              <span className="absolute bottom-1 left-1 inline-flex size-4 items-center justify-center rounded bg-black/60 text-warn">
                <Icon name="warn" className="size-3" />
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

function GridCard({
  clip,
  current,
  onPick,
  onDecide,
}: {
  readonly clip: Clip;
  readonly current: boolean;
  readonly onPick: () => void;
  readonly onDecide: (approve: boolean) => void;
}) {
  const flags = clip.failures.length;
  return (
    <div className="flex flex-col">
      <button
        type="button"
        aria-label={clip.title}
        onClick={onPick}
        className={`relative aspect-[9/16] overflow-hidden rounded-xl transition ${current ? RING : 'ring-1 ring-line hover:ring-line-strong'}`}
      >
        <Thumb clip={clip} />
        <span className="absolute top-2 left-2">
          <VerdictBadge clip={clip} onVideo />
        </span>
        <span className="tnum absolute right-2 bottom-2 rounded bg-black/55 px-1.5 py-0.5 text-[11px] text-white">
          {clock(clip.durationS)}
        </span>
      </button>
      <div className="mt-2.5 line-clamp-2 min-h-9 font-medium text-[13px] leading-snug">
        {clip.title}
      </div>
      <div className="mt-0.5 text-[12px] text-fg3">
        {clip.sourceName ?? 'Pasted link'}
        {clip.verdict === 'hold' ? `, ${flags} flag${flags === 1 ? '' : 's'}` : ''}
      </div>
      <div className="mt-2.5 grid grid-cols-2 gap-1.5">
        <Button small icon="check" className="hover:!text-ok" onClick={() => onDecide(true)}>
          Approve
        </Button>
        <Button small icon="x" className="hover:!text-bad" onClick={() => onDecide(false)}>
          Reject
        </Button>
      </div>
    </div>
  );
}

export function Grid({
  clips,
  index,
  onPick,
  onDecide,
}: {
  readonly clips: readonly Clip[];
  readonly index: number;
  readonly onPick: (index: number) => void;
  readonly onDecide: (clip: Clip, approve: boolean) => void;
}) {
  return (
    <div
      id="review-grid"
      className="grid grid-cols-[repeat(auto-fill,minmax(164px,1fr))] gap-x-4 gap-y-6"
    >
      {clips.map((clip, i) => (
        <GridCard
          key={`${clip.jobId}/${clip.nn}`}
          clip={clip}
          current={i === index}
          onPick={() => onPick(i)}
          onDecide={(approve) => onDecide(clip, approve)}
        />
      ))}
    </div>
  );
}

// The Approved and Rejected tabs: each Short with its slot and post state, Undo / Restore, and a
// click on it opens it in the player.
import type { Clip, PostState } from '@snipster/shared';
import { useState } from 'react';
import { Icon } from '../../components/icons.tsx';
import { Overlay } from '../../components/overlay.tsx';
import { EmptyState } from '../../components/states.tsx';
import { useRun } from '../../components/toast.tsx';
import { Badge, Button } from '../../components/ui.tsx';
import type { Tone } from '../../lib/alerts.ts';
import { dayLabel, timeOf } from '../../lib/dates.ts';
import { canSchedule, clock } from '../../lib/review.ts';
import { Thumb } from './Lists.tsx';
import { Player } from './Player.tsx';
import { VerdictBlock } from './verdict.tsx';

const POST_STATE: Record<PostState, readonly [string, Tone]> = {
  scheduled: ['Scheduled', 'neutral'],
  uploading: ['Uploading', 'accent'],
  uploaded: ['Uploaded', 'accent'],
  published: ['Published', 'ok'],
  manual: ['Publish in Studio', 'warn'],
  failed: ['Failed', 'bad'],
  cancelled: ['Cancelled', 'neutral'],
};

const stateOf = (clip: Clip): readonly [string, Tone] => {
  if (clip.decision === 'rejected') {
    return ['Rejected', 'neutral'];
  }
  if (clip.driveLink) {
    return ['On Drive', 'ok'];
  }
  if (clip.post) {
    return POST_STATE[clip.post.state];
  }
  return clip.postable ? ['Waiting for a slot', 'neutral'] : ['Drive only', 'neutral'];
};

const when = (clip: Clip) =>
  clip.post && clip.decision !== 'rejected'
    ? `${dayLabel(clip.post.slotAt, new Date())} ${timeOf(clip.post.slotAt)}`
    : null;

// You can take back your own decision until the Short is uploaded: the daemon then drops its post,
// so it never goes up. Once it's on YouTube, it's deleted there (Studio).
const canRestore = (clip: Clip) =>
  clip.decision !== null &&
  (clip.post === null || clip.post.state === 'scheduled' || clip.post.state === 'cancelled');

const slotText = (slot: string | null) =>
  slot
    ? `Scheduled for ${dayLabel(slot, new Date())} ${timeOf(slot)}`
    : 'No free slot in the next two weeks';

function ScheduleButton({ clip }: { readonly clip: Clip }) {
  const run = useRun();
  const [busy, setBusy] = useState(false);
  const schedule = async () => {
    setBusy(true);
    await run(() => window.api.scheduleClip(clip.jobId, clip.nn), slotText, 'posts');
    setBusy(false);
  };
  return (
    <Button variant="primary" small icon="calendar" disabled={busy} onClick={() => void schedule()}>
      Schedule
    </Button>
  );
}

function Actions({ clip, onRestore }: { readonly clip: Clip; readonly onRestore: () => void }) {
  return (
    <div className="flex gap-1">
      {canSchedule(clip) && <ScheduleButton clip={clip} />}
      {canRestore(clip) && (
        <Button variant="ghost" small icon="undo" onClick={onRestore}>
          {clip.decision === 'rejected' ? 'Restore' : 'Undo'}
        </Button>
      )}
      <Button
        variant="icon"
        icon="folder"
        aria-label="Open folder"
        onClick={() => void window.api.openFolder(clip.folder)}
      />
    </div>
  );
}

const PREVIEW_HEIGHT = 'min(560px, calc(100vh - 160px))';

// Its video was deleted to free space (Settings › Storage): the thumbnail, and where to watch it.
const DeletedVideo = ({ clip }: { readonly clip: Clip }) => (
  <div
    className="relative shrink-0 overflow-hidden rounded-[18px] ring-1 ring-line"
    style={{ height: PREVIEW_HEIGHT, aspectRatio: '9 / 16' }}
  >
    <Thumb clip={clip} />
    <div className="absolute inset-0 flex items-end bg-black/55 p-4 text-[13px] text-white">
      The video was deleted from this PC to free space. It’s still on YouTube.
    </div>
  </div>
);

function Preview({
  clip,
  onRestore,
  onClose,
}: {
  readonly clip: Clip;
  readonly onRestore: () => void;
  readonly onClose: () => void;
}) {
  const [label, tone] = stateOf(clip);
  return (
    <Overlay label={clip.title} width="w-[760px]" onClose={onClose}>
      <div className="flex gap-6 p-6">
        {clip.videoDeleted ? (
          <DeletedVideo clip={clip} />
        ) : (
          <Player clip={clip} height={PREVIEW_HEIGHT} inDialog />
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-start justify-between gap-3">
            <span className="text-[13px] text-fg2">{clip.sourceName ?? 'Pasted link'}</span>
            <Button variant="icon" icon="x" aria-label="Close" onClick={onClose} />
          </div>
          <h2 className="mt-1 font-semibold text-[19px] leading-snug">{clip.title}</h2>
          <p className="tnum mt-2 text-[13px] text-fg3">
            {clock(clip.durationS)}
            {clip.momentAtS !== null && `, from ${clock(clip.momentAtS)} in the stream`}
          </p>
          <div className="mt-4 flex items-center gap-3">
            <Badge tone={tone}>{label}</Badge>
            {when(clip) && <span className="tnum text-[13px] text-fg2">{when(clip)}</span>}
          </div>
          <div className="mt-5">
            <VerdictBlock clip={clip} />
          </div>
          <div className="mt-auto -ml-2 pt-5">
            <Actions clip={clip} onRestore={onRestore} />
          </div>
        </div>
      </div>
    </Overlay>
  );
}

function DecidedRow({
  clip,
  onOpen,
  onRestore,
}: {
  readonly clip: Clip;
  readonly onOpen: () => void;
  readonly onRestore: () => void;
}) {
  const [label, tone] = stateOf(clip);
  return (
    <div className="flex items-center gap-4 border-line border-b px-4 py-3 last:border-0 hover:bg-fg/2">
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Play ${clip.title}`}
        className="group flex min-w-0 flex-1 items-center gap-4 text-left"
      >
        <span className="relative aspect-[9/16] w-10 shrink-0 overflow-hidden rounded-md ring-1 ring-line">
          <Thumb clip={clip} />
          <span className="absolute inset-0 flex items-center justify-center bg-black/40 text-white opacity-0 transition group-hover:opacity-100">
            <Icon name="play" className="size-4" />
          </span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium group-hover:text-accent-ink">
            {clip.title}
          </span>
          <span className="mt-0.5 block text-[12.5px] text-fg3">
            {clip.sourceName ?? 'Pasted link'}
          </span>
        </span>
      </button>
      {when(clip) && (
        <span className="tnum whitespace-nowrap text-[13px] text-fg2">{when(clip)}</span>
      )}
      <Badge tone={tone}>{label}</Badge>
      <Actions clip={clip} onRestore={onRestore} />
    </div>
  );
}

const None = ({ rejected }: { readonly rejected: boolean }) =>
  rejected ? (
    <EmptyState icon="x" title="Nothing rejected">
      Rejected Shorts stay here so you can restore them.
    </EmptyState>
  ) : (
    <EmptyState icon="check" title="No approved Shorts yet">
      Approve Shorts in To review and they show up here with their posting slot.
    </EmptyState>
  );

export function Decided({
  clips,
  rejected,
  onRestore,
}: {
  readonly clips: readonly Clip[];
  readonly rejected: boolean;
  readonly onRestore: (clip: Clip) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const key = (clip: Clip) => `${clip.jobId}/${clip.nn}`;
  const previewed = clips.find((c) => key(c) === open);
  if (!clips.length) {
    return <None rejected={rejected} />;
  }
  return (
    <div className="card overflow-hidden">
      {clips.map((clip) => (
        <DecidedRow
          key={key(clip)}
          clip={clip}
          onOpen={() => setOpen(key(clip))}
          onRestore={() => onRestore(clip)}
        />
      ))}
      {previewed && (
        <Preview
          clip={previewed}
          onClose={() => setOpen(null)}
          onRestore={() => onRestore(previewed)}
        />
      )}
    </div>
  );
}

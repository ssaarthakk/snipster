// What the Review tab shows: the player (or grid) for Shorts to review, "Review done" after a
// session, "all caught up" before one, or the Approved / Rejected list.
import type { Clip } from '@snipster/shared';
import { useCallback, useState } from 'react';
import { Icon } from '../../components/icons.tsx';
import { EmptyState } from '../../components/states.tsx';
import { Button } from '../../components/ui.tsx';
import { nextSlot, postsText, type Tab } from '../../lib/review.ts';
import type { Go } from '../../lib/screens.ts';
import { fetches, useLiveLoad } from '../../lib/use-live.ts';
import { loaded } from '../../lib/use-load.ts';
import { ClipPanel } from './ClipPanel.tsx';
import { Decided } from './Decided.tsx';
import { Filmstrip, Grid } from './Lists.tsx';
import { Player } from './Player.tsx';
import type { useReview } from './use-review.ts';
import { useReviewKeys } from './use-review-keys.ts';

type ReviewState = ReturnType<typeof useReview>;

function Done({ session, go }: { readonly session: ReviewState['session']; readonly go: Go }) {
  return (
    <div className="card flex flex-col items-center px-8 py-14 text-center">
      <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-ok/10 text-ok">
        <Icon name="okc" className="size-6" />
      </span>
      <h2 className="mt-5 font-semibold text-[19px]">Review done</h2>
      <div className="tnum mt-6 flex gap-10">
        <div>
          <div className="font-semibold text-[28px]">{session.approved}</div>
          <div className="text-[13px] text-fg2">approved</div>
        </div>
        <div>
          <div className="font-semibold text-[28px]">{session.rejected}</div>
          <div className="text-[13px] text-fg2">rejected</div>
        </div>
      </div>
      <div className="mt-6 flex gap-2">
        <Button variant="primary" onClick={() => go('posts')}>
          See the schedule
        </Button>
        <Button onClick={() => go('stats')}>Check stats</Button>
      </div>
    </div>
  );
}

// The data that says when and where an approved Short would post.
function usePostsText() {
  const posts = loaded(useLiveLoad(fetches.posts, 'posts').load) ?? [];
  const channels = loaded(useLiveLoad(fetches.channels, 'channels').load) ?? [];
  const slots = loaded(useLiveLoad(fetches.settings, 'settings').load)?.posting.slots ?? [];
  const channelOf = (clip: Clip) =>
    channels.find((c) => c.niche === clip.niche)?.title ?? clip.niche ?? 'its channel';
  return {
    channelOf,
    textFor: (clip: Clip) =>
      postsText(nextSlot(clip.niche ?? '', posts, slots, new Date()), channelOf(clip), new Date()),
  };
}

type Action = 'approve' | 'reject' | 'undo' | 'open' | 'enter';

function useAct(clip: Clip | undefined, review: ReviewState, openPlayer: () => void) {
  return useCallback(
    (action: Action) => {
      if (action === 'undo') {
        void review.undo();
      } else if (action === 'enter') {
        openPlayer();
      } else if (clip && action === 'open') {
        void window.api.openFolder(clip.folder);
      } else if (clip) {
        void review.decide([clip], action === 'approve' ? 'approved' : 'rejected');
      }
    },
    [clip, review, openPlayer],
  );
}

type ViewProps = {
  readonly clips: readonly Clip[];
  readonly index: number;
  readonly pick: (index: number) => void;
  readonly act: (action: Action) => void;
  readonly review: ReviewState;
};

function PlayerView({ clips, index, pick, act, review }: ViewProps) {
  const { channelOf, textFor } = usePostsText();
  const clip = clips[index];
  if (!clip) {
    return null;
  }
  const cleared = clips.filter((c) => c.verdict === 'post');
  const approveCleared = () =>
    void review.decide(cleared, 'approved', `Approved ${cleared.length} cleared Shorts`);
  return (
    <>
      <div className="flex items-start gap-10 max-[1100px]:gap-7">
        <Player key={`${clip.jobId}/${clip.nn}`} clip={clip} />
        <ClipPanel
          clip={clip}
          position={`${index + 1} of ${clips.length}`}
          channel={channelOf(clip)}
          postsText={textFor(clip)}
          cleared={cleared.length}
          canUndo={review.canUndo}
          actions={{
            approve: () => act('approve'),
            reject: () => act('reject'),
            undo: () => act('undo'),
            open: () => act('open'),
            approveCleared,
          }}
        />
      </div>
      <Filmstrip clips={clips} index={index} onPick={pick} />
    </>
  );
}

function ToReview({
  clips,
  grid,
  openPlayer,
  review,
}: {
  readonly clips: readonly Clip[];
  readonly grid: boolean;
  readonly openPlayer: () => void;
  readonly review: ReviewState;
}) {
  const [picked, setPicked] = useState(0);
  const index = Math.min(picked, clips.length - 1);
  const act = useAct(clips[index], review, openPlayer);
  useReviewKeys({ count: clips.length, index, grid, go: setPicked, act });
  if (!grid) {
    return <PlayerView clips={clips} index={index} pick={setPicked} act={act} review={review} />;
  }
  return (
    <Grid
      clips={clips}
      index={index}
      onPick={(i) => (i === index ? openPlayer() : setPicked(i))}
      onDecide={(c, approve) => void review.decide([c], approve ? 'approved' : 'rejected')}
    />
  );
}

export function ReviewBody({
  clips,
  tab,
  grid,
  openPlayer,
  review,
  go,
}: {
  readonly clips: readonly Clip[];
  readonly tab: Tab;
  readonly grid: boolean;
  readonly openPlayer: () => void;
  readonly review: ReviewState;
  readonly go: Go;
}) {
  if (tab !== 'review') {
    return (
      <Decided
        clips={clips}
        rejected={tab === 'rejected'}
        onRestore={(c) => void review.restore(c)}
      />
    );
  }
  if (clips.length) {
    return <ToReview clips={clips} grid={grid} openPlayer={openPlayer} review={review} />;
  }
  if (review.session.approved + review.session.rejected > 0) {
    return <Done session={review.session} go={go} />;
  }
  return (
    <EmptyState icon="inbox" title="You're all caught up">
      Shorts the safety check holds show up here after tonight's run.
    </EmptyState>
  );
}

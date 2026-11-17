// Review: approve or reject the Shorts the safety check held (and any not yet scheduled), one at a
// time in the player or many in the grid, with Undo.
import type { Clip } from '@snipster/shared';
import { useState } from 'react';
import { Segmented } from '../../components/controls.tsx';
import { Page } from '../../components/page.tsx';
import { Loaded } from '../../components/ui.tsx';
import { inTab, notUploaded, type Tab } from '../../lib/review.ts';
import type { Go } from '../../lib/screens.ts';
import { capital } from '../../lib/text.ts';
import { ReviewBody } from './ReviewBody.tsx';
import { useReview } from './use-review.ts';

type Mode = 'player' | 'grid';
type Show = 'all' | 'pending';

const TABS: readonly [Tab, string][] = [
  ['review', 'To review'],
  ['approved', 'Approved'],
  ['rejected', 'Rejected'],
];

type View = {
  readonly tab: Tab;
  readonly niche: string;
  readonly show: Show;
};

const shown = (clip: Clip, { tab, niche, show }: View) =>
  inTab(clip, tab) &&
  (tab !== 'review' || niche === 'all' || clip.niche === niche) &&
  (tab !== 'approved' || show === 'all' || notUploaded(clip));

// Approved: everything, or only the Shorts that will still go up (with how many).
function ApprovedFilter({
  clips,
  show,
  setShow,
}: {
  readonly clips: readonly Clip[];
  readonly show: Show;
  readonly setShow: (show: Show) => void;
}) {
  const approved = clips.filter((c) => inTab(c, 'approved'));
  return (
    <Segmented
      label="Upload"
      value={show}
      onChange={setShow}
      options={[
        ['all', `All ${approved.length}`],
        ['pending', `Not uploaded ${approved.filter(notUploaded).length}`],
      ]}
    />
  );
}

function Filters({
  clips,
  view,
  setView,
}: {
  readonly clips: readonly Clip[];
  readonly view: View;
  readonly setView: (view: View) => void;
}) {
  const { tab, niche } = view;
  const niches = [...new Set(clips.map((c) => c.niche).filter((n) => n !== null))];
  return (
    <div className="mb-7 flex items-center justify-between gap-4">
      <Segmented
        label="Shorts"
        value={tab}
        onChange={(t) => setView({ ...view, tab: t })}
        options={TABS.map(([key, label]) => [
          key,
          `${label} ${clips.filter((c) => inTab(c, key)).length}`,
        ])}
      />
      {tab === 'review' && niches.length > 1 && (
        <Segmented
          label="Channel"
          value={niche}
          onChange={(n) => setView({ ...view, niche: n })}
          options={[
            ['all', 'Both channels'],
            ...niches.map((n): [string, string] => [n, capital(n)]),
          ]}
        />
      )}
      {tab === 'approved' && (
        <ApprovedFilter
          clips={clips}
          show={view.show}
          setShow={(s) => setView({ ...view, show: s })}
        />
      )}
    </div>
  );
}

export function Review({ go }: { readonly go: Go }) {
  const review = useReview();
  const [view, setView] = useState<View>({ tab: 'review', niche: 'all', show: 'all' });
  const { tab } = view;
  const [mode, setMode] = useState<Mode>('player');
  return (
    <Page
      title="Review"
      subtitle="Approve the Shorts you want posted. Approved Shorts take the next free posting slot."
      wide
      actions={
        tab === 'review' && (
          <Segmented
            label="Layout"
            value={mode}
            onChange={setMode}
            options={[
              ['player', 'Player', 'single'],
              ['grid', 'Grid', 'grid'],
            ]}
          />
        )
      }
    >
      <div className="max-w-[1180px]">
        <Loaded load={review.load} onRetry={() => void review.reload()}>
          {(clips) => (
            <>
              <Filters clips={clips} view={view} setView={setView} />
              <ReviewBody
                clips={clips.filter((c) => shown(c, view))}
                tab={tab}
                grid={mode === 'grid'}
                openPlayer={() => setMode('player')}
                review={review}
                go={go}
              />
            </>
          )}
        </Loaded>
      </div>
    </Page>
  );
}

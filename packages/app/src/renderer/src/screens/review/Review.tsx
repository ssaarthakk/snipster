// Review: approve or reject the Shorts the safety check held (and any not yet scheduled), one at a
// time in the player or many in the grid, with Undo.
import type { Clip } from '@snipster/shared';
import { useState } from 'react';
import { Segmented } from '../../components/controls.tsx';
import { Page } from '../../components/page.tsx';
import { Loaded } from '../../components/ui.tsx';
import { inTab, type Tab } from '../../lib/review.ts';
import type { Go } from '../../lib/screens.ts';
import { capital } from '../../lib/text.ts';
import { ReviewBody } from './ReviewBody.tsx';
import { useReview } from './use-review.ts';

type Mode = 'player' | 'grid';

const TABS: readonly [Tab, string][] = [
  ['review', 'To review'],
  ['approved', 'Approved'],
  ['rejected', 'Rejected'],
];

function Filters({
  clips,
  tab,
  setTab,
  niche,
  setNiche,
}: {
  readonly clips: readonly Clip[];
  readonly tab: Tab;
  readonly setTab: (tab: Tab) => void;
  readonly niche: string;
  readonly setNiche: (niche: string) => void;
}) {
  const niches = [...new Set(clips.map((c) => c.niche).filter((n) => n !== null))];
  return (
    <div className="mb-7 flex items-center justify-between gap-4">
      <Segmented
        label="Shorts"
        value={tab}
        onChange={setTab}
        options={TABS.map(([key, label]) => [
          key,
          `${label} ${clips.filter((c) => inTab(c, key)).length}`,
        ])}
      />
      {tab === 'review' && niches.length > 1 && (
        <Segmented
          label="Channel"
          value={niche}
          onChange={setNiche}
          options={[
            ['all', 'Both channels'],
            ...niches.map((n): [string, string] => [n, capital(n)]),
          ]}
        />
      )}
    </div>
  );
}

export function Review({ go }: { readonly go: Go }) {
  const review = useReview();
  const [tab, setTab] = useState<Tab>('review');
  const [mode, setMode] = useState<Mode>('player');
  const [niche, setNiche] = useState('all');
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
              <Filters clips={clips} tab={tab} setTab={setTab} niche={niche} setNiche={setNiche} />
              <ReviewBody
                clips={clips.filter(
                  (c) =>
                    inTab(c, tab) && (tab !== 'review' || niche === 'all' || c.niche === niche),
                )}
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

// Stats (Phase 8), per channel: when it learns next, how much of each Short people watched by style
// version, the versions (switch between them), how held Shorts you approved did next to cleared
// ones, and the published Shorts' first-week numbers.
import { MIN_TO_LEARN, type StatsResponse, type VersionSummary } from '@snipster/shared';
import { useState } from 'react';
import { Segmented } from '../../components/controls.tsx';
import { Page } from '../../components/page.tsx';
import { EmptyState } from '../../components/states.tsx';
import { useRun, useToast } from '../../components/toast.tsx';
import { Badge, Bar, Button, Loaded, SectionTitle } from '../../components/ui.tsx';
import type { Go } from '../../lib/screens.ts';
import { capital } from '../../lib/text.ts';
import { fetches, useLiveLoad } from '../../lib/use-live.ts';
import { loaded } from '../../lib/use-load.ts';
import { WatchedChart } from './Chart.tsx';
import { Gates } from './Gates.tsx';
import { ShortsTable, Versions } from './Tables.tsx';

function NextRound({ finals, onLearn }: { readonly finals: number; readonly onLearn: () => void }) {
  const ready = finals >= MIN_TO_LEARN;
  return (
    <section className="card flex items-center gap-6 p-5">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <h2 className="font-semibold">Next learning round</h2>
          {ready && <Badge tone="ok">Ready</Badge>}
        </div>
        <p className="tnum mt-0.5 text-[13.5px] text-fg2">
          {Math.min(finals, MIN_TO_LEARN)} of {MIN_TO_LEARN} Shorts with final stats needed to
          learn. Final stats arrive 7 days after a Short goes public; after that it learns weekly.
        </p>
        <div className="mt-3 max-w-[520px]">
          <Bar percent={Math.min(100, (finals / MIN_TO_LEARN) * 100)} />
        </div>
      </div>
      <Button icon="trend" onClick={onLearn}>
        Learn now
      </Button>
    </section>
  );
}

function useStatsActions(niche: string, reload: () => Promise<void>) {
  const toast = useToast();
  const run = useRun();
  const then = (action: () => Promise<void>) => async () => {
    await action();
    await reload();
  };
  return {
    learn: (finals: number) =>
      finals < MIN_TO_LEARN
        ? toast(`Needs ${MIN_TO_LEARN - finals} more Shorts with final stats first`)
        : void run(
            then(() => window.api.learnNow(niche)),
            'Learning started. An alert says when it’s done.',
          ),
    use: (v: VersionSummary) =>
      void run(
        then(() => window.api.setActiveStyle(niche, v.id)),
        'Style switched. New Shorts use it from now on.',
      ),
  };
}

function NicheStats({
  niche,
  data,
  go,
  reload,
}: {
  readonly niche: string;
  readonly data: StatsResponse;
  readonly go: Go;
  readonly reload: () => Promise<void>;
}) {
  const rows = data.rows.filter((r) => r.niche === niche);
  const versions = data.versions.filter((v) => v.niche === niche);
  const finals = rows.filter((r) => r.stats?.final).length;
  const actions = useStatsActions(niche, reload);
  return (
    <>
      <NextRound finals={finals} onLearn={() => actions.learn(finals)} />
      {rows.some((r) => r.stats) ? (
        <WatchedChart rows={rows} versions={versions} />
      ) : (
        <div className="mt-4">
          <EmptyState
            icon="chart"
            title="No numbers yet"
            actions={<Button onClick={() => go('posts')}>See the schedule</Button>}
          >
            Stats show up about two days after a Short goes public. {rows.length} published so far.
          </EmptyState>
        </div>
      )}
      <SectionTitle>Style versions</SectionTitle>
      <Versions versions={versions} onUse={actions.use} />
      {rows.length > 0 && (
        <>
          <SectionTitle>Safety check vs your call</SectionTitle>
          <Gates rows={rows} />
          <SectionTitle>Published Shorts</SectionTitle>
          <ShortsTable rows={rows} />
        </>
      )}
    </>
  );
}

export function Stats({ go }: { readonly go: Go }) {
  const { load, reload } = useLiveLoad(fetches.stats, 'stats');
  const channels = loaded(useLiveLoad(fetches.channels, 'channels').load) ?? [];
  const niches = [...new Set(loaded(load)?.versions.map((v) => v.niche) ?? [])];
  const [picked, setPicked] = useState<string | null>(null);
  const niche = picked ?? niches[0] ?? '';
  const title = (n: string) => channels.find((c) => c.niche === n)?.title ?? capital(n);
  return (
    <Page
      title="Stats"
      subtitle="How your Shorts perform, and the editing style Snipster learned from them."
      actions={
        niches.length > 1 && (
          <Segmented
            label="Channel"
            value={niche}
            onChange={setPicked}
            options={niches.map((n): [string, string] => [n, title(n)])}
          />
        )
      }
    >
      <Loaded load={load} onRetry={() => void reload()}>
        {(data) => <NicheStats key={niche} niche={niche} data={data} go={go} reload={reload} />}
      </Loaded>
    </Page>
  );
}

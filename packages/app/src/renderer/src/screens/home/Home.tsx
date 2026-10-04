// Home: what needs you, the queue, the next post and the stats at a glance, and autonomous mode.
import { Page } from '../../components/page.tsx';
import { Button, Kbd } from '../../components/ui.tsx';
import { lastDay } from '../../lib/home.ts';
import { needsYou } from '../../lib/needs-you.ts';
import type { Go } from '../../lib/screens.ts';
import { fetches, useLiveLoad } from '../../lib/use-live.ts';
import { loaded, useLoad } from '../../lib/use-load.ts';
import { AutonomyCard } from './AutonomyCard.tsx';
import { NeedsYou } from './NeedsYou.tsx';
import { NextPostTile, QueueTile, StatsTile } from './Tiles.tsx';

function useHomeData() {
  return {
    clips: loaded(useLiveLoad(fetches.clips, 'clips').load) ?? [],
    channels: loaded(useLiveLoad(fetches.channels, 'channels').load) ?? [],
    posts: loaded(useLiveLoad(fetches.posts, 'posts').load) ?? [],
    jobs: loaded(useLiveLoad(fetches.jobs, 'jobs').load) ?? [],
    sources: loaded(useLoad(fetches.sources).load) ?? [],
    stats: loaded(useLiveLoad(fetches.stats, 'stats').load),
    settings: loaded(useLiveLoad(fetches.settings, 'settings').load),
  };
}

const today = () =>
  new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

export function Home({ go, onClip }: { readonly go: Go; readonly onClip: () => void }) {
  const data = useHomeData();
  const sourceName = (id: string | null) =>
    data.sources.find((s) => s.id === id)?.name ?? 'A pasted link';
  const rows = needsYou({ ...data, sourceName });
  return (
    <Page
      title={today()}
      subtitle={lastDay(data.jobs, data.clips, new Date())}
      actions={
        <Button icon="scissors" onClick={onClip}>
          Clip a stream
          <span className="ml-1 flex gap-0.5 opacity-80">
            <Kbd>Ctrl</Kbd>
            <Kbd>V</Kbd>
          </span>
        </Button>
      }
    >
      <NeedsYou rows={rows} posts={data.posts} go={go} />
      <div className="mt-4 grid grid-cols-3 gap-4">
        <QueueTile jobs={data.jobs} sourceName={sourceName} go={go} />
        <NextPostTile posts={data.posts} channels={data.channels} go={go} />
        <StatsTile stats={data.stats} channels={data.channels} go={go} />
      </div>
      {data.settings && (
        <AutonomyCard
          autonomy={data.settings.autonomy}
          allowedSources={data.sources.filter((s) => s.allowed).length}
          go={go}
        />
      )}
    </Page>
  );
}

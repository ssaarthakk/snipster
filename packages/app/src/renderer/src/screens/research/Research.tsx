// Shorts research (16g): the Shorts doing best for a search right now, scored by momentum, how far
// they beat their channel's usual views, and engagement. For picking topics and themes; each search
// uses ~102 of YouTube's daily quota units, so the daemon keeps answers for 30 minutes.
import type { ResearchQuery, ResearchShort } from '@snipster/shared';
import { type FormEvent, useState } from 'react';
import { Segmented } from '../../components/controls.tsx';
import { Page } from '../../components/page.tsx';
import { EmptyState } from '../../components/states.tsx';
import { useRun } from '../../components/toast.tsx';
import { Badge, Button } from '../../components/ui.tsx';

const WINDOWS = [
  ['1', 'Today'],
  ['7', 'This week'],
  ['30', 'This month'],
] as const;
type Window = (typeof WINDOWS)[number][0];
const DAYS: Record<Window, ResearchQuery['window']> = { '1': 1, '7': 7, '30': 30 };

const compact = new Intl.NumberFormat('en', { notation: 'compact' });
const age = (hours: number) => (hours < 48 ? `${hours} h` : `${Math.round(hours / 24)} d`);

function Row({ short }: { readonly short: ResearchShort }) {
  return (
    <li className="flex items-center gap-4 px-4 py-3">
      <Badge tone={short.score >= 70 ? 'ok' : 'neutral'}>{short.score}</Badge>
      <button
        type="button"
        className="min-w-0 flex-1 truncate text-left hover:underline"
        onClick={() => void window.api.openExternal(short.url)}
      >
        {short.title}
      </button>
      <span className="w-40 truncate text-fg2">{short.channel}</span>
      <span className="tnum w-36 text-right text-fg3">
        {compact.format(short.views)} views · {age(short.ageH)}
      </span>
    </li>
  );
}

export function Research() {
  const run = useRun();
  const [q, setQ] = useState('GTA 6');
  const [window_, setWindow] = useState<Window>('7');
  const [shorts, setShorts] = useState<readonly ResearchShort[] | null>(null);
  const search = (event: FormEvent) => {
    event.preventDefault();
    void run(
      async () => {
        const found = await window.api.research({
          q,
          window: DAYS[window_],
          top: 30,
        });
        setShorts(found);
        return found.length;
      },
      (count) => `${count} Shorts found`,
    );
  };
  return (
    <Page title="Research" subtitle="The Shorts doing best right now, to pick topics and themes">
      <form className="flex items-center gap-3" onSubmit={search}>
        <input
          className="field w-80"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search"
        />
        <Segmented options={WINDOWS} value={window_} onChange={setWindow} label="Published" />
        <Button variant="primary" icon="search" type="submit" disabled={!q.trim()}>
          Search
        </Button>
      </form>
      {shorts === null ? null : shorts.length ? (
        <ul className="card mt-6 divide-y divide-line text-[13.5px]">
          {shorts.map((s) => (
            <Row key={s.id} short={s} />
          ))}
        </ul>
      ) : (
        <div className="mt-6">
          <EmptyState icon="search" title="No Shorts found">
            Try a broader search or a longer window.
          </EmptyState>
        </div>
      )}
    </Page>
  );
}

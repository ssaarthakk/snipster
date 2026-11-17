// Posts: the week ahead at a glance, then each day's posts on both channels. Posting is switched on
// and off in Settings; a banner here says when it's off.
import type { Channel, Post, PostState } from '@snipster/shared';
import { useState } from 'react';
import { Segmented } from '../../components/controls.tsx';
import { Icon } from '../../components/icons.tsx';
import { Page } from '../../components/page.tsx';
import { EmptyState } from '../../components/states.tsx';
import { useRun } from '../../components/toast.tsx';
import { Button, Loaded } from '../../components/ui.tsx';
import { dayLabel } from '../../lib/dates.ts';
import type { Go } from '../../lib/screens.ts';
import { fetches, useLiveLoad } from '../../lib/use-live.ts';
import { loaded } from '../../lib/use-load.ts';
import { byDay, dayKey, weekStrip } from '../../lib/week.ts';
import { type PostActions, PostRow } from './PostRow.tsx';
import { Waiting } from './Waiting.tsx';

const DONE: readonly PostState[] = ['published', 'cancelled'];

function Paused({ go }: { readonly go: Go }) {
  return (
    <div
      role="status"
      className="mb-6 flex items-center gap-4 rounded-xl border border-warn/30 bg-warn/7 px-5 py-4"
    >
      <Icon name="pause" className="size-5 text-warn" />
      <div className="flex-1">
        <div className="font-medium">Posting is paused</div>
        <div className="text-[13.5px] text-fg2">
          Nothing uploads until you turn it back on. The schedule below is kept.
        </div>
      </div>
      <Button variant="primary" onClick={() => go('settings', 'posting')}>
        Open Settings
      </Button>
    </div>
  );
}

type Day = ReturnType<typeof weekStrip>[number];

function DayCard({
  day,
  today,
  picked,
  niches,
  onClick,
}: {
  readonly day: Day;
  readonly today: boolean;
  readonly picked: boolean;
  readonly niches: readonly string[];
  readonly onClick: () => void;
}) {
  const look = picked
    ? 'border-accent bg-accent/10 ring-1 ring-accent/40'
    : today
      ? 'border-accent/40 bg-accent/5'
      : 'border-line bg-surface';
  return (
    <button
      type="button"
      aria-pressed={picked}
      title={picked ? 'Show the whole week' : `Show only ${day.label}`}
      onClick={onClick}
      className={`rounded-xl border px-3 py-2.5 text-left transition hover:border-line-strong ${look} ${day.total || picked ? '' : 'opacity-60'}`}
    >
      <div className="flex items-baseline justify-between">
        <span
          className={`text-[12px] ${today || picked ? 'font-medium text-accent-ink' : 'text-fg2'}`}
        >
          {day.label}
        </span>
        <span className="tnum text-[12px] text-fg3">{day.date}</span>
      </div>
      <div className="tnum mt-1 font-semibold text-[18px]">{day.total}</div>
      <div className="tnum truncate text-[11.5px] text-fg3">
        {day.total
          ? niches.map((n) => `${day.niches[n] ?? 0} ${n.replace(/s$/, '')}`).join(', ')
          : 'Free'}
      </div>
    </button>
  );
}

// The next seven days; clicking one shows only its posts, clicking it again the whole week.
function Week({
  posts,
  niches,
  picked,
  onPick,
}: {
  readonly posts: readonly Post[];
  readonly niches: readonly string[];
  readonly picked: string | null;
  readonly onPick: (key: string | null) => void;
}) {
  return (
    <div className="mb-8 grid grid-cols-7 gap-2">
      {weekStrip(posts, new Date()).map((day, i) => (
        <DayCard
          key={day.key}
          day={day}
          today={i === 0}
          picked={picked === day.key}
          niches={niches}
          onClick={() => onPick(picked === day.key ? null : day.key)}
        />
      ))}
    </div>
  );
}

const NothingOn = ({ onAll }: { readonly onAll: () => void }) => (
  <div className="card flex h-14 items-center gap-3 px-5 text-fg2">
    <Icon name="calendar" className="size-[18px] text-fg3" />
    Nothing scheduled on this day.
    <Button variant="ghost" small className="ml-auto" onClick={onAll}>
      Show the whole week
    </Button>
  </div>
);

const fullDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

function Days({
  posts,
  newestFirst,
  channels,
  actions,
}: {
  readonly posts: readonly Post[];
  readonly newestFirst: boolean;
  readonly channels: readonly Channel[];
  readonly actions: (post: Post) => PostActions;
}) {
  const now = new Date();
  const channel = (niche: string) => channels.find((c) => c.niche === niche)?.title ?? niche;
  const days = byDay(posts);
  return (newestFirst ? days.reverse() : days).map(({ key, posts: day }) => {
    const first = day[0]?.slotAt ?? '';
    const label = dayLabel(first, now);
    return (
      <section key={key} id={`day-${key}`} className="mb-7 scroll-mt-[72px]">
        <h2 className="mb-2 flex items-center gap-2 px-1 font-semibold text-[13px]">
          {label}
          {(label === 'Today' || label === 'Tomorrow') && (
            <span className="font-normal text-fg3">{fullDate(first)}</span>
          )}
        </h2>
        <div className="card overflow-hidden">
          {day.map((post) => (
            <PostRow
              key={post.id}
              post={post}
              channel={channel(post.niche)}
              actions={actions(post)}
            />
          ))}
        </div>
      </section>
    );
  });
}

function usePostActions() {
  const run = useRun();
  return (post: Post): PostActions => ({
    cancel: () => void run(() => window.api.cancelPost(post.id), 'Post cancelled', 'posts'),
    retry: () =>
      void run(
        () => window.api.retryPost(post.id),
        'Scheduled again for the next free slot',
        'posts',
      ),
  });
}

const NoPosts = ({ upcoming, go }: { readonly upcoming: boolean; readonly go: Go }) => (
  <EmptyState
    icon="calendar"
    title={upcoming ? 'Nothing scheduled' : 'Nothing posted yet'}
    actions={
      upcoming && (
        <Button variant="primary" onClick={() => go('review')}>
          Go to Review
        </Button>
      )
    }
  >
    {upcoming
      ? 'Shorts the safety check passes, and ones you approve, get the next free posting slots.'
      : 'Published and cancelled posts show up here.'}
  </EmptyState>
);

function PostList({
  posts,
  upcoming,
  go,
}: {
  readonly posts: readonly Post[];
  readonly upcoming: boolean;
  readonly go: Go;
}) {
  const channels = loaded(useLiveLoad(fetches.channels, 'channels').load) ?? [];
  const actions = usePostActions();
  const [picked, setPicked] = useState<string | null>(null);
  const shown = posts.filter((p) => DONE.includes(p.state) !== upcoming);
  const onDay =
    picked && upcoming ? shown.filter((p) => dayKey(new Date(p.slotAt)) === picked) : shown;
  if (!shown.length) {
    return <NoPosts upcoming={upcoming} go={go} />;
  }
  return (
    <>
      {upcoming && (
        <Week
          posts={shown}
          niches={channels.map((c) => c.niche)}
          picked={picked}
          onPick={setPicked}
        />
      )}
      {onDay.length ? (
        <Days posts={onDay} newestFirst={!upcoming} channels={channels} actions={actions} />
      ) : (
        <NothingOn onAll={() => setPicked(null)} />
      )}
    </>
  );
}

export function Posts({ go }: { readonly go: Go }) {
  const { load, reload } = useLiveLoad(fetches.posts, 'posts');
  const paused = loaded(useLiveLoad(fetches.settings, 'settings').load)?.posting.paused;
  const [tab, setTab] = useState<'upcoming' | 'done'>('upcoming');
  return (
    <Page
      title="Posts"
      subtitle="What goes up on each channel, and when."
      actions={
        <Segmented
          label="Posts"
          value={tab}
          onChange={setTab}
          options={[
            ['upcoming', 'Upcoming'],
            ['done', 'Done'],
          ]}
        />
      }
    >
      {paused && <Paused go={go} />}
      {tab === 'upcoming' && <Waiting />}
      <Loaded load={load} onRetry={() => void reload()}>
        {(posts) => <PostList posts={posts} upcoming={tab === 'upcoming'} go={go} />}
      </Loaded>
    </Page>
  );
}

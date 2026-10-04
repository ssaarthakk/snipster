// "Needs you": Shorts to review, a channel to reconnect, a Short to publish in Studio, a failed
// job. Each row's button does it (or takes you there).
import type { Post } from '@snipster/shared';
import { Icon, type IconName } from '../../components/icons.tsx';
import { useToast } from '../../components/toast.tsx';
import { Button } from '../../components/ui.tsx';
import type { NeedsYouRow } from '../../lib/needs-you.ts';
import type { Go } from '../../lib/screens.ts';
import { announce } from '../../lib/use-live.ts';
import { errorText } from '../../lib/use-load.ts';

const LOOK: Record<NeedsYouRow['kind'], readonly [IconName, string, string]> = {
  review: ['review', 'text-accent-ink', 'Start review'],
  reconnect: ['warn', 'text-warn', 'Reconnect'],
  studio: ['external', 'text-warn', 'Open Studio'],
  failed: ['xc', 'text-bad', 'Retry'],
};

function useRowAction(posts: readonly Post[], go: Go) {
  const toast = useToast();
  const actions: Record<NeedsYouRow['kind'], (id: string) => Promise<void>> = {
    review: async () => go('review'),
    reconnect: async (niche) => {
      await window.api.openExternal(await window.api.connectChannel(niche));
      toast("Google's sign-in opened in your browser");
    },
    studio: async (id) => {
      const videoId = posts.find((p) => p.id === id)?.videoId;
      await window.api.openExternal(`https://studio.youtube.com/video/${videoId ?? ''}/edit`);
    },
    failed: async (id) => {
      await window.api.retryJob(id);
      announce('jobs');
      toast('Job queued again');
    },
  };
  return (row: NeedsYouRow) => {
    actions[row.kind](row.id).catch((e: unknown) => toast(errorText(e)));
  };
}

function Row({ row, onAct }: { readonly row: NeedsYouRow; readonly onAct: () => void }) {
  const [icon, tone, button] = LOOK[row.kind];
  return (
    <div className="flex items-center gap-4 border-line border-b px-5 py-3.5 last:border-0">
      <span
        className={`inline-flex size-8 items-center justify-center rounded-[8px] bg-fg/6 shadow-[inset_0_0_0_.5px_var(--color-line)] ${tone}`}
      >
        <Icon name={icon} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="font-medium">{row.title}</div>
        <div className="truncate text-[13px] text-fg2">{row.detail}</div>
      </div>
      <Button small variant={row.kind === 'review' ? 'primary' : 'secondary'} onClick={onAct}>
        {button}
      </Button>
    </div>
  );
}

export function NeedsYou({
  rows,
  posts,
  go,
}: {
  readonly rows: readonly NeedsYouRow[];
  readonly posts: readonly Post[];
  readonly go: Go;
}) {
  const act = useRowAction(posts, go);
  if (!rows.length) {
    return (
      <div className="card flex h-14 items-center gap-3 px-5 text-fg2">
        <Icon name="okc" className="size-[18px] text-ok" />
        Nothing needs you. Snipster keeps going on its own.
      </div>
    );
  }
  return (
    <section className="card overflow-hidden" aria-label="Needs you">
      <div className="flex h-11 items-center justify-between border-line border-b px-5">
        <h2 className="font-semibold text-[13px]">Needs you</h2>
        <span className="tnum text-[12px] text-fg3">{rows.length}</span>
      </div>
      {rows.map((row) => (
        <Row key={`${row.kind}-${row.id}`} row={row} onAct={() => act(row)} />
      ))}
    </section>
  );
}

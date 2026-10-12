// Sources: the creators Snipster watches, searchable and filterable by niche, each with its Allowed
// switch, plus the one-off sources for links you paste. Editing opens a drawer.
import type { Source } from '@snipster/shared';
import { useState } from 'react';
import { Segmented } from '../../components/controls.tsx';
import { Icon } from '../../components/icons.tsx';
import { Confirm } from '../../components/overlay.tsx';
import { Page } from '../../components/page.tsx';
import { useRun, useToast } from '../../components/toast.tsx';
import { Button, Loaded, SectionTitle } from '../../components/ui.tsx';
import { capital } from '../../lib/text.ts';
import { useLoad } from '../../lib/use-load.ts';
import { type Draft, SourceDrawer } from './SourceDrawer.tsx';
import { type RowActions, SourceTable } from './SourceTable.tsx';

const fetchSources = async () => ({
  sources: await window.api.sources(),
  niches: await window.api.niches(),
});

type Data = Awaited<ReturnType<typeof fetchSources>>;

const empty = (niche: string): Draft => ({
  name: '',
  channelUrl: '',
  niche,
  allowed: true,
  post: true,
  cam: null,
});

function Filters({
  query,
  setQuery,
  niche,
  setNiche,
  niches,
}: {
  readonly query: string;
  readonly setQuery: (q: string) => void;
  readonly niche: string;
  readonly setNiche: (n: string) => void;
  readonly niches: readonly string[];
}) {
  return (
    <>
      <label className="relative max-w-[320px] flex-1">
        <span className="sr-only">Search sources</span>
        <Icon name="search" className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg3" />
        <input
          className="field !pl-9"
          placeholder="Search by name or channel"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <Segmented
        label="Niche"
        value={niche}
        onChange={setNiche}
        options={[['all', 'All'], ...niches.map((n): [string, string] => [n, capital(n)])]}
      />
    </>
  );
}

function MissingBoxes({ count }: { readonly count: number }) {
  if (!count) {
    return null;
  }
  return (
    <div className="mb-5 flex items-center gap-3 rounded-xl border border-warn/25 bg-warn/6 px-4 py-3 text-[13.5px]">
      <Icon name="crop" className="size-4 text-warn" />
      {count} VTuber {count === 1 ? 'source has' : 'sources have'} no avatar box. Draw one so
      Snipster keeps the avatar in frame.
    </div>
  );
}

function SourceList({ data, actions }: { readonly data: Data; readonly actions: RowActions }) {
  const [query, setQuery] = useState('');
  const [niche, setNiche] = useState('all');
  const q = query.trim().toLowerCase();
  const watched = data.sources.filter((s) => s.channelUrl !== null);
  const matches = (s: Source) => !q || `${s.name} ${s.channelUrl}`.toLowerCase().includes(q);
  const shown = watched.filter((s) => (niche === 'all' || s.niche === niche) && matches(s));
  return (
    <>
      <MissingBoxes count={watched.filter((s) => s.niche === 'vtubers' && !s.cam).length} />
      <div className="mb-4 flex items-center gap-3">
        <Filters
          query={query}
          setQuery={setQuery}
          niche={niche}
          setNiche={setNiche}
          niches={data.niches}
        />
        <span className="tnum ml-auto text-[12.5px] text-fg3">{shown.length} shown</span>
      </div>
      <SourceTable
        sources={shown}
        actions={actions}
        empty={q ? `No sources match "${query}".` : 'No sources yet.'}
      />
      <SectionTitle>One-off links</SectionTitle>
      <p className="-mt-1.5 mb-3 text-[13.5px] text-fg2">
        Used when you paste a link from a creator who isn't in your list.
      </p>
      <SourceTable
        sources={data.sources.filter((s) => s.channelUrl === null)}
        actions={actions}
        empty="None yet. Add a source and switch on One-off links."
      />
    </>
  );
}

// Saving, the Allowed switch and deleting, each reloading the list after.
function useChanges(reload: () => Promise<void>) {
  const toast = useToast();
  const run = useRun();
  const then = (action: () => Promise<unknown>) => async () => {
    await action();
    await reload();
  };
  return {
    allow: (source: Source, allowed: boolean) =>
      run(
        then(() => window.api.saveSource({ ...source, allowed })),
        allowed ? `${source.name} allowed` : `${source.name} no longer allowed`,
      ),
    remove: (source: Source) =>
      run(
        then(() => window.api.deleteSource(source.id)),
        `Deleted ${source.name}`,
      ),
    saved: (name: string) => {
      toast(`Saved ${name}`);
      void reload();
    },
  };
}

function DeleteSource({
  source,
  onDelete,
  onClose,
}: {
  readonly source: Source;
  readonly onDelete: () => void;
  readonly onClose: () => void;
}) {
  return (
    <Confirm
      title={`Delete ${source.name}?`}
      ok="Delete source"
      danger
      onConfirm={onDelete}
      onClose={onClose}
    >
      Snipster stops checking this channel. Shorts already made from it stay where they are.
    </Confirm>
  );
}

const summary = (data: Data | null) =>
  data
    ? `${data.sources.length} sources. ${data.sources.filter((s) => s.allowed).length} are allowed.`
    : undefined;

const AddButton = ({ onClick }: { readonly onClick: () => void }) => (
  <Button variant="primary" icon="plus" onClick={onClick}>
    Add source
  </Button>
);

export function Sources() {
  const { load, reload } = useLoad(fetchSources);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [deleting, setDeleting] = useState<Source | null>(null);
  const changes = useChanges(reload);
  const data = load.kind === 'ready' ? load.data : null;
  const actions: RowActions = {
    edit: setEditing,
    remove: setDeleting,
    allow: (s, on) => void changes.allow(s, on),
  };
  return (
    <Page
      title="Sources"
      subtitle={summary(data)}
      wide
      actions={<AddButton onClick={() => setEditing(empty(data?.niches[0] ?? 'streamers'))} />}
    >
      <div className="max-w-[1100px]">
        <Loaded load={load} onRetry={() => void reload()}>
          {(loadedData) => <SourceList data={loadedData} actions={actions} />}
        </Loaded>
      </div>
      {editing && data && (
        <SourceDrawer
          initial={editing}
          niches={data.niches}
          onClose={() => setEditing(null)}
          onDelete={() => setDeleting(data.sources.find((s) => s.id === editing.id) ?? null)}
          onSaved={(name) => {
            setEditing(null);
            void changes.saved(name);
          }}
        />
      )}
      {deleting && (
        <DeleteSource
          source={deleting}
          onClose={() => setDeleting(null)}
          onDelete={() => {
            setEditing(null);
            void changes.remove(deleting);
          }}
        />
      )}
    </Page>
  );
}

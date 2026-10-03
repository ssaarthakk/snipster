import type { Source, SourceInput } from '@snipster/shared';
import { useState } from 'react';
import { Button, ErrorText, Field, inputClass, Loaded } from '../components/ui.tsx';
import { errorText, useLoad } from '../lib/use-load.ts';
import { CamBoxPicker } from './CamBoxPicker.tsx';

type Draft = SourceInput & { id?: string };

const empty = (niche: string): Draft => ({
  name: '',
  channelUrl: '',
  niche,
  allowed: false,
  cam: null,
});

// Name, link, niche and the allowed switch of a source being edited.
function SourceFields({
  draft,
  niches,
  update,
}: {
  readonly draft: Draft;
  readonly niches: string[];
  readonly update: (change: Partial<Draft>) => void;
}) {
  return (
    <>
      <Field label="Name">
        <input
          className={inputClass}
          value={draft.name}
          onChange={(e) => update({ name: e.target.value })}
        />
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={draft.channelUrl === null}
          onChange={(e) => update({ channelUrl: e.target.checked ? null : '' })}
        />
        Other: no channel. For any stream or video link you paste on Home (never checked for new
        streams).
      </label>
      {draft.channelUrl !== null && (
        <Field label="Channel link (YouTube @handle or Twitch channel page)">
          <input
            className={inputClass}
            value={draft.channelUrl}
            onChange={(e) => update({ channelUrl: e.target.value })}
          />
        </Field>
      )}
      <Field label="Niche (which channel and style its Shorts follow)">
        <select
          className={inputClass}
          value={draft.niche}
          onChange={(e) => update({ niche: e.target.value })}
        >
          {niches.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={draft.allowed}
          onChange={(e) => update({ allowed: e.target.checked })}
        />
        Allowed: I may clip this channel (nothing is processed from a source that is not allowed)
      </label>
    </>
  );
}

function SourceForm({
  initial,
  niches,
  onDone,
}: {
  readonly initial: Draft;
  readonly niches: string[];
  readonly onDone: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const update = (change: Partial<Draft>) => setDraft((d) => ({ ...d, ...change }));
  const act = async (action: () => Promise<unknown>) => {
    try {
      await action();
      onDone();
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <div className="max-w-3xl space-y-4 rounded-lg border border-neutral-700 p-4">
      <SourceFields draft={draft} niches={niches} update={update} />
      <CamBoxPicker value={draft.cam} onChange={(cam) => update({ cam })} />
      <div className="flex gap-2">
        <Button tone="primary" onClick={() => void act(() => window.api.saveSource(draft))}>
          Save
        </Button>
        <Button onClick={onDone}>Cancel</Button>
        {draft.id && (
          <Button
            tone="bad"
            className="ml-auto"
            onClick={() => void act(() => window.api.deleteSource(draft.id ?? ''))}
          >
            Delete
          </Button>
        )}
      </div>
      <ErrorText message={error} />
    </div>
  );
}

function SourceRow({ source, onEdit }: { readonly source: Source; readonly onEdit: () => void }) {
  return (
    <li className="flex items-center gap-3 border-neutral-800 border-b py-2">
      <span className="w-48 font-medium">{source.name}</span>
      <span className="w-24 text-neutral-400 text-sm">{source.niche}</span>
      <span className={`text-xs ${source.allowed ? 'text-emerald-300' : 'text-red-300'}`}>
        {source.allowed ? 'allowed' : 'not allowed'}
      </span>
      <span className="text-neutral-500 text-xs">
        {source.cam ? (source.cam.avatar ? 'avatar box' : 'cam box') : 'no cam box'}
      </span>
      <Button className="ml-auto" onClick={onEdit}>
        Edit
      </Button>
    </li>
  );
}

const fetchSources = async () => ({
  sources: await window.api.sources(),
  niches: await window.api.niches(),
});

export function Sources() {
  const { load, reload } = useLoad(fetchSources);
  const [editing, setEditing] = useState<Draft | null>(null);
  const done = () => {
    setEditing(null);
    void reload();
  };
  return (
    <Loaded load={load}>
      {({ sources, niches }) =>
        editing ? (
          <SourceForm initial={editing} niches={niches} onDone={done} />
        ) : (
          <div className="space-y-4">
            <Button tone="primary" onClick={() => setEditing(empty(niches[0] ?? ''))}>
              Add source
            </Button>
            <ul>
              {sources.map((source) => (
                <SourceRow key={source.id} source={source} onEdit={() => setEditing(source)} />
              ))}
            </ul>
          </div>
        )
      }
    </Loaded>
  );
}

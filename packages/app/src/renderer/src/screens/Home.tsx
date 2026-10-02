import type { Source } from '@snipster/shared';
import { useState } from 'react';
import { Button, ErrorText, Field, inputClass, Loaded } from '../components/ui.tsx';
import { errorText, useLoad } from '../lib/use-load.ts';

const fetchAllowed = async () => (await window.api.sources()).filter((s) => s.allowed);

function ClipForm({
  sources,
  onQueued,
}: {
  readonly sources: Source[];
  readonly onQueued: () => void;
}) {
  const [url, setUrl] = useState('');
  const [sourceId, setSourceId] = useState(sources[0]?.id ?? '');
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    try {
      await window.api.createJob(url, sourceId);
      setUrl('');
      onQueued();
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <div className="max-w-2xl space-y-4">
      <Field label="Stream or video link">
        <input
          className={inputClass}
          value={url}
          placeholder="https://www.twitch.tv/videos/…"
          onChange={(e) => setUrl(e.target.value)}
        />
      </Field>
      <Field label="Source">
        <select
          className={inputClass}
          value={sourceId}
          onChange={(e) => setSourceId(e.target.value)}
        >
          {sources.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({s.niche})
            </option>
          ))}
        </select>
      </Field>
      <Button tone="primary" disabled={!url.trim() || !sourceId} onClick={() => void submit()}>
        Clip it
      </Button>
      <ErrorText message={error} />
    </div>
  );
}

export function Home({ onQueued }: { readonly onQueued: () => void }) {
  const { load } = useLoad(fetchAllowed);
  return (
    <Loaded load={load}>
      {(sources) =>
        sources.length ? (
          <ClipForm sources={sources} onQueued={onQueued} />
        ) : (
          <p className="text-neutral-400">
            Add a source and mark it allowed first (Sources). Snipster only clips allowed channels.
          </p>
        )
      }
    </Loaded>
  );
}

import type { Settings, Source } from '@snipster/shared';
import { useState } from 'react';
import { Button, ErrorText, Field, inputClass, Loaded } from '../components/ui.tsx';
import { errorText, updateSettings, useLoad } from '../lib/use-load.ts';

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

const fetchSettings = () => window.api.settings();

// Autonomous mode (Phase 7): new streams from allowed sources are found and clipped overnight.
// The nightly limit, changed often as you add your own jobs (1–10, as in Settings).
function PerNight({
  value,
  onChange,
}: {
  readonly value: number;
  readonly onChange: (value: number) => void;
}) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span>Found streams clipped per channel, per night:</span>
      <Button disabled={value <= 1} onClick={() => onChange(value - 1)}>
        −
      </Button>
      <span className="w-6 text-center font-medium">{value}</span>
      <Button disabled={value >= 10} onClick={() => onChange(value + 1)}>
        +
      </Button>
    </div>
  );
}

// Autonomous mode (Phase 7): new streams from allowed sources are found and clipped overnight.
function AutonomyToggle() {
  const { load, set } = useLoad(fetchSettings);
  const [error, setError] = useState<string | null>(null);
  const change = async (autonomy: Partial<Settings['autonomy']>) => {
    try {
      const saved = await updateSettings((current) => ({
        ...current,
        autonomy: { ...current.autonomy, ...autonomy },
      }));
      set(() => saved);
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <Loaded load={load}>
      {(settings) => (
        <div className="max-w-2xl space-y-2 rounded-lg border border-neutral-800 p-4">
          <label className="flex items-center gap-2 font-medium text-sm">
            <input
              type="checkbox"
              checked={settings.autonomy.enabled}
              onChange={(e) => void change({ enabled: e.target.checked })}
            />
            Autonomous mode
          </label>
          <p className="text-neutral-400 text-sm">
            Every {settings.autonomy.checkEveryHours} hours (and soon after it starts) Snipster
            looks for new finished streams from your allowed sources, and clips them in the nightly
            window ({settings.autonomy.windowStart}–{settings.autonomy.windowEnd}, Settings). Links
            you clip yourself don't count toward this.
          </p>
          <PerNight
            value={settings.autonomy.jobsPerNight}
            onChange={(jobsPerNight) => void change({ jobsPerNight })}
          />
          <ErrorText message={error} />
        </div>
      )}
    </Loaded>
  );
}

export function Home({ onQueued }: { readonly onQueued: () => void }) {
  const { load } = useLoad(fetchAllowed);
  return (
    <div className="space-y-8">
      <Loaded load={load}>
        {(sources) =>
          sources.length ? (
            <ClipForm sources={sources} onQueued={onQueued} />
          ) : (
            <p className="text-neutral-400">
              Add a source and mark it allowed first (Sources). Snipster only clips allowed
              channels.
            </p>
          )
        }
      </Loaded>
      <AutonomyToggle />
    </div>
  );
}

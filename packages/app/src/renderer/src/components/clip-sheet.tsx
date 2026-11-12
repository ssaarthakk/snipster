// "Clip a stream": paste a link, pick its creator, and it joins the queue. Opens from Home or with
// Ctrl+V anywhere in the window.
import type { Source } from '@snipster/shared';
import { useState } from 'react';
import { capital } from '../lib/text.ts';
import { announce } from '../lib/use-live.ts';
import { errorText, loaded, useLoad } from '../lib/use-load.ts';
import { Icon } from './icons.tsx';
import { Overlay } from './overlay.tsx';
import { useToast } from './toast.tsx';
import { Button, ErrorText, Kbd } from './ui.tsx';

const fetchSources = async () => (await window.api.sources()).filter((s) => s.allowed);

const LINK = /^https?:\/\/\S+\.\S+/;

const LABEL = 'mb-1.5 block font-medium text-[12px] text-fg2';

function SourcePicker({
  sources,
  value,
  onChange,
}: {
  readonly sources: readonly Source[];
  readonly value: string;
  readonly onChange: (id: string) => void;
}) {
  const niches = [...new Set(sources.map((s) => s.niche))];
  return (
    <select
      id="cs-source"
      className="field"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {niches.map((niche) => (
        <optgroup key={niche} label={capital(niche)}>
          {sources
            .filter((s) => s.niche === niche)
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
        </optgroup>
      ))}
    </select>
  );
}

function LinkField({
  url,
  onChange,
}: {
  readonly url: string;
  readonly onChange: (url: string) => void;
}) {
  return (
    <>
      <label className={`${LABEL} mt-6`} htmlFor="cs-url">
        Stream or video link
      </label>
      <input
        id="cs-url"
        className="field"
        value={url}
        placeholder="https://www.twitch.tv/videos/2288103344"
        onChange={(e) => onChange(e.target.value)}
      />
    </>
  );
}

const SheetTitle = () => (
  <div className="flex items-center gap-3">
    <span className="app-icon inline-flex size-10 items-center justify-center rounded-[10px] text-white">
      <Icon name="scissors" className="size-5" />
    </span>
    <div>
      <h2 className="font-semibold text-[15px]">Clip a stream</h2>
      <p className="text-[13px] text-fg2">Snipster downloads it and finds the best moments.</p>
    </div>
  </div>
);

// Queues the link for the picked source; returns an error to show, or null once it's queued.
function useClip(onDone: () => void) {
  const toast = useToast();
  return async (url: string, source: Source | undefined): Promise<string | null> => {
    if (!LINK.test(url.trim())) {
      return 'Paste a Twitch, Kick or YouTube link.';
    }
    if (!source) {
      return 'Add an allowed source first (Sources).';
    }
    try {
      await window.api.createJob(url.trim(), source.id);
    } catch (e) {
      return errorText(e);
    }
    announce('jobs');
    toast(`Added ${source.name} to the queue`);
    onDone();
    return null;
  };
}

// With a pasted link, Clip it is focused: Enter queues it.
function SheetActions({
  pasted,
  onCancel,
  onClip,
}: {
  readonly pasted: boolean;
  readonly onCancel: () => void;
  readonly onClip: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 px-6 py-5">
      <span className="text-[12px] text-fg3">
        Tip: press <Kbd>Ctrl</Kbd> <Kbd>V</Kbd> anywhere to open this.
      </span>
      <div className="flex gap-2">
        <Button onClick={onCancel}>Cancel</Button>
        <Button
          variant="primary"
          icon="scissors"
          data-autofocus={pasted ? true : undefined}
          onClick={onClip}
        >
          Clip it
        </Button>
      </div>
    </div>
  );
}

export function ClipSheet({
  link,
  onClose,
}: {
  readonly link: string;
  readonly onClose: () => void;
}) {
  const sources = loaded(useLoad(fetchSources).load) ?? [];
  const [url, setUrl] = useState(link);
  const [picked, setPicked] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const clip = useClip(onClose);
  const sourceId = picked ?? sources[0]?.id ?? '';
  const submit = async () =>
    setError(
      await clip(
        url,
        sources.find((s) => s.id === sourceId),
      ),
    );
  return (
    <Overlay label="Clip a stream" onClose={onClose}>
      <div className="p-6 pb-2">
        <SheetTitle />
        <LinkField
          url={url}
          onChange={(value) => {
            setUrl(value);
            setError(null);
          }}
        />
        <label className={`${LABEL} mt-4`} htmlFor="cs-source">
          Source
        </label>
        <SourcePicker sources={sources} value={sourceId} onChange={setPicked} />
        <p className="mt-1.5 text-[12.5px] text-fg3">
          Pick the creator so captions and the cam box are right. Only allowed sources are listed.
        </p>
        <div className="mt-1.5">
          <ErrorText message={error} />
        </div>
      </div>
      <SheetActions pasted={Boolean(link)} onCancel={onClose} onClip={() => void submit()} />
    </Overlay>
  );
}

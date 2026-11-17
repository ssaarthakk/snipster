// Adding or editing a source, in a drawer: name, channel link, niche, allowed, and its cam box.
import type { SourceInput } from '@snipster/shared';
import { useState } from 'react';
import { Toggle } from '../../components/controls.tsx';
import { Overlay } from '../../components/overlay.tsx';
import { Button, ErrorText } from '../../components/ui.tsx';
import { capital } from '../../lib/text.ts';
import { errorText } from '../../lib/use-load.ts';
import { CamBoxPicker } from './CamBoxPicker.tsx';

export type Draft = SourceInput & { readonly id?: string };

const LABEL = 'mb-1.5 block font-medium text-[13px]';

function ChannelField({
  draft,
  update,
}: {
  readonly draft: Draft;
  readonly update: (change: Partial<Draft>) => void;
}) {
  const oneOff = draft.channelUrl === null;
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <label className="font-medium text-[13px]" htmlFor="sd-link">
          Channel link
        </label>
        <span className="flex items-center gap-2 text-[12.5px] text-fg2">
          One-off links
          <Toggle
            on={oneOff}
            label="One-off links, no channel"
            onChange={(on) => update({ channelUrl: on ? null : '' })}
          />
        </span>
      </div>
      {oneOff ? (
        <p className="text-[12.5px] text-fg3">
          For any stream link you paste yourself. Never checked for new streams.
        </p>
      ) : (
        <>
          <input
            id="sd-link"
            className="field"
            value={draft.channelUrl ?? ''}
            placeholder="https://www.twitch.tv/caseoh_"
            onChange={(e) => update({ channelUrl: e.target.value })}
          />
          <p className="mt-1.5 text-[12px] text-fg3">
            Twitch, Kick or YouTube. Snipster checks it for new streams.
          </p>
        </>
      )}
    </div>
  );
}

function Fields({
  draft,
  niches,
  update,
}: {
  readonly draft: Draft;
  readonly niches: readonly string[];
  readonly update: (change: Partial<Draft>) => void;
}) {
  return (
    <>
      <div>
        <label className={LABEL} htmlFor="sd-name">
          Name
        </label>
        <input
          id="sd-name"
          className="field"
          value={draft.name}
          placeholder="CaseOh"
          onChange={(e) => update({ name: e.target.value })}
        />
      </div>
      <ChannelField draft={draft} update={update} />
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className={LABEL} htmlFor="sd-niche">
            Niche
          </label>
          <select
            id="sd-niche"
            className="field"
            value={draft.niche}
            onChange={(e) => update({ niche: e.target.value })}
          >
            {niches.map((n) => (
              <option key={n} value={n}>
                {capital(n)}
              </option>
            ))}
          </select>
        </div>
        <SwitchField
          label="Allowed"
          hint="Snipster may clip it. Off: no new Shorts; ones already made still post"
          on={draft.allowed}
          onChange={(allowed) => update({ allowed })}
        />
      </div>
      <SwitchField
        label="Post to YouTube"
        hint="Off: marketing samples, never posted"
        on={draft.post}
        onChange={(post) => update({ post })}
      />
    </>
  );
}

const SwitchField = ({
  label,
  hint,
  on,
  onChange,
}: {
  readonly label: string;
  readonly hint: string;
  readonly on: boolean;
  readonly onChange: (on: boolean) => void;
}) => (
  <div>
    <span className={LABEL}>{label}</span>
    <div className="flex h-[30px] items-center gap-3">
      <Toggle on={on} label={label} onChange={onChange} />
      <span className="text-[13px] text-fg2">{hint}</span>
    </div>
  </div>
);

function Footer({
  editing,
  onDelete,
  onClose,
  onSave,
}: {
  readonly editing: boolean;
  readonly onDelete: () => void;
  readonly onClose: () => void;
  readonly onSave: () => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-2 border-line border-t px-6 py-4">
      {editing && (
        <Button variant="danger" small onClick={onDelete}>
          Delete
        </Button>
      )}
      <Button variant="ghost" className="ml-auto" onClick={onClose}>
        Cancel
      </Button>
      <Button variant="primary" onClick={onSave}>
        {editing ? 'Save' : 'Add source'}
      </Button>
    </div>
  );
}

export function SourceDrawer({
  initial,
  niches,
  onSaved,
  onDelete,
  onClose,
}: {
  readonly initial: Draft;
  readonly niches: readonly string[];
  readonly onSaved: (name: string) => void;
  readonly onDelete: () => void;
  readonly onClose: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const update = (change: Partial<Draft>) => setDraft((d) => ({ ...d, ...change }));
  const save = async () => {
    try {
      await window.api.saveSource(draft);
      onSaved(draft.name);
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <Overlay kind="drawer" label={draft.id ? 'Edit source' : 'Add source'} onClose={onClose}>
      <div className="flex h-16 shrink-0 items-center justify-between border-line border-b px-6">
        <h2 className="font-semibold text-[16px]">
          {draft.id ? `Edit ${initial.name}` : 'Add source'}
        </h2>
        <Button variant="icon" icon="x" aria-label="Close" onClick={onClose} />
      </div>
      <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-6 py-5">
        <Fields draft={draft} niches={niches} update={update} />
        <CamBoxPicker
          value={draft.cam}
          vtuber={draft.niche === 'vtubers'}
          onChange={(cam) => update({ cam })}
        />
        <ErrorText message={error} />
      </div>
      <Footer
        editing={Boolean(draft.id)}
        onDelete={onDelete}
        onClose={onClose}
        onSave={() => void save()}
      />
    </Overlay>
  );
}

// Posting: the one switch that turns posting to YouTube on or off (saved at once), and the posting
// times (saved with the form).
import { useState } from 'react';
import { Segmented, Toggle } from '../../components/controls.tsx';
import { Icon } from '../../components/icons.tsx';
import { Confirm } from '../../components/overlay.tsx';
import { useRun } from '../../components/toast.tsx';
import { Button } from '../../components/ui.tsx';
import { updateSettings } from '../../lib/use-load.ts';
import { type Edit, Row, Section } from './parts.tsx';

// For an American audience from India (IST): 21:30, 02:30 and 06:30 are noon, 5 PM and 9 PM in
// New York while US daylight saving time is on.
const PRESETS: Readonly<Record<string, readonly string[]>> = {
  '1': ['06:30'],
  '2': ['02:30', '06:30'],
  '3': ['02:30', '06:30', '21:30'],
};

// Unique and in time order (on save): two posts at the same minute would take the same slot.
export const tidy = (slots: readonly string[]) => [...new Set(slots)].sort();

function PostingSwitch({ paused }: { readonly paused: boolean }) {
  const [asking, setAsking] = useState(false);
  const run = useRun();
  const set = (pause: boolean) =>
    run(
      () => updateSettings((s) => ({ ...s, posting: { ...s.posting, paused: pause } })),
      pause ? 'Posting paused' : 'Posting is on',
      'settings',
    );
  return (
    <div className="card flex items-center gap-5 p-5">
      <span
        className={`inline-flex size-11 items-center justify-center rounded-full ${paused ? 'bg-warn/15 text-warn' : 'bg-ok/15 text-ok'}`}
      >
        <Icon name={paused ? 'pause' : 'youtube'} className="size-6" />
      </span>
      <div className="flex-1">
        <h2 className="font-semibold text-[15px]">
          Posting to YouTube is {paused ? 'paused' : 'on'}
        </h2>
        <p className="mt-0.5 text-[13.5px] text-fg2">
          {paused
            ? 'Nothing uploads. Shorts are still made overnight; scheduled ones keep their slots and go out once you turn posting back on.'
            : 'Shorts the safety check passes, and ones you approve, upload ahead of time and go public at your posting times. Pause it to stop everything quickly.'}
        </p>
      </div>
      <Button
        variant={paused ? 'primary' : 'secondary'}
        onClick={() => (paused ? void set(false) : setAsking(true))}
      >
        {paused ? 'Turn posting on' : 'Pause posting'}
      </Button>
      {asking && (
        <Confirm
          title="Pause posting to YouTube?"
          ok="Pause posting"
          onConfirm={() => void set(true)}
          onClose={() => setAsking(false)}
        >
          Nothing uploads while posting is paused. Scheduled Shorts keep their slots and go out when
          you turn posting back on.
        </Confirm>
      )}
    </div>
  );
}

function SlotChip({
  slot,
  onChange,
  onRemove,
}: {
  readonly slot: string;
  readonly onChange: (slot: string) => void;
  readonly onRemove: () => void;
}) {
  return (
    <div className="flex items-center rounded-[7px] bg-fg/6 pl-1 shadow-[inset_0_0_0_.5px_var(--color-line-strong)]">
      <input
        type="time"
        aria-label="Posting time"
        value={slot}
        onChange={(e) => onChange(e.target.value)}
        className="tnum h-[30px] bg-transparent px-2 text-[13px] outline-none"
      />
      <button
        type="button"
        aria-label={`Remove ${slot}`}
        onClick={onRemove}
        className="inline-flex h-9 w-8 items-center justify-center text-fg3 hover:text-bad"
      >
        <Icon name="x" className="size-3.5" />
      </button>
    </div>
  );
}

function TimesHeader({
  preset,
  onPreset,
}: {
  readonly preset: string;
  readonly onPreset: (key: string) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-6 border-line border-b px-5 py-4">
      <div>
        <div className="font-medium">Posting times</div>
        <div className="mt-0.5 text-[13px] text-fg2">
          One post per channel at each time, in your local time. The presets aim at US viewers.
        </div>
      </div>
      <Segmented
        label="Presets"
        value={preset}
        onChange={onPreset}
        options={[
          ['1', '1 a day'],
          ['2', '2 a day'],
          ['3', '3 a day'],
        ]}
      />
    </div>
  );
}

function PostingTimes({ draft, change }: Edit) {
  const slots = draft.posting.slots;
  // In the order you edit them (sorted on save), so a chip doesn't move under the cursor. At least
  // one time stays: a channel needs a slot to post in.
  const set = (next: readonly string[]) =>
    next.length > 0 && change((d) => ({ ...d, posting: { ...d.posting, slots: [...next] } }));
  const preset = Object.keys(PRESETS).find((k) => PRESETS[k]?.join() === tidy(slots).join()) ?? '';
  return (
    <div className="card mt-4">
      <TimesHeader preset={preset} onPreset={(k) => set(PRESETS[k] ?? slots)} />
      <div className="flex flex-wrap gap-2 px-5 py-4">
        {slots.map((slot, i) => (
          <SlotChip
            // biome-ignore lint/suspicious/noArrayIndexKey: the key must survive editing the time
            key={i}
            slot={slot}
            // A cleared time field gives '': keep the old time until a new one is typed.
            onChange={(next) => next && set(slots.map((s, j) => (j === i ? next : s)))}
            onRemove={() => set(slots.filter((_, j) => j !== i))}
          />
        ))}
        {slots.length < 6 && (
          <Button
            variant="ghost"
            small
            icon="plus"
            className="!h-9"
            onClick={() => set([...slots, '21:00'])}
          >
            Add time
          </Button>
        )}
      </div>
    </div>
  );
}

// Schedule every approved Short now and upload them all at once (each public at its own slot).
function UploadEarly({ draft, change }: Edit) {
  return (
    <div className="card mt-4">
      <Row
        label="Schedule and upload everything now"
        hint="Every approved Short gets its slot (up to two weeks out) and uploads right away, private until then, so nothing waits on this PC. Once uploaded, cancel it in YouTube Studio."
      >
        <Toggle
          on={draft.posting.uploadEarly}
          label="Schedule and upload everything now"
          onChange={(uploadEarly) =>
            change((d) => ({ ...d, posting: { ...d.posting, uploadEarly } }))
          }
        />
      </Row>
    </div>
  );
}

export function PostingSection({
  paused,
  edit,
}: {
  readonly paused: boolean;
  readonly edit: Edit;
}) {
  return (
    <Section id="posting">
      <PostingSwitch paused={paused} />
      <PostingTimes {...edit} />
      <UploadEarly {...edit} />
    </Section>
  );
}

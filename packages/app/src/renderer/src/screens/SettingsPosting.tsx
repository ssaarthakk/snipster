import type { Settings } from '@snipster/shared';
import { useState } from 'react';
import { Button, ErrorText, Field, inputClass } from '../components/ui.tsx';
import { errorText, updateSettings } from '../lib/use-load.ts';

type Posting = Settings['posting'];
type Autonomy = Settings['autonomy'];

// For an American audience from India (IST): 21:30, 02:30 and 06:30 are noon, 5 PM and 9 PM in
// New York while US daylight saving time is on.
const PRESETS: readonly [label: string, slots: string[]][] = [
  ['1 a day', ['06:30']],
  ['2 a day', ['02:30', '06:30']],
  ['3 a day', ['02:30', '06:30', '21:30']],
];

// Unique and in time order: two posts at the same minute would take the same slot.
const tidy = (slots: string[]) => [...new Set(slots)].sort();

function SlotList({
  slots,
  onChange,
}: {
  readonly slots: string[];
  readonly onChange: (slots: string[]) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {slots.map((slot) => (
        <div key={slot} className="flex items-center gap-1">
          <input
            className={`${inputClass} w-28`}
            type="time"
            value={slot}
            onChange={(e) => onChange(tidy(slots.map((s) => (s === slot ? e.target.value : s))))}
          />
          <Button onClick={() => onChange(slots.filter((s) => s !== slot))}>✕</Button>
        </div>
      ))}
      {slots.length < 6 && (
        <Button onClick={() => onChange(tidy([...slots, '21:00']))}>Add a time</Button>
      )}
    </div>
  );
}

// The one place posting is turned on or off (the kill switch). Saved at once, not with the form.
export function PostingSwitch({ initial }: { readonly initial: boolean }) {
  const [paused, setPaused] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const toggle = async () => {
    try {
      const saved = await updateSettings((current) => ({
        ...current,
        posting: { ...current.posting, paused: !paused },
      }));
      setPaused(saved.posting.paused);
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
  };
  const tone = paused ? 'border-amber-700 bg-amber-950/40' : 'border-emerald-700 bg-emerald-950/40';
  return (
    <section className={`space-y-2 rounded-lg border p-4 ${tone}`}>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="flex-1 font-medium">Posting to YouTube is {paused ? 'paused' : 'on'}</h2>
        <Button tone={paused ? 'good' : 'bad'} onClick={() => void toggle()}>
          {paused ? 'Turn posting on' : 'Pause posting'}
        </Button>
      </div>
      <p className="text-neutral-300 text-sm">
        {paused
          ? 'Nothing is uploaded. Shorts are still made overnight and wait in Clips; they are scheduled once you turn posting on.'
          : 'Shorts the safety check passes (and ones you approve) are uploaded a day ahead and go public at your posting times below.'}
      </p>
      <ErrorText message={error} />
    </section>
  );
}

// When Shorts go public: one post per channel at each slot (your local time).
export function PostingSettings({
  value,
  onChange,
}: {
  readonly value: Posting;
  readonly onChange: (value: Posting) => void;
}) {
  return (
    <section className="space-y-3">
      <h2 className="text-neutral-400 text-xs uppercase tracking-wide">Posting times</h2>
      <p className="text-neutral-400 text-sm">
        Each time is one post per channel per day ({value.slots.length} a day now), in your local
        time. The presets aim at US viewers: 21:30, 02:30 and 06:30 here are noon, 5 PM and 9 PM in
        New York. Your PC doesn't need to be on then: each Short is uploaded a day ahead.
      </p>
      <SlotList slots={value.slots} onChange={(slots) => onChange({ ...value, slots })} />
      <div className="flex gap-2">
        {PRESETS.map(([label, slots]) => (
          <Button key={label} onClick={() => onChange({ ...value, slots })}>
            {label}
          </Button>
        ))}
      </div>
    </section>
  );
}

// Streams found by themselves are clipped only in this window (a job you start runs at once).
export function NightlyWindow({
  value,
  onChange,
}: {
  readonly value: Autonomy;
  readonly onChange: (value: Autonomy) => void;
}) {
  return (
    <section className="space-y-3">
      <h2 className="text-neutral-400 text-xs uppercase tracking-wide">Nightly window</h2>
      <p className="text-neutral-400 text-sm">
        Streams Snipster finds by itself are clipped only between these times, so the PC is free
        during the day. Turn autonomous mode on from Home.
      </p>
      <div className="grid w-[40rem] grid-cols-4 gap-3">
        <Field label="From">
          <input
            className={inputClass}
            type="time"
            value={value.windowStart}
            onChange={(e) => onChange({ ...value, windowStart: e.target.value })}
          />
        </Field>
        <Field label="Check sources every (hours)">
          <input
            className={inputClass}
            type="number"
            min={1}
            max={24}
            value={value.checkEveryHours}
            onChange={(e) => onChange({ ...value, checkEveryHours: Number(e.target.value) })}
          />
        </Field>
        <Field label="Found streams per channel, per night">
          <input
            className={inputClass}
            type="number"
            min={1}
            max={10}
            value={value.jobsPerNight}
            onChange={(e) => onChange({ ...value, jobsPerNight: Number(e.target.value) })}
          />
        </Field>
        <Field label="Until">
          <input
            className={inputClass}
            type="time"
            value={value.windowEnd}
            onChange={(e) => onChange({ ...value, windowEnd: e.target.value })}
          />
        </Field>
      </div>
    </section>
  );
}

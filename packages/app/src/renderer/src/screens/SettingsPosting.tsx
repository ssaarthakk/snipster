import type { Settings } from '@snipster/shared';
import { Button, Field, inputClass } from '../components/ui.tsx';

type Posting = Settings['posting'];
type Autonomy = Settings['autonomy'];

const PRESETS: readonly [label: string, slots: string[]][] = [
  ['1 a day', ['18:00']],
  ['2 a day', ['12:00', '19:00']],
  ['3 a day', ['10:00', '15:00', '20:00']],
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
        Each time is one post per channel per day ({value.slots.length} a day now). Pause posting
        from Posts or the tray.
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
        <Field label="Found streams per night">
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

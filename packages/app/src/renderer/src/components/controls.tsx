// Form controls: an on/off switch, a segmented control and a number stepper.
import { Icon, type IconName } from './icons.tsx';

export function Toggle({
  on,
  label,
  onChange,
  disabled = false,
}: {
  readonly on: boolean;
  readonly label: string;
  readonly onChange: (on: boolean) => void;
  readonly disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative inline-flex h-[22px] w-[38px] shrink-0 rounded-full shadow-[inset_0_0_0_.5px_rgb(0_0_0/.25)] transition-colors duration-200 disabled:opacity-40 ${on ? 'bg-accent' : 'bg-fg/16'}`}
    >
      <span
        className={`absolute top-[2px] left-[2px] size-[18px] rounded-full bg-white shadow-[0_1px_2px_rgb(0_0_0/.35),0_0_0_.5px_rgb(0_0_0/.08)] transition-transform duration-200 ease-[cubic-bezier(.3,1.4,.5,1)] ${on ? 'translate-x-4' : ''}`}
      />
    </button>
  );
}

type Option<T extends string> = readonly [value: T, label: string, icon?: IconName];

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  readonly options: readonly Option<T>[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly label: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="inline-flex shrink-0 rounded-[8px] bg-fg/7 p-[2px] shadow-[inset_0_0_0_.5px_var(--color-line)]"
    >
      {options.map(([option, text, icon]) => (
        <button
          key={option}
          type="button"
          role="tab"
          aria-selected={option === value}
          onClick={() => onChange(option)}
          className={`inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-[6px] px-3 font-medium text-[12.5px] transition-colors ${option === value ? 'btn-shadow bg-seg-on text-fg' : 'text-fg2 hover:text-fg'}`}
        >
          {icon && <Icon name={icon} className="size-3.5" />}
          {text}
        </button>
      ))}
    </div>
  );
}

export function Stepper({
  value,
  min,
  max,
  label,
  onChange,
}: {
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly label: string;
  readonly onChange: (value: number) => void;
}) {
  const step = (by: number) => onChange(Math.min(max, Math.max(min, value + by)));
  const button =
    'inline-flex size-[30px] items-center justify-center text-fg2 hover:text-fg disabled:opacity-30';
  return (
    <div className="inline-flex items-center rounded-[7px] bg-fg/6 shadow-[inset_0_0_0_.5px_var(--color-line-strong)]">
      <button
        type="button"
        className={button}
        aria-label={`Fewer ${label}`}
        disabled={value <= min}
        onClick={() => step(-1)}
      >
        <Icon name="minus" className="size-3.5" />
      </button>
      <output className="tnum w-8 text-center font-medium" aria-label={label}>
        {value}
      </output>
      <button
        type="button"
        className={button}
        aria-label={`More ${label}`}
        disabled={value >= max}
        onClick={() => step(1)}
      >
        <Icon name="plus" className="size-3.5" />
      </button>
    </div>
  );
}

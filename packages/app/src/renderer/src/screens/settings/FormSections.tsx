// Automation, Claude models, Output and App: the settings saved with the form (autonomous mode and
// the theme apply at once).
import { type ClaudeStep, EFFORTS, type StepModel } from '@snipster/shared';
import { useState } from 'react';
import { AutonomyToggle } from '../../components/autonomy-toggle.tsx';
import { Segmented, Stepper, Toggle } from '../../components/controls.tsx';
import { capital } from '../../lib/text.ts';
import { applyTheme, readTheme, type Theme } from '../../lib/theme.ts';
import { About } from './About.tsx';
import { FormatMix } from './FormatMix.tsx';
import { LiveClips } from './LiveClips.tsx';
import { type Edit, Row, Section } from './parts.tsx';

type Autonomy = Edit['draft']['autonomy'];

function NightlyWindow({
  autonomy,
  set,
}: {
  readonly autonomy: Autonomy;
  readonly set: (change: Partial<Autonomy>) => void;
}) {
  return (
    <Row
      label="Nightly window"
      hint="Streams Snipster finds by itself are clipped only inside this window."
    >
      <div className="flex items-center gap-2">
        <input
          type="time"
          aria-label="From"
          className="field tnum !w-[118px]"
          value={autonomy.windowStart}
          onChange={(e) => set({ windowStart: e.target.value })}
        />
        <span className="text-fg3">to</span>
        <input
          type="time"
          aria-label="Until"
          className="field tnum !w-[118px]"
          value={autonomy.windowEnd}
          onChange={(e) => set({ windowEnd: e.target.value })}
        />
      </div>
    </Row>
  );
}

// Title words are kept as typed (split on commas); the daemon tidies them when it saves.
function FocusGame({
  autonomy,
  set,
}: {
  readonly autonomy: Autonomy;
  readonly set: (change: Partial<Autonomy>) => void;
}) {
  const focus = autonomy.focusGame;
  const change = (part: Partial<typeof focus>) => set({ focusGame: { ...focus, ...part } });
  return (
    <>
      <Row
        label="Focus game"
        hint="Streams of this game are clipped before all others. Twitch name, then title words, comma-separated. Empty: off."
      >
        <div className="flex items-center gap-2">
          <input
            aria-label="Twitch game name"
            placeholder="Grand Theft Auto VI"
            className="field !w-[180px]"
            value={focus.twitchName}
            onChange={(e) => change({ twitchName: e.target.value })}
          />
          <input
            aria-label="Title words"
            placeholder="gta 6, gta vi"
            className="field !w-[180px]"
            value={focus.titleWords.join(',')}
            onChange={(e) => change({ titleWords: e.target.value.split(',') })}
          />
        </div>
      </Row>
      <Row
        label="Only this game"
        hint="Streams of other games are never clipped. Off while no focus game is set."
      >
        <Toggle on={focus.only} label="Only this game" onChange={(only) => change({ only })} />
      </Row>
    </>
  );
}

export function AutomationSection({
  enabled,
  edit,
}: {
  readonly enabled: boolean;
  readonly edit: Edit;
}) {
  const a = edit.draft.autonomy;
  const set = (change: Partial<Autonomy>) =>
    edit.change((d) => ({ ...d, autonomy: { ...d.autonomy, ...change } }));
  return (
    <Section id="automation" title="Automation">
      <div className="card">
        <Row
          label="Autonomous mode"
          hint="Find new streams on your allowed sources and clip them overnight."
        >
          <AutonomyToggle enabled={enabled} />
        </Row>
        <NightlyWindow autonomy={a} set={set} />
        <Row label="Check sources every" hint="Hours between checks for new streams.">
          <div className="flex items-center gap-2">
            <Stepper
              value={a.checkEveryHours}
              min={1}
              max={24}
              label="hours between checks"
              onChange={(checkEveryHours) => set({ checkEveryHours })}
            />
            <span className="w-10 text-[13px] text-fg2">hours</span>
          </div>
        </Row>
        <Row
          label="Streams per channel, per night"
          hint="Found streams clipped for each channel. Links you clip yourself don’t count."
        >
          <Stepper
            value={a.jobsPerNight}
            min={1}
            max={10}
            label="streams per night"
            onChange={(jobsPerNight) => set({ jobsPerNight })}
          />
        </Row>
        <FocusGame autonomy={a} set={set} />
        <FormatMix mix={a.formatMix} set={(formatMix) => set({ formatMix })} />
        <LiveClips live={edit.draft.live} set={(live) => edit.change((d) => ({ ...d, live }))} />
      </div>
    </Section>
  );
}

const STEPS: readonly [ClaudeStep, string][] = [
  ['discover', 'Find moments'],
  ['rank', 'Rank moments'],
  ['design', 'Edit each Short'],
  ['review', 'Visual review'],
  ['judge', 'Safety check'],
];

const COLUMNS = 'grid-cols-[1fr_220px_150px]';

function ModelRow({
  label,
  value,
  onChange,
}: {
  readonly label: string;
  readonly value: StepModel;
  readonly onChange: (value: StepModel) => void;
}) {
  return (
    <div
      className={`grid ${COLUMNS} items-center gap-4 border-line border-b px-5 py-3 last:border-0`}
    >
      <span className="font-medium">{label}</span>
      <input
        className="field font-mono !text-[13px]"
        list="models"
        aria-label={`${label} model`}
        value={value.model}
        onChange={(e) => onChange({ ...value, model: e.target.value })}
      />
      <select
        className="field"
        aria-label={`${label} effort`}
        value={value.effort}
        onChange={(e) =>
          onChange({ ...value, effort: EFFORTS.find((x) => x === e.target.value) ?? value.effort })
        }
      >
        {EFFORTS.map((effort) => (
          <option key={effort} value={effort}>
            {capital(effort)}
          </option>
        ))}
      </select>
    </div>
  );
}

export function ModelsSection({ draft, change }: Edit) {
  return (
    <Section id="models" title="Claude models">
      <datalist id="models">
        <option value="opus" />
        <option value="sonnet" />
        <option value="haiku" />
      </datalist>
      <div className="card overflow-hidden">
        <div
          className={`grid ${COLUMNS} gap-4 border-line border-b px-5 py-2.5 text-[12px] text-fg3`}
        >
          <span>Step</span>
          <span>Model</span>
          <span>Effort</span>
        </div>
        {STEPS.map(([step, label]) => (
          <ModelRow
            key={step}
            label={label}
            value={draft.models[step]}
            onChange={(value) => change((d) => ({ ...d, models: { ...d.models, [step]: value } }))}
          />
        ))}
      </div>
    </Section>
  );
}

export function OutputSection({ draft, change }: Edit) {
  return (
    <Section id="output" title="Output">
      <div className="card">
        <Row
          label="Shorts per video, at most"
          hint="Only moments graded strong become Shorts, so a dull stream gives fewer or none. This caps a wild one."
        >
          <Stepper
            value={draft.shortsPerVideo}
            min={1}
            max={12}
            label="Shorts per video"
            onChange={(shortsPerVideo) => change((d) => ({ ...d, shortsPerVideo }))}
          />
        </Row>
        <Row
          label="Posts per video"
          hint="How many of those the safety check may post, so one stream doesn't flood a channel. The rest wait for you in Review."
        >
          <Stepper
            value={draft.postsPerVideo}
            min={0}
            max={12}
            label="posts per video"
            onChange={(postsPerVideo) => change((d) => ({ ...d, postsPerVideo }))}
          />
        </Row>
      </div>
    </Section>
  );
}

export function AppSection({ draft, change }: Edit) {
  const [theme, setTheme] = useState<Theme>(readTheme);
  const pick = (next: Theme) => {
    applyTheme(next);
    setTheme(next);
  };
  return (
    <Section id="app" title="App">
      <div className="card">
        <Row
          label="Start at login"
          hint="Run Snipster in the background when Windows starts, so posting and overnight clipping go on."
        >
          <Toggle
            on={draft.startAtLogin}
            label="Start at login"
            onChange={(startAtLogin) => change((d) => ({ ...d, startAtLogin }))}
          />
        </Row>
        <Row label="Theme" hint="Dark is the default.">
          <Segmented
            label="Theme"
            value={theme}
            onChange={pick}
            options={[
              ['dark', 'Dark', 'moon'],
              ['light', 'Light', 'sun'],
            ]}
          />
        </Row>
        <About />
      </div>
    </Section>
  );
}

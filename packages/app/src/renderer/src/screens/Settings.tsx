import {
  type Settings as AppSettings,
  type ClaudeStep,
  EFFORTS,
  type StepModel,
} from '@snipster/shared';
import { useState } from 'react';
import { Button, ErrorText, Field, inputClass, Loaded } from '../components/ui.tsx';
import { errorText, updateSettings, useLoad } from '../lib/use-load.ts';
import { NightlyWindow, PostingSettings, PostingSwitch } from './SettingsPosting.tsx';

const STEPS: readonly [ClaudeStep, string][] = [
  ['discover', 'Find moments (3 passes over the transcript)'],
  ['rank', 'Rank moments'],
  ['design', 'Edit each Short'],
  ['review', 'Visual review'],
  ['judge', 'Safety gate'],
];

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
    <div className="grid grid-cols-[1fr_10rem_8rem] items-center gap-3">
      <span className="text-sm">{label}</span>
      <input
        className={inputClass}
        list="models"
        value={value.model}
        onChange={(e) => onChange({ ...value, model: e.target.value })}
      />
      <select
        className={inputClass}
        value={value.effort}
        onChange={(e) =>
          onChange({ ...value, effort: EFFORTS.find((x) => x === e.target.value) ?? value.effort })
        }
      >
        {EFFORTS.map((effort) => (
          <option key={effort}>{effort}</option>
        ))}
      </select>
    </div>
  );
}

function SettingsForm({ initial }: { readonly initial: AppSettings }) {
  const [settings, setSettings] = useState(initial);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    try {
      // The posting switch (above) and autonomous mode (Home) save at once: keep their latest.
      const saved = await updateSettings((current) => ({
        ...settings,
        posting: { ...settings.posting, paused: current.posting.paused },
        autonomy: { ...settings.autonomy, enabled: current.autonomy.enabled },
      }));
      setSettings(saved);
      setStatus('Saved. New jobs and the next posting run use these settings.');
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
  };
  const count = (key: 'shortsPerVideo' | 'postsPerVideo') => (
    <input
      className={inputClass}
      type="number"
      min={key === 'postsPerVideo' ? 0 : 1}
      max={12}
      value={settings[key]}
      onChange={(e) => setSettings({ ...settings, [key]: Number(e.target.value) })}
    />
  );
  return (
    <div className="max-w-3xl space-y-6">
      <PostingSwitch initial={initial.posting.paused} />
      <datalist id="models">
        <option value="opus" />
        <option value="sonnet" />
        <option value="haiku" />
      </datalist>
      <section className="space-y-2">
        <h2 className="text-neutral-400 text-xs uppercase tracking-wide">
          Claude model and effort per step
        </h2>
        {STEPS.map(([step, label]) => (
          <ModelRow
            key={step}
            label={label}
            value={settings.models[step]}
            onChange={(value) =>
              setSettings({ ...settings, models: { ...settings.models, [step]: value } })
            }
          />
        ))}
      </section>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Shorts per video">{count('shortsPerVideo')}</Field>
        <Field label="Posts per video (the rest wait on hold)">{count('postsPerVideo')}</Field>
      </div>
      <PostingSettings
        value={settings.posting}
        onChange={(posting) => setSettings({ ...settings, posting })}
      />
      <NightlyWindow
        value={settings.autonomy}
        onChange={(autonomy) => setSettings({ ...settings, autonomy })}
      />
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={settings.startAtLogin}
          onChange={(e) => setSettings({ ...settings, startAtLogin: e.target.checked })}
        />
        Start Snipster in the background when I sign in to Windows (posting, source checks and
        overnight clipping go on after a restart, without opening the app)
      </label>
      <Button tone="primary" onClick={() => void save()}>
        Save settings
      </Button>
      {status && <p className="text-emerald-300 text-sm">{status}</p>}
      <ErrorText message={error} />
    </div>
  );
}

const fetchSettings = () => window.api.settings();

export function Settings() {
  const { load } = useLoad(fetchSettings);
  return <Loaded load={load}>{(settings) => <SettingsForm initial={settings} />}</Loaded>;
}

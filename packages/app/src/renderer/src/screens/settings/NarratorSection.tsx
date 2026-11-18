// Narrator (16a): a narrator over each Short, in one voice Breeze TTS designs once. "Narrate Shorts"
// saves with the form; designing and picking a voice apply at once.
import type { VoiceState } from '@snipster/shared';
import { useEffect, useState } from 'react';
import { Toggle } from '../../components/controls.tsx';
import { useRun } from '../../components/toast.tsx';
import { Badge, Button, ErrorText } from '../../components/ui.tsx';
import { loaded, useLoad } from '../../lib/use-load.ts';
import { type Edit, Row, Section } from './parts.tsx';

const fetchVoice = () => window.api.voice();
const POLL_MS = 5000;

function Candidate({
  n,
  picked,
  version,
  onPick,
}: {
  readonly n: number;
  readonly picked: boolean;
  readonly version: number;
  readonly onPick: () => void;
}) {
  return (
    <div className="flex items-center gap-3 border-line border-b px-5 py-3 last:border-0">
      <span className="w-[70px] font-medium text-[13px]">Voice {n}</span>
      {/* The version busts the cache after a new design reuses the file name. */}
      <audio
        controls
        preload="none"
        className="h-8 flex-1"
        src={`snipster-media://voice/candidates/${n}.flac?v=${version}`}
      >
        <track kind="captions" />
      </audio>
      {picked ? (
        <Badge tone="ok">In use</Badge>
      ) : (
        <Button small onClick={onPick}>
          Use this voice
        </Button>
      )}
    </div>
  );
}

function VoiceRows({
  voice,
  onChange,
}: {
  readonly voice: VoiceState;
  readonly onChange: (v: VoiceState) => void;
}) {
  const run = useRun();
  const [version, setVersion] = useState(0);
  const design = () =>
    run(async () => {
      onChange(await window.api.designVoices());
      setVersion((v) => v + 1);
    }, 'Designing 4 voices: about 25 minutes');
  const pick = (n: number) =>
    run(async () => onChange(await window.api.pickVoice(n)), `Voice ${n} narrates from now on`);
  if (!voice.installed) {
    return (
      <Row
        label="Narrator voice"
        hint="Breeze TTS 2 isn't installed in ComfyUI portable (see System checks), so Shorts get no narrator."
      >
        <span />
      </Row>
    );
  }
  const hint = voice.designing
    ? 'Designing 4 American narrator voices on the graphics card…'
    : voice.picked === null
      ? 'Pick a voice: until then Shorts get no narrator.'
      : 'Every line is spoken in the picked voice. Designing again replaces the 4 candidates.';
  return (
    <>
      <Row label="Narrator voice" hint={hint}>
        <Button small icon="refresh" disabled={voice.designing} onClick={() => void design()}>
          {voice.candidates.length ? 'Design again' : 'Design 4 voices'}
        </Button>
      </Row>
      <ErrorText message={voice.error} />
      {!voice.designing &&
        voice.candidates.map((n) => (
          <Candidate
            key={n}
            n={n}
            picked={voice.picked === n}
            version={version}
            onPick={() => void pick(n)}
          />
        ))}
    </>
  );
}

export function NarratorSection({ draft, change }: Edit) {
  const { load, reload, set } = useLoad(fetchVoice);
  const voice = loaded(load);
  const designing = voice?.designing === true;
  // Designing runs in the daemon for minutes: look again until it's done.
  useEffect(() => {
    if (!designing) {
      return;
    }
    const timer = setInterval(() => void reload(), POLL_MS);
    return () => clearInterval(timer);
  }, [designing, reload]);
  return (
    <Section id="narrator" title="Narrator">
      <div className="card">
        <Row
          label="Narrate Shorts"
          hint="A narrator sets up the moment, speaks in its quiet beats and calls out the end; the stream ducks under the voice."
        >
          <Toggle
            on={draft.narration.enabled}
            label="Narrate Shorts"
            onChange={(enabled) => change((d) => ({ ...d, narration: { enabled } }))}
          />
        </Row>
        {voice ? (
          <VoiceRows voice={voice} onChange={(next) => set(() => next)} />
        ) : (
          <div className="skel m-5 h-10" />
        )}
      </div>
    </Section>
  );
}

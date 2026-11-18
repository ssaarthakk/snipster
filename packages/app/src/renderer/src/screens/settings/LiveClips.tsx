// Settings › Automation › Live clips (15c/15d): focus streams that are live are watched; a chat
// spike is cut and posted at once once the PC has been idle a few minutes.
import type { LiveSettings } from '@snipster/shared';
import { Stepper, Toggle } from '../../components/controls.tsx';
import { Row } from './parts.tsx';

type Props = { readonly live: LiveSettings; readonly set: (live: LiveSettings) => void };

// What this PC can take: recordings at once (download speed) and when live Shorts render.
function LivePc({ live, set }: Props) {
  return (
    <>
      <Row
        label="Run found streams while live"
        hint="Off: while a focus game is live, new streams aren’t looked for and found ones wait."
      >
        <Toggle
          on={live.runFound}
          label="Run found streams while live"
          onChange={(runFound) => set({ ...live, runFound })}
        />
      </Row>
      <Row
        label="Streams recorded at once"
        hint="Biggest audience first. Each takes about 6 Mbps of download; too many and every recording breaks up."
      >
        <Stepper
          value={live.record}
          min={1}
          max={8}
          label="streams recorded"
          onChange={(record) => set({ ...live, record })}
        />
      </Row>
      <Row
        label="Idle minutes before cutting"
        hint="Live Shorts render once the PC has had no input this long."
      >
        <Stepper
          value={live.idleMinutes}
          min={0}
          max={60}
          label="idle minutes"
          onChange={(idleMinutes) => set({ ...live, idleMinutes })}
        />
      </Row>
    </>
  );
}

export function LiveClips({ live, set }: Props) {
  return (
    <>
      <Row
        label="Live clips"
        hint="Watch allowed sources while they stream the focus game; post chat’s big moments at once."
      >
        <Toggle
          on={live.enabled}
          label="Live clips"
          onChange={(enabled) => set({ ...live, enabled })}
        />
      </Row>
      <Row label="Live Shorts per channel, per day" hint="More wait for a normal slot.">
        <Stepper
          value={live.perDay}
          min={0}
          max={10}
          label="live Shorts per day"
          onChange={(perDay) => set({ ...live, perDay })}
        />
      </Row>
      <Row
        label="Chat spike"
        hint="How many times faster than usual chat must run. Lower it if no moments show up."
      >
        <Stepper
          value={Math.round(live.ratio)}
          min={2}
          max={10}
          label="times faster"
          onChange={(ratio) => set({ ...live, ratio })}
        />
      </Row>
      <LivePc live={live} set={set} />
    </>
  );
}

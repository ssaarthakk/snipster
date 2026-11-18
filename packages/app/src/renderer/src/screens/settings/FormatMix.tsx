// Settings › Automation › Format mix (16h): how many twists (reveal or guess) and compilations
// (Top 5 or montage) post per channel each day; singles fill the other slots.
import type { FormatMix as Mix } from '@snipster/shared';
import { Stepper } from '../../components/controls.tsx';
import { Row } from './parts.tsx';

export function FormatMix({ mix, set }: { readonly mix: Mix; readonly set: (mix: Mix) => void }) {
  return (
    <>
      <Row
        label="Twists per channel, per day"
        hint="Reveal and guess Shorts. Two never post in a row."
      >
        <Stepper
          value={mix.twists}
          min={0}
          max={3}
          label="twists per day"
          onChange={(twists) => set({ ...mix, twists })}
        />
      </Row>
      <Row
        label="Compilations per channel, per day"
        hint="A Top 5 or a montage from the week’s Shorts. 0 stops making them."
      >
        <Stepper
          value={mix.compilations}
          min={0}
          max={2}
          label="compilations per day"
          onChange={(compilations) => set({ ...mix, compilations })}
        />
      </Row>
    </>
  );
}

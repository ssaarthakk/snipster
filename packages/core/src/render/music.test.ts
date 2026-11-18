import type { CaptionWord, RenderEdl } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { musicChains, speechSpans } from './music.ts';

const word = (start: number, end: number): CaptionWord => ({
  text: 'w',
  start,
  end,
  lineStart: false,
});

const edlWith = (captions: CaptionWord[], narration: RenderEdl['narration'] = []): RenderEdl => ({
  source: { width: 1920, height: 1080 },
  fps: 30,
  action: false,
  inputs: [{ srcStart: 0, srcEnd: 20 }],
  pieces: [],
  captions,
  hookText: null,
  narration,
  overlays: [],
  durationS: 20,
  thumbnailS: 1,
  meta: { title: 'T', description: '', hashtags: [] },
});

const bed = { file: 'music/phonk.wav', offsetS: 12.5, lufs: -16 };

describe('speechSpans', () => {
  it('does merge words up to half a second apart into one stretch', () => {
    const spans = speechSpans(edlWith([word(1, 1.4), word(1.8, 2.2), word(3, 3.5)]));
    expect(spans).toEqual([
      { start: 1, end: 2.2 },
      { start: 3, end: 3.5 },
    ]);
  });

  it('does count the narrator’s lines as speech', () => {
    const narration = [{ file: 'narration/a.flac', start: 5, durationS: 2 }];
    expect(speechSpans(edlWith([word(1, 1.4)], narration))).toEqual([
      { start: 1, end: 1.4 },
      { start: 5, end: 7 },
    ]);
  });

  it('does close the smallest gaps when there are more than 40 stretches', () => {
    // 45 words 1.5 s apart, except five 1 s gaps: those close.
    const words = Array.from({ length: 45 }, (_, i) =>
      word(2 * i - (i % 9 === 1 ? 0.5 : 0), 2 * i + 0.5),
    );
    const spans = speechSpans(edlWith(words));
    expect(spans).toHaveLength(40);
    expect(spans[0]).toEqual({ start: 0, end: 2.5 });
    expect(spans[1]).toEqual({ start: 4, end: 4.5 });
  });
});

describe('musicChains', () => {
  it('does loop the track from its offset, 18 dB under the stream, ducked under speech', () => {
    const chains = musicChains(edlWith([word(1, 2)]), bed, 3, -20) ?? [];
    expect(chains[0]).toBe(
      '[3:a]atrim=start=12.500:duration=20.000,asetpts=PTS-STARTPTS,' +
        'aresample=48000:async=1:first_pts=0,aformat=channel_layouts=stereo,volume=-22.00dB,' +
        "volume='1-0.749*(min(clip((t-0.750)/0.25,0,1),clip((2.250-t)/0.25,0,1)))':eval=frame," +
        'afade=t=in:d=0.6,afade=t=out:st=18.800:d=1.2[amus]',
    );
    expect(chains[1]).toBe('[acat][amus]amix=inputs=2:normalize=0:duration=first[abed]');
  });

  it('does leave the volume flat when nobody speaks', () => {
    expect(musicChains(edlWith([]), bed, 3, -20)?.[0]).not.toContain("volume='");
  });

  it('does give no bed when the stream measured silent', () => {
    expect(musicChains(edlWith([word(1, 2)]), bed, 3, Number('-inf'))).toBeNull();
  });
});

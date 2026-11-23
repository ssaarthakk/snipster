import type { CaptionWord, Overlay, RenderEdl } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { assTime, buildAss, captionLines } from './captions.ts';

const word = (text: string, start: number, extra: Partial<CaptionWord> = {}): CaptionWord => ({
  text,
  start,
  end: start + 0.3,
  lineStart: false,
  ...extra,
});

const edl = (captions: CaptionWord[], captionY = 1340): RenderEdl => ({
  source: { width: 1920, height: 1080 },
  fps: 30,
  action: false,
  inputs: [{ srcStart: 0, srcEnd: 20 }],
  pieces: [
    {
      input: 0,
      srcStart: 0,
      srcEnd: 20,
      layout: 'single',
      crops: [],
      zoom: 1,
      captionY,
      hookY: 1110,
    },
  ],
  captions,
  hookText: 'He {said} what?',
  narration: [],
  overlays: [],
  durationS: 20,
  thumbnailS: 1,
  meta: { title: 'T', description: '', hashtags: [] },
});

const overlay = (extra: Partial<Overlay>): Overlay => ({
  start: 0,
  end: 25,
  style: 'Slot',
  text: '',
  x: 40,
  y: 520,
  ...extra,
});

describe('captionLines', () => {
  it('does group words into a phrase and start a new line where a sentence starts', () => {
    const lines = captionLines([
      word('A', 0, { lineStart: true }),
      word('toilet', 0.3),
      word('is', 0.6),
      word('a', 0.9),
      word("man's", 1.2),
      word('throne.', 1.5),
      word('Right', 1.8, { lineStart: true }),
    ]);
    expect(lines.map((l) => l.map((w) => w.text))).toEqual([
      ['A', 'toilet', 'is', 'a', "man's", 'throne.'],
      ['Right'],
    ]);
  });

  it('does break a line that would get too long to read', () => {
    const lines = captionLines([
      word('unbelievable', 0),
      word('extraordinary', 0.3),
      word('performances', 0.6),
    ]);
    expect(lines).toHaveLength(2);
  });
});

describe('buildAss captions', () => {
  const ass = buildAss(edl([word('you', 1, { lineStart: true }), word('lied', 1.3)]));

  it('does write one plain white event per line, in natural case', () => {
    expect(ass).toContain(
      'Dialogue: 0,0:00:01.00,0:00:01.75,Caption,,0,0,0,,{\\an5\\pos(540,1340)}you lied',
    );
  });

  it('does keep natural case and no highlight on an action Short', () => {
    const action = {
      ...edl([word('you', 1, { lineStart: true }), word('lied', 1.3)]),
      action: true,
    };
    const out = buildAss(action);
    expect(out).toContain('}you lied');
    expect(out).not.toContain('\\c&H0000D4FF');
    expect(out).not.toContain('\\fscx');
  });

  it('does end a line where the next one starts when they are close', () => {
    const quick = buildAss(
      edl([
        word('still', 1, { lineStart: true }),
        word('sleepy.', 1.3),
        word('No', 1.65, { lineStart: true }),
      ]),
    );
    // "sleepy." ends at 1.60 + 0.15 hold, but the next line starts at 1.65.
    expect(quick).toContain('0:00:01.00,0:00:01.65,Caption');
  });

  it('does place captions at the height that keeps them off the faces of the layout', () => {
    expect(buildAss(edl([word('hi', 0, { lineStart: true })], 1190))).toContain('\\pos(540,1190)');
  });

  it('does draw captions and the hook without a box', () => {
    // BorderStyle (16th field) 1 is outline and shadow; 3 would be a box.
    expect(ass).toMatch(/Style: Caption,Montserrat ExtraBold,(?:[^,]*,){13}1,/);
    expect(ass).toMatch(/Style: Hook,Montserrat ExtraBold,(?:[^,]*,){13}1,/);
  });
});

describe('buildAss hook', () => {
  it('does show the hook for the whole Short, centred where the reframer put it, without override characters', () => {
    expect(buildAss(edl([]))).toContain(
      'Dialogue: 0,0:00:00.00,0:00:20.00,Hook,,0,0,0,,{\\an5\\pos(540,1110)}He said what?',
    );
  });

  it('does show the design’s white words in white, whatever their case and punctuation', () => {
    const tokyo = { ...edl([]), hookText: 'Tokyo radio at 5 AM!', hookWhite: ['Radio', 'am'] };
    expect(buildAss(tokyo)).toContain(
      '}Tokyo {\\c&HFFFFFF&}radio{\\r} at 5 {\\c&HFFFFFF&}AM!{\\r}',
    );
  });

  it('does follow each piece’s hook height', () => {
    const base = edl([]);
    const pieces = [
      { ...base.pieces[0], srcEnd: 8, hookY: 960 },
      { ...base.pieces[0], srcStart: 8, hookY: 1110 },
    ];
    const ass = buildAss({ ...base, pieces } as RenderEdl);
    expect(ass).toContain('0:00:00.00,0:00:08.00,Hook,,0,0,0,,{\\an5\\pos(540,960)}');
    expect(ass).toContain('0:00:08.00,0:00:20.00,Hook,,0,0,0,,{\\an5\\pos(540,1110)}');
  });

  it('does ask what happens next over a guess’s frozen frame in place of the hook', () => {
    const base = edl([]);
    const pieces = [
      { ...base.pieces[0], srcEnd: 8, freezeS: 2 },
      { ...base.pieces[0], srcStart: 8 },
    ];
    const ass = buildAss({ ...base, pieces } as RenderEdl);
    expect(ass).toContain('0:00:00.00,0:00:08.00,Hook,,0,0,0,,{\\an5\\pos(540,1110)}He said what?');
    expect(ass).toContain(
      'Dialogue: 0,0:00:08.00,0:00:10.00,Hook,,0,0,0,,{\\an5\\pos(540,1110)}What happens next?',
    );
    expect(ass).toContain('0:00:10.00,0:00:22.00,Hook,,0,0,0,,{\\an5\\pos(540,1110)}He said what?');
  });

  it('does leave the hook out when the design gave none', () => {
    const plain = { ...edl([word('hi', 0, { lineStart: true })]), hookText: null };
    expect(buildAss(plain)).not.toContain(',Hook,');
  });
});

describe('buildAss overlays', () => {
  const withOverlays = (overlays: Overlay[]) => buildAss({ ...edl([]), hookText: null, overlays });

  it('does draw a top-three slot’s number big and its label in the rank’s colour, in natural case', () => {
    const ass = withOverlays([overlay({ rank: 1, text: 'So satisfying' })]);
    expect(ass).toContain('{\\pos(40,520)}{\\c&H004CC9F2&\\fs72}1.{\\fs44} So satisfying');
  });

  it('does draw a lower slot in white, with only its number before its clip', () => {
    const ass = withOverlays([overlay({ rank: 5, text: '' })]);
    expect(ass).toContain('{\\pos(40,520)}{\\c&HFFFFFF&\\fs72}5.{\\fs44}\n');
  });

  it('does colour the title’s accent word red, in natural case', () => {
    const title = overlay({
      style: 'Title',
      text: 'Ranking Real Spiderman ASMR',
      accent: 'spiderman',
    });
    expect(withOverlays([title])).toContain(
      '}Ranking Real {\\c&H002020E0&}Spiderman{\\c&HFFFFFF&} ASMR',
    );
  });

  it('does keep the reaction box in uppercase', () => {
    expect(withOverlays([overlay({ style: 'Box', text: 'no way' })])).toContain('}NO WAY');
  });
});

describe('assTime', () => {
  it('does format centiseconds', () => {
    expect(assTime(3725.456)).toBe('1:02:05.46');
  });
});

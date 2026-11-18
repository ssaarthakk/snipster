import type { CaptionWord, RenderEdl } from '@snipster/shared';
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
      hookY: 1060,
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

describe('captionLines', () => {
  it('groups up to three words and starts a new line where a sentence starts', () => {
    const lines = captionLines([
      word('I', 0, { lineStart: true }),
      word('never', 0.3),
      word('quit.', 0.6),
      word('Ever', 0.9),
      word('again', 1.2, { lineStart: true }),
    ]);
    expect(lines.map((l) => l.map((w) => w.text))).toEqual([
      ['I', 'never', 'quit.'],
      ['Ever'],
      ['again'],
    ]);
  });

  it('breaks a line that would get too long to read', () => {
    const lines = captionLines([word('unbelievable', 0), word('extraordinary', 0.3)]);
    expect(lines).toHaveLength(2);
  });
});

describe('buildAss', () => {
  const ass = buildAss(edl([word('you', 1, { lineStart: true }), word('lied', 1.3)]));

  it('shows the hook text for the first 3 s on the chest of a single speaker, without override characters', () => {
    expect(ass).toContain(
      'Dialogue: 0,0:00:00.00,0:00:03.00,Hook,,0,0,0,,{\\an8\\pos(540,1060)}HE SAID WHAT?',
    );
  });

  it('does ask what happens next over a guess’s frozen frame', () => {
    const base = edl([]);
    const pieces = [
      { ...base.pieces[0], srcEnd: 8, freezeS: 2 },
      { ...base.pieces[0], srcStart: 8 },
    ];
    const ass = buildAss({ ...base, hookText: null, pieces } as RenderEdl);
    expect(ass).toContain(
      'Dialogue: 0,0:00:08.00,0:00:10.00,Hook,,0,0,0,,{\\an8\\pos(540,1060)}WHAT HAPPENS NEXT?',
    );
  });

  it('writes one event per spoken word, highlighting only that word, in natural case', () => {
    expect(ass).toContain(
      'Dialogue: 0,0:00:01.00,0:00:01.30,Caption,,0,0,0,,{\\an5\\pos(540,1340)}{\\c&H0000D4FF&}you{\\r} lied',
    );
    expect(ass).toContain('0:00:01.30,0:00:01.75,Caption');
  });

  it('never shows two caption lines at once', () => {
    const quick = buildAss(
      edl([
        word('still', 1, { lineStart: true }),
        word('sleepy.', 1.3),
        word('No', 1.65, { lineStart: true }),
      ]),
    );
    // "sleepy." ends at 1.60 + 0.15 hold, but the next line starts at 1.65.
    expect(quick).toContain('0:00:01.30,0:00:01.65,Caption');
  });

  it('places captions at the height that keeps them off the faces of the layout', () => {
    expect(buildAss(edl([word('hi', 0, { lineStart: true })], 960))).toContain('\\pos(540,960)');
  });

  it('pops the spoken word of an action Short and writes its captions in uppercase', () => {
    const action = {
      ...edl([word('you', 1, { lineStart: true }), word('lied', 1.3)]),
      action: true,
    };
    expect(buildAss(action)).toContain(
      '{\\an5\\pos(540,1340)}{\\c&H0000D4FF&\\fscx90\\fscy90\\t(0,110,\\fscx108\\fscy108)}YOU{\\r} LIED',
    );
  });

  it('keeps the clean style on talking Shorts', () => {
    expect(ass).not.toContain('\\fscx');
  });

  it('uses the bundled font', () => {
    expect(ass).toContain('Style: Caption,Montserrat ExtraBold,');
  });
});

describe('assTime', () => {
  it('formats centiseconds', () => {
    expect(assTime(3725.456)).toBe('1:02:05.46');
  });
});

describe('title text', () => {
  it('leaves the title text out when the design gave none', () => {
    const plain = { ...edl([word('hi', 0, { lineStart: true })]), hookText: null };
    expect(buildAss(plain)).not.toContain(',Hook,');
  });
});

describe('hook position', () => {
  it('puts the hook where the reframer placed it for the opening shot', () => {
    const opening = edl([word('hi', 0, { lineStart: true })], 960);
    const pieces = opening.pieces.map((p) => ({ ...p, hookY: 150 }));
    expect(buildAss({ ...opening, pieces })).toContain('{\\an8\\pos(540,150)}HE SAID WHAT?');
  });
});

import type { EdlIntent, Word } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { coveredBy, logTail, shortSpan } from './inspect.ts';

// Word i runs from i*10 to i*10+5 s.
const words: Word[] = Array.from({ length: 100 }, (_, index) => ({
  index,
  text: 'w',
  start: index * 10,
  end: index * 10 + 5,
  confidence: 1,
  speaker: 'S0',
}));

const intent = (hook: EdlIntent['hook'], segments: EdlIntent['segments']): EdlIntent => ({
  skip: null,
  hook,
  segments,
  hookOptions: [],
  format: 'single' as const,
  freezeAt: null,
  hookText: null,
  keepPauses: [],
  meta: { title: 't', description: '', hashtags: [] },
  thumbnailWord: 0,
  narration: [],
  why: '',
});

const sections = [
  { file: 'video/00.mp4', start: 0, end: 300 },
  { file: 'video/01.mp4', start: 500, end: 900 },
];

describe('shortSpan', () => {
  it('spans from the earliest to the latest word, hook included', () => {
    const span = shortSpan(intent({ from: 80, to: 82 }, [{ from: 50, to: 55 }]), words);
    expect(span).toEqual({ start: 500, end: 825 });
  });
});

describe('coveredBy', () => {
  it('names the one file holding the whole span', () => {
    expect(coveredBy(sections, 510, 800)).toBe('video/01.mp4');
  });

  it('gives null when the span runs past a file’s end', () => {
    expect(coveredBy(sections, 510, 950)).toBeNull();
  });
});

describe('logTail', () => {
  it('keeps the last lines without progress lines', () => {
    const log = ['▶ faces started', 'faces: stage=faces seconds=60', '✓ faces finished', ''].join(
      '\n',
    );
    expect(logTail(log)).toEqual(['▶ faces started', '✓ faces finished']);
  });
});

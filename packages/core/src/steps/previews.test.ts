import { describe, expect, it } from 'vitest';
import { previewArgs } from './previews.ts';

describe('previewArgs', () => {
  it('seeks each span with padding and concatenates them into one 720p file', () => {
    const args = previewArgs(
      [
        { start: 10, end: 20 },
        { start: 0.1, end: 5 },
      ],
      'previews/c01.mp4',
    );
    expect(args.join(' ')).toContain(
      '-ss 9.750 -t 10.500 -i source.mp4 -ss 0.000 -t 5.250 -i source.mp4',
    );
    expect(args).toContain(
      '[0:v:0][0:a:0][1:v:0][1:a:0]concat=n=2:v=1:a=1[c][a];[c]scale=-2:720[v]',
    );
    expect(args.at(-1)).toBe('previews/c01.mp4');
  });
});

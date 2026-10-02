import { describe, expect, it } from 'vitest';
import { localTime } from './log-line.ts';

describe('localTime', () => {
  it('shows a log line’s UTC timestamp as local time of day', () => {
    const at = new Date('2026-10-01T21:07:46.000Z');
    expect(localTime('2026-10-01T21:07:46.000Z ✓ transcribe finished in 8 min')).toBe(
      `${at.toLocaleTimeString()} ✓ transcribe finished in 8 min`,
    );
  });

  it('leaves a line without a timestamp as it is', () => {
    expect(localTime('plain line')).toBe('plain line');
  });
});

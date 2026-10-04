import { describe, expect, it } from 'vitest';
import { capital, formatBytes } from './text.ts';

describe('formatBytes', () => {
  it('uses GB from one gigabyte, MB below it', () => {
    expect(formatBytes(12.34e9)).toBe('12.3 GB');
    expect(formatBytes(224e6)).toBe('224 MB');
    expect(formatBytes(0)).toBe('0 MB');
  });
});

describe('capital', () => {
  it('capitalizes the first letter only', () => {
    expect(capital('vtubers')).toBe('Vtubers');
    expect(capital('')).toBe('');
  });
});

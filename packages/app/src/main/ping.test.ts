import { describe, expect, it } from 'vitest';
import { handlePing } from './ping.ts';

describe('handlePing', () => {
  it('answers pong', () => {
    expect(handlePing()).toBe('pong');
  });
});

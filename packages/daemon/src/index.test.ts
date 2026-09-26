import { describe, expect, it } from 'vitest';
import { DAEMON_NAME } from './index.ts';

describe('daemon', () => {
  it('exposes its service name', () => {
    expect(DAEMON_NAME).toBe('snipster-daemon');
  });
});

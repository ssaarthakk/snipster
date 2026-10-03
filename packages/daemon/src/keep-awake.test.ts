import { describe, expect, it } from 'vitest';
import { keepAwakeArgs } from './keep-awake.ts';

describe('keepAwakeArgs', () => {
  it('asks Windows to keep the system (not the display) awake until PowerShell exits', () => {
    const args = keepAwakeArgs();
    expect(args.slice(0, 2)).toEqual(['-NoProfile', '-NonInteractive']);
    const script = args.at(-1) ?? '';
    expect(script).toContain('SetThreadExecutionState');
    // ES_CONTINUOUS | ES_SYSTEM_REQUIRED
    expect(script).toContain("ToUInt32('80000001', 16)");
  });
});

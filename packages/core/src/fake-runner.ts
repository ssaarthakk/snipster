import type { Runner, RunResult } from './proc.ts';

// Test helper for code that crosses a process boundary: replays results keyed by command line.
// Unrecorded commands fail loudly, like a missing binary would.
export function fakeRunner(recorded: Readonly<Record<string, RunResult>>): Runner {
  return async (command, args) => {
    const key = [command, ...args].join(' ');
    const result = recorded[key];
    if (!result) {
      throw new Error(`No recorded output for: ${key}`);
    }
    return result;
  };
}

export const ok = (stdout: string): RunResult => ({ code: 0, stdout, stderr: '' });

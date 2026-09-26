import { describe, expect, it } from 'vitest';
import type { Runner, RunResult } from './proc.ts';

// Pattern for every test that crosses a process boundary: key recorded results by command line.
function fakeRunner(recorded: Readonly<Record<string, RunResult>>): Runner {
  return async (command, args) => {
    const key = [command, ...args].join(' ');
    const result = recorded[key];
    if (!result) {
      throw new Error(`No recorded output for: ${key}`);
    }
    return result;
  };
}

describe('fake runner pattern', () => {
  it('returns the recorded result when the command matches', async () => {
    const run = fakeRunner({ 'ffprobe -version': { code: 0, stdout: 'ffprobe 7', stderr: '' } });
    await expect(run('ffprobe', ['-version'])).resolves.toMatchObject({ stdout: 'ffprobe 7' });
  });

  it('fails loudly when a command was not recorded', async () => {
    const run = fakeRunner({});
    await expect(run('ffmpeg', ['-i', 'x.mp4'])).rejects.toThrow('ffmpeg -i x.mp4');
  });
});

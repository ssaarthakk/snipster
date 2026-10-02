import { describe, expect, it } from 'vitest';
import type { Runner } from './proc.ts';
import { runWorker } from './worker.ts';

// Replays stdout lines through onLine, like the real process wrapper does.
function worker(lines: string[], code = 0, stderr = '') {
  const calls: string[][] = [];
  const run: Runner = async (command, args, options) => {
    calls.push([command, ...args]);
    for (const line of lines) {
      options?.onLine?.(line);
    }
    return { code, stdout: lines.join('\n'), stderr };
  };
  return { run, calls };
}

const logs: string[] = [];
const ctx = (run: Runner) => ({
  run,
  workerDir: 'worker',
  ytDlp: 'yt-dlp',
  log: (m: string) => logs.push(m),
});

describe('runWorker', () => {
  it('runs the subcommand with the ml group and reports progress lines', async () => {
    const { run, calls } = worker([
      '{"type":"progress","stage":"asr","pct":50}',
      '{"type":"result","file":"asr.json"}',
    ]);
    await runWorker(ctx(run), 'transcribe', ['audio.wav', 'asr.json'], 1000);
    expect(calls[0]).toEqual([
      'uv',
      'run',
      '--directory',
      'worker',
      '--group',
      'ml',
      'snipster-worker',
      'transcribe',
      'audio.wav',
      'asr.json',
    ]);
    expect(logs.at(-1)).toBe('transcribe: stage=asr pct=50');
  });

  it('sends a progress line with a percentage as the step’s progress', async () => {
    const { run } = worker([
      '{"type":"progress","stage":"transcribe","pct":40}',
      '{"type":"progress","stage":"diarize"}',
      '{"type":"result"}',
    ]);
    const updates: [number | null, string][] = [];
    const progress = (fraction: number | null, detail: string) => {
      updates.push([fraction, detail]);
    };
    await runWorker({ ...ctx(run), progress }, 'transcribe', [], 1000);
    expect(updates).toEqual([[0.4, 'transcribe 40%']]);
  });

  it('fails with the message of an error line', async () => {
    const { run } = worker(['{"type":"error","msg":"HF_TOKEN is not set"}'], 1);
    await expect(runWorker(ctx(run), 'diarize', [], 1000)).rejects.toThrow(
      'msg=HF_TOKEN is not set',
    );
  });

  it('fails when the worker exits without a result line', async () => {
    const { run } = worker([], 0);
    await expect(runWorker(ctx(run), 'faces', [], 1000)).rejects.toThrow('worker faces failed');
  });

  it('fails on stdout that is not a worker JSON line', async () => {
    const { run } = worker(['Downloading model…']);
    await expect(runWorker(ctx(run), 'transcribe', [], 1000)).rejects.toThrow();
  });
});

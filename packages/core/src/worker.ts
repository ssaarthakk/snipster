// Runs one snipster-worker subcommand. The worker prints only JSON lines (progress | log | result |
// error); anything else on stdout is a bug in the worker, so it fails the step.
import { WorkerLineSchema } from '@snipster/shared';
import { ProcessError } from './errors.ts';
import type { Runner } from './proc.ts';

export type WorkerContext = {
  readonly run: Runner;
  readonly workerDir: string;
  // yt-dlp executable: a path, or a command name looked up on PATH.
  readonly ytDlp: string;
  readonly log: (message: string) => void;
  // The running step's progress, for the app's queue (fraction null: unknown).
  readonly progress?: (fraction: number | null, detail: string) => void;
};

function describe(line: Record<string, unknown>): string {
  const { type: _type, ...fields } = line;
  return Object.entries(fields)
    .map(([key, value]) => `${key}=${typeof value === 'string' ? value : JSON.stringify(value)}`)
    .join(' ');
}

export async function runWorker(
  ctx: WorkerContext,
  command: string,
  args: readonly string[],
  timeoutMs: number,
): Promise<void> {
  let result = false;
  let error: string | undefined;
  const onLine = (text: string) => {
    if (!text.trim()) {
      return;
    }
    const line = WorkerLineSchema.parse(JSON.parse(text));
    if (line.type === 'result') {
      result = true;
    } else if (line.type === 'error') {
      error = describe(line);
    } else {
      ctx.log(`${command}: ${describe(line)}`);
      if (line.type === 'progress' && typeof line.pct === 'number') {
        ctx.progress?.(line.pct / 100, `${command} ${line.pct}%`);
      }
    }
  };
  const uvArgs = ['run', '--directory', ctx.workerDir, '--group', 'ml', 'snipster-worker'];
  const outcome = await ctx.run('uv', [...uvArgs, command, ...args], { timeoutMs, onLine });
  if (outcome.code !== 0 || error || !result) {
    const tail = outcome.stderr.trim().split('\n').slice(-5).join('\n');
    throw new ProcessError(`worker ${command} failed (exit ${outcome.code}): ${error ?? tail}`);
  }
}

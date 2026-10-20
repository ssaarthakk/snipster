// The single process wrapper (claude, yt-dlp, ffmpeg, python worker) implements `Runner`.
// Tests inject a fake runner that replays recorded outputs instead of mocking modules.
import { type ChildProcess, spawn } from 'node:child_process';
import { ProcessError } from './errors.ts';

export type RunOptions = {
  readonly cwd?: string;
  readonly env?: Readonly<Record<string, string>>;
  readonly timeoutMs?: number;
  readonly input?: string;
  // Called with each complete stdout line as it arrives (worker progress).
  readonly onLine?: (line: string) => void;
  // Aborted when you cancel the job the process runs for: it is killed with its children.
  readonly signal?: AbortSignal;
};

export type RunResult = {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
};

export type Runner = (
  command: string,
  args: readonly string[],
  options?: RunOptions,
) => Promise<RunResult>;

// For tools whose non-zero exit is always a failure (ffmpeg, ffprobe, yt-dlp).
export async function runChecked(
  run: Runner,
  command: string,
  args: readonly string[],
  options?: RunOptions,
): Promise<RunResult> {
  const result = await run(command, args, options);
  if (result.code !== 0) {
    const tail = result.stderr.trim().split('\n').slice(-5).join('\n');
    throw new ProcessError(`${command} failed (exit ${result.code}): ${tail}`);
  }
  return result;
}

// On Windows kill() ends only the direct child: `uv run`'s Python lived on for hours after a
// transcribe timeout, holding the GPU, so the whole tree goes.
function killTree(child: ChildProcess): void {
  if (process.platform !== 'win32' || child.pid === undefined) {
    child.kill();
    return;
  }
  spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }).on(
    'error',
    () => child.kill(),
  );
}

// No shell: arguments are passed verbatim (no quoting bugs), and large input goes through stdin
// because Windows caps a command line at ~32K characters.
export const runProcess: Runner = (command, args, options = {}) =>
  new Promise((resolve, reject) => {
    const { signal } = options;
    if (signal?.aborted) {
      reject(new ProcessError(`${command} was cancelled`));
      return;
    }
    const child = spawn(command, args, { cwd: options.cwd, env: options.env, windowsHide: true });
    const stop = (error: unknown) => {
      killTree(child);
      reject(error);
    };
    const cancel = () => stop(new ProcessError(`${command} was cancelled`));
    signal?.addEventListener('abort', cancel, { once: true });
    let stdout = '';
    let stderr = '';
    let partialLine = '';
    // A throwing callback must fail this run, not crash the process from inside a stream listener.
    const deliver = (lines: readonly string[]) => {
      try {
        for (const line of lines) {
          options.onLine?.(line.replace(/\r$/, ''));
        }
      } catch (error) {
        stop(error);
      }
    };
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      stdout += chunk;
      if (options.onLine) {
        const lines = (partialLine + chunk).split('\n');
        partialLine = lines.pop() ?? '';
        deliver(lines);
      }
    });
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
      stderr += chunk;
    });
    const timer = options.timeoutMs
      ? setTimeout(
          () => stop(new ProcessError(`${command} timed out after ${options.timeoutMs} ms`)),
          options.timeoutMs,
        )
      : undefined;
    child.on('error', (error) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      reject(new ProcessError(`Could not run ${command}: ${error.message}`));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      if (partialLine) {
        deliver([partialLine]);
      }
      resolve({ code: code ?? -1, stdout, stderr });
    });
    // A child that exits without reading stdin makes the write fail with EPIPE; its exit code
    // already tells the caller what happened.
    child.stdin.on('error', () => undefined);
    child.stdin.end(options.input ?? '');
  });

// A helper process that runs until stopped (the daemon's keep-awake). Returns the stop function,
// whose promise settles once the process is gone.
export function startProcess(command: string, args: readonly string[]): () => Promise<boolean> {
  const child = spawn(command, args, { stdio: 'ignore', windowsHide: true });
  const exited = new Promise<boolean>((resolve) => {
    child.on('exit', () => resolve(true));
    // It could not start at all (e.g. no PowerShell): nothing to stop.
    child.on('error', () => resolve(false));
  });
  return () => {
    child.kill();
    return exited;
  };
}

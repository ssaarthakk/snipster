// The single process wrapper (claude, yt-dlp, ffmpeg, python worker) implements `Runner`.
// Tests inject a fake runner that replays recorded outputs instead of mocking modules.
import { spawn } from 'node:child_process';
import { ProcessError } from './errors.ts';

export type RunOptions = {
  readonly cwd?: string;
  readonly env?: Readonly<Record<string, string>>;
  readonly timeoutMs?: number;
  readonly input?: string;
  // Called with each complete stdout line as it arrives (worker progress).
  readonly onLine?: (line: string) => void;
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

// No shell: arguments are passed verbatim (no quoting bugs), and large input goes through stdin
// because Windows caps a command line at ~32K characters.
export const runProcess: Runner = (command, args, options = {}) =>
  new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: options.cwd, env: options.env, windowsHide: true });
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
        child.kill();
        reject(error);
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
      ? setTimeout(() => {
          child.kill();
          reject(new ProcessError(`${command} timed out after ${options.timeoutMs} ms`));
        }, options.timeoutMs)
      : undefined;
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(new ProcessError(`Could not run ${command}: ${error.message}`));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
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

// The single process wrapper (claude, yt-dlp, ffmpeg, python worker) implements `Runner`.
// Tests inject a fake runner that replays recorded outputs instead of mocking modules.
import { spawn } from 'node:child_process';
import { ProcessError } from './errors.ts';

export type RunOptions = {
  readonly cwd?: string;
  readonly env?: Readonly<Record<string, string>>;
  readonly timeoutMs?: number;
  readonly input?: string;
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

// No shell: arguments are passed verbatim (no quoting bugs), and large input goes through stdin
// because Windows caps a command line at ~32K characters.
export const runProcess: Runner = (command, args, options = {}) =>
  new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: options.cwd, env: options.env, windowsHide: true });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      stdout += chunk;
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
      resolve({ code: code ?? -1, stdout, stderr });
    });
    // A child that exits without reading stdin makes the write fail with EPIPE; its exit code
    // already tells the caller what happened.
    child.stdin.on('error', () => undefined);
    child.stdin.end(options.input ?? '');
  });

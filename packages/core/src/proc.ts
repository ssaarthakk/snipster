// The single process wrapper (claude, yt-dlp, ffmpeg, python worker) implements `Runner`.
// Tests inject a fake runner that replays recorded outputs instead of mocking modules.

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

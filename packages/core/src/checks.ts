// Startup checks: which external tools the pipeline can use on this machine (product-plan §12.7).
import type { CheckResult } from '@snipster/shared';
import { z } from 'zod';
import type { Runner, RunResult } from './proc.ts';

type Outcome = { readonly ok: boolean; readonly detail: string };

type Check = {
  readonly name: string;
  readonly required: boolean;
  readonly command: string;
  readonly args: readonly string[];
  readonly evaluate: (result: RunResult) => Outcome;
};

const firstLine = (text: string) => text.trim().split('\n')[0]?.trim() ?? '';

const version = (result: RunResult): Outcome => ({
  ok: result.code === 0,
  detail: firstLine(result.stdout || result.stderr),
});

const contains = (pattern: RegExp, found: string, missing: string) => (result: RunResult) =>
  pattern.test(result.stdout) ? { ok: true, detail: found } : { ok: false, detail: missing };

const MIN_FFMPEG_MAJOR = 8;

function ffmpegVersion(result: RunResult): Outcome {
  const major = Number(/ffmpeg version n?(\d+)\./.exec(result.stdout)?.[1] ?? 0);
  const detail = firstLine(result.stdout) || firstLine(result.stderr);
  return major >= MIN_FFMPEG_MAJOR
    ? { ok: true, detail }
    : { ok: false, detail: `need ffmpeg ${MIN_FFMPEG_MAJOR}+, found: ${detail || 'unknown'}` };
}

// `claude auth status` prints account details (email, org); only these two fields are used.
const AuthStatusSchema = z.looseObject({
  loggedIn: z.boolean(),
  subscriptionType: z.string().optional(),
});

function authStatus(result: RunResult): Outcome {
  const parsed = AuthStatusSchema.safeParse(JSON.parse(result.stdout || '{}'));
  if (!parsed.success || !parsed.data.loggedIn) {
    return { ok: false, detail: 'not logged in: run `claude` and log in with your subscription' };
  }
  return { ok: true, detail: `logged in (${parsed.data.subscriptionType ?? 'unknown plan'})` };
}

function workerReady(result: RunResult): Outcome {
  return result.code === 0
    ? { ok: true, detail: 'ready' }
    : { ok: false, detail: firstLine(result.stderr) || `exit ${result.code}` };
}

const checks = (workerDir: string): readonly Check[] => [
  { name: 'claude', required: true, command: 'claude', args: ['--version'], evaluate: version },
  {
    name: 'claude login',
    required: true,
    command: 'claude',
    args: ['auth', 'status'],
    evaluate: authStatus,
  },
  {
    name: 'ffmpeg',
    required: true,
    command: 'ffmpeg',
    args: ['-hide_banner', '-version'],
    evaluate: ffmpegVersion,
  },
  {
    name: 'ffmpeg libass',
    required: true,
    command: 'ffmpeg',
    args: ['-hide_banner', '-filters'],
    evaluate: contains(
      /^\s*\S+\s+ass\s/m,
      'ass filter available',
      'ffmpeg was built without libass',
    ),
  },
  {
    name: 'NVENC encoder',
    required: false,
    command: 'ffmpeg',
    args: ['-hide_banner', '-encoders'],
    evaluate: contains(/\bh264_nvenc\b/, 'h264_nvenc available', 'not available: libx264 is used'),
  },
  { name: 'yt-dlp', required: true, command: 'yt-dlp', args: ['--version'], evaluate: version },
  { name: 'deno', required: true, command: 'deno', args: ['--version'], evaluate: version },
  {
    name: 'python worker',
    required: true,
    command: 'uv',
    args: ['run', '--directory', workerDir, 'snipster-worker', 'noop'],
    evaluate: workerReady,
  },
  {
    name: 'GPU',
    required: false,
    command: 'nvidia-smi',
    args: ['--query-gpu=name,memory.total', '--format=csv,noheader'],
    evaluate: version,
  },
];

async function runCheck(check: Check, run: Runner): Promise<CheckResult> {
  const base = { name: check.name, required: check.required };
  try {
    return {
      ...base,
      ...check.evaluate(await run(check.command, check.args, { timeoutMs: 60_000 })),
    };
  } catch (error) {
    // A missing binary is a failed check, not a crash: the report lists every problem at once.
    return { ...base, ok: false, detail: error instanceof Error ? error.message : String(error) };
  }
}

function hfTokenCheck(env: NodeJS.ProcessEnv): CheckResult {
  const ok = Boolean(env.HF_TOKEN?.trim());
  return {
    name: 'Hugging Face token',
    required: true,
    ok,
    detail: ok ? 'HF_TOKEN is set' : 'HF_TOKEN is not set (needed for speaker diarization)',
  };
}

export async function runChecks(
  run: Runner,
  workerDir: string,
  env: NodeJS.ProcessEnv,
): Promise<CheckResult[]> {
  const results = await Promise.all(checks(workerDir).map((check) => runCheck(check, run)));
  return [...results, hfTokenCheck(env)];
}

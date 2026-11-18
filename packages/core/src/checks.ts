// Startup checks: which external tools the pipeline can use on this machine (product-plan §12.7).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { CheckResult } from '@snipster/shared';
import { z } from 'zod';
import { breezeInstalled, comfyDir } from './narration/comfy.ts';
import type { Runner, RunResult } from './proc.ts';

type ToolPaths = { readonly workerDir: string; readonly ytDlp: string };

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

const DoctorSchema = z.looseObject({
  type: z.literal('result'),
  torch: z.string(),
  cuda: z.boolean(),
  gpu: z.string().nullable(),
});

// `snipster-worker doctor` imports torch, so this also proves the ML environment is installed.
function workerReady(result: RunResult): Outcome {
  const line = result.stdout.trim().split('\n').at(-1) ?? '';
  const doctor = DoctorSchema.safeParse(line.startsWith('{') ? JSON.parse(line) : undefined);
  if (result.code !== 0 || !doctor.success) {
    const reason = result.stderr.trim().split('\n').at(-1) || `exit ${result.code}`;
    return { ok: false, detail: `${reason} (install: uv sync --directory worker --group ml)` };
  }
  const { torch, cuda, gpu } = doctor.data;
  return { ok: true, detail: `torch ${torch}, ${cuda ? `CUDA on ${gpu}` : 'CPU only (slow)'}` };
}

// YouTube downloads need a JS runtime. Ask yt-dlp which one it found rather than spawning deno:
// a package-manager install is often a .cmd shim that yt-dlp runs but a shell-less spawn cannot.
function jsRuntime(result: RunResult): Outcome {
  const runtimes = /JS runtimes: (.+)/.exec(result.stderr)?.[1]?.trim();
  return runtimes && runtimes !== 'none'
    ? { ok: true, detail: `yt-dlp uses ${runtimes}` }
    : {
        ok: false,
        detail: 'yt-dlp found no JS runtime: install deno (winget install DenoLand.Deno)',
      };
}

const checks = ({ workerDir, ytDlp }: ToolPaths): readonly Check[] => [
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
  { name: 'yt-dlp', required: true, command: ytDlp, args: ['--version'], evaluate: version },
  // `-v` without a URL prints the debug header (to stderr) and exits 1.
  { name: 'deno', required: true, command: ytDlp, args: ['-v'], evaluate: jsRuntime },
  {
    name: 'python worker',
    required: true,
    command: 'uv',
    args: ['run', '--directory', workerDir, '--group', 'ml', 'snipster-worker', 'doctor'],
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

// `hf auth login` saves the token in <HF_HOME>/token; the worker reads it there too. Only its
// presence is checked.
function savedHfLogin(env: NodeJS.ProcessEnv): boolean {
  const user = env.USERPROFILE ?? env.HOME;
  const hfHome = env.HF_HOME ?? (user ? join(user, '.cache', 'huggingface') : null);
  return hfHome !== null && existsSync(join(hfHome, 'token'));
}

function hfTokenCheck(env: NodeJS.ProcessEnv): CheckResult {
  const fromEnv = Boolean(env.HF_TOKEN?.trim());
  const ok = fromEnv || savedHfLogin(env);
  const detail = fromEnv
    ? 'HF_TOKEN is set'
    : ok
      ? 'saved Hugging Face login'
      : 'no Hugging Face token: set HF_TOKEN or run `hf auth login` (needed for speaker diarization)';
  return { name: 'Hugging Face token', required: true, ok, detail };
}

// The narrator (16a): optional, as a Short without one still ships.
function breezeCheck(): CheckResult {
  const ok = breezeInstalled();
  const detail = ok
    ? `ComfyUI + Breeze TTS 2 in ${comfyDir()}`
    : `no ComfyUI with Breeze TTS 2 in ${comfyDir()}: Shorts get no narrator`;
  return { name: 'Narrator (Breeze TTS)', required: false, ok, detail };
}

export async function runChecks(
  run: Runner,
  paths: ToolPaths,
  env: NodeJS.ProcessEnv,
): Promise<CheckResult[]> {
  const results = await Promise.all(checks(paths).map((check) => runCheck(check, run)));
  return [...results, hfTokenCheck(env), breezeCheck()];
}

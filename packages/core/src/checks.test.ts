import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { runChecks } from './checks.ts';
import { fakeRunner, ok } from './fake-runner.ts';
import type { RunResult } from './proc.ts';

// Outputs recorded on the development machine (2026-09-26), trimmed.
const healthy: Record<string, RunResult> = {
  'claude --version': ok('2.1.283 (Claude Code)\n'),
  'claude auth status': ok(
    JSON.stringify({ loggedIn: true, email: 'someone@example.com', subscriptionType: 'max' }),
  ),
  'ffmpeg -hide_banner -version': ok('ffmpeg version 8.1.2-full_build-www.gyan.dev Copyright\n'),
  'ffmpeg -hide_banner -filters': ok(
    ' .. ass               V->V       Render ASS subtitles onto input video using the libass library.\n',
  ),
  'ffmpeg -hide_banner -encoders': ok(' V....D h264_nvenc           NVIDIA NVENC H.264 encoder\n'),
  'yt-dlp --version': ok('2026.09.20\n'),
  'yt-dlp -v': {
    code: 1,
    stdout: '',
    stderr: '[debug] JS runtimes: deno-2.9.6\nERROR: You must provide at least one URL.\n',
  },
  'uv run --directory worker --group ml snipster-worker doctor': ok(
    '{"type": "result", "command": "doctor", "torch": "2.8.0+cu128", "cuda": true, "gpu": "NVIDIA GeForce RTX 4050 Laptop GPU"}\n',
  ),
  'nvidia-smi --query-gpu=name,memory.total --format=csv,noheader': ok(
    'NVIDIA GeForce RTX 4050 Laptop GPU, 6141 MiB\n',
  ),
};

const byName = async (recorded: Record<string, RunResult>, env: NodeJS.ProcessEnv = {}) =>
  Object.fromEntries(
    (await runChecks(fakeRunner(recorded), { workerDir: 'worker', ytDlp: 'yt-dlp' }, env)).map(
      (check) => [check.name, check],
    ),
  );

// A ComfyUI folder with the Breeze node pack and its weights (the narrator check reads the disk).
function fakeComfy() {
  const dir = mkdtempSync(join(tmpdir(), 'snipster-comfy-'));
  mkdirSync(join(dir, 'python_embeded'));
  writeFileSync(join(dir, 'python_embeded', 'python.exe'), '');
  mkdirSync(join(dir, 'ComfyUI', 'custom_nodes', 'ComfyUI-Breeze-TTS-2'), { recursive: true });
  mkdirSync(join(dir, 'ComfyUI', 'models', 'breezetts2'), { recursive: true });
  return dir;
}

describe('runChecks', () => {
  it('passes every check on a fully set up machine', async () => {
    const comfy = fakeComfy();
    vi.stubEnv('SNIPSTER_COMFYUI_DIR', comfy);
    try {
      const checks = await byName(healthy, { HF_TOKEN: 'hf_x' });
      expect(Object.values(checks).filter((check) => !check.ok)).toEqual([]);
      expect(checks.GPU?.detail).toContain('RTX 4050');
    } finally {
      vi.unstubAllEnvs();
      rmSync(comfy, { recursive: true, force: true });
    }
  });

  it('reports the plan but never the account email', async () => {
    const checks = await byName(healthy);
    expect(checks['claude login']?.detail).toBe('logged in (max)');
    expect(JSON.stringify(checks)).not.toContain('someone@example.com');
  });

  it('fails when claude is not logged in', async () => {
    const recorded = { ...healthy, 'claude auth status': ok('{"loggedIn":false}') };
    expect((await byName(recorded))['claude login']?.ok).toBe(false);
  });

  it('fails ffmpeg older than 8 and ffmpeg without libass', async () => {
    const recorded = {
      ...healthy,
      'ffmpeg -hide_banner -version': ok('ffmpeg version 7.1 Copyright\n'),
      'ffmpeg -hide_banner -filters': ok(' .. scale  V->V  Scale the input video size.\n'),
    };
    const checks = await byName(recorded);
    expect(checks.ffmpeg).toMatchObject({
      ok: false,
      detail: expect.stringContaining('need ffmpeg 8+'),
    });
    expect(checks['ffmpeg libass']?.ok).toBe(false);
  });

  it('reports a missing binary as a failed check instead of throwing', async () => {
    const { 'yt-dlp --version': _missing, 'yt-dlp -v': _alsoMissing, ...rest } = healthy;
    const checks = await byName(rest);
    expect(checks['yt-dlp']).toMatchObject({ ok: false, required: true });
    expect(checks.deno?.detail).toContain('No recorded output');
  });

  it('reports the torch build and CUDA device of the ML environment', async () => {
    const checks = await byName(healthy);
    expect(checks['python worker']?.detail).toBe(
      'torch 2.8.0+cu128, CUDA on NVIDIA GeForce RTX 4050 Laptop GPU',
    );
  });

  it('fails the worker check with an install hint when the ML group is missing', async () => {
    const recorded = {
      ...healthy,
      'uv run --directory worker --group ml snipster-worker doctor': {
        code: 1,
        stdout: '{"type": "error", "msg": "ModuleNotFoundError: No module named \'torch\'"}\n',
        stderr: "ModuleNotFoundError: No module named 'torch'",
      },
    };
    expect((await byName(recorded))['python worker']?.detail).toContain(
      'uv sync --directory worker --group ml',
    );
  });

  it('marks GPU and NVENC as optional', async () => {
    const checks = await byName({});
    expect(checks.GPU?.required).toBe(false);
    expect(checks['NVENC encoder']?.required).toBe(false);
    expect(checks.ffmpeg?.required).toBe(true);
  });

  it('asks yt-dlp which JS runtime it uses', async () => {
    expect((await byName(healthy)).deno?.detail).toBe('yt-dlp uses deno-2.9.6');
    const recorded = {
      ...healthy,
      'yt-dlp -v': { code: 1, stdout: '', stderr: '[debug] JS runtimes: none\n' },
    };
    expect((await byName(recorded)).deno).toMatchObject({
      ok: false,
      detail: expect.stringContaining('install deno'),
    });
  });

  it('checks that HF_TOKEN is set without printing it', async () => {
    const checks = await byName(healthy, { HF_TOKEN: 'hf_secret' });
    expect(checks['Hugging Face token']).toMatchObject({ ok: true, detail: 'HF_TOKEN is set' });
    expect((await byName(healthy, { HF_TOKEN: ' ' }))['Hugging Face token']?.ok).toBe(false);
  });

  it('accepts a saved Hugging Face login instead of HF_TOKEN', async () => {
    const home = mkdtempSync(join(tmpdir(), 'snipster-hf-'));
    writeFileSync(join(home, 'token'), 'hf_saved');
    const checks = await byName(healthy, { HF_HOME: home });
    rmSync(home, { recursive: true, force: true });
    expect(checks['Hugging Face token']).toMatchObject({
      ok: true,
      detail: 'saved Hugging Face login',
    });
  });
});

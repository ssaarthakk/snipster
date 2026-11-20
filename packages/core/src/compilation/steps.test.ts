import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type CompCandidate, CompFileSchema } from '@snipster/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readJson } from '../json-file.ts';
import { type Runner, runProcess } from '../proc.ts';
import { fakeClaude } from '../steps/test-job.ts';
import { compilationSteps } from './steps.ts';

// A Top 5 from five generated clean copies: Claude (faked) picks, then ffmpeg joins and renders.
async function hasFfmpeg(): Promise<boolean> {
  try {
    const result = await runProcess('ffmpeg', ['-hide_banner', '-filters'], { timeoutMs: 20_000 });
    return /\sass\s/.test(result.stdout);
  } catch {
    return false;
  }
}
const available = await hasFfmpeg();

// Ten words a second for 8 s: word i spans [0.1 i, 0.1 i + 0.08].
const words = Array.from({ length: 80 }, (_, i) => ({
  text: `w${i}`,
  start: i / 10,
  end: i / 10 + 0.08,
}));

let root = '';
let candidates: CompCandidate[] = [];
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'snipster-comp-'));
  candidates = [1, 2, 3, 4, 5].map((n) => ({
    id: `job${n}/01`,
    file: join(root, `clean${n}.mp4`),
    title: `Short ${n}`,
    streamer: `Streamer ${n}`,
    url: `https://www.twitch.tv/videos/${n}`,
    words,
  }));
  if (!available) {
    return;
  }
  for (const c of candidates) {
    await runProcess('ffmpeg', [
      ...['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=1080x1920:rate=60:duration=8'],
      ...['-f', 'lavfi', '-i', 'sine=frequency=330:duration=8', '-shortest'],
      ...['-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', c.file],
    ]);
  }
}, 120_000);
afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

const pick = {
  kind: 'ranking',
  title: 'Ranking the craziest',
  clips: [1, 2, 3, 4, 5].map((n) => ({
    clip: `job${n}/01`,
    from: 10,
    to: 59,
    label: `Slot ${n}`,
    caption: `caption ${n}`,
    narration: null,
  })),
  meta: { title: 'Top 5 GTA 6 moments', description: 'Five.', hashtags: ['#shorts'] },
};

describe.runIf(available)('compilationSteps (ffmpeg)', () => {
  it('does pick, join and render one Top 5 Short from the clean copies', async () => {
    const claude = fakeClaude([pick]);
    const run: Runner = (command, args, options) =>
      command === 'claude'
        ? claude.run(command, args, options)
        : runProcess(command, args, options);
    const ctx = { run, workerDir: '', ytDlp: '', log: () => {} };
    const jobDir = join(root, 'comp');
    await mkdir(jobDir);
    const llm = { model: 'opus', effort: 'high' } as const;
    for (const step of compilationSteps(ctx, { candidates, llm, narrator: null, music: null })) {
      await step.run(jobDir);
    }
    const comp = await readJson(join(jobDir, 'comp.json'), CompFileSchema);
    // Words 10–59: from 0.1 s before word 10 to 0.35 s after word 59, never into word 60.
    expect(comp.clips[0]).toMatchObject({ start: 0.9, end: 6, streamer: 'Streamer 1' });
    expect(claude.prompts[0]).toContain(
      '[job1/01] "Short 1" by Streamer 1\n(0.0–8.0 s) w0{0} w1{1}',
    );
    const probe = await runProcess('ffprobe', [
      ...['-v', 'error', '-of', 'json', '-show_entries', 'format=duration'],
      join(jobDir, 'shorts', '01.mp4'),
    ]);
    expect(Number(JSON.parse(probe.stdout).format.duration)).toBeCloseTo(25.5, 0);
    expect(existsSync(join(jobDir, 'shorts', 'rendered.json'))).toBe(true);
  }, 240_000);
});

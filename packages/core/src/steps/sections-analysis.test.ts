import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Runner } from '../proc.ts';
import { facesStep } from './analysis.ts';
import { shotsStep } from './shots.ts';
import { stepContext } from './test-job.ts';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

// Two downloaded sections of a 5 h stream: 30 s at 990 s and 20 s at 4000 s.
function jobDir() {
  const dir = mkdtempSync(join(tmpdir(), 'snipster-sections-'));
  dirs.push(dir);
  mkdirSync(join(dir, 'video'));
  const sections = [
    { file: 'video/00.mp4', start: 990, end: 1020 },
    { file: 'video/01.mp4', start: 4000, end: 4020 },
  ];
  writeFileSync(join(dir, 'video', 'index.json'), JSON.stringify({ sections }));
  const probe = { durationS: 18_000, width: 1920, height: 1080, fps: 60, reencoded: false };
  writeFileSync(join(dir, 'probe.json'), JSON.stringify(probe));
  return dir;
}

const read = (dir: string, file: string) => JSON.parse(readFileSync(join(dir, file), 'utf8'));
const arg = (args: readonly string[], flag: string) => args[args.indexOf(flag) + 1] ?? '';

describe('shots in sections mode', () => {
  it('finds cuts in each section and places them at source time', async () => {
    const dir = jobDir();
    const run: Runner = async (_command, args) => {
      const cut = arg(args, '-i').endsWith('00.mp4') ? 12 : 5;
      return { code: 0, stdout: '', stderr: `lavfi.scd.time: ${cut}\n` };
    };
    await shotsStep(stepContext(run), 'sections').run(dir);
    expect(read(dir, 'shots.json').shots).toEqual([
      { index: 0, start: 990, end: 1002 },
      { index: 1, start: 1002, end: 1020 },
      { index: 2, start: 4000, end: 4005 },
      { index: 3, start: 4005, end: 4020 },
    ]);
  });
});

describe('faces in sections mode', () => {
  it('runs the face pass per section and merges the tracks at source time', async () => {
    const dir = jobDir();
    writeFileSync(
      join(dir, 'shots.json'),
      JSON.stringify({
        shots: [
          { index: 0, start: 990, end: 1002 },
          { index: 1, start: 1002, end: 1020 },
          { index: 2, start: 4000, end: 4020 },
        ],
      }),
    );
    const seenShots: unknown[] = [];
    // The worker: one face at 1 s into the section's second local shot (or its only one).
    const run: Runner = async (_command, args, options) => {
      const [, shotsPath = '', out = ''] = args.slice(-3);
      const { shots } = JSON.parse(readFileSync(shotsPath, 'utf8')) as { shots: unknown[] };
      seenShots.push(shots);
      const box = { x: 0.1, y: 0.1, w: 0.1, h: 0.1 };
      const sample = { t: 13, box, jawOpen: 0, smile: 0, surprise: 0 };
      const track = { id: 's0t0', shot: shots.length - 1, samples: [sample] };
      writeFileSync(out, JSON.stringify({ fps: 4, tracks: [track] }));
      options?.onLine?.('{"type":"result","command":"faces"}');
      return { code: 0, stdout: '', stderr: '' };
    };
    await facesStep(stepContext(run), 'sections').run(dir);
    expect(seenShots[0]).toEqual([
      { index: 0, start: 0, end: 12 },
      { index: 1, start: 12, end: 30 },
    ]);
    expect(
      read(dir, 'faces.json').tracks.map((t: { id: string; shot: number }) => [t.id, t.shot]),
    ).toEqual([
      ['v0s0t0', 1],
      ['v1s0t0', 2],
    ]);
    expect(read(dir, 'faces.json').tracks[1].samples[0].t).toBe(4013);
  });
});

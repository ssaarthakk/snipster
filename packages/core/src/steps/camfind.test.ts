import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Runner } from '../proc.ts';
import { scanCams } from './camfind.ts';
import { stepContext } from './test-job.ts';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

// A fake worker (the process boundary): writes one sample at the start of each span it was given.
function fakeWorker() {
  const calls: string[][] = [];
  const run: Runner = async (_command, args, options) => {
    calls.push([...args]);
    const [spansPath = '', outPath = ''] = args.slice(-2);
    const { spans } = JSON.parse(readFileSync(spansPath, 'utf8')) as {
      spans: { start: number; end: number }[];
    };
    const samples = spans.map((s) => ({
      t: s.start,
      boxes: [{ x: 0.1, y: 0.3, w: 0.05, h: 0.1 }],
    }));
    writeFileSync(outPath, JSON.stringify({ spans, samples }));
    options?.onLine?.('{"type":"result","command":"camfind"}');
    return { code: 0, stdout: '', stderr: '' };
  };
  return { run, calls };
}

function jobDir() {
  const dir = mkdtempSync(join(tmpdir(), 'snipster-camfind-'));
  dirs.push(dir);
  mkdirSync(join(dir, 'shorts'));
  const probe = { durationS: 18_000, width: 1920, height: 1080, fps: 60, reencoded: false };
  writeFileSync(join(dir, 'probe.json'), JSON.stringify(probe));
  return dir;
}

const spans = [
  { start: 4145.4, end: 4160 },
  { start: 4170, end: 4186 },
];

describe('scanCams', () => {
  it('reads the spans from the downloaded section that holds them (Phase 9)', async () => {
    const { run, calls } = fakeWorker();
    const dir = jobDir();
    mkdirSync(join(dir, 'video'));
    const sections = [{ file: 'video/00.mp4', start: 4100, end: 4400 }];
    writeFileSync(join(dir, 'video', 'index.json'), JSON.stringify({ sections }));
    const samples = await scanCams(stepContext(run), dir, '01', spans);
    expect(calls[0]?.at(-3)).toBe(join(dir, 'video', '00.mp4'));
    const sent = JSON.parse(readFileSync(calls[0]?.at(-2) ?? '', 'utf8')) as { spans: unknown };
    expect(sent.spans).toEqual([
      { start: 45.4, end: 60 },
      { start: 70, end: 86 },
    ]);
    expect(samples.map((s) => s.t)).toEqual([4145.4, 4170]);
  });

  it('scans the Short’s source spans for the facecam', async () => {
    const { run, calls } = fakeWorker();
    const samples = await scanCams(stepContext(run), jobDir(), '02', spans);
    expect(samples.map((s) => s.t)).toEqual([4145.4, 4170]);
    expect(calls[0]).toContain('camfind');
  });

  it('reuses the scan while the spans are the same', async () => {
    const { run, calls } = fakeWorker();
    const dir = jobDir();
    await scanCams(stepContext(run), dir, '02', spans);
    await scanCams(stepContext(run), dir, '02', spans);
    expect(calls).toHaveLength(1);
  });

  it('scans again when a review fix changed the spans', async () => {
    const { run, calls } = fakeWorker();
    const dir = jobDir();
    await scanCams(stepContext(run), dir, '02', spans);
    const fixed = await scanCams(stepContext(run), dir, '02', [{ start: 4150, end: 4180 }]);
    expect(calls).toHaveLength(2);
    expect(fixed.map((s) => s.t)).toEqual([4150]);
  });

  it('keeps a scan per Short', async () => {
    const { run, calls } = fakeWorker();
    const dir = jobDir();
    await scanCams(stepContext(run), dir, '02', spans);
    await scanCams(stepContext(run), dir, '03', spans);
    expect(calls).toHaveLength(2);
  });
});

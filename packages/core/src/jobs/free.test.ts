import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { freeSourceFiles } from './free.ts';

let jobDir = '';
beforeEach(async () => {
  jobDir = await mkdtemp(join(tmpdir(), 'snipster-free-'));
});
afterEach(async () => {
  await rm(jobDir, { recursive: true, force: true });
});

describe('freeSourceFiles', () => {
  it("deletes a job's source video and audio and says how much space that freed", async () => {
    await writeFile(join(jobDir, 'source.mp4'), 'x'.repeat(1000));
    await writeFile(join(jobDir, 'audio_48k.wav'), 'x'.repeat(300));
    await writeFile(join(jobDir, 'audio.wav'), 'x'.repeat(100));
    expect(await freeSourceFiles(jobDir)).toBe(1400);
    for (const file of ['source.mp4', 'audio_48k.wav', 'audio.wav']) {
      expect([file, existsSync(join(jobDir, file))]).toEqual([file, false]);
    }
  });

  it("deletes a link's audio download and its downloaded video sections (Phase 9)", async () => {
    await mkdir(join(jobDir, 'video'));
    await writeFile(join(jobDir, 'source-audio.m4a'), 'x'.repeat(600));
    await writeFile(join(jobDir, 'video', '00.mp4'), 'x'.repeat(500));
    await writeFile(join(jobDir, 'video', 'index.json'), 'x'.repeat(20));
    expect(await freeSourceFiles(jobDir)).toBe(1120);
    expect(existsSync(join(jobDir, 'video'))).toBe(false);
    expect(existsSync(join(jobDir, 'source-audio.m4a'))).toBe(false);
  });

  it('keeps the finished Shorts and the small analysis files', async () => {
    await mkdir(join(jobDir, 'shorts'));
    const kept = ['shorts/01.mp4', 'shorts/01.jpg', 'shorts/judged.json', 'transcript.json'];
    for (const file of [...kept, 'source.mp4']) {
      await writeFile(join(jobDir, file), 'x');
    }
    await freeSourceFiles(jobDir);
    expect(kept.filter((file) => existsSync(join(jobDir, file)))).toEqual(kept);
  });

  it('frees nothing when the files are already gone', async () => {
    expect(await freeSourceFiles(jobDir)).toBe(0);
  });
});

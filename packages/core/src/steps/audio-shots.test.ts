import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Runner } from '../proc.ts';
import { audioStep, clipAudioArgs, parseNoiseFloor } from './audio.ts';
import { parseCuts, toShots } from './shots.ts';
import { stepContext } from './test-job.ts';

// stderr lines recorded from ffmpeg 8.1.2 (astats Overall section, scdet).
const astats = (value: string) =>
  `[Parsed_astats_0 @ 000001bf] Overall\n[Parsed_astats_0 @ 000001bf] Noise floor dB: ${value}\n`;

describe('audio', () => {
  it('reads the overall noise floor, treating digital silence as -120 dB', () => {
    expect(parseNoiseFloor(astats('-43.512'))).toBe(-43.512);
    expect(parseNoiseFloor(astats('-inf'))).toBe(-120);
  });

  it('fails loudly when astats printed no noise floor', () => {
    expect(() => parseNoiseFloor('Output #0, null')).toThrow('did not report a noise floor');
  });

  it('adds afftdn with the measured floor only when denoising, clamped to its range', () => {
    expect(clipAudioArgs(null)).not.toContain('-af');
    expect(clipAudioArgs(-43)).toContain('afftdn=nf=-43');
    expect(clipAudioArgs(-10)).toContain('afftdn=nf=-20');
  });
});

describe('audioStep for a link (Phase 10)', () => {
  it('makes only the 16 kHz analysis audio; Shorts read the audio download itself', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'snipster-audio-'));
    const calls: string[][] = [];
    const run: Runner = async (_command, args) => {
      calls.push([...args]);
      return { code: 0, stdout: '', stderr: 'Noise floor dB: -38.5' };
    };
    const step = audioStep(stepContext(run), 'sections');
    await step.run(dir);
    expect(step.inputs).toEqual(['source-audio.m4a']);
    expect(step.outputs).toEqual(['audio.wav', 'audio.json']);
    expect(calls.some((c) => c.includes('audio_48k.wav'))).toBe(false);
    // On the download's timestamps (a gap becomes silence), the way Shorts read the sound later.
    expect(calls[0]).toEqual(expect.arrayContaining(['-af', 'aresample=async=1:first_pts=0']));
    expect(JSON.parse(readFileSync(join(dir, 'audio.json'), 'utf8'))).toEqual({
      noiseFloorDb: -38.5,
      denoised: true,
    });
    rmSync(dir, { recursive: true, force: true });
  });
});

describe('shots', () => {
  it('parses scdet cut times', () => {
    const stderr = '[Parsed_scdet_1 @ 0] lavfi.scd.score: 29.351, lavfi.scd.time: 15.366667\n';
    expect(parseCuts(stderr)).toEqual([15.366667]);
  });

  it('turns cuts into consecutive shots covering the whole video', () => {
    expect(toShots([4, 9], 12).shots).toEqual([
      { index: 0, start: 0, end: 4 },
      { index: 1, start: 4, end: 9 },
      { index: 2, start: 9, end: 12 },
    ]);
  });

  it('ignores flash cuts that would make shots shorter than 0.4 s', () => {
    expect(toShots([4, 4.1, 4.2, 11.9], 12).shots.map((shot) => shot.start)).toEqual([0, 4]);
  });

  it('returns one shot when there are no cuts', () => {
    expect(toShots([], 30).shots).toEqual([{ index: 0, start: 0, end: 30 }]);
  });
});

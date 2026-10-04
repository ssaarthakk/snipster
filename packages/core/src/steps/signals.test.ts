import { describe, expect, it } from 'vitest';
import { loudnessArgs, parseLoudness } from './signals.ts';

describe('parseLoudness', () => {
  it('pairs each frame time with its momentary loudness', () => {
    // Recorded from ffmpeg 8.1.2 (ebur128 + ametadata print).
    const stdout = [
      'frame:0    pts:0       pts_time:0',
      'lavfi.r128.M=-120.691',
      'frame:1    pts:4800    pts_time:0.1',
      'lavfi.r128.M=-23.5',
      '',
    ].join('\n');
    expect(parseLoudness(stdout)).toEqual([
      { t: 0, lufs: -120.691 },
      { t: 0.1, lufs: -23.5 },
    ]);
  });

  it('handles Windows line endings', () => {
    expect(parseLoudness('frame:0 pts:0 pts_time:2.5\r\nlavfi.r128.M=-18.2\r\n')).toEqual([
      { t: 2.5, lufs: -18.2 },
    ]);
  });
});

describe('loudnessArgs', () => {
  it('reads the 48 kHz wav in full mode, and a link’s audio download at 48 kHz (Phase 10)', () => {
    expect(loudnessArgs('full')).toContain('audio_48k.wav');
    const sections = loudnessArgs('sections').join(' ');
    expect(sections).toContain('-i source-audio.m4a');
    expect(sections).toContain(
      'aresample=48000:async=1:first_pts=0,aformat=channel_layouts=stereo,asetnsamples=n=4800',
    );
  });
});

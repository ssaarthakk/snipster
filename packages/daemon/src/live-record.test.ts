import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Runner } from '@snipster/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  cutSegments,
  pickSegments,
  recordArgs,
  recorderFault,
  type Segment,
  stalled,
} from './live-record.ts';

// 02:00:00 local on launch night; segment n starts 10 n seconds later.
const T0 = new Date(2026, 10, 19, 2, 0, 0).getTime();
const at = (n: number) => T0 + n * 10_000;
const two = (n: number) => String(n).padStart(2, '0');
// The name ffmpeg's strftime gives a segment starting then.
function segmentName(ms: number) {
  const d = new Date(ms);
  const day = `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}`;
  return `seg-${day}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}.ts`;
}
const listed = (count: number): Segment[] =>
  Array.from({ length: count }, (_, n) => ({ file: segmentName(at(n)), startMs: at(n) }));

// ffprobe's answer for a recording: its length, and whether its audio stream holds sound.
const probed = (durationS: number, channels: number) =>
  JSON.stringify({
    streams: [
      { codec_type: 'video', width: 1920, height: 1080, r_frame_rate: '60/1' },
      { codec_type: 'audio', channels },
    ],
    format: { duration: String(durationS) },
  });

// ffmpeg succeeds; ffprobe answers `probe`.
const tools = (probe: string) => {
  const calls: string[][] = [];
  const run: Runner = async (command, args) => {
    calls.push([command, ...args]);
    return { code: 0, stdout: command === 'ffprobe' ? probe : '', stderr: '' };
  };
  return { run, calls };
};

let dir = '';
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'snipster-live-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const record = async (count: number) => {
  for (const segment of listed(count)) {
    await writeFile(join(dir, segment.file), 'ts');
  }
};

describe('recordArgs', () => {
  it('does take the sound from the second link when YouTube gives two', () => {
    const args = recordArgs(['video.m3u8', 'audio.m3u8'], 'live');
    expect(args.join(' ')).toContain('-i video.m3u8 -i audio.m3u8 -map 0:v:0 -map 1:a:0 -c copy');
  });

  it('does take both from one muxed link', () => {
    expect(recordArgs(['muxed.m3u8'], 'live').join(' ')).toContain('-map 0:v:0 -map 0:a:0? -c');
  });
});

describe('stalled', () => {
  it('does not call a recorder stalled while it is starting or writing', () => {
    expect(stalled([], { startedMs: T0, nowMs: T0 + 40_000 })).toBe(false);
    expect(stalled(listed(3), { startedMs: T0, nowMs: at(2) + 40_000 })).toBe(false);
  });

  it('does call a recorder stalled 45 s after its last segment, or its start with none', () => {
    expect(stalled(listed(3), { startedMs: T0, nowMs: at(2) + 46_000 })).toBe(true);
    expect(stalled([], { startedMs: T0, nowMs: T0 + 46_000 })).toBe(true);
  });

  it('does give a restarted recorder time, whatever the last one left behind', () => {
    expect(stalled(listed(3), { startedMs: at(20), nowMs: at(20) + 30_000 })).toBe(false);
  });
});

describe('recorderFault', () => {
  it('does report a recording whose newest finished segment has no sound', async () => {
    await record(4);
    const clock = { startedMs: T0, nowMs: at(3) + 5000 };
    expect(await recorderFault(tools(probed(10, 0)), dir, clock)).toBe(
      'The source has no audio track',
    );
    expect(await recorderFault(tools(probed(10, 2)), dir, clock)).toBeNull();
  });

  it('does not judge a recorder by a segment the last one wrote', async () => {
    await record(4);
    const { run, calls } = tools(probed(10, 0));
    expect(await recorderFault({ run }, dir, { startedMs: at(3), nowMs: at(3) + 5000 })).toBeNull();
    expect(calls).toEqual([]);
  });

  it('does report a recorder that writes nothing', async () => {
    await record(4);
    const clock = { startedMs: T0, nowMs: at(3) + 60_000 };
    expect(await recorderFault(tools(probed(10, 2)), dir, clock)).toBe('no new segment for 45 s');
  });
});

describe('pickSegments', () => {
  it('does pick the finished segments that overlap the span', () => {
    const picked = pickSegments(listed(20), { fromMs: at(2) + 5000, toMs: at(6) });
    expect(picked?.map((s) => s.startMs)).toEqual([at(2), at(3), at(4), at(5)]);
  });

  it('does leave out the newest segment, which is still being written', () => {
    const picked = pickSegments(listed(6), { fromMs: at(2), toMs: at(6) });
    expect(picked?.map((s) => s.startMs)).toEqual([at(2), at(3), at(4)]);
  });

  it('does pick nothing when the recording covers under 60% of the span', () => {
    expect(pickSegments(listed(6), { fromMs: at(3), toMs: at(13) })).toBeNull();
  });
});

describe('cutSegments', () => {
  const span = { fromMs: at(1), toMs: at(11) };

  it('does join the segments and give the cut’s real start', async () => {
    await record(20);
    const { run, calls } = tools(probed(100, 2));
    const out = join(dir, 'cut.mp4');
    expect(await cutSegments({ run }, dir, span, out)).toEqual({ cutStart: at(1) });
    expect(calls[0]?.join(' ')).toContain(`-f concat -safe 0 -i ${out}.txt -c copy`);
    expect(existsSync(`${out}.txt`)).toBe(false);
  });

  it('does refuse a cut without sound, so no job is queued for it', async () => {
    await record(20);
    const cut = await cutSegments(tools(probed(100, 0)), dir, span, join(dir, 'cut.mp4'));
    expect(cut).toEqual({ fault: 'The source has no audio track' });
  });

  it('does refuse a cut that came out far shorter than asked', async () => {
    await record(20);
    const cut = await cutSegments(tools(probed(40, 2)), dir, span, join(dir, 'cut.mp4'));
    expect(cut).toEqual({ fault: 'the cut is 40 s long, of 100 s asked' });
  });

  it('does not run ffmpeg when the recording does not cover the moment', async () => {
    await record(3);
    const { run, calls } = tools(probed(100, 2));
    const cut = await cutSegments({ run }, dir, span, join(dir, 'cut.mp4'));
    expect(cut).toMatchObject({ fault: expect.stringContaining('does not cover it') });
    expect(calls).toEqual([]);
  });
});

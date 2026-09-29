import type { Faces, FaceTrack, SpeakerMap } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { type Frame, frameFor } from './reframe.ts';
import { detectStreamCam } from './stream-cam.ts';

// A face held still for 10 s in shot 0 (normalized box).
const face = (id: string, x: number, y: number, size = 0.2, shot = 0): FaceTrack => ({
  id,
  shot,
  samples: Array.from({ length: 20 }, (_, i) => ({
    t: shot * 10 + i * 0.5,
    box: { x, y, w: size * 0.5625, h: size },
    jawOpen: 0,
    smile: 0,
    surprise: 0,
  })),
});

const frame = (tracks: FaceTrack[], speakers: SpeakerMap['tracks'] = []): Frame => ({
  width: 1920,
  height: 1080,
  faces: { fps: 2, tracks },
  speakers: { tracks: speakers },
  streamCam: null,
  streamAvatar: false,
});

const piece = { srcStart: 1, srcEnd: 4, speaker: null, shot: 0 };

describe('frameFor', () => {
  it('uses the blurred full-frame fallback when no face is visible', () => {
    expect(frameFor(frame([]), piece)).toMatchObject({ layout: 'fallback', crops: [] });
  });

  it('crops a full-height 9:16 window centered on a single face', () => {
    const { layout, crops } = frameFor(frame([face('a', 0.6, 0.3)]), piece);
    expect(layout).toBe('single');
    // Face center x = (0.6 + 0.05625) × 1920 = 1260; the 606 px wide crop (even) is centered there.
    expect(crops).toEqual([{ x: 957, y: 0, w: 606, h: 1080 }]);
  });

  it('puts captions and hook under a face that sits high (podcast framing)', () => {
    expect(frameFor(frame([face('a', 0.4, 0.3)]), piece)).toMatchObject({
      captionY: 1340,
      hookY: 1060,
    });
  });

  it('puts captions and hook above a face that sits low (webcam streamer)', () => {
    // Face from y 0.55 to 0.8 of the frame → 1056–1536 px in the Short.
    expect(frameFor(frame([face('a', 0.4, 0.55, 0.25)]), piece)).toMatchObject({
      captionY: 906,
      hookY: 626,
    });
  });

  it('puts captions under the chin and the hook on top for a face filling the frame', () => {
    expect(frameFor(frame([face('a', 0.4, 0.2, 0.6)]), piece)).toMatchObject({
      captionY: 1650,
      hookY: 150,
    });
  });

  it('keeps the crop inside the frame for a face at the edge', () => {
    const [crop] = frameFor(frame([face('a', 0.95, 0.3)]), piece).crops;
    expect((crop?.x ?? 0) + (crop?.w ?? 0)).toBeLessThanOrEqual(1920);
  });

  it('frames two nearby faces together in one crop', () => {
    const result = frameFor(frame([face('a', 0.42, 0.3), face('b', 0.5, 0.3)]), piece);
    expect(result.layout).toBe('single');
  });

  it('stacks two far-apart faces with the current speaker on top', () => {
    const tracks = [face('left', 0.1, 0.3), face('right', 0.8, 0.3)];
    const speakers = [
      { trackId: 'left', shot: 0, speaker: 'A', confidence: 0.9 },
      { trackId: 'right', shot: 0, speaker: 'B', confidence: 0.9 },
    ];
    const result = frameFor(frame(tracks, speakers), { ...piece, speaker: 'B' });
    expect(result.layout).toBe('split');
    expect(result.crops[0]?.x).toBeGreaterThan(960);
    expect(result.captionY).toBe(960);
  });

  it('does not stack one person twice when their face track breaks mid-shot', () => {
    const early = face('a', 0.1, 0.3);
    const broken = {
      ...early,
      samples: early.samples.filter((s) => s.t < 2.5),
    };
    const later = {
      ...face('b', 0.8, 0.3),
      samples: face('b', 0.8, 0.3).samples.filter((s) => s.t >= 2.5),
    };
    expect(frameFor(frame([broken, later]), piece).layout).toBe('single');
  });

  it('ignores faces that are not on screen during the piece', () => {
    expect(frameFor(frame([face('later', 0.5, 0.3, 0.2, 1)]), piece).layout).toBe('fallback');
  });

  it('uses the stream layout, content on top and facecam below, when the video has a facecam', () => {
    const cam = { x: 1500, y: 800, w: 300, h: 250 };
    const result = frameFor({ ...frame([]), streamCam: cam }, piece);
    expect(result.layout).toBe('stream');
    const camCrop = result.crops[1];
    // Inside the facecam box (1500–1800 × 800–1050).
    expect(camCrop?.x).toBeGreaterThanOrEqual(1500);
    expect((camCrop?.y ?? 0) + (camCrop?.h ?? 0)).toBeLessThanOrEqual(1050);
    expect((result.crops[1]?.w ?? 0) / (result.crops[1]?.h ?? 1)).toBeCloseTo(1080 / 768, 1);
  });

  it('keeps framing a face that is briefly hidden, using where it is in the rest of the shot', () => {
    const later = face('a', 0.6, 0.3);
    const hidden = { ...later, samples: later.samples.filter((s) => s.t > 6) };
    const result = frameFor(frame([hidden]), piece);
    expect(result.layout).toBe('single');
    expect(result.crops[0]?.x).toBe(957);
  });

  it('stays on the full-screen cam when the face is hidden behind an object (not the stream layout)', () => {
    const big = face('big', 0.4, 0.3, 0.3);
    const hidden = { ...big, samples: big.samples.filter((s) => s.t > 6) };
    const cam = { x: 0, y: 100, w: 380, h: 300 };
    expect(frameFor({ ...frame([hidden]), streamCam: cam }, piece).layout).toBe('single');
  });

  it('crops a tall avatar column inside the box and centers the game beside it', () => {
    // A 4:3 game on the left, chat + avatar in a right column (x 0.67, full height).
    const cam = { x: 1286, y: 300, w: 634, h: 778 };
    const [content, camCrop] = frameFor({ ...frame([]), streamCam: cam }, piece).crops;
    expect((content?.x ?? 0) + (content?.w ?? 0) / 2).toBeCloseTo(643, -1);
    expect(camCrop?.x).toBeGreaterThanOrEqual(1286);
    expect(camCrop?.w).toBeLessThanOrEqual(634);
  });

  // A large face that shows up `offset` seconds after the piece, in the same long shot.
  const laterFace = (offset: number) => ({
    ...face('streamer', 0.4, 0.3, 0.3),
    samples: face('streamer', 0.4, 0.3, 0.3).samples.map((s) => ({ ...s, t: s.t + offset })),
  });

  it('stays on the full-screen cam when the face is only detected a little later in a dim shot', () => {
    // Just Chatting in a dark room: the face drops out for a while.
    const cam = { x: 0, y: 100, w: 380, h: 300 };
    expect(frameFor({ ...frame([laterFace(30)]), streamCam: cam }, piece).layout).toBe('single');
  });

  it('treats a streamer sitting back from the camera (3% of the frame) as the full-screen cam', () => {
    const cam = { x: 0, y: 100, w: 380, h: 300 };
    const sittingBack = frame([face('streamer', 0.4, 0.4, 0.23)]);
    expect(frameFor({ ...sittingBack, streamCam: cam }, piece).layout).toBe('single');
  });

  it('keeps the stream layout when the only large face is far away in an hour-long gameplay shot', () => {
    // A game character's face 20 minutes later.
    const cam = { x: 0, y: 100, w: 380, h: 300 };
    expect(frameFor({ ...frame([laterFace(1200)]), streamCam: cam }, piece).layout).toBe('stream');
  });

  it('always uses the stream layout for a VTuber avatar, even with a large game face on screen', () => {
    const cam = { x: 1286, y: 300, w: 634, h: 778 };
    const withNpc = { ...frame([face('npc', 0.3, 0.2, 0.4)]), streamCam: cam, streamAvatar: true };
    expect(frameFor(withNpc, piece).layout).toBe('stream');
  });

  it('frames the speaker normally while the cam is full screen (Just Chatting)', () => {
    const cam = { x: 0, y: 100, w: 380, h: 300 };
    const result = frameFor({ ...frame([face('big', 0.4, 0.3, 0.3)]), streamCam: cam }, piece);
    expect(result.layout).toBe('single');
  });
});

describe('detectStreamCam', () => {
  const shots = {
    shots: [0, 1, 2, 3].map((index) => ({ index, start: index * 10, end: index * 10 + 10 })),
  };
  const tracks = (x: number, y: number, size: number) =>
    [0, 1, 2, 3].map((shot) => face(`s${shot}`, x, y, size, shot));

  it('finds a small face that stays in the same corner in most shots', () => {
    const cam = detectStreamCam(
      { fps: 2, tracks: tracks(0.8, 0.75, 0.15) } satisfies Faces,
      shots,
      1920,
      1080,
    );
    expect(cam).not.toBeNull();
    expect(cam?.x).toBeGreaterThan(1400);
  });

  it('ignores a large face in the middle (a normal talking head)', () => {
    expect(
      detectStreamCam({ fps: 2, tracks: tracks(0.4, 0.2, 0.5) }, shots, 1920, 1080),
    ).toBeNull();
  });

  it('ignores a small face that shows up in only a few shots', () => {
    const few = { fps: 2, tracks: tracks(0.8, 0.75, 0.15).slice(0, 1) };
    expect(detectStreamCam(few, shots, 1920, 1080)).toBeNull();
  });
});

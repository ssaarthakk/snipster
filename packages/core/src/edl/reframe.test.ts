import type { FaceTrack, SpeakerMap } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { type Frame, frameFor } from './reframe.ts';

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
  fps: 30,
  faces: { fps: 2, tracks },
  speakers: { tracks: speakers },
  streamCam: null,
  streamAvatar: false,
  camSamples: [],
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
      hookY: 1110,
    });
  });

  it('puts captions and hook above a face that sits low (webcam streamer)', () => {
    // Face from y 0.55 to 0.8 of the frame → 1056–1536 px in the Short.
    expect(frameFor(frame([face('a', 0.4, 0.55, 0.25)]), piece)).toMatchObject({
      captionY: 906,
      hookY: 681,
    });
  });

  it('puts captions under the chin and the hook on top for a face filling the frame', () => {
    expect(frameFor(frame([face('a', 0.4, 0.2, 0.6)]), piece)).toMatchObject({
      captionY: 1650,
      hookY: 205,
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
    expect(result).toMatchObject({ captionY: 1190, hookY: 960 });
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

  it('keeps framing a face that is briefly hidden, using where it is in the rest of the shot', () => {
    const later = face('a', 0.6, 0.3);
    const hidden = { ...later, samples: later.samples.filter((s) => s.t > 6) };
    const result = frameFor(frame([hidden]), piece);
    expect(result.layout).toBe('single');
    expect(result.crops[0]?.x).toBe(957);
  });

  it('crops a tall avatar column inside the box and centers the game beside it', () => {
    // A 4:3 game on the left, chat + avatar in a right column (x 0.67, full height).
    const cam = { x: 1286, y: 300, w: 634, h: 778 };
    const avatar = { ...frame([]), streamCam: cam, streamAvatar: true };
    const [content, camCrop] = frameFor(avatar, piece).crops;
    expect((content?.x ?? 0) + (content?.w ?? 0) / 2).toBeCloseTo(643, -1);
    expect(camCrop?.x).toBeGreaterThanOrEqual(1286);
    expect(camCrop?.w).toBeLessThanOrEqual(634);
  });

  it('always uses the stream layout for a VTuber avatar, even with a large game face on screen', () => {
    const cam = { x: 1286, y: 300, w: 634, h: 778 };
    const withNpc = { ...frame([face('npc', 0.3, 0.2, 0.4)]), streamCam: cam, streamAvatar: true };
    expect(frameFor(withNpc, piece).layout).toBe('stream');
  });

  it('frames the speaker normally while the cam is full screen (Just Chatting)', () => {
    // The saved box is where the facecam sits in game scenes; the scan finds no small face here.
    const cam = { x: 0, y: 100, w: 380, h: 300 };
    const result = frameFor({ ...frame([face('big', 0.4, 0.3, 0.3)]), streamCam: cam }, piece);
    expect(result.layout).toBe('single');
  });
});

describe('frameFor with a facecam scan of the Short', () => {
  // xQc's face as the edge-tile scan found it in GTA (cam left-middle), 2 samples a second.
  const camFace = { x: 0.102, y: 0.284, w: 0.05, h: 0.096 };
  const scanned = (from: number, to: number, found: (t: number) => boolean) =>
    Array.from({ length: (to - from) * 2 }, (_, i) => from + i / 2).map((t) => ({
      t,
      boxes: found(t) ? [camFace] : [],
    }));
  // The saved box, drawn where the cam was in another scene (top-left, over the game's HUD).
  const savedBox = { x: 0, y: 0, w: 434, h: 326 };

  it('uses the stream layout only for the pieces where the facecam is on screen', () => {
    const samples = scanned(0, 20, (t) => t < 10);
    const withScan = { ...frame([]), streamCam: savedBox, camSamples: samples };
    expect(frameFor(withScan, piece).layout).toBe('stream');
    expect(frameFor(withScan, { ...piece, srcStart: 13, srcEnd: 17 }).layout).toBe('fallback');
  });

  it('puts the cam panel on the face found, not on the saved box', () => {
    const withScan = { ...frame([]), streamCam: savedBox, camSamples: scanned(0, 10, () => true) };
    const camCrop = frameFor(withScan, piece).crops[1];
    // The face spans y 307–410 px; the saved box ends at 326.
    expect(camCrop?.y).toBeLessThanOrEqual(307);
    expect((camCrop?.y ?? 0) + (camCrop?.h ?? 0)).toBeGreaterThanOrEqual(410);
  });

  it('gives the game a taller panel and the cam a 16:9 strip when the Short is game-first', () => {
    const withScan = { ...frame([]), camSamples: scanned(0, 10, () => true), gameFirst: true };
    const { layout, crops, captionY, hookY } = frameFor(withScan, piece);
    expect(layout).toBe('stream');
    const [content, cam] = crops;
    // 1080×1344 panel (aspect 0.80) from a 1080 px tall frame; cam strip 1080×576 (1.875).
    expect(content).toMatchObject({ w: 866, h: 1080 });
    expect((cam?.w ?? 0) / (cam?.h ?? 1)).toBeCloseTo(1.875, 1);
    // The hook box on the seam, the captions above it in the game panel, off the cam's face.
    expect([hookY, captionY]).toEqual([1344, 1114]);
  });

  it('moves the content crop to the director’s action and keeps the scan’s cam', () => {
    // The director named a cam bottom right; the scan found it left-middle.
    const scene = {
      srcStart: 0,
      srcEnd: 10,
      cam: { x: 12 / 16, y: 5 / 9, w: 4 / 16, h: 4 / 9 },
      action: { x: 7 / 16, y: 1 / 9, w: 4 / 16, h: 5 / 9 },
    };
    const withScan = {
      ...frame([]),
      camSamples: scanned(0, 10, () => true),
      scenes: [scene],
      actionOnly: true,
    };
    const [content, cam] = frameFor(withScan, piece).crops;
    expect((content?.x ?? 0) + (content?.w ?? 0) / 2).toBeCloseTo(1080, -1);
    // xQc's face is at x 196–292 px.
    expect(cam?.x).toBeLessThanOrEqual(196);
    expect((cam?.x ?? 0) + (cam?.w ?? 0)).toBeGreaterThanOrEqual(292);
  });

  it('keeps the facecam layout with a large face in the video being watched', () => {
    const watched = frame([face('watched', 0.4, 0.3, 0.3)]);
    const withScan = { ...watched, camSamples: scanned(0, 10, () => true) };
    expect(frameFor(withScan, piece).layout).toBe('stream');
  });
});

describe('frameFor with the framing director', () => {
  // Bottom-left avatar (cells A6:C9) and the action right of the middle (cells H2:K6), for 0–10 s.
  const scene = {
    srcStart: 0,
    srcEnd: 10,
    cam: { x: 0, y: 5 / 9, w: 3 / 16, h: 4 / 9 },
    action: { x: 7 / 16, y: 1 / 9, w: 4 / 16, h: 5 / 9 },
  };

  it('puts the named cam in a panel that holds it, and the content crop on the action', () => {
    const { layout, crops } = frameFor({ ...frame([]), scenes: [scene] }, piece);
    expect(layout).toBe('stream');
    const [content, cam] = crops;
    // The action's center is x 1080; the content crop is centered there.
    expect((content?.x ?? 0) + (content?.w ?? 0) / 2).toBeCloseTo(1080, -1);
    // The cam cells span x 0–360 and y 600–1080; the panel holds them.
    expect(cam?.x).toBeLessThanOrEqual(2);
    expect((cam?.w ?? 0) >= 360 && (cam?.y ?? 0) <= 602).toBe(true);
  });

  it('crops the action full height when no cam is on screen', () => {
    const noCam = { ...scene, cam: null };
    const { layout, crops } = frameFor({ ...frame([]), scenes: [noCam] }, piece);
    expect(layout).toBe('single');
    expect((crops[0]?.x ?? 0) + (crops[0]?.w ?? 0) / 2).toBeCloseTo(1080, -1);
  });

  it('keeps the usual framing outside the director’s scenes', () => {
    const later = { ...scene, srcStart: 20, srcEnd: 30 };
    expect(frameFor({ ...frame([]), scenes: [later] }, piece).layout).toBe('fallback');
  });
});

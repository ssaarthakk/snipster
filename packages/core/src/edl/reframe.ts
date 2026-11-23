// Default vertical framing per piece (product-plan §9). Pure; face boxes arrive normalized (0..1)
// and crops leave in source pixels. Claude never picks crops (ADR-0004); the framing director only
// names grid cells (the cam, the action), and the crops are built here.
import type {
  Box,
  CamScan,
  Faces,
  FaceTrack,
  FramingScene,
  Layout,
  SpeakerMap,
} from '@snipster/shared';
import { camFor, medianBox, type Norm, STREAM_CAM_ASPECT } from './cam.ts';

const SPLIT_ASPECT = 1080 / 960;
// Game-first (an action Short): a 1080×1344 game panel over a 1080×576 cam strip (a 16:9 webcam).
const GAME_FIRST_SEAM = 1344;
const FULL_ASPECT = 1080 / 1920;
const SPLIT_SEAM = 960;
const STREAM_SEAM = 1152;
// The hook box sits on a two-panel seam; the captions this far off it, away from the cam's face.
const CAPTIONS_OFF_SEAM = 230;
// Output y of the caption line, kept away from where this layout puts faces.
const CAPTION_Y: Record<Layout, number> = {
  single: 1340,
  split: SPLIT_SEAM + CAPTIONS_OFF_SEAM,
  stream: STREAM_SEAM - CAPTIONS_OFF_SEAM,
  fallback: 1450,
};
const MIN_SAMPLES = 2;
// A split crop is about three face heights tall, with the face a little above the middle.
const SPLIT_FACE_HEIGHTS = 3.2;
const SPLIT_FACE_Y = 0.45;

export type Frame = {
  readonly width: number;
  readonly height: number;
  readonly fps: number;
  readonly faces: Faces;
  readonly speakers: SpeakerMap;
  // The channel's saved facecam box (source px), when it has one.
  readonly streamCam: Box | null;
  // The cam is a VTuber avatar: always the stream layout (never a full-screen camera).
  readonly streamAvatar: boolean;
  // The Short's facecam scan (camfind): each piece uses the cam found there, and no cam layout
  // where none was found. Empty for a VTuber avatar (anime faces are not detected) and before the
  // Short's spans are known.
  readonly camSamples: CamScan['samples'];
  // The framing director's scenes (shorts/NN.framing.json), when it ran: they come first.
  readonly scenes?: readonly FramingScene[];
  // The director was asked only where the action is (an action Short): the scan's cam stays.
  readonly actionOnly?: boolean;
  // An action Short (edl/action.ts): the game gets the taller panel.
  readonly gameFirst?: boolean;
};
export type Framing = {
  readonly layout: Layout;
  readonly crops: Box[];
  readonly captionY: number;
  readonly hookY: number;
};
function trackBox(track: FaceTrack, start: number, end: number): Norm | null {
  const boxes = track.samples.filter((s) => s.t >= start && s.t <= end).map((s) => s.box);
  return boxes.length < MIN_SAMPLES ? null : medianBox(boxes);
}

// Even sizes: yuv420p chroma needs them.
export const even = (n: number) => Math.max(2, 2 * Math.floor(n / 2));
const place = (center: number, size: number, limit: number) =>
  Math.round(Math.min(Math.max(0, center - size / 2), limit - size));

// The largest box of the given aspect centered near (cx, cy), inside the frame.
type Want = {
  readonly cx: number;
  readonly cy: number;
  readonly aspect: number;
  readonly maxH: number;
};

function fitCrop(frame: Frame, { cx, cy, aspect, maxH }: Want): Box {
  const h = even(Math.min(maxH, frame.height, frame.width / aspect));
  const w = even(Math.min(h * aspect, frame.width));
  return { x: place(cx, w, frame.width), y: place(cy, h, frame.height), w, h };
}

const centerX = (frame: Frame, b: Norm) => (b.x + b.w / 2) * frame.width;
const fullCrop = (frame: Frame, cx: number) =>
  fitCrop(frame, { cx, cy: frame.height / 2, aspect: FULL_ASPECT, maxH: frame.height });

function splitCrop(frame: Frame, b: Norm): Box {
  const h = Math.min(frame.height, b.h * frame.height * SPLIT_FACE_HEIGHTS);
  const faceY = (b.y + b.h / 2) * frame.height;
  const cy = faceY + (0.5 - SPLIT_FACE_Y) * h;
  return fitCrop(frame, { cx: centerX(frame, b), cy, aspect: SPLIT_ASPECT, maxH: h });
}

// Centre of the hook box for layouts whose faces sit at fixed places.
const HOOK_Y: Record<Layout, number> = {
  single: 1110,
  split: SPLIT_SEAM,
  stream: STREAM_SEAM,
  fallback: 430,
};

const framing = (layout: Layout, crops: Box[]): Framing => ({
  layout,
  crops,
  captionY: CAPTION_Y[layout],
  hookY: HOOK_Y[layout],
});

const OUT_H = 1920;
// Output y where a face that sits high in the crop ends (podcast framing); below it, text fits.
const FACE_HIGH_BOTTOM = 1100;
// Output y below which a face counts as sitting low (a webcam streamer); above it, text fits.
const FACE_LOW_TOP = 700;
const TEXT_GAP = 150;
const HOOK_ABOVE_CAPTIONS = 225;
// Hook box centres: at the top of the frame, and the highest it may go.
const HOOK_TOP = 205;
const HOOK_MIN = 175;

// Text never crosses the face: captions and hook go under a face that sits high, above one that sits
// low, and for a face filling the frame the captions go under the chin and the hook to the top.
function singleFraming(frame: Frame, crop: Box, face: Norm): Framing {
  const toOut = (y: number) => ((y * frame.height - crop.y) / crop.h) * OUT_H;
  const [top, bottom] = [toOut(face.y), toOut(face.y + face.h)];
  if (bottom <= FACE_HIGH_BOTTOM) {
    return framing('single', [crop]);
  }
  if (top >= FACE_LOW_TOP) {
    const captionY = Math.round(Math.max(400, top - TEXT_GAP));
    const hookY = Math.max(HOOK_MIN, captionY - HOOK_ABOVE_CAPTIONS);
    return { ...framing('single', [crop]), captionY, hookY };
  }
  return {
    ...framing('single', [crop]),
    captionY: Math.round(Math.min(1650, bottom + 120)),
    hookY: HOOK_TOP,
  };
}

// A cam box this tall is a side column (chat + avatar next to a 4:3 game), not an overlay.
const SIDE_COLUMN_H = 0.6;
// Faces and avatars sit in the upper part of a cam box.
const CAM_FACE_Y = 0.4;

// Content center: the middle of the frame, or of what is left beside a side column.
function contentCenterX(frame: Frame, cam: Box): number {
  if (cam.h < SIDE_COLUMN_H * frame.height) {
    return frame.width / 2;
  }
  const camRight = cam.x + cam.w;
  return cam.x + cam.w / 2 > frame.width / 2 ? cam.x / 2 : (camRight + frame.width) / 2;
}

function streamFraming(frame: Frame, cam: Box, contentX = contentCenterX(frame, cam)): Framing {
  const seam = frame.gameFirst ? GAME_FIRST_SEAM : STREAM_SEAM;
  const camAspect = 1080 / (OUT_H - seam);
  const content = fitCrop(frame, {
    cx: contentX,
    cy: frame.height / 2,
    aspect: 1080 / seam,
    maxH: frame.height,
  });
  // The cam crop stays inside the box (a tall avatar would otherwise pull in the game beside it).
  const w = Math.min(cam.w, cam.h * camAspect);
  const h = w / camAspect;
  const camCrop = fitCrop(frame, {
    cx: cam.x + cam.w / 2,
    cy: cam.y + Math.max(h / 2, cam.h * CAM_FACE_Y),
    aspect: camAspect,
    maxH: h,
  });
  return {
    ...framing('stream', [content, camCrop]),
    captionY: seam - CAPTIONS_OFF_SEAM,
    hookY: seam,
  };
}

type Visible = { box: Norm; speaker: string | null; times: ReadonlySet<number> };

// Sample times rounded to 0.1 s: a track and its continuation (tracking broke mid-shot) never share
// one, but two people on screen together do.
const MIN_TOGETHER = 2;
const timesIn = (track: FaceTrack, start: number, end: number) =>
  new Set(track.samples.filter((s) => s.t >= start && s.t <= end).map((s) => Math.round(s.t * 10)));
const together = (a: Visible, b: Visible) =>
  [...a.times].filter((t) => b.times.has(t)).length >= MIN_TOGETHER;

// Two faces that fit one full-height crop share it; otherwise they are stacked, speaker on top.
function twoFaces(frame: Frame, [first, second]: [Visible, Visible]): Framing {
  const left = Math.min(first.box.x, second.box.x) * frame.width;
  const right = Math.max(first.box.x + first.box.w, second.box.x + second.box.w) * frame.width;
  const crop = fullCrop(frame, (left + right) / 2);
  if (right - left <= crop.w * 0.9) {
    const top = Math.min(first.box.y, second.box.y);
    const bottom = Math.max(first.box.y + first.box.h, second.box.y + second.box.h);
    return singleFraming(frame, crop, { x: left / frame.width, y: top, w: 0, h: bottom - top });
  }
  return framing('split', [splitCrop(frame, first.box), splitCrop(frame, second.box)]);
}

type PieceSpan = {
  readonly srcStart: number;
  readonly srcEnd: number;
  readonly speaker: string | null;
  // Camera shot of the piece: faces are tracked per shot.
  readonly shot: number;
};

// A face in a dim room drops out for 10–15 s at a time; a stream's gameplay can be one shot for an
// hour, with game characters' faces far away in it.
const NEARBY_S = 60;

// The largest face in the shot near the piece: stands in when it is hidden or not detected during
// the piece (an object in front of it, a dim room).
function nearbyFace(frame: Frame, piece: PieceSpan): Norm | null {
  const boxes = frame.faces.tracks
    .filter((t) => t.shot === piece.shot)
    .flatMap((t) => trackBox(t, piece.srcStart - NEARBY_S, piece.srcEnd + NEARBY_S) ?? []);
  return boxes.sort((a, b) => b.w * b.h - a.w * a.h)[0] ?? null;
}

// A cam panel that holds all of the director's cells.
const camPanel = (frame: Frame, cam: Norm) =>
  fitCrop(frame, {
    cx: centerX(frame, cam),
    cy: (cam.y + cam.h / 2) * frame.height,
    aspect: STREAM_CAM_ASPECT,
    maxH: Math.max(cam.h * frame.height, (cam.w * frame.width) / STREAM_CAM_ASPECT),
  });

// A VTuber avatar always sits in its box. A streamer's facecam is where the scan found it in this
// piece, or null (a full-screen cam, a scene without a cam).
const scannedCam = (frame: Frame, piece: PieceSpan) =>
  frame.streamAvatar && frame.streamCam
    ? frame.streamCam
    : camFor(frame.camSamples, piece, frame.streamCam, frame);

// The director's framing for a piece: the cam it named (or the scan's, when it was asked only about
// the action) in the cam panel, the content crop centered on the action; with no cam on screen, a
// full-height crop of the action.
function directed(frame: Frame, piece: PieceSpan): Framing | null {
  const middle = (piece.srcStart + piece.srcEnd) / 2;
  const scene = frame.scenes?.find((s) => middle >= s.srcStart && middle <= s.srcEnd);
  if (!scene) {
    return null;
  }
  const actionX = scene.action ? centerX(frame, scene.action) : undefined;
  const cam = frame.actionOnly ? scannedCam(frame, piece) : scene.cam && camPanel(frame, scene.cam);
  if (cam) {
    return streamFraming(frame, cam, actionX);
  }
  return actionX === undefined ? null : framing('single', [fullCrop(frame, actionX)]);
}

export function frameFor(frame: Frame, piece: PieceSpan): Framing {
  const chosen = directed(frame, piece);
  if (chosen) {
    return chosen;
  }
  const mapped = new Map(frame.speakers.tracks.map((t) => [t.trackId, t.speaker]));
  const visible = frame.faces.tracks
    .flatMap((track) => {
      const box = trackBox(track, piece.srcStart, piece.srcEnd);
      const times = timesIn(track, piece.srcStart, piece.srcEnd);
      return box ? [{ box, speaker: mapped.get(track.id) ?? null, times }] : [];
    })
    // The current speaker first, then the largest faces.
    .sort(
      (a, b) =>
        Number(b.speaker === piece.speaker) - Number(a.speaker === piece.speaker) ||
        b.box.w * b.box.h - a.box.w * a.box.h,
    );
  // With no cam in this piece the usual rules apply.
  const cam = scannedCam(frame, piece);
  if (cam) {
    return streamFraming(frame, cam);
  }
  const inShot = nearbyFace(frame, piece);
  const [first] = visible;
  if (!first) {
    return inShot
      ? singleFraming(frame, fullCrop(frame, centerX(frame, inShot)), inShot)
      : framing('fallback', []);
  }
  const second = visible.slice(1).find((other) => together(first, other));
  if (!second) {
    return singleFraming(frame, fullCrop(frame, centerX(frame, first.box)), first.box);
  }
  return twoFaces(frame, [first, second]);
}

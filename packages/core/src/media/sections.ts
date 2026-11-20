// Which stretches of a stream to download (Phase 9), and where a span's video is among them. Each
// Short may only use its design window (its sentences ±30: review fixes stay inside it), so the
// windows plus a margin are all the video a job needs. Pure.
import type { VideoIndex, VideoSection } from '@snipster/shared';
import { MediaError } from '../errors.ts';

export type Range = { readonly start: number; readonly end: number };
export type VideoAt = { readonly file: string; readonly seekS: number };

// Room around each window, so a section cut at a keyframe still covers it.
export const MARGIN_S = 10;
// Ranges closer than this are fetched as one: a few more seconds beat another download.
const MERGE_GAP_S = 30;

// Times are kept to the millisecond (media rules: 3 decimals).
export const ms = (s: number) => Math.round(s * 1000) / 1000;

export function sectionRanges(windows: readonly Range[], durationS: number): Range[] {
  const padded = windows
    .map((w) => ({
      start: Math.max(0, w.start - MARGIN_S),
      end: Math.min(durationS, w.end + MARGIN_S),
    }))
    .sort((a, b) => a.start - b.start);
  const merged: Range[] = [];
  for (const range of padded) {
    const last = merged.at(-1);
    if (last && range.start - last.end < MERGE_GAP_S) {
      merged[merged.length - 1] = { start: last.start, end: Math.max(last.end, range.end) };
    } else {
      merged.push(range);
    }
  }
  return merged;
}

// The file holding [start, end] and the time to seek to in it.
// `sectionStart`: where that file starts in source time.
export function locate(sections: readonly VideoSection[], start: number, end: number) {
  const section = sections.find((s) => start >= s.start && end <= s.end);
  if (!section) {
    throw new MediaError(
      `No downloaded video covers ${start.toFixed(1)}–${end.toFixed(1)} s of the source`,
    );
  }
  return { file: section.file, seekS: ms(start - section.start), sectionStart: section.start };
}

// A local file or the eval: the whole source.mp4.
export const fullIndex = (durationS: number): VideoIndex => ({
  sections: [{ file: 'source.mp4', start: 0, end: durationS }],
});

// `count` source times spread evenly over the ranges (the video that was downloaded, a moment).
export function spreadTimes(sections: readonly Range[], count: number): number[] {
  const total = sections.reduce((sum, s) => sum + (s.end - s.start), 0);
  return Array.from({ length: count }, (_, i) => {
    let into = (total * (i + 0.5)) / count;
    for (const s of sections) {
      if (into <= s.end - s.start) {
        return ms(s.start + into);
      }
      into -= s.end - s.start;
    }
    return sections.at(-1)?.end ?? 0;
  });
}

// What the judge page rates: raw moments (previews) and finished Shorts, in one shape. Ratings are
// keyed by source time span, so a re-render that covers the same moment keeps its rating.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  clock,
  previewFile,
  rate,
  ratingFor,
  readJson,
  renderedShorts,
  shortFile,
} from '@snipster/core';
import {
  type JudgedKind,
  type Judgement,
  MergedSchema,
  MetadataSchema,
  RateRequestSchema,
  type Span,
} from '@snipster/shared';
import { loadJudgments, readEvalSet, saveJudgments, type Video } from './eval-files.ts';
import { evalJobDirOf } from './paths.ts';

const jobDir = (video: Video) => evalJobDirOf(video.url);

type Item = {
  readonly id: string;
  readonly spans: readonly Span[];
  // Relative to the job folder.
  readonly file: string;
  readonly label: string;
  // The final judge's verdict (Shorts only); the page shows it after you rate, so it can't bias you.
  readonly judge: string | null;
};

// Only videos that `pnpm eval` has processed.
export async function judgeable(): Promise<Video[]> {
  const { episodes } = await readEvalSet();
  return episodes.filter((v) => existsSync(join(jobDir(v), 'previews', 'index.json')));
}

async function moments(jobDir: string): Promise<Item[]> {
  const { candidates } = await readJson(join(jobDir, 'merged.json'), MergedSchema);
  return candidates.map((c) => ({
    id: c.id,
    spans: c.spans,
    file: previewFile(c.id),
    label: `${c.id} · starts ${clock(c.spans[0]?.start ?? 0)} · ${Math.round(c.durationS)} s`,
    judge: null,
  }));
}

const judgeText = (j: Judgement) =>
  `Judge: ${j.verdict}${j.failures.map((f) => ` · ${f.kind}: ${f.detail}`).join('')}`;

// Shorts in rank order (01 = ranked best); a Short is identified by the source spans it cuts.
async function shorts(jobDir: string): Promise<Item[]> {
  return ((await renderedShorts(jobDir)) ?? []).map((s) => ({
    id: s.nn,
    spans: s.spans,
    file: shortFile(s.nn),
    label: `${s.title ?? s.nn} · ${Math.round(s.durationS ?? 0)} s`,
    judge: s.judge ? judgeText(s.judge) : null,
  }));
}

const itemsOf = (video: Video, kind: JudgedKind) =>
  kind === 'short' ? shorts(jobDir(video)) : moments(jobDir(video));

async function listed(video: Video, kind: JudgedKind) {
  const judgments = await loadJudgments(video.id, kind);
  return (await itemsOf(video, kind)).map((item) => {
    const rated = ratingFor(item.spans, judgments);
    return {
      id: item.id,
      label: item.label,
      rating: rated?.rating ?? null,
      note: rated?.note ?? '',
      judge: item.judge,
      media: `/media/${video.id}/${kind}/${item.id}.mp4`,
    };
  });
}

export async function videoList() {
  return Promise.all(
    (await judgeable()).map(async (video) => {
      const { title } = await readJson(join(jobDir(video), 'metadata.json'), MetadataSchema);
      return {
        id: video.id,
        kind: video.kind,
        title,
        shorts: await listed(video, 'short'),
        moments: await listed(video, 'moment'),
      };
    }),
  );
}

export async function mediaPath(
  videoId: string,
  kind: JudgedKind,
  id: string,
): Promise<string | null> {
  const video = (await judgeable()).find((v) => v.id === videoId);
  const item = video && (await itemsOf(video, kind)).find((i) => i.id === id);
  return video && item ? join(jobDir(video), item.file) : null;
}

export async function saveRating(body: string): Promise<void> {
  const request = RateRequestSchema.parse(JSON.parse(body));
  const video = (await judgeable()).find((v) => v.id === request.video);
  const item = video && (await itemsOf(video, request.kind)).find((i) => i.id === request.item);
  if (!video || !item) {
    throw new Error(`Unknown ${request.kind} ${request.video}/${request.item}`);
  }
  const entry = {
    spans: [...item.spans],
    rating: request.rating,
    note: request.note.trim(),
    ratedAt: new Date().toISOString(),
  };
  const judgments = await loadJudgments(video.id, request.kind);
  await saveJudgments(video.id, request.kind, rate(judgments, entry));
}

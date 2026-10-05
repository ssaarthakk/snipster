// `pnpm snip inspect [job id | words of its title]`: what a job's folder says, for debugging a
// failed job. The job log without progress lines, the video it downloaded, each Short's source span
// (flagged when no one video file covers it) and the cached steps.
import { existsSync, readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { clock, intentFile, readJson, readVideoIndex } from '@snipster/core';
import {
  type EdlIntent,
  EdlIntentSchema,
  MetadataSchema,
  ShortsSchema,
  TranscriptSchema,
  type VideoSection,
  type Word,
} from '@snipster/shared';
import { print } from './job-console.ts';
import { jobsDir, NOT_APP_JOBS } from './paths.ts';

const LOG_LINES = 20;

const span = (start: number, end: number) =>
  `${clock(start)}–${clock(end)} (${start.toFixed(1)}–${end.toFixed(1)} s)`;

// A Short's whole stretch of source, hook included: render needs it inside one video file
// (camfind reads one file per Short).
export function shortSpan(intent: EdlIntent, words: readonly Word[]) {
  const ranges = [...(intent.hook ? [intent.hook] : []), ...intent.segments];
  const from = Math.min(...ranges.map((r) => r.from));
  const to = Math.max(...ranges.map((r) => r.to));
  return { start: words[from]?.start ?? 0, end: words[to]?.end ?? 0 };
}

export const coveredBy = (sections: readonly VideoSection[], start: number, end: number) =>
  sections.find((s) => start >= s.start && end <= s.end)?.file ?? null;

// Progress lines (`faces: stage=faces seconds=60`) bury the step events and errors.
export const logTail = (log: string) =>
  log
    .split('\n')
    .filter((line) => line.trim() && !/: stage=/.test(line))
    .slice(-LOG_LINES);

async function title(jobDir: string) {
  const path = join(jobDir, 'metadata.json');
  if (!existsSync(path)) {
    return '(no metadata yet)';
  }
  const { title, channel } = await readJson(path, MetadataSchema);
  return channel ? `${channel} — ${title}` : title;
}

async function printShorts(jobDir: string, sections: readonly VideoSection[]) {
  const index = join(jobDir, 'shorts', 'index.json');
  if (!existsSync(index)) {
    print('\nShorts: none designed yet');
    return;
  }
  const { shorts } = await readJson(index, ShortsSchema);
  const { words } = await readJson(join(jobDir, 'transcript.json'), TranscriptSchema);
  print('\nShorts (source span → video file):');
  for (const short of shorts) {
    const path = join(jobDir, intentFile(short.nn));
    if (short.error !== null || !existsSync(path)) {
      print(`  ${short.nn}  not designed: ${short.error ?? 'no intent file'}`);
      continue;
    }
    const { start, end } = shortSpan(await readJson(path, EdlIntentSchema), words);
    const file = coveredBy(sections, start, end) ?? 'MISSING: no one video file covers it';
    const video = sections.length ? ` → ${file}` : '';
    const rendered = existsSync(join(jobDir, 'shorts', `${short.nn}.mp4`)) ? 'rendered' : '';
    print(`  ${short.nn}  ${span(start, end)}${video}  ${rendered}  ${short.title ?? ''}`);
  }
}

async function printJob(jobDir: string, id: string) {
  print(`Job ${id}: ${await title(jobDir)}`);
  print(`Folder: ${jobDir}`);
  print(`\nLog (last ${LOG_LINES} lines, logs/job.log):`);
  const log = join(jobDir, 'logs', 'job.log');
  for (const line of logTail(existsSync(log) ? await readFile(log, 'utf8') : '')) {
    print(`  ${line}`);
  }
  // A finished job's video is freed (Settings › Storage); then there is nothing to check against.
  const onDisk = ['video', 'source.mp4'].some((path) => existsSync(join(jobDir, path)));
  const { sections } = onDisk ? await readVideoIndex(jobDir) : { sections: [] };
  print(
    `\nVideo: ${onDisk ? `${sections.length} file(s)` : 'none on disk (not downloaded yet, or freed)'}`,
  );
  for (const s of sections) {
    print(`  ${s.file}  ${span(s.start, s.end)}`);
  }
  await printShorts(jobDir, sections);
  const manifests = join(jobDir, 'manifests');
  const cached = existsSync(manifests) ? readdirSync(manifests) : [];
  print(`\nCached steps: ${cached.map((f) => f.replace(/\.json$/, '')).join(', ') || 'none'}`);
  print(
    '  Retry skips these. Delete manifests/<step>.json to rerun a step and every one after it.',
  );
}

async function listJobs() {
  const ids = readdirSync(jobsDir()).filter((id) => !NOT_APP_JOBS.includes(id));
  return Promise.all(ids.map(async (id) => ({ id, title: await title(join(jobsDir(), id)) })));
}

export async function inspect(): Promise<number> {
  const query = process.argv.slice(3).join(' ').toLowerCase();
  const jobs = await listJobs();
  const matches = jobs.filter(
    (job) => job.id === query || (query && job.title.toLowerCase().includes(query)),
  );
  const [only] = matches;
  if (only && matches.length === 1) {
    await printJob(join(jobsDir(), only.id), only.id);
    return 0;
  }
  if (query && !only) {
    print(`No job matches '${query}'.`);
  }
  print('usage: pnpm snip inspect <job id | words of its title>');
  for (const job of only ? matches : jobs) {
    print(`  ${job.id}  ${job.title}`);
  }
  return query ? 1 : 0;
}

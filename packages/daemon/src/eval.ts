// `pnpm eval`: runs every eval video through ranking plus previews (cached steps are free, so a
// rerun only pays for what changed) and scores it against your ratings and, when listed, the
// creator's own Shorts. `pnpm eval judge` opens the rating page (product-plan §13).
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  clipSteps,
  type EpisodeResult,
  evaluateJob,
  formatReport,
  type OfficialClip,
  pipelineSteps,
  previewsStep,
  readJson,
} from '@snipster/core';
import { AsrOutputSchema } from '@snipster/shared';
import { evalDir, loadJudgments, readEvalSet, type Video } from './eval-files.ts';
import { print, runJob, stepContext } from './job-console.ts';
import { serveJudge } from './judge.ts';
import { evalJobDirOf } from './paths.ts';
import { readProfile } from './style.ts';

async function officialClip(url: string): Promise<OfficialClip> {
  const { jobDir, status } = await runJob(url, await clipSteps(url, stepContext));
  // A Short that fails to download counts as not found; the report lists it.
  if (status !== 'done') {
    return { url, words: [] };
  }
  // Its own transcribe step: the same ASR as the video, so the words match up.
  const asr = await readJson(join(jobDir, 'asr.json'), AsrOutputSchema);
  return { url, words: asr.words.map((word) => word.text) };
}

const judgmentsOf = async (id: string) => ({
  moments: await loadJudgments(id, 'moment'),
  shorts: await loadJudgments(id, 'short'),
});

async function evaluateVideo(video: Video): Promise<EpisodeResult> {
  print(`\n== ${video.id} (${video.kind})`);
  const { id, kind } = video;
  const style = video.style ? await readProfile(video.style) : null;
  const steps = [
    // The whole video: the previews cut every candidate moment, not just the designed Shorts.
    ...(await pipelineSteps(video.url, stepContext, { cam: video.cam ?? null, style, full: true })),
    previewsStep(stepContext),
  ];
  const { jobDir, status } = await runJob(video.url, steps, undefined, evalJobDirOf(video.url));
  if (status !== 'done') {
    return { id, kind, outcome: { error: status } };
  }
  const clips: OfficialClip[] = [];
  for (const url of video.clips) {
    clips.push(await officialClip(url));
  }
  return { id, kind, outcome: await evaluateJob(jobDir, await judgmentsOf(id), clips) };
}

// `pnpm eval [id …]`: only the named videos (for example while another needs hours of re-analysis).
async function runEval(only: readonly string[]): Promise<number> {
  const all = (await readEvalSet()).episodes;
  const unknown = only.filter((id) => !all.some((v) => v.id === id));
  if (unknown.length) {
    print(`Not in eval/set.json: ${unknown.join(', ')}`);
    return 1;
  }
  const episodes = only.length ? all.filter((v) => only.includes(v.id)) : all;
  if (!episodes.length) {
    print('eval/set.json has no videos yet (see eval/README.md).');
    return 1;
  }
  const results: EpisodeResult[] = [];
  for (const video of episodes) {
    const result = await evaluateVideo(video);
    results.push(result);
    if ('error' in result.outcome && result.outcome.error === 'waiting_for_quota') {
      print(
        "Claude can't be used now (usage limit, or logged out): stopping. Rerun later; finished steps are cached.",
      );
      break;
    }
  }
  const stamp = new Date().toISOString().slice(0, 16).replace(':', '');
  const report = formatReport(results, stamp.replace('T', ' '));
  await mkdir(join(evalDir, 'reports'), { recursive: true });
  await writeFile(join(evalDir, 'reports', `${stamp}.md`), report);
  print(`\n${report}\nRate unrated clips with: pnpm eval judge`);
  return results.every((r) => 'judged' in r.outcome) ? 0 : 1;
}

if (process.argv[2] === 'judge') {
  await serveJudge();
} else {
  process.exitCode = await runEval(process.argv.slice(2));
}

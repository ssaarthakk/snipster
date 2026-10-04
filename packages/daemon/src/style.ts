// `pnpm snip style <niche>`: builds a niche's style profile from the most-viewed Shorts of the clip
// channels in styles/<niche>.json (product-plan §8, ADR-0007). Profiles are checked in with the
// prompts, so eval runs are reproducible.
import { existsSync, readdirSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import {
  type AnalyzedReference,
  activeStyleVersion,
  buildProfile,
  listChannel,
  measureReference,
  pickReferences,
  readJson,
  referenceSteps,
  runProcess,
  type Step,
} from '@snipster/core';
import {
  AsrOutputSchema,
  NicheSchema,
  type Reference,
  ShotsSchema,
  SourceInfoSchema,
  type Spread,
  type StyleProfile,
  StyleProfileSchema,
  StyleSourcesSchema,
} from '@snipster/shared';
import { print, runJob, stepContext } from './job-console.ts';
import { dataDir, refJobDirOf } from './paths.ts';

const stylesDir = fileURLToPath(new URL('../../../styles', import.meta.url));

// YouTube's bot check trips on quick bursts of downloads, so new references are fetched slowly.
const PAUSE_MS = 5_000;

// The niches you can pick for a source: those with a built style profile.
export const listNiches = (): string[] =>
  readdirSync(stylesDir)
    .filter((name) => name.endsWith('.profile.json'))
    .map((name) => name.slice(0, -'.profile.json'.length))
    .sort();

export const readProfile = (niche: string): Promise<StyleProfile> =>
  readJson(join(stylesDir, `${NicheSchema.parse(niche)}.profile.json`), StyleProfileSchema);

// The style a niche's new jobs use: its active learned version (Phase 8), or the checked-in profile.
export async function styleFor(db: DatabaseSync, niche: string) {
  const version = activeStyleVersion(db, niche);
  return version
    ? { profile: version.profile, versionId: version.id }
    : { profile: await readProfile(niche), versionId: null };
}

// Each clip channel's latest Shorts with their views, in channel order (the style profile and the
// judge benchmark both start here).
export async function channelListings(niche: string): Promise<Reference[][]> {
  const sources = await readJson(join(stylesDir, `${niche}.json`), StyleSourcesSchema);
  const listings: Reference[][] = [];
  for (const channel of sources.channels) {
    // One unreachable channel leaves the others; each user checks there are enough Shorts.
    try {
      listings.push(await listChannel(stepContext, channel, sources.recent));
    } catch (error) {
      print(`could not list ${channel.name}: ${String(error)}`);
    }
  }
  return listings;
}

// A reference Short as a cached mini job, downloaded slowly the first time.
export async function runReference(reference: Reference, extra: readonly Step[] = []) {
  const dir = refJobDirOf(reference.url);
  if (!existsSync(join(dir, 'probe.json'))) {
    await sleep(PAUSE_MS);
  }
  const steps = [...(await referenceSteps(reference.url, stepContext)), ...extra];
  return runJob(reference.url, steps, undefined, dir);
}

async function analyze(reference: Reference): Promise<AnalyzedReference | null> {
  const { jobDir, status } = await runReference(reference);
  if (status !== 'done') {
    return null;
  }
  const [asr, shots, probe] = await Promise.all([
    readJson(join(jobDir, 'asr.json'), AsrOutputSchema),
    readJson(join(jobDir, 'shots.json'), ShotsSchema),
    readJson(join(jobDir, 'probe.json'), SourceInfoSchema),
  ]);
  return {
    reference,
    transcript: asr.words.map((word) => word.text).join(' '),
    measures: measureReference(asr, shots, probe.durationS),
  };
}

function printPacing({ stats }: StyleProfile) {
  const row = (label: string, s: Spread) =>
    print(`${label.padEnd(18)} ${s.median}  (middle half ${s.p25}–${s.p75})`);
  print('\nThe niche (median across references):');
  row('length s', stats.lengthS);
  row('cuts per 10 s', stats.cutsPer10s);
  row('words per s', stats.wordsPerSecond);
  row('first word s', stats.firstWordS);
  row('longest pauses s', stats.pauseS);
  print('Snipster: pauses over 0.3 s trimmed, a punch-in or cut at least every 4 s.');
}

export async function buildStyle(): Promise<number> {
  const niche = NicheSchema.safeParse(process.argv[3]);
  if (!niche.success) {
    print('usage: pnpm snip style <niche>   (reads styles/<niche>.json)');
    return 1;
  }
  const sources = await readJson(join(stylesDir, `${niche.data}.json`), StyleSourcesSchema);
  const references = pickReferences(await channelListings(niche.data), sources.perChannel);
  const analyzed: AnalyzedReference[] = [];
  for (const [i, reference] of references.entries()) {
    print(`\n== reference ${i + 1}/${references.length}: ${reference.channel}: ${reference.title}`);
    const result = await analyze(reference);
    if (result) {
      analyzed.push(result);
    }
  }
  print(`\nAsking Claude to describe the style of ${analyzed.length} Shorts…`);
  await mkdir(join(dataDir(), 'logs'), { recursive: true });
  const logPath = join(dataDir(), 'logs', `style-${niche.data}.jsonl`);
  const profile = await buildProfile(niche.data, analyzed, runProcess, logPath);
  const path = join(stylesDir, `${niche.data}.profile.json`);
  // Pretty-printed: profiles are reviewed in diffs.
  await writeFile(path, `${JSON.stringify(profile, null, 2)}\n`);
  printPacing(profile);
  print(`\nProfile: ${path}`);
  return 0;
}

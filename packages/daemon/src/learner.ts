// S13 learn (product-plan §6, Phase 8): once a week per connected channel, when enough of its Shorts
// have final stats, Claude compares the winners with the losers and writes a new style version,
// which new jobs use. "Learn now" on the Stats screen skips the wait.
import { join } from 'node:path';
import {
  addStyleVersion,
  LEARN_POOL,
  labelPosts,
  learnStyle,
  listChannels,
  listStyleVersions,
  type Runner,
  shouldLearn,
} from '@snipster/core';
import type { Job } from '@snipster/shared';
import { type Notify, raise } from './alerts.ts';
import { finalPosts, learnShorts } from './learn-data.ts';
import { styleFor } from './style.ts';

export type LearnerDeps = Notify & {
  readonly run: Runner;
  readonly jobDir: (job: Job) => string;
  // Where each run's raw Claude stream is logged.
  readonly logDir: string;
};

type Options = { readonly niche?: string; readonly force?: boolean };

// Claude needs 3 winners to use as examples.
const MIN_EXAMPLES = 3;

async function learnNiche(deps: LearnerDeps, niche: string, force: boolean): Promise<void> {
  const finals = finalPosts(deps.db, niche);
  const lastVersionAt =
    listStyleVersions(deps.db).find((v) => v.niche === niche)?.createdAt ?? null;
  const newSince = finals.filter((f) => !lastVersionAt || f.post.slotAt > lastVersionAt).length;
  const now = deps.now();
  if (!shouldLearn({ finals: finals.length, newSince, lastVersionAt, now, force })) {
    return;
  }
  const shorts = await learnShorts(deps.db, deps.jobDir, labelPosts(finals));
  // Winners whose files were deleted are left out; too few and Claude can't pick examples.
  if (shorts.filter((s) => s.label === 'winner').length < MIN_EXAMPLES) {
    return;
  }
  const { profile } = await styleFor(deps.db, niche);
  const logPath = join(deps.logDir, `learn-${niche}.jsonl`);
  const learned = await learnStyle(profile, shorts, deps.run, logPath);
  const basedOn = Math.min(finals.length, LEARN_POOL);
  addStyleVersion(deps.db, { niche, basedOn, profile: learned }, deps.now());
  raise(
    deps,
    `style-${niche}`,
    `Learned a new ${niche} style from ${basedOn} of your Shorts. New clips use it; you can roll back in Stats.`,
  );
  deps.publish({ type: 'changed', what: 'stats' });
}

// Runs one after another: a Learn now during the weekly run waits for it, then runs.
export function createLearner(deps: LearnerDeps) {
  let last: Promise<unknown> = Promise.resolve();
  const learnAll = async ({ niche, force = false }: Options) => {
    const niches = listChannels(deps.db).map((c) => c.niche);
    for (const each of niches.filter((n) => !niche || n === niche)) {
      await learnNiche(deps, each, force);
    }
  };
  return (options: Options = {}): Promise<void> => {
    const previous = last;
    const next = (async () => {
      // The previous run's outcome went to its own caller.
      await Promise.allSettled([previous]);
      await learnAll(options);
    })();
    last = next;
    return next;
  };
}

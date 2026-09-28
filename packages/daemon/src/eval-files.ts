// The eval set and your ratings live in the repo (eval/), so they are versioned with the prompts.
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJson } from '@snipster/core';
import { type EvalSet, EvalSetSchema, type Judgments, JudgmentsSchema } from '@snipster/shared';

export const evalDir = fileURLToPath(new URL('../../../eval', import.meta.url));

export type Video = EvalSet['episodes'][number];

export const readEvalSet = () => readJson(join(evalDir, 'set.json'), EvalSetSchema);

const judgmentsPath = (videoId: string) => join(evalDir, 'judgments', `${videoId}.json`);

export async function loadJudgments(videoId: string): Promise<Judgments> {
  const path = judgmentsPath(videoId);
  return existsSync(path) ? readJson(path, JudgmentsSchema) : { ratings: [] };
}

export async function saveJudgments(videoId: string, judgments: Judgments): Promise<void> {
  await mkdir(join(evalDir, 'judgments'), { recursive: true });
  // Pretty-printed: these files are reviewed in diffs.
  await writeFile(judgmentsPath(videoId), `${JSON.stringify(judgments, null, 2)}\n`);
}

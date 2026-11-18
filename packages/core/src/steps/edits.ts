// Your edits in Review: a hook pick (16c) or a trim (16f). The Short is rendered again from the
// edited intent, which is saved as its fix only once the render worked. It is not judged again:
// the edit only cuts or relabels the moment the check already saw.
import { join } from 'node:path';
import { type EdlIntent, MergedSchema, ShortsSchema, type TrimEdit } from '@snipster/shared';
import { trimIntent } from '../edl/trim.ts';
import { readJson, writeJson } from '../json-file.ts';
import type { WorkerContext } from '../worker.ts';
import { momentWords } from './design.ts';
import type { Heal } from './judge.ts';
import { fixFile, latestList, shortRenderer } from './shorts.ts';

export async function refixShort(
  ctx: WorkerContext,
  jobDir: string,
  { nn, intent }: { readonly nn: string; readonly intent: EdlIntent },
  { cam, llm }: Heal,
): Promise<void> {
  const rendered = await (await shortRenderer(ctx, jobDir, cam, llm))(nn, intent);
  if ('error' in rendered) {
    throw new Error(rendered.error);
  }
  await writeJson(join(jobDir, fixFile(nn)), intent);
  // Review shows the Short's length from its list.
  const list = latestList(jobDir);
  if (list) {
    const { shorts } = await readJson(list, ShortsSchema);
    const durationS = rendered.durationS;
    await writeJson(list, { shorts: shorts.map((s) => (s.nn === nn ? { ...s, durationS } : s)) });
  }
}

// The intent with its start or end moved, inside its moment's window; or why it can't move.
export async function trimmedIntent(
  jobDir: string,
  candidateId: string,
  intent: EdlIntent,
  edit: TrimEdit,
): Promise<EdlIntent | string> {
  const { candidates } = await readJson(join(jobDir, 'merged.json'), MergedSchema);
  const candidate = candidates.find((c) => c.id === candidateId);
  if (!candidate) {
    return 'the Short has no moment to trim within';
  }
  const { words, around } = await momentWords(jobDir);
  return trimIntent(intent, words, around(candidate), edit);
}

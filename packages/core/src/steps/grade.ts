// The quality bar between rank and design (docs/plans/2026-11-17-quality-bar.md): one Claude call
// grades every merged moment on its own (strong | maybe | weak) and names its kind. The tournament
// only orders moments against each other, so a dull stream still had a "best 6"; design now takes
// only the strong ones.
import { join } from 'node:path';
import {
  GRADES,
  type Grades,
  gradesSchema,
  MergedSchema,
  MetadataSchema,
  type StepModel,
} from '@snipster/shared';
import type { Step } from '../jobs/manifest.ts';
import { readJson, writeJson } from '../json-file.ts';
import { runLlm } from '../llm/index.ts';
import { promptText, renderPrompt } from '../llm/prompts.ts';
import type { LiveCut } from '../moments/live-cut.ts';
import type { WorkerContext } from '../worker.ts';
import {
  candidatesFile,
  freshLog,
  LLM_SETTINGS,
  liveNote,
  liveParam,
  liveTemplates,
  namedTagger,
  promptParams,
  TAG_INPUT_FILES,
} from './discover.ts';
import { candidateText } from './rank.ts';

async function gradePrompt(jobDir: string, live: LiveCut | null) {
  const { candidates } = await readJson(join(jobDir, 'merged.json'), MergedSchema);
  const metadata = await readJson(join(jobDir, 'metadata.json'), MetadataSchema);
  const { text } = await namedTagger(jobDir);
  const prompt = renderPrompt('grade', {
    title: metadata.title,
    channel: metadata.channel ?? 'unknown',
    count: candidates.length,
    candidates: candidates.map((c) => candidateText(c, text.range)).join('\n\n'),
  });
  return {
    ids: candidates.map((c) => c.id),
    prompt: live ? `${prompt}\n\n${liveNote(live)}` : prompt,
  };
}

// `live`: a live cut, whose grades are read knowing what it is (it gets a Short whatever they say).
export function gradeStep(
  ctx: WorkerContext,
  llm: StepModel = LLM_SETTINGS,
  live: LiveCut | null = null,
): Step {
  return {
    name: 'grade',
    version: 1,
    params: {
      ...promptParams(['grade-system', 'grade', ...liveTemplates(live)], llm),
      ...liveParam(live),
    },
    inputs: [
      'metadata.json',
      'merged.json',
      'looks.json',
      candidatesFile('story'),
      ...TAG_INPUT_FILES,
    ],
    outputs: ['grades.json'],
    run: async (jobDir) => {
      const { ids, prompt } = await gradePrompt(jobDir, live);
      const [first, ...rest] = ids;
      const grades: Grades = first
        ? await runLlm(
            {
              schema: gradesSchema([first, ...rest]),
              systemPrompt: promptText('grade-system'),
              prompt,
              logPath: await freshLog(jobDir, 'grade'),
              ...llm,
            },
            ctx.run,
          )
        : { grades: [] };
      await writeJson(join(jobDir, 'grades.json'), grades);
      const counts = GRADES.map((g) => `${grades.grades.filter((x) => x.grade === g).length} ${g}`);
      ctx.log(`Graded the moments: ${counts.join(', ')}`);
    },
  };
}

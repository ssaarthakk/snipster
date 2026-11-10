// The framing director: when the scan finds no cam (a VTuber avatar, a cam it can't tell apart),
// a check flagged the framing, or the Short is action (where the action is), Claude looks at one
// source frame per scene under a labelled grid and names the cells of the cam and of the action
// (product-plan §9; ADR-0004 amendment). The answer is saved in shorts/NN.framing.json and the
// crops are built from it (edl/reframe.ts).
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import {
  type FramingFile,
  type FramingScene,
  framingAnswerSchema,
  type RenderEdl,
  rangeArea,
  type Shots,
  type StepModel,
} from '@snipster/shared';
import { writeJson } from '../json-file.ts';
import { runLlm } from '../llm/index.ts';
import { promptText, renderPrompt } from '../llm/prompts.ts';
import { locate } from '../media/sections.ts';
import { readVideoIndex } from '../media/video-index.ts';
import { runChecked } from '../proc.ts';
import { freshLog } from '../steps/discover.ts';
import type { WorkerContext } from '../worker.ts';
import { gridFrameArgs, scenesOf } from './grid.ts';

export const framingFile = (nn: string) => `shorts/${nn}.framing.json`;
const imagesDir = (nn: string) => `shorts/framing/${nn}`;

type DirectInput = {
  readonly nn: string;
  // The Short as the scan framed it: its pieces give the scenes and the crops drawn on them.
  readonly edl: RenderEdl;
  readonly shots: Shots;
  // What the review or the safety check found wrong with the framing (null: asked first).
  readonly feedback: string | null;
  // Asked only where the action is (an action Short whose cam the scan found).
  readonly actionOnly: boolean;
  readonly llm: StepModel;
};

async function sceneImages(ctx: WorkerContext, jobDir: string, input: DirectInput) {
  const scenes = scenesOf(input.edl.pieces, input.shots);
  const dir = imagesDir(input.nn);
  await rm(join(jobDir, dir), { recursive: true, force: true });
  await mkdir(join(jobDir, dir), { recursive: true });
  const { sections } = await readVideoIndex(jobDir);
  const images: string[] = [];
  for (const [i, scene] of scenes.entries()) {
    const at = locate(sections, scene.atS, scene.atS);
    const output = `${dir}/scene-${i + 1}.jpg`;
    const args = gridFrameArgs(at.file, at.seekS, scene.crops, input.edl.source, output);
    await runChecked(ctx.run, 'ffmpeg', args, { cwd: jobDir, timeoutMs: 5 * 60_000 });
    images.push(join(jobDir, output));
  }
  return { scenes, images };
}

function reason({ feedback, actionOnly }: DirectInput): string {
  if (feedback) {
    return `A check of the finished Short found this wrong with its framing:\n${feedback}`;
  }
  return actionOnly ? promptText('framing-action') : 'The facecam scan found no cam in this Short.';
}

export async function directFraming(
  ctx: WorkerContext,
  jobDir: string,
  input: DirectInput,
): Promise<FramingScene[]> {
  const { scenes, images } = await sceneImages(ctx, jobDir, input);
  const answer = await runLlm(
    {
      schema: framingAnswerSchema(scenes.length),
      systemPrompt: promptText('framing-system'),
      prompt: renderPrompt('framing', {
        shortTitle: input.edl.meta.title,
        images: images.map((path, i) => `- scene ${i + 1}: ${path}`).join('\n'),
        feedback: reason(input),
      }),
      imagesDir: join(jobDir, imagesDir(input.nn)),
      logPath: await freshLog(jobDir, `framing-${input.nn}`),
      ...input.llm,
    },
    ctx.run,
  );
  const framed = scenes.map((scene, i) => {
    const pick = answer.scenes.find((a) => a.scene === i + 1) ?? answer.scenes[i];
    return {
      srcStart: scene.srcStart,
      srcEnd: scene.srcEnd,
      cam: pick?.cam ? rangeArea(pick.cam) : null,
      action: pick?.action ? rangeArea(pick.action) : null,
    };
  });
  const file: FramingFile = { feedback: input.feedback, scenes: framed };
  await writeJson(join(jobDir, framingFile(input.nn)), file);
  return framed;
}

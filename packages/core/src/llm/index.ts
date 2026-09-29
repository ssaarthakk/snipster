// Single entry point for every Claude call in the product.
import { z } from 'zod';
import { SchemaError } from '../errors.ts';
import { type Runner, runProcess } from '../proc.ts';
import { type Effort, runClaudeCli } from './claude-cli.ts';

export type LlmRequest<T> = {
  readonly schema: z.ZodType<T>;
  readonly systemPrompt: string;
  readonly prompt: string;
  readonly model?: string;
  readonly effort?: Effort;
  readonly imagesDir?: string;
  readonly logPath?: string;
};

async function callOnce<T>(request: LlmRequest<T>, prompt: string, run: Runner) {
  const stream = await runClaudeCli(
    prompt,
    {
      // The CLI's validator rejects Zod's default draft 2020-12 (verified with 2.1.283).
      jsonSchema: z.toJSONSchema(request.schema, { target: 'draft-7' }),
      systemPrompt: request.systemPrompt,
      model: request.model ?? 'opus',
      effort: request.effort ?? 'high',
      ...(request.imagesDir ? { imagesDir: request.imagesDir } : {}),
      ...(request.logPath ? { logPath: request.logPath } : {}),
    },
    run,
  );
  return request.schema.safeParse(stream.result?.structured_output);
}

// The CLI checks the JSON Schema, but Zod refinements are stricter, and the docs do not promise
// what happens on a mismatch. So the answer is validated again, with one repair attempt.
export async function runLlm<T>(request: LlmRequest<T>, run: Runner = runProcess): Promise<T> {
  const first = await callOnce(request, request.prompt, run);
  if (first.success) {
    return first.data;
  }
  const repair = `${request.prompt}\n\nYour previous answer did not match the required schema:\n${z.prettifyError(first.error)}\nAnswer again, following the schema exactly.`;
  const second = await callOnce(request, repair, run);
  if (second.success) {
    return second.data;
  }
  throw new SchemaError(
    `Claude output did not match the schema twice:\n${z.prettifyError(second.error)}`,
  );
}

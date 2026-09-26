import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { LlmError } from '../errors.ts';
import type { Runner } from '../proc.ts';
import { runLlm } from './index.ts';

// Replays one structured output per call, in order, as a minimal successful stream.
function answers(...outputs: unknown[]) {
  const prompts: string[] = [];
  const argv: string[][] = [];
  const run: Runner = async (_command, args, options) => {
    prompts.push(options?.input ?? '');
    argv.push([...args]);
    const output = outputs[prompts.length - 1];
    const result = {
      type: 'result',
      subtype: 'success',
      is_error: false,
      structured_output: output,
    };
    return { code: 0, stdout: `${JSON.stringify(result)}\n`, stderr: '' };
  };
  return { run, prompts, argv };
}

const Hello = z.object({ greeting: z.string().min(3) });
const request = { schema: Hello, systemPrompt: 'Return JSON.', prompt: 'Say hello.' };

describe('runLlm', () => {
  it('returns the validated output', async () => {
    await expect(runLlm(request, answers({ greeting: 'hello' }).run)).resolves.toEqual({
      greeting: 'hello',
    });
  });

  it('retries once with the validation errors when the output does not match', async () => {
    const { run, prompts } = answers({ greeting: 'x' }, { greeting: 'hello' });
    await expect(runLlm(request, run)).resolves.toEqual({ greeting: 'hello' });
    expect(prompts[1]).toContain('did not match the required schema');
  });

  it('sends the Zod schema as draft-07 JSON Schema, which the CLI accepts', async () => {
    const { run, argv } = answers({ greeting: 'hello' });
    await runLlm(request, run);
    const args = argv[0] ?? [];
    const schema = JSON.parse(args[args.indexOf('--json-schema') + 1] ?? '{}');
    expect(schema).toMatchObject({
      $schema: 'http://json-schema.org/draft-07/schema#',
      required: ['greeting'],
    });
  });

  it('uses Opus at high effort unless the step says otherwise', async () => {
    const { run, argv } = answers({ greeting: 'hello' });
    await runLlm(request, run);
    expect(argv[0]?.join(' ')).toContain('--model opus --effort high');
  });

  it('gives up after the repair attempt also fails', async () => {
    const { run, prompts } = answers({ greeting: 'x' }, { nope: true });
    await expect(runLlm(request, run)).rejects.toBeInstanceOf(LlmError);
    expect(prompts).toHaveLength(2);
  });
});

// Developer CLI: `pnpm snip <command>`.

import { join } from 'node:path';
import { parseArgs } from 'node:util';
import {
  clock,
  pipelineSteps,
  readJson,
  runChecks,
  runClaudeCli,
  runProcess,
} from '@snipster/core';
import { type CheckResult, MergedSchema, RankingSchema } from '@snipster/shared';
import { print, runJob, stepContext } from './job-console.ts';
import { workerDir, ytDlp } from './paths.ts';

const TOP = 8;

function formatCheck(check: CheckResult): string {
  const mark = check.ok ? 'ok  ' : check.required ? 'FAIL' : 'warn';
  return `${mark}  ${check.name.padEnd(20)} ${check.detail}${check.required ? '' : ' (optional)'}`;
}

async function checks(): Promise<number> {
  const results = await runChecks(runProcess, { workerDir, ytDlp }, process.env);
  for (const check of results) {
    print(formatCheck(check));
  }
  return results.some((check) => check.required && !check.ok) ? 1 : 0;
}

// Real, cheap Claude call (Haiku) to verify auth, structured output and isolation by hand.
// Never used by tests. Expect: tools = [StructuredOutput], no MCP servers, only built-in plugins.
async function probeLlm(): Promise<number> {
  const stream = await runClaudeCli(
    'Say hello to Snipster in one short sentence.',
    {
      jsonSchema: {
        type: 'object',
        properties: { greeting: { type: 'string' } },
        required: ['greeting'],
        additionalProperties: false,
      },
      systemPrompt: 'You answer with JSON that matches the given schema.',
      model: 'haiku',
    },
    runProcess,
  );
  print(`tools:       ${JSON.stringify(stream.init?.tools)}`);
  print(`mcp servers: ${JSON.stringify(stream.init?.mcpServers)}`);
  print(`plugins:     ${JSON.stringify(stream.init?.plugins)}`);
  print(`rate limit:  ${stream.rateLimitStatus ?? 'unknown'}`);
  print(`output:      ${JSON.stringify(stream.result?.structured_output)}`);
  return 0;
}

async function printTopCandidates(jobDir: string): Promise<void> {
  const { candidates } = await readJson(join(jobDir, 'merged.json'), MergedSchema);
  const { order } = await readJson(join(jobDir, 'ranking.json'), RankingSchema);
  const byId = new Map(candidates.map((c) => [c.id, c]));
  print('\nTop candidates:');
  order.slice(0, TOP).forEach((entry, i) => {
    const c = byId.get(entry.id);
    if (c) {
      const at = clock(c.spans[0]?.start ?? 0);
      const lenses = c.lenses.join(', ');
      print(
        `${i + 1}. ${c.id} at ${at}, ${Math.round(c.durationS)} s [${lenses}] ${c.hook} → ${c.payoff}`,
      );
    }
  });
}

// Runs the whole pipeline in this process (no daemon, no DB): the development loop.
async function runPipeline(): Promise<number> {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(3),
    options: { force: { type: 'string' } },
    allowPositionals: true,
  });
  const source = positionals[0];
  if (!source) {
    print('usage: pnpm snip run <url|file> [--force <step>]');
    return 1;
  }
  const steps = await pipelineSteps(source, stepContext);
  const names = steps.map((step) => step.name);
  if (values.force && !names.includes(values.force)) {
    print(`unknown step '${values.force}'; steps: ${names.join(', ')}`);
    return 1;
  }
  const { jobDir, status } = await runJob(source, steps, values.force);
  if (status !== 'done') {
    return 1;
  }
  await printTopCandidates(jobDir);
  return 0;
}

const commands: Record<string, () => Promise<number>> = {
  checks,
  'probe-llm': probeLlm,
  run: runPipeline,
};
const command = commands[process.argv[2] ?? ''];
if (!command) {
  print(`usage: pnpm snip <${Object.keys(commands).join(' | ')}>`);
  process.exitCode = 1;
} else {
  process.exitCode = await command();
}

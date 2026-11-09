// Developer CLI: `pnpm snip <command>`.

import { join } from 'node:path';
import { parseArgs } from 'node:util';
import {
  latestShorts,
  pipelineSteps,
  readJson,
  runChecks,
  runClaudeCli,
  runProcess,
} from '@snipster/core';
import { type CheckResult, ShortsSchema } from '@snipster/shared';
import { runBenchmark } from './benchmark.ts';
import { focusStreams } from './focus-streams.ts';
import { inspect } from './inspect.ts';
import { print, runJob, stepContext } from './job-console.ts';
import { workerDir, ytDlp } from './paths.ts';
import { buildStyle, readProfile } from './style.ts';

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

async function printShorts(jobDir: string): Promise<void> {
  // Declined or failed designs are only in index.json; the latest list (judged, else reviewed, else
  // rendered) has the rest, with the judge's verdict.
  const designed = await readJson(join(jobDir, 'shorts', 'index.json'), ShortsSchema);
  const finished = (await latestShorts(jobDir)) ?? [];
  const byNn = new Map(finished.map((s) => [s.nn, s]));
  print('\nShorts (best first):');
  for (const s of designed.shorts.map((d) => byNn.get(d.nn) ?? d)) {
    const failures = s.judge?.failures.map((f) => f.kind).join(', ');
    const verdict = s.judge ? `  [${s.judge.verdict}${failures ? `: ${failures}` : ''}]` : '';
    const detail = s.error
      ? `not rendered: ${s.error}`
      : `${Math.round(s.durationS ?? 0)} s  ${s.title ?? ''}${verdict}`;
    print(`${s.nn}. ${detail}`);
  }
  print(`Files: ${join(jobDir, 'shorts')}`);
}

// Runs the whole pipeline in this process (no daemon, no DB): the development loop.
async function runPipeline(): Promise<number> {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(3),
    options: { force: { type: 'string' }, style: { type: 'string' } },
    allowPositionals: true,
  });
  const source = positionals[0];
  if (!source) {
    print('usage: pnpm snip run <url|file> [--style <niche>] [--force <step>]');
    return 1;
  }
  const style = values.style ? await readProfile(values.style) : null;
  const steps = await pipelineSteps(source, stepContext, { style });
  const names = steps.map((step) => step.name);
  if (values.force && !names.includes(values.force)) {
    print(`unknown step '${values.force}'; steps: ${names.join(', ')}`);
    return 1;
  }
  const { jobDir, status } = await runJob(source, steps, values.force);
  if (status !== 'done') {
    return 1;
  }
  await printShorts(jobDir);
  return 0;
}

const commands: Record<string, () => Promise<number>> = {
  benchmark: runBenchmark,
  checks,
  'focus-streams': focusStreams,
  inspect,
  'probe-llm': probeLlm,
  run: runPipeline,
  style: buildStyle,
};
const command = commands[process.argv[2] ?? ''];
if (!command) {
  print(`usage: pnpm snip <${Object.keys(commands).join(' | ')}>`);
  process.exitCode = 1;
} else {
  process.exitCode = await command();
}

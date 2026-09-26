// Developer CLI: `pnpm snip <command>`.

import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import {
  jobIdFor,
  mediaSteps,
  runChecks,
  runClaudeCli,
  runProcess,
  runSteps,
} from '@snipster/core';
import type { CheckResult, StepState } from '@snipster/shared';
import { dataDir, workerDir, ytDlp } from './paths.ts';

const print = (line: string) => process.stdout.write(`${line}\n`);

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

function reporter() {
  const started = new Map<string, number>();
  return (step: string, state: StepState) => {
    const seconds = ((Date.now() - (started.get(step) ?? Date.now())) / 1000).toFixed(1);
    if (state.status === 'running') {
      started.set(step, Date.now());
      print(`> ${step}`);
    } else if (state.status === 'done') {
      print(started.has(step) ? `ok ${step} (${seconds} s)` : `ok ${step} (cached)`);
    } else {
      print(`${state.status.toUpperCase()} ${step}: ${state.error ?? ''}`);
    }
  };
}

// Runs the media pipeline in this process (no daemon, no DB): the development loop for Phase 1.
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
  const ctx = {
    run: runProcess,
    workerDir,
    ytDlp,
    log: (message: string) => print(`   ${message}`),
  };
  const steps = await mediaSteps(source, ctx);
  const names = steps.map((step) => step.name);
  if (values.force && !names.includes(values.force)) {
    print(`unknown step "${values.force}"; steps: ${names.join(', ')}`);
    return 1;
  }
  const jobDir = join(dataDir(), 'jobs', jobIdFor(source));
  await mkdir(jobDir, { recursive: true });
  if (values.force) {
    await rm(join(jobDir, 'manifests', `${values.force}.json`), { force: true });
  }
  print(`job folder: ${jobDir}`);
  const status = await runSteps(jobDir, steps, reporter());
  return status === 'done' ? 0 : 1;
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

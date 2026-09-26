// Developer CLI: `pnpm snip <command>`.

import { runChecks, runClaudeCli, runProcess } from '@snipster/core';
import type { CheckResult } from '@snipster/shared';
import { workerDir } from './paths.ts';

const print = (line: string) => process.stdout.write(`${line}\n`);

function formatCheck(check: CheckResult): string {
  const mark = check.ok ? 'ok  ' : check.required ? 'FAIL' : 'warn';
  return `${mark}  ${check.name.padEnd(20)} ${check.detail}${check.required ? '' : ' (optional)'}`;
}

async function checks(): Promise<number> {
  const results = await runChecks(runProcess, workerDir, process.env);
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

const commands: Record<string, () => Promise<number>> = { checks, 'probe-llm': probeLlm };
const command = commands[process.argv[2] ?? ''];
if (!command) {
  print(`usage: pnpm snip <${Object.keys(commands).join(' | ')}>`);
  process.exitCode = 1;
} else {
  process.exitCode = await command();
}

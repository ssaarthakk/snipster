// The only place that spawns `claude` (ADR-0005). Check `claude --help` after Claude Code updates.
import { appendFile, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AuthError, CLAUDE_LOGIN, LlmError, QuotaError } from '../errors.ts';
import type { Runner, RunResult } from '../proc.ts';
import { type ClaudeStream, isAuthFailure, isQuotaFailure, parseStream } from './stream.ts';

export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export type CliOptions = {
  readonly jsonSchema: object;
  readonly systemPrompt: string;
  readonly model: string;
  readonly effort?: Effort;
  // Directory of images Claude may open with the Read tool (visual review).
  readonly imagesDir?: string;
  // Raw stream is appended here (debugging, recording fixtures); failed calls are logged too.
  // The folder must exist.
  readonly logPath?: string;
};

// Nothing long goes in argv (Windows caps a command line at ~32K chars): the prompt is sent on
// stdin and the system prompt is read from a file. A system prompt shared by several calls is
// also cached by Claude, so text common to them (a transcript) belongs there.
export function buildArgs(options: CliOptions, systemPromptPath: string): string[] {
  const images = options.imagesDir;
  return [
    '-p',
    ...['--output-format', 'stream-json', '--verbose'],
    ...['--json-schema', JSON.stringify(options.jsonSchema)],
    ...['--model', options.model],
    ...(options.effort ? ['--effort', options.effort] : []),
    ...['--system-prompt-file', systemPromptPath],
    ...['--tools', images ? 'Read' : ''],
    // Isolation from the user's own Claude Code setup: no user plugins, hooks, MCP servers or skills.
    ...['--setting-sources', 'project'],
    '--strict-mcp-config',
    '--disable-slash-commands',
    '--no-session-persistence',
    ...['--max-turns', images ? '12' : '4'],
    ...(images ? ['--add-dir', images, '--allowedTools', 'Read'] : []),
  ];
}

// A key in the environment would switch Claude Code from the subscription to API billing.
export function claudeEnv(env: NodeJS.ProcessEnv): Record<string, string> {
  return Object.fromEntries(
    Object.entries(env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined && entry[0].toUpperCase() !== 'ANTHROPIC_API_KEY',
    ),
  );
}

function checkOutcome(stream: ClaudeStream, result: RunResult): ClaudeStream {
  const failed = result.code !== 0 || !stream.result || stream.result.is_error;
  if (!failed) {
    return stream;
  }
  const reason = stream.result?.result || result.stderr.trim().slice(-500) || 'no output';
  if (isAuthFailure(stream, result.stderr)) {
    throw new AuthError(`${CLAUDE_LOGIN}: ${reason}`);
  }
  if (isQuotaFailure(stream, result.stderr)) {
    throw new QuotaError(`Claude usage limit reached: ${reason}`);
  }
  throw new LlmError(`claude failed (exit ${result.code}): ${reason}`);
}

export async function runClaudeCli(
  prompt: string,
  options: CliOptions,
  run: Runner,
): Promise<ClaudeStream> {
  // A fresh empty directory, so no project CLAUDE.md or settings load.
  const cwd = await mkdtemp(join(tmpdir(), 'snipster-claude-'));
  try {
    const systemPromptPath = join(cwd, 'system-prompt.md');
    await writeFile(systemPromptPath, options.systemPrompt);
    const result = await run('claude', buildArgs(options, systemPromptPath), {
      cwd,
      env: claudeEnv(process.env),
      input: prompt,
      timeoutMs: 15 * 60_000,
    });
    if (options.logPath) {
      await appendFile(options.logPath, result.stdout);
    }
    return checkOutcome(parseStream(result.stdout), result);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

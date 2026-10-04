import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { AuthError, CLAUDE_LOGIN, LlmError, QuotaError } from '../errors.ts';
import type { Runner, RunOptions } from '../proc.ts';
import { buildArgs, type CliOptions, claudeEnv, runClaudeCli } from './claude-cli.ts';

const stream = (name: string) =>
  readFileSync(new URL(`../../../../fixtures/llm/stream/${name}.jsonl`, import.meta.url), 'utf8');

type Call = { command: string; args: readonly string[]; options: RunOptions | undefined };

function replay(stdout: string, code = 0) {
  const calls: Call[] = [];
  const run: Runner = async (command, args, options) => {
    calls.push({ command, args, options });
    return { code, stdout, stderr: '' };
  };
  return { run, calls };
}

const options: CliOptions = {
  jsonSchema: { type: 'object' },
  systemPrompt: 'Return JSON.',
  model: 'opus',
  effort: 'high',
};

describe('buildArgs', () => {
  it('isolates the call from the user setup and allows no tools', () => {
    const args = buildArgs(options, 'C:/tmp/system-prompt.md');
    expect(args).toEqual(
      expect.arrayContaining(['--strict-mcp-config', '--disable-slash-commands']),
    );
    expect(args).toEqual(expect.arrayContaining(['--no-session-persistence']));
    expect(args.join(' ')).toContain('--setting-sources project');
    expect(args[args.indexOf('--tools') + 1]).toBe('');
    expect(args).not.toContain('--add-dir');
  });

  it('allows only the Read tool on the images directory for visual review', () => {
    const args = buildArgs(
      { ...options, imagesDir: 'C:/jobs/1/review' },
      'C:/tmp/system-prompt.md',
    );
    expect(args[args.indexOf('--tools') + 1]).toBe('Read');
    expect(args.join(' ')).toContain('--add-dir C:/jobs/1/review --allowedTools Read');
  });
});

describe('claudeEnv', () => {
  it('removes ANTHROPIC_API_KEY in any case and keeps everything else', () => {
    const env = claudeEnv({
      PATH: 'x',
      ANTHROPIC_API_KEY: 'k',
      anthropic_api_key: 'k',
      EMPTY: undefined,
    });
    expect(env).toEqual({ PATH: 'x' });
  });
});

describe('runClaudeCli', () => {
  it('sends the prompt on stdin from an empty temp dir, never in argv', async () => {
    const { run, calls } = replay(stream('success'));
    const prompt = 'long transcript '.repeat(5000);
    await runClaudeCli(prompt, options, run);

    const call = calls[0];
    expect(call?.command).toBe('claude');
    expect(call?.options?.input).toBe(prompt);
    expect(call?.args.some((arg) => arg.includes('long transcript'))).toBe(false);
    expect(call?.options?.cwd).toMatch(/snipster-claude-/);
    expect(call?.options?.env).not.toHaveProperty('ANTHROPIC_API_KEY');
  });

  it('passes the system prompt as a file, so a long one fits and is cached across calls', async () => {
    let sent = '';
    const run: Runner = async (_command, args) => {
      sent = await readFile(String(args[args.indexOf('--system-prompt-file') + 1]), 'utf8');
      return { code: 0, stdout: stream('success'), stderr: '' };
    };
    const systemPrompt = 'long transcript '.repeat(5000);
    await runClaudeCli('hi', { ...options, systemPrompt }, run);
    expect(sent).toBe(systemPrompt);
  });

  it('returns the structured output and the init event of a recorded call', async () => {
    const result = await runClaudeCli('hi', options, replay(stream('success')).run);
    expect(result.result?.structured_output).toEqual({ greeting: expect.any(String) });
    expect(result.init).toEqual({
      tools: ['StructuredOutput'],
      mcpServers: [],
      plugins: ['agents-md', 'telemetry'],
    });
  });

  it('throws QuotaError when the usage limit is reached', async () => {
    const run = replay(stream('rate-limited'), 1).run;
    await expect(runClaudeCli('hi', options, run)).rejects.toBeInstanceOf(QuotaError);
  });

  it('throws AuthError when Claude Code is logged out or its login expired', async () => {
    const run = replay(stream('auth-expired'), 1).run;
    const failure = runClaudeCli('hi', options, run);
    await expect(failure).rejects.toBeInstanceOf(AuthError);
    await expect(failure).rejects.toThrow(CLAUDE_LOGIN);
  });

  it('does not take a stream’s own words for a login problem', async () => {
    const [init] = stream('rate-limited').split(/\r?\n/);
    const said = { type: 'result', is_error: true, result: "chat, I'm not logged in to Steam lol" };
    const run = replay([init, JSON.stringify(said), ''].join('\n'), 1).run;
    await expect(runClaudeCli('hi', options, run)).rejects.not.toBeInstanceOf(AuthError);
  });

  it('throws a plain LlmError with the reason for other failures', async () => {
    const run = replay(stream('api-error'), 1).run;
    const failure = runClaudeCli('hi', options, run);
    await expect(failure).rejects.toThrow(LlmError);
    await expect(failure).rejects.not.toBeInstanceOf(QuotaError);
    await expect(failure).rejects.toThrow('Internal server error');
  });

  it('throws when claude exits cleanly without a result event', async () => {
    await expect(runClaudeCli('hi', options, replay('').run)).rejects.toThrow('no output');
  });
});

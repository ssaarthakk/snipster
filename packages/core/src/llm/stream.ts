import { z } from 'zod';

// Events of `claude -p --output-format stream-json --verbose` that Snipster relies on.
// Loose objects: the CLI adds fields often, and only these ones matter.

const InitSchema = z.looseObject({
  type: z.literal('system'),
  subtype: z.literal('init'),
  tools: z.array(z.string()),
  mcp_servers: z.array(z.looseObject({ name: z.string() })),
  plugins: z.array(z.looseObject({ name: z.string() })),
});

const RetrySchema = z.looseObject({
  type: z.literal('system'),
  subtype: z.literal('api_retry'),
  error: z.string().nullish(),
});

const RateLimitSchema = z.looseObject({
  type: z.literal('rate_limit_event'),
  rate_limit_info: z.looseObject({ status: z.string() }),
});

const ResultSchema = z.looseObject({
  type: z.literal('result'),
  is_error: z.boolean(),
  api_error_status: z.number().nullish(),
  result: z.string().optional(),
  structured_output: z.unknown().optional(),
});

export type ClaudeStream = {
  readonly init?: {
    readonly tools: readonly string[];
    readonly mcpServers: readonly string[];
    readonly plugins: readonly string[];
  };
  readonly rateLimitStatus?: string;
  readonly retryErrors: readonly string[];
  readonly result?: z.infer<typeof ResultSchema>;
};

type MutableStream = { -readonly [K in keyof ClaudeStream]: ClaudeStream[K] };

function applyEvent(stream: MutableStream, event: unknown): void {
  const init = InitSchema.safeParse(event);
  if (init.success) {
    stream.init = {
      tools: init.data.tools,
      mcpServers: init.data.mcp_servers.map((server) => server.name),
      plugins: init.data.plugins.map((plugin) => plugin.name),
    };
  }
  const retry = RetrySchema.safeParse(event);
  if (retry.success && retry.data.error) {
    stream.retryErrors = [...stream.retryErrors, retry.data.error];
  }
  const rateLimit = RateLimitSchema.safeParse(event);
  if (rateLimit.success) {
    stream.rateLimitStatus = rateLimit.data.rate_limit_info.status;
  }
  const result = ResultSchema.safeParse(event);
  if (result.success) {
    stream.result = result.data;
  }
}

export function parseStream(stdout: string): ClaudeStream {
  const stream: MutableStream = { retryErrors: [] };
  for (const line of stdout.split('\n')) {
    if (line.trimStart().startsWith('{')) {
      applyEvent(stream, JSON.parse(line));
    }
  }
  return stream;
}

const QUOTA_RETRY_ERRORS = new Set(['rate_limit', 'billing_error']);

// Machine-readable signals first; the text match is a fallback for CLI versions that lack them.
// Logged out or an expired login: Claude Code's 401 answer, or its "please run /login" hint. Narrow on
// purpose: a stream's own words ("I'm not logged in") must never look like one.
export function isAuthFailure(stream: ClaudeStream, stderr: string): boolean {
  return (
    stream.result?.api_error_status === 401 ||
    /authentication_error|please run \/login/i.test(`${stream.result?.result ?? ''} ${stderr}`)
  );
}

export function isQuotaFailure(stream: ClaudeStream, stderr: string): boolean {
  return (
    stream.rateLimitStatus === 'rejected' ||
    stream.result?.api_error_status === 429 ||
    stream.retryErrors.some((error) => QUOTA_RETRY_ERRORS.has(error)) ||
    /usage limit|rate limit/i.test(`${stream.result?.result ?? ''} ${stderr}`)
  );
}

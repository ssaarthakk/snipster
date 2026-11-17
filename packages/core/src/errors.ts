// Typed errors thrown at process and LLM boundaries. The step runner maps them to step states.

export class ProcessError extends Error {
  override readonly name: string = 'ProcessError';
}

export class LlmError extends Error {
  override readonly name: string = 'LlmError';
}

// Claude answered, but twice not in the required shape: a problem with this request, not with
// Claude being reachable.
export class SchemaError extends LlmError {
  override readonly name: string = 'SchemaError';
}

// Claude Code is logged out or its login expired: jobs wait (like the usage limit) until you log
// in again, rather than failing one after another. Its message starts with CLAUDE_LOGIN.
export const CLAUDE_LOGIN = 'Claude Code is not logged in';
export class AuthError extends LlmError {
  override readonly name: string = 'AuthError';
}

// Claude usage/rate limit reached: pause Claude steps and retry later instead of failing the job.
export class QuotaError extends LlmError {
  override readonly name: string = 'QuotaError';
}

// YouTube answers 429 to this address: no update helps and more tries keep it blocked, so the job
// waits like a Claude usage limit and goes on from this step later.
export class RateLimitError extends ProcessError {
  override readonly name: string = 'RateLimitError';
}

// An EDL intent that compiles to an unusable Short (for example, too short after tightening).
export class EdlError extends Error {
  override readonly name: string = 'EdlError';
}

// Too few reference Shorts could be listed or downloaded to describe a niche.
export class StyleError extends Error {
  override readonly name: string = 'StyleError';
}

// A YouTube or Google API call failed. `reason` is the API's own error reason, when it gave one.
export class YouTubeError extends Error {
  override readonly name: string = 'YouTubeError';
  readonly reason: string | null;
  constructor(message: string, reason: string | null = null) {
    super(message);
    this.reason = reason;
  }
}

// The project's daily quota is used up: nothing more until midnight Pacific.
export class QuotaExceededError extends YouTubeError {
  override readonly name: string = 'QuotaExceededError';
}

// The channel uploaded as much as YouTube allows for now: wait a day.
export class UploadLimitError extends YouTubeError {
  override readonly name: string = 'UploadLimitError';
}

// Google refused the channel's saved login (invalid_grant): it must be connected again.
export class AuthExpiredError extends Error {
  override readonly name: string = 'AuthExpiredError';
}

// A Twitch Helix or GQL call failed (the app's credentials, or the channel).
export class TwitchError extends Error {
  override readonly name: string = 'TwitchError';
}

// A call to Kick's website API failed (unofficial: it can change or block us).
export class KickError extends Error {
  override readonly name: string = 'KickError';
}

// A job's video doesn't cover a span it needs, or a downloaded section couldn't be placed in time.
export class MediaError extends Error {
  override readonly name: string = 'MediaError';
}

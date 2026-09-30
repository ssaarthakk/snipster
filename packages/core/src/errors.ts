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

// Claude usage/rate limit reached: pause Claude steps and retry later instead of failing the job.
export class QuotaError extends LlmError {
  override readonly name: string = 'QuotaError';
}

// An EDL intent that compiles to an unusable Short (for example, too short after tightening).
export class EdlError extends Error {
  override readonly name: string = 'EdlError';
}

// Too few reference Shorts could be listed or downloaded to describe a niche.
export class StyleError extends Error {
  override readonly name: string = 'StyleError';
}

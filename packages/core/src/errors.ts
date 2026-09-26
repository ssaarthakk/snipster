// Typed errors thrown at process and LLM boundaries. The step runner maps them to step states.

export class ProcessError extends Error {
  override readonly name: string = 'ProcessError';
}

export class LlmError extends Error {
  override readonly name: string = 'LlmError';
}

// Claude usage/rate limit reached: pause Claude steps and retry later instead of failing the job.
export class QuotaError extends LlmError {
  override readonly name: string = 'QuotaError';
}

import { describe, expect, it } from 'vitest';
import { WorkerLineSchema } from './worker-line.ts';

describe('WorkerLineSchema', () => {
  it('accepts a result line with extra fields', () => {
    const line = WorkerLineSchema.parse({ type: 'result', value: 1 });
    expect(line).toEqual({ type: 'result', value: 1 });
  });

  it('rejects a line with an unknown type', () => {
    expect(WorkerLineSchema.safeParse({ type: 'debug' }).success).toBe(false);
  });
});

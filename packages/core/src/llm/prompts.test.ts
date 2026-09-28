import { describe, expect, it } from 'vitest';
import { renderPrompt } from './prompts.ts';

const values = { title: 'T', channel: 'C', candidates: 'x {pairs} y', pairCount: 1, pairs: 'P' };

describe('renderPrompt', () => {
  it('fills every placeholder and leaves braces inside values alone', () => {
    const prompt = renderPrompt('rank', values);
    expect(prompt).toContain('Video title: T');
    expect(prompt).toContain('x {pairs} y');
  });

  it('throws when a placeholder has no value', () => {
    const { pairs: _missing, ...rest } = values;
    expect(() => renderPrompt('rank', rest)).toThrow('needs a value for {pairs}');
  });
});

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resourcePath } from './resources.ts';

const all = ['worker', 'styles', 'prompts', 'fonts'] as const;

describe('resourcePath', () => {
  it('finds every read-only file in the repo while developing', () => {
    for (const name of all) {
      expect(existsSync(resourcePath(name, {})), name).toBe(true);
    }
  });

  it('finds them in the installed app’s resources folder when the app says where it is', () => {
    const env = { SNIPSTER_RESOURCES: 'C:\\Snip\\resources' };
    expect(resourcePath('worker', env)).toBe(join('C:\\Snip\\resources', 'worker'));
    expect(resourcePath('prompts', env)).toBe(join('C:\\Snip\\resources', 'prompts'));
    expect(resourcePath('fonts', env)).toBe(join('C:\\Snip\\resources', 'fonts'));
    expect(resourcePath('styles', env)).toBe(join('C:\\Snip\\resources', 'styles'));
  });

  it('ignores an empty variable', () => {
    expect(resourcePath('styles', { SNIPSTER_RESOURCES: '' })).toBe(resourcePath('styles', {}));
  });
});

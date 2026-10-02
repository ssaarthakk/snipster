import { DEFAULT_SETTINGS, STEP_COSTS } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { pipelineSteps } from './pipeline.ts';
import { stepContext } from './steps/test-job.ts';

describe('pipelineSteps', () => {
  it('has a usual cost for each step, in run order (the queue’s time left)', async () => {
    const run = async () => ({ code: 0, stdout: '', stderr: '' });
    const steps = await pipelineSteps('https://youtu.be/x', stepContext(run));
    expect(steps.map((s) => s.name)).toEqual(STEP_COSTS.map((c) => c.step));
  });

  it('gives each Claude step the model its setting names', async () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      models: {
        ...DEFAULT_SETTINGS.models,
        rank: { model: 'sonnet', effort: 'low' as const },
        judge: { model: 'haiku', effort: 'medium' as const },
      },
    };
    const run = async () => ({ code: 0, stdout: '', stderr: '' });
    const steps = await pipelineSteps('https://youtu.be/x', stepContext(run), { settings });
    const params = (name: string) => steps.find((s) => s.name === name)?.params;
    expect(params('rank')).toMatchObject({ model: 'sonnet', effort: 'low' });
    expect(params('judge')).toMatchObject({ model: 'haiku', maxPosts: 4 });
    expect(params('design')).toMatchObject({ model: 'opus', top: 6 });
  });
});

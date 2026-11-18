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

  it('downloads only the audio of a link first, and the video after the Shorts are designed', async () => {
    const run = async () => ({ code: 0, stdout: '', stderr: '' });
    const names = (await pipelineSteps('https://youtu.be/x', stepContext(run))).map((s) => s.name);
    expect(names[0]).toBe('fetch-audio');
    const designed = names.indexOf('design');
    expect(names.slice(designed, designed + 4)).toEqual([
      'design',
      'narrate',
      'music',
      'fetch-video',
    ]);
    expect(names.indexOf('shots')).toBeGreaterThan(names.indexOf('fetch-video'));
  });

  it('keeps the whole download when asked (the eval) ', async () => {
    const run = async () => ({ code: 0, stdout: '', stderr: '' });
    const steps = await pipelineSteps('https://youtu.be/x', stepContext(run), { full: true });
    expect(steps.map((s) => s.name).slice(0, 2)).toEqual(['fetch', 'audio']);
    expect(steps.map((s) => s.name)).not.toContain('fetch-video');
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

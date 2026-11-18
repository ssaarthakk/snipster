import { describe, expect, it } from 'vitest';
import { rollPlan } from './short-plan.ts';

describe('rollPlan', () => {
  it('rolls every format, a narrator on about half, and always one on a guess', () => {
    const plans = Array.from({ length: 600 }, (_, i) => rollPlan(`job${i}`, '01'));
    for (const format of ['single', 'reveal', 'guess']) {
      expect(plans.filter((p) => p.format === format).length).toBeGreaterThan(150);
    }
    expect(plans.filter((p) => p.format === 'guess').every((p) => p.narrated)).toBe(true);
    const others = plans.filter((p) => p.format !== 'guess');
    const narrated = others.filter((p) => p.narrated).length / others.length;
    expect(narrated).toBeGreaterThan(0.4);
    expect(narrated).toBeLessThan(0.6);
    expect(rollPlan('job1', '02')).toEqual(rollPlan('job1', '02'));
  });
});

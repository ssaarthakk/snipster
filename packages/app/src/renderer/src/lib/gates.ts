// The Stats card "Safety check vs your call": how the Shorts the check cleared did next to the
// ones it held that the editor fixed, and the ones it held that you approved anyway (all of them,
// and by what it flagged). Only final stats
// count; a group needs MIN_SHORTS of them before its average says anything.
import { HOLD_KINDS, type StatsRow } from '@snipster/shared';

export const MIN_SHORTS = 10;

export type GateGroup = {
  readonly key: string;
  readonly label: string;
  // Under "Held, you approved": one of its flags.
  readonly sub: boolean;
  readonly shorts: number;
  readonly avgViewPct: number | null;
  readonly avgViews: number | null;
};

const average = (values: readonly number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;

function group(key: string, label: string, rows: readonly StatsRow[], sub = false): GateGroup {
  const finals = rows.flatMap((r) => (r.stats?.final ? [r.stats] : []));
  return {
    key,
    label,
    sub,
    shorts: finals.length,
    avgViewPct: average(finals.map((s) => s.avgViewPct)),
    avgViews: average(finals.map((s) => s.views)),
  };
}

export function gateGroups(rows: readonly StatsRow[]): GateGroup[] {
  const held = rows.filter((r) => r.gate === 'held');
  return [
    group(
      'cleared',
      'Cleared, posted on its own',
      rows.filter((r) => r.gate === 'cleared' && !r.healed),
    ),
    group(
      'healed',
      'Held, then fixed by the editor',
      rows.filter((r) => r.healed),
    ),
    group(
      'extra',
      'Cleared, past the stream’s cap',
      rows.filter((r) => r.gate === 'extra'),
    ),
    group('held', 'Held, you approved', held),
    ...HOLD_KINDS.map((kind) =>
      group(
        kind,
        `Held for ${kind}`,
        held.filter((r) => r.heldFor.includes(kind)),
        true,
      ),
    ).filter((g) => g.shorts > 0),
  ];
}

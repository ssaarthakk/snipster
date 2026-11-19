// Where chat suddenly ran much faster than usual (Phase 15): a moment viewers reacted to. Pure.
import { CHAT_BASE_S, CHAT_LAG_S, CHAT_SPIKE, type Chat, type Span } from '@snipster/shared';
import { median } from '../analysis/mean.ts';

// Chat is summed over windows this long; a spike is one window (or a run of them).
export const CHAT_WINDOW_S = 10;
// A few messages in a quiet chat are not a reaction.
const MIN_PER_S = 1;

export type ChatSpike = { readonly atS: number; readonly ratio: number };

function windowSums(rate: readonly number[]): number[] {
  return Array.from({ length: Math.ceil(rate.length / CHAT_WINDOW_S) }, (_, i) =>
    rate.slice(i * CHAT_WINDOW_S, (i + 1) * CHAT_WINDOW_S).reduce((sum, n) => sum + n, 0),
  );
}

// ponytail: raw message rate; count laugh emotes (KEKW, LUL) if spikes miss funny moments.
// `spike`: how many times faster than usual (live sets its own, Settings › Live clips).
export function chatSpikes({ rate }: Chat, spike = CHAT_SPIKE): ChatSpike[] {
  const sums = windowSums(rate);
  const half = Math.round(CHAT_BASE_S / CHAT_WINDOW_S / 2);
  const ratios = sums.map((sum, i) => {
    // At least one message per window, so a silent chat's baseline is not 0.
    const base = Math.max(median(sums.slice(Math.max(0, i - half), i + half + 1)), 1);
    return sum >= MIN_PER_S * CHAT_WINDOW_S ? sum / base : 0;
  });
  const spikes: ChatSpike[] = [];
  ratios.forEach((ratio, i) => {
    if (ratio < spike) {
      return;
    }
    const last = spikes.at(-1);
    // A spike window right after another is the same spike.
    if (last && (ratios[i - 1] ?? 0) >= spike) {
      spikes[spikes.length - 1] = { atS: last.atS, ratio: Math.max(last.ratio, ratio) };
    } else {
      spikes.push({ atS: i * CHAT_WINDOW_S, ratio });
    }
  });
  return spikes;
}

// Chat reacts after the moment, so the moment is the stretch just before the spike.
export const spikeSpan = ({ atS }: ChatSpike): Span => ({ start: atS - CHAT_LAG_S, end: atS });

// A live cut (15d): about two minutes of a live stream around one chat spike, queued as its own job.
// Its pipeline differs from a VOD's: its best moment is always made into a Short, and a check it
// fails holds that Short for you instead of dropping the moment. Pure.
import { type Candidate, CHAT_SPIKE, type Chat, type Transcript } from '@snipster/shared';
import { CHAT_WINDOW_S } from './chat-spikes.ts';

export type LiveCut = {
  // Where chat spiked, in seconds into the cut.
  readonly spikeS: number;
  // How many times faster than usual chat ran.
  readonly ratio: number;
  // The streamer: the cut is a local file, so its metadata names no channel.
  readonly channel: string;
};

// The cut's chat as the pipeline reads a VOD's: a steady message a second, and the spike's window
// at its ratio, so the spike is found again (the [CHAT ×n] tag, and merge's chat slots). A spike
// under the VOD threshold (YouTube's sampled chat) is raised to it: the cut exists because of it.
export function liveChat({ spikeS, ratio }: LiveCut): Chat {
  const window = Math.floor(spikeS / CHAT_WINDOW_S);
  const burst = Math.max(ratio, CHAT_SPIKE);
  const seconds = (window + 1) * CHAT_WINDOW_S;
  return {
    rate: Array.from({ length: seconds }, (_, s) =>
      Math.floor(s / CHAT_WINDOW_S) === window ? burst : 1,
    ),
  };
}

// What chat reacted to came before the spike (the stream's delay, then typing); the reaction to it
// runs a little past.
const BEFORE_SPIKE_S = 25;
const AFTER_SPIKE_S = 15;

// The stretch chat reacted to, as a candidate, for a cut Claude found no moment in: the sentences
// around the spike, or the nearest one when nobody spoke there. None for an empty transcript.
export function spikeCandidate({ sentences }: Transcript, { spikeS }: LiveCut): Candidate[] {
  const last = sentences.length - 1;
  if (last < 0) {
    return [];
  }
  const first = sentences.findIndex((s) => s.end >= spikeS - BEFORE_SPIKE_S);
  const from = first < 0 ? last : first;
  const to = Math.max(
    from,
    sentences.findLastIndex((s) => s.start <= spikeS + AFTER_SPIKE_S),
  );
  return [
    {
      ranges: [{ from, to }],
      score: 50,
      hook: 'The moment chat reacted to',
      payoff: 'What made chat spike',
      needsContext: false,
      why: 'No moment was picked in this cut, so this is the stretch around its chat spike.',
    },
  ];
}

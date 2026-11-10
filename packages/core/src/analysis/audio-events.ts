// Window scores from the worker → merged event ranges (laughter, applause, cheering, music,
// screaming, gasp, explosion, crowd, crying, siren, crash).
import type { AudioEvents, AudioScores } from '@snipster/shared';

// AST sigmoid scores are conservative for short sounds like laughter; tuned on the eval set later.
const THRESHOLD = 0.25;
const MIN_EVENT_S = 0.5;

type Range = { label: string; start: number; end: number; confidence: number };

function rangesForLabel(scores: AudioScores, column: number, label: string): Range[] {
  const ranges: Range[] = [];
  scores.scores.forEach((row, i) => {
    const score = row[column] ?? 0;
    if (score < THRESHOLD) {
      return;
    }
    const start = i * scores.hopS;
    const end = start + scores.windowS;
    const last = ranges.at(-1);
    if (last && start <= last.end) {
      last.end = end;
      last.confidence = Math.max(last.confidence, score);
    } else {
      ranges.push({ label, start, end, confidence: score });
    }
  });
  return ranges;
}

export function toAudioEvents(scores: AudioScores): AudioEvents {
  const events = scores.labels
    .flatMap((label, column) => rangesForLabel(scores, column, label))
    .filter((event) => event.end - event.start >= MIN_EVENT_S)
    .sort((a, b) => a.start - b.start)
    .map((event) => ({ ...event, confidence: Math.round(event.confidence * 100) / 100 }));
  return { events };
}

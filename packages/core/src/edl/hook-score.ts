// The hook scorer (16c): Claude writes 3 on-screen hooks from different formulas; these rules (short,
// concrete, a number or a question, no spoiler, no stock or AI phrasing) pick the one shown.
const POWER = ['insane', 'crazy', 'never', 'secret', 'worst', 'best', 'actually', 'wild', 'nobody'];
const SPOILER = /\b(ends up|turns out|in the end|finally|spoiler)\b/;
const GENERIC =
  /\b(you won'?t believe|wait for it|watch (this|till the end)|funny moment|epic moment)\b/;
const AI_PHRASES = [
  'unleash',
  'dive into',
  'delve',
  'game changer',
  'buckle up',
  'little did',
  'in a world',
  'chaos ensues',
  'next level',
  'mind blowing',
  'unforgettable',
];

function lengthPoints(words: number, chars: number) {
  const byWords = words >= 3 && words <= 6 ? 12 : [2, 7, 8].includes(words) ? 0 : -15;
  return byWords + (chars <= 30 ? 5 : 0) - (chars > 40 ? 10 : 0);
}

// 50 to start, then the plan's rules; 0–100.
export function scoreHook(text: string): number {
  const lower = text.toLowerCase().replaceAll('-', ' ');
  const words = lower.match(/[\p{L}\p{N}']+/gu) ?? [];
  const power = words.filter((w) => POWER.includes(w)).length;
  const score =
    50 +
    lengthPoints(words.length, text.length) +
    (/\d/.test(text) ? 10 : 0) +
    (text.includes('?') ? 6 : 0) +
    (words.some((w) => w === 'you' || w === 'bro') ? 5 : 0) +
    Math.min(12, 4 * power) -
    (SPOILER.test(lower) ? 10 : 0) -
    (GENERIC.test(lower) ? 12 : 0) -
    15 * AI_PHRASES.filter((p) => lower.includes(p)).length;
  return Math.max(0, Math.min(100, score));
}

// The best-scoring option (the first on a tie: Claude's order), or null with none.
export const bestHook = (options: readonly string[]): string | null =>
  options.reduce<string | null>(
    (best, o) => (best === null || scoreHook(o) > scoreHook(best) ? o : best),
    null,
  );

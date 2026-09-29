// Swearing in captions is masked (F**K); the audio stays as spoken (the user rejected bleeps).
// Swearing in the first seconds can limit ads on YouTube. Pure; the list is short on purpose
// (strong swears and slurs), and extends by adding a stem.

// Matched anywhere in a word ("motherfucker", "bullshit").
const STEMS = [
  'fuck',
  'shit',
  'bitch',
  'cunt',
  'nigg',
  'fagg',
  'whore',
  'slut',
  'pussy',
  'asshole',
];
// Matched as the whole word only ("ass" but not "class", "cock" but not "cocktail").
const WORDS = ['ass', 'dick', 'dicks', 'cock', 'cocks', 'retard', 'retarded', 'fag', 'fags'];

const letters = (text: string) => text.toLowerCase().replace(/[^a-z]/g, '');

// Keeps the first and last letter of the matched part: "fucking" → "f**king", "shit." → "s**t.".
const mask = (text: string, from: number, length: number) =>
  text.slice(0, from + 1) + '*'.repeat(Math.max(1, length - 2)) + text.slice(from + length - 1);

export function censorWord(text: string): string {
  const lower = text.toLowerCase();
  // Each part of a hyphenated word counts as a whole word ("big-ass").
  const part = lower
    .split('-')
    .map(letters)
    .find((p) => WORDS.includes(p));
  if (part) {
    // Where the part stands alone: not preceded or followed by another letter.
    return mask(text, lower.search(new RegExp(`(?<![a-z])${part}(?![a-z])`)), part.length);
  }
  const stem = STEMS.find((s) => lower.includes(s));
  return stem ? mask(text, lower.indexOf(stem), stem.length) : text;
}

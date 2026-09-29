import { describe, expect, it } from 'vitest';
import { censorWord } from './censor.ts';

describe('censorWord', () => {
  it('masks swears inside longer words and keeps punctuation', () => {
    expect(censorWord('fucking')).toBe('f**king');
    expect(censorWord('Motherfucker.')).toBe('Motherf**ker.');
    expect(censorWord('bullshit,')).toBe('bulls**t,');
  });

  it('masks short swears only as whole words', () => {
    expect(censorWord('ass')).toBe('a*s');
    expect(censorWord('class')).toBe('class');
    expect(censorWord('cocktail')).toBe('cocktail');
  });

  it('masks a swear that is one part of a hyphenated word', () => {
    expect(censorWord('big-ass')).toBe('big-a*s');
    expect(censorWord('Dick-head.')).toBe('D**k-head.');
  });

  it('leaves clean words alone', () => {
    expect(censorWord('Hello')).toBe('Hello');
  });
});

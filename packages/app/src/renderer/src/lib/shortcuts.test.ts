import { describe, expect, it } from 'vitest';
import { reviewAction, typing } from './shortcuts.ts';

const press = (key: string, target: object = { tagName: 'DIV' }, extra = {}) => ({
  key,
  target,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...extra,
});

describe('typing', () => {
  it('leaves keys to text fields and to open dialogs', () => {
    expect(typing(press('a', { tagName: 'INPUT' }), false)).toBe(true);
    expect(typing(press('a', { tagName: 'TEXTAREA' }), false)).toBe(true);
    expect(typing(press('a', { tagName: 'DIV', isContentEditable: true }), false)).toBe(true);
    expect(typing(press('a'), true)).toBe(true);
  });

  it('leaves Ctrl, Alt and Cmd combinations alone', () => {
    expect(typing(press('a', undefined, { ctrlKey: true }), false)).toBe(true);
    expect(typing(press('a', undefined, { altKey: true }), false)).toBe(true);
  });

  it('takes plain keys anywhere else', () => {
    expect(typing(press('a'), false)).toBe(false);
    expect(typing(press('a', { tagName: 'BUTTON' }), false)).toBe(false);
  });
});

describe('reviewAction', () => {
  it('maps the review keys, in either case', () => {
    expect(reviewAction('a')).toBe('approve');
    expect(reviewAction('R')).toBe('reject');
    expect(reviewAction('u')).toBe('undo');
    expect(reviewAction('o')).toBe('open');
    expect(reviewAction('ArrowRight')).toBe('next');
    expect(reviewAction('j')).toBe('next');
    expect(reviewAction('ArrowLeft')).toBe('previous');
    expect(reviewAction('k')).toBe('previous');
    expect(reviewAction('ArrowDown')).toBe('down');
    expect(reviewAction('ArrowUp')).toBe('up');
    expect(reviewAction('Enter')).toBe('enter');
  });

  it('ignores other keys', () => {
    expect(reviewAction('x')).toBeNull();
    expect(reviewAction(' ')).toBeNull();
  });
});

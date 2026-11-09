// Is a found stream of the focus game (Phase 13)? Its title names it, or chat clipped it playing
// the game. Pure.
import type { TwitchClips } from '@snipster/shared';

export type Focus = {
  readonly titleWords: readonly string[];
  // The Twitch game id; null when no game is set or Twitch doesn't know the name.
  readonly gameId: string | null;
};

// ponytail: share set by hand; tune after launch week from the Stats screen.
const MIN_CLIP_SHARE = 0.3;

const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Whole words, so "gta vi" doesn't match "gta vice city".
const hasWord = (title: string, word: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}])${literal(word)}(?![\\p{L}\\p{N}])`, 'iu').test(title);

export function isFocus(title: string, clips: TwitchClips, focus: Focus): boolean {
  if (focus.titleWords.some((word) => hasWord(title, word))) {
    return true;
  }
  const inGame = clips.filter((clip) => clip.gameId === focus.gameId).length;
  return clips.length > 0 && inGame / clips.length >= MIN_CLIP_SHARE;
}

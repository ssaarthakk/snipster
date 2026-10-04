// Review's keys: A approve, R reject, U undo, O open folder, ←/→ or J/K move, and in the grid ↑/↓
// move a row and Enter opens the Short in the player.
import { useEffect } from 'react';
import { type ReviewAction, reviewAction, typing } from '../../lib/shortcuts.ts';

type Act = 'approve' | 'reject' | 'undo' | 'open' | 'enter';

const ACTS: ReadonlySet<string> = new Set(['approve', 'reject', 'undo', 'open', 'enter']);
const isAct = (action: ReviewAction): action is Act => ACTS.has(action);

type Keys = {
  readonly count: number;
  readonly index: number;
  readonly grid: boolean;
  readonly go: (index: number) => void;
  readonly act: (action: Act) => void;
};

// How many Shorts a grid row holds (↑/↓ move by that much).
const gridColumns = () => {
  const grid = document.getElementById('review-grid');
  return grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').length : 1;
};

function step(action: ReviewAction, grid: boolean): number | null {
  const moves: Partial<Record<ReviewAction, number>> = { next: 1, previous: -1 };
  if (grid) {
    moves.down = gridColumns();
    moves.up = -gridColumns();
  }
  return moves[action] ?? null;
}

export function useReviewKeys({ count, index, grid, go, act }: Keys) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const action = reviewAction(event.key);
      // A held key would decide Short after Short; Enter on a focused button presses that button.
      const onButton = action === 'enter' && event.target instanceof HTMLButtonElement;
      if (!action || event.repeat || onButton || typing(event) || !count) {
        return;
      }
      const by = step(action, grid);
      if (by !== null) {
        go(Math.max(0, Math.min(count - 1, index + by)));
      } else if (isAct(action) && (action !== 'enter' || grid)) {
        act(action);
      } else {
        return;
      }
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [count, index, grid, go, act]);
}

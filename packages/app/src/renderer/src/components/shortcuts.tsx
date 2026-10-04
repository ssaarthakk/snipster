// Keys that work anywhere: 1–5 switch screens and ? shows every shortcut.
import { useEffect } from 'react';
import { type Go, LIBRARY } from '../lib/screens.ts';
import { typing } from '../lib/shortcuts.ts';
import { Overlay } from './overlay.tsx';
import { Button, Kbd } from './ui.tsx';

export function useScreenKeys(go: Go, showShortcuts: () => void) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (typing(event)) {
        return;
      }
      const screen = LIBRARY[Number(event.key) - 1];
      if (/^[1-5]$/.test(event.key) && screen) {
        event.preventDefault();
        go(screen.id);
      } else if (event.key === '?') {
        showShortcuts();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, showShortcuts]);
}

const ANYWHERE: readonly [readonly string[], string][] = [
  [['1', '–', '5'], 'Switch screen'],
  [['Ctrl', 'V'], 'Clip a pasted link'],
  [['?'], 'Show shortcuts'],
  [['Esc'], 'Close a dialog'],
];

const REVIEW: readonly [readonly string[], string][] = [
  [['A'], 'Approve'],
  [['R'], 'Reject'],
  [['U'], 'Undo'],
  [['O'], 'Open folder'],
  [['←', '→'], 'Previous, next'],
  [['Space'], 'Play, pause'],
];

function Group({
  title,
  keys,
}: {
  readonly title: string;
  readonly keys: readonly [readonly string[], string][];
}) {
  return (
    <div>
      <h3 className="mb-1 text-[12px] text-fg3">{title}</h3>
      {keys.map(([combo, label]) => (
        <div
          key={label}
          className="flex items-center justify-between border-line border-b py-2 last:border-0"
        >
          <span className="text-fg2">{label}</span>
          <span className="flex gap-1">
            {combo.map((k) => (
              <Kbd key={k}>{k}</Kbd>
            ))}
          </span>
        </div>
      ))}
    </div>
  );
}

export function ShortcutsSheet({ onClose }: { readonly onClose: () => void }) {
  return (
    <Overlay label="Keyboard shortcuts" onClose={onClose}>
      <div className="p-6">
        <h2 className="mb-4 font-semibold text-[15px]">Keyboard shortcuts</h2>
        <div className="grid grid-cols-2 gap-x-8">
          <Group title="Anywhere" keys={ANYWHERE} />
          <Group title="Review" keys={REVIEW} />
        </div>
      </div>
      <div className="flex justify-end px-5 pb-5">
        <Button variant="primary" className="min-w-[84px]" data-autofocus onClick={onClose}>
          Done
        </Button>
      </div>
    </Overlay>
  );
}

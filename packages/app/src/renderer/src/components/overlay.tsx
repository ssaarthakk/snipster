// A dialog in the middle of the window, or a drawer from the right. Esc or a click outside closes
// it, and focus goes back where it was.
import { type ReactNode, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './ui.tsx';

// Focuses the dialog's first control once when it opens, closes it on Esc, and puts focus back when
// it closes. `onClose` is read through a ref: callers pass a new function on every render, and
// re-running the effect would move focus back to the default button each time (a danger button
// in a confirm, while the Queue re-renders on every progress event).
function useDialogFocus(onClose: () => void) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement;
    const first = panel.current?.querySelector<HTMLElement>(
      '[data-autofocus], input, select, textarea, button:not([data-close])',
    );
    first?.focus();
    const onKey = (event: KeyboardEvent) => {
      // With a confirm open over a drawer, Esc closes only the top one.
      const dialogs = document.querySelectorAll('[role="dialog"]');
      const top = dialogs[dialogs.length - 1];
      if (event.key === 'Escape' && top?.contains(panel.current)) {
        event.stopPropagation();
        close.current();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      if (before instanceof HTMLElement) {
        before.focus();
      }
    };
  }, []);
  return panel;
}

export function Overlay({
  kind = 'modal',
  label,
  width = 'w-[480px]',
  onClose,
  children,
}: {
  readonly kind?: 'modal' | 'drawer';
  readonly label: string;
  // A dialog's width (480 px unless given).
  readonly width?: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
}) {
  const panel = useDialogFocus(onClose);
  const drawer = kind === 'drawer';
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={label}
      className={`fixed inset-0 z-50 flex ${drawer ? 'justify-end' : 'items-center justify-center p-6'}`}
    >
      <button
        type="button"
        data-close
        aria-label="Close"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-black/45 backdrop-blur-[1.5px]"
      />
      <div
        ref={panel}
        className={
          drawer
            ? 'drawer-in sheet relative flex h-full w-[440px] max-w-[92vw] flex-col'
            : `sheet-in sheet relative ${width} max-w-full rounded-[14px]`
        }
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}

// "Are you sure?" before something that can't be taken back.
export function Confirm({
  title,
  children,
  ok,
  danger = false,
  onConfirm,
  onClose,
}: {
  readonly title: string;
  readonly children: ReactNode;
  readonly ok: string;
  readonly danger?: boolean;
  readonly onConfirm: () => void;
  readonly onClose: () => void;
}) {
  return (
    <Overlay label={title} onClose={onClose}>
      <div className="px-6 pt-6 pb-5">
        <h2 className="font-semibold text-[15px]">{title}</h2>
        <p className="mt-1.5 text-fg2 leading-relaxed">{children}</p>
      </div>
      <div className="flex justify-end gap-2 px-5 pb-5">
        <Button className="min-w-[84px]" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant={danger ? 'danger' : 'primary'}
          data-autofocus
          onClick={() => {
            onConfirm();
            onClose();
          }}
        >
          {ok}
        </Button>
      </div>
    </Overlay>
  );
}

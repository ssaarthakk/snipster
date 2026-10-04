// Short notes at the bottom of the window ("Approved. Posts tomorrow at 21:30"), some with Undo.
import { createContext, type ReactNode, useCallback, useContext, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { announce, type Topic } from '../lib/use-live.ts';
import { errorText } from '../lib/use-load.ts';
import { Icon } from './icons.tsx';

type Toast = {
  readonly id: number;
  readonly message: string;
  readonly undo: (() => void) | undefined;
};
type Show = (message: string, undo?: () => void) => void;

const SHOW_MS = 4800;
const ToastContext = createContext<Show>(() => {});

export const useToast = () => useContext(ToastContext);

// Runs a daemon call, then tells the screens showing `topic` that it changed and shows `done` (or
// the call's error) as a toast.
export function useRun() {
  const toast = useToast();
  return useCallback(
    async <T,>(action: () => Promise<T>, done: string | ((result: T) => string), topic?: Topic) => {
      try {
        const result = await action();
        if (topic) {
          announce(topic);
        }
        toast(typeof done === 'string' ? done : done(result));
      } catch (e) {
        toast(errorText(e));
      }
    },
    [toast],
  );
}

function ToastPill({ toast, onClose }: { readonly toast: Toast; readonly onClose: () => void }) {
  return (
    <div className="sheet-in hud pointer-events-auto flex h-10 items-center gap-2.5 rounded-full pr-1.5 pl-3.5 font-medium text-[13px]">
      <Icon name="okc" className="size-4 text-ok" />
      <span>{toast.message}</span>
      {toast.undo ? (
        <button
          type="button"
          className="inline-flex h-7 items-center rounded-full px-3 font-semibold text-[12.5px] text-accent-ink hover:bg-fg/8"
          onClick={() => {
            toast.undo?.();
            onClose();
          }}
        >
          Undo
        </button>
      ) : (
        <span className="w-1.5" />
      )}
    </div>
  );
}

export function ToastProvider({ children }: { readonly children: ReactNode }) {
  const [toasts, setToasts] = useState<readonly Toast[]>([]);
  const next = useRef(0);
  const remove = useCallback((id: number) => {
    setToasts((current) => current.filter((t) => t.id !== id));
  }, []);
  const show = useCallback<Show>(
    (message, undo) => {
      next.current += 1;
      const id = next.current;
      setToasts((current) => [...current, { id, message, undo }]);
      setTimeout(() => remove(id), SHOW_MS);
    },
    [remove],
  );
  return (
    <ToastContext value={show}>
      {children}
      {createPortal(
        <div
          aria-live="polite"
          className="pointer-events-none fixed bottom-5 left-1/2 z-[60] flex -translate-x-1/2 flex-col items-center gap-2"
        >
          {toasts.map((toast) => (
            <ToastPill key={toast.id} toast={toast} onClose={() => remove(toast.id)} />
          ))}
        </div>,
        document.body,
      )}
    </ToastContext>
  );
}

import type { Settings } from '@snipster/shared';
import { useCallback, useEffect, useState } from 'react';

export type Load<T> =
  | { readonly kind: 'loading' }
  | { readonly kind: 'error'; readonly message: string }
  | { readonly kind: 'ready'; readonly data: T };

// The data once loaded, else undefined.
export const loaded = <T>(load: Load<T>): T | undefined =>
  load.kind === 'ready' ? load.data : undefined;

export const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

// Loads data from the daemon on mount; `reload` fetches again, `set` replaces it locally.
export function useLoad<T>(fetch: () => Promise<T>) {
  const [load, setLoad] = useState<Load<T>>({ kind: 'loading' });
  const reload = useCallback(async () => {
    try {
      setLoad({ kind: 'ready', data: await fetch() });
    } catch (error) {
      setLoad({ kind: 'error', message: errorText(error) });
    }
  }, [fetch]);
  useEffect(() => {
    void reload();
  }, [reload]);
  const set = useCallback((update: (data: T) => T) => {
    setLoad((current) =>
      current.kind === 'ready' ? { kind: 'ready', data: update(current.data) } : current,
    );
  }, []);
  return { load, reload, set };
}

// Changes the latest settings, not a copy loaded earlier: the tray (pause), Home (autonomous mode)
// and Settings each change their own part without undoing the others'.
export async function updateSettings(change: (current: Settings) => Settings): Promise<Settings> {
  return window.api.saveSettings(change(await window.api.settings()));
}

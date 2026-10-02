import { useCallback, useEffect, useState } from 'react';

export type Load<T> =
  | { readonly kind: 'loading' }
  | { readonly kind: 'error'; readonly message: string }
  | { readonly kind: 'ready'; readonly data: T };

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

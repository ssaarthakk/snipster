import { useEffect, useState } from 'react';

// Re-renders every few seconds, for the running step's elapsed time.
const TICK_MS = 5000;

export function useNow(): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, []);
  return now;
}

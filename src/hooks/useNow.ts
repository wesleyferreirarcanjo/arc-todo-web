import { useEffect, useState } from 'react';

/** States change with time alone, so a view of agents is drawn again this often. */
const TICK_MS = 10_000;

export function useNow(active: boolean): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!active) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

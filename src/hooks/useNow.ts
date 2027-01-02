import { useEffect, useState } from 'react';

/** States change with time alone, so a view of agents is drawn again this often. */
const TICK_MS = 10_000;

export function useNow(active: boolean): number {
  const [, setNow] = useState(0);
  useEffect(() => {
    if (!active) return undefined;
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, [active]);
  // Read at each draw: between two ticks the live list can draw again, and that must use the right time.
  return Date.now();
}

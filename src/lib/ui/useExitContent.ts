import { useEffect, useRef, useState } from 'react';

/** Longer than the library's exit motion (--duration-overlay-exit). */
const EXIT_MS = 250;

/**
 * What an overlay shows now, or null when it must not be in the page. Callers often
 * drop their data on close, so the exit motion keeps the last content.
 */
export function useExitContent<T>(open: boolean, content: T): T | null {
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);

  const last = useRef(content);
  if (open) last.current = content;

  useEffect(() => {
    if (open) return;
    const timer = window.setTimeout(() => setMounted(false), EXIT_MS);
    return () => window.clearTimeout(timer);
  }, [open]);

  return mounted ? last.current : null;
}

import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

export type DesignMode = 'view' | 'edit';
type Next = Partial<{ page: string | null; board: string | null; mode: DesignMode }>;

/**
 * What to do with the URL's page once the page list is loaded: open it, fall back to the first
 * screen when the URL names none (or a missing page), or nothing when it is already open or opening.
 */
export function pageToOpen(
  wanted: string | null,
  current: string | null,
  opening: string | null,
  pages: { id: string; kind?: string }[],
): { open: string } | { fallback: string } | null {
  if (!pages.length) return null;
  if (wanted && (wanted === current || wanted === opening)) return null;
  if (wanted && pages.some((p) => p.id === wanted)) return { open: wanted };
  return { fallback: (pages.find((p) => p.kind === 'screen') ?? pages[0]).id };
}

/** Page, board and mode of the Design page, kept in the URL so they survive reload and Back. */
export function useDesignLocation() {
  const [params, setParams] = useSearchParams();
  const set = useCallback((next: Next, opts?: { replace?: boolean }) => {
    // Back moves between pages and modes, not between boards.
    const replace = opts?.replace ?? !('page' in next || 'mode' in next);
    setParams((prev) => {
      const out = new URLSearchParams(prev);
      const put = (key: string, value: string | null | undefined) => (value ? out.set(key, value) : out.delete(key));
      if ('page' in next) {
        put('page', next.page);
        if (!('board' in next)) out.delete('board');
      }
      if ('board' in next) put('board', next.board);
      if ('mode' in next) put('mode', next.mode === 'edit' ? 'edit' : null);
      return out;
    }, { replace });
  }, [setParams]);
  return {
    page: params.get('page'),
    board: params.get('board'),
    mode: (params.get('mode') === 'edit' ? 'edit' : 'view') as DesignMode,
    set,
  };
}

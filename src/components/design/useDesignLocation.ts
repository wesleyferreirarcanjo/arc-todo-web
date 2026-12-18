import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

export type DesignMode = 'view' | 'edit';
type Next = Partial<{ page: string | null; board: string | null; mode: DesignMode }>;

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

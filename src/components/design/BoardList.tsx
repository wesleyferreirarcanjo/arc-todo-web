import { useCallback, useEffect, useMemo, useState, type RefObject } from 'react';
import { Badge, GroupLabel, ListRow, SearchField } from 'arc-frontend/react';
import type { DesignNode } from '../../types/design';
import type { CanvasHandle } from './Canvas';

export interface BoardItem {
  id: string;
  name: string;
  w: number;
  h: number;
}

const FILTER_AFTER = 15;

export const boardSize = (b: BoardItem) => `${Math.round(b.w)} × ${Math.round(b.h)}`;

/** Top-level boards of the open page; picking one flies the canvas to it. */
export function BoardList({ boards, currentId, onPick, changedIds }: {
  boards: BoardItem[];
  currentId: string | null;
  onPick: (id: string) => void;
  /** Boards changed since the person's last visit; shown with a Changed badge. */
  changedIds?: Set<string>;
}) {
  const [query, setQuery] = useState('');
  const filterable = boards.length > FILTER_AFTER;
  const q = filterable ? query.trim().toLowerCase() : '';
  const shown = q ? boards.filter((b) => b.name.toLowerCase().includes(q)) : boards;
  return (
    <nav className="design-boards" aria-label="Boards">
      <GroupLabel text="Boards" meta={String(boards.length)} />
      {filterable && (
        <SearchField size="sm" label="Filter boards" placeholder="Filter boards"
          value={query} onChange={(e) => setQuery(e.target.value)} />
      )}
      {!boards.length && <p className="design-panel-empty">This page has no boards.</p>}
      {boards.length > 0 && !shown.length && <p className="design-panel-empty">No matching boards</p>}
      <ul className="design-page-list">
        {shown.map((b) => (
          <li key={b.id}>
            <ListRow size="sm" title={b.name} tooltip={b.name} meta={boardSize(b)} selected={b.id === currentId}
              end={changedIds?.has(b.id) && <Badge tone="warning">Changed</Badge>} onClick={() => onPick(b.id)} />
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * Board navigation for the open page: the URL `board` names the current one, picking or stepping
 * flies the canvas to it, and an unknown `board` is dropped once the page has loaded.
 */
export function useBoardNav({ nodes, pageId, mode, canvas, board, setBoard }: {
  nodes: DesignNode[];
  /** Page whose doc `nodes` belongs to; null while nothing is loaded. */
  pageId: string | null;
  /** The canvas remounts when this changes (View and Edit lay out differently), so the board is re-fitted. */
  mode: string;
  canvas: RefObject<CanvasHandle | null>;
  board: string | null;
  setBoard: (id: string | null, opts?: { replace?: boolean }) => void;
}) {
  const boards = useMemo(() => nodes.filter((n) => n.type === 'board'), [nodes]);
  const currentId = boards.some((b) => b.id === board) ? board : null;
  const pick = useCallback((id: string) => {
    const target = boards.find((b) => b.id === id);
    if (!target) return;
    setBoard(id);
    canvas.current?.fitBox(target);
  }, [boards, canvas, setBoard]);
  /** Previous or next board in doc order, wrapping; with none current, `]` picks the first and `[` the last. */
  const step = (dir: 1 | -1) => {
    if (!boards.length) return;
    const at = boards.findIndex((b) => b.id === currentId);
    pick(boards[at < 0 ? (dir > 0 ? 0 : boards.length - 1) : (at + dir + boards.length) % boards.length].id);
  };
  // After the canvas fits the whole page (page load or remount), fly to the board the URL names.
  useEffect(() => {
    if (!pageId || !board) return;
    const target = boards.find((b) => b.id === board);
    if (target) canvas.current?.fitBox(target);
    else setBoard(null, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageId, mode]);
  return { boards, currentId, pick, step };
}

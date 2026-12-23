import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { BoardItem } from './BoardList';

/**
 * View's pages rail (Design viewer board): Back to designs, the page browser (folders, tags, search
 * and filters, shared with Edit) and the open page's boards, the viewed one marked "Viewing".
 */
export function ViewRail({ pages, boards, currentBoardId, onBoard, changedBoardIds }: {
  /** The shared page browser, read-only in View. */
  pages: ReactNode;
  boards: BoardItem[];
  currentBoardId: string | null;
  onBoard: (id: string) => void;
  changedBoardIds?: Set<string>;
}) {
  return (
    <div className="view-rail">
      <Link to="/designs" data-variant="quiet" className="arc-btn view-rail-back">Back to designs</Link>
      <div className="view-rail-pages">{pages}</div>
      <section className="view-rail-section" aria-labelledby="view-rail-boards">
        <div className="group-label">
          <h2 id="view-rail-boards">Boards</h2>
          <span className="group-label-count">{boards.length}</span>
        </div>
        {!boards.length && <p className="view-rail-empty">This page has no boards.</p>}
        <ul className="view-rail-list">
          {boards.map((b) => {
            const current = b.id === currentBoardId;
            return (
              <li key={b.id}>
                <button type="button" className="list-row" data-rail-pick aria-current={current ? 'true' : undefined}
                  onClick={() => onBoard(b.id)}>
                  <span className="list-row-text">
                    <span className="list-row-title">{b.name}</span>
                    <span className="list-row-detail">{Math.round(b.w)} × {Math.round(b.h)}</span>
                  </span>
                  <span className="list-row-meta">
                    {changedBoardIds?.has(b.id) && <span className="badge badge-warning">Changed</span>}
                    {current && <span className="view-rail-here">Viewing</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

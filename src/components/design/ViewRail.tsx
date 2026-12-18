import { Link } from 'react-router-dom';
import { formatAnalyticsRelativeTime } from '../../lib/analytics/formatRelative';
import { isPageChanged, REVIEW_STATE_LABEL, REVIEW_STATE_TONE, reviewStateOf } from '../../lib/design/changes';
import type { DesignPageSummary } from '../../types/design';
import type { BoardItem } from './BoardList';

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/**
 * View's pages rail (Design viewer board): Back to designs, then Pages and Boards as plain list rows.
 * The current page reads "Open", the current board "Viewing". No search, filters or row menus in View.
 */
export function ViewRail({ pages, currentPageId, onPage, boards, currentBoardId, onBoard, changedBoardIds }: {
  pages: DesignPageSummary[];
  currentPageId: string | null;
  onPage: (id: string) => void;
  boards: BoardItem[];
  currentBoardId: string | null;
  onBoard: (id: string) => void;
  changedBoardIds?: Set<string>;
}) {
  // ponytail: folders are flattened (components page first, then screens by sort_order); Edit's browser keeps the tree.
  const ordered = [...pages].sort((a, b) => Number(b.kind === 'components') - Number(a.kind === 'components') || a.sort_order - b.sort_order);
  return (
    <div className="view-rail">
      <Link to="/designs" className="btn btn-quiet view-rail-back">Back to designs</Link>
      <section className="view-rail-section" aria-labelledby="view-rail-pages">
        <div className="group-label">
          <h2 id="view-rail-pages">Pages</h2>
          <span className="group-label-count">{pages.length}</span>
        </div>
        <ul className="view-rail-list">
          {ordered.map((p) => {
            const current = p.id === currentPageId;
            const review = reviewStateOf(p);
            return (
              <li key={p.id}>
                <button type="button" className="list-row" data-rail-pick aria-current={current ? 'page' : undefined}
                  onClick={() => onPage(p.id)}>
                  <span className="list-row-text">
                    <span className="list-row-title">{p.name}</span>
                    <span className="list-row-detail">
                      {current ? plural(boards.length, 'board') : `Updated ${formatAnalyticsRelativeTime(p.updated_at).toLowerCase()}`}
                    </span>
                  </span>
                  <span className="list-row-meta">
                    {isPageChanged(p) && <span className="badge badge-warning">Changed</span>}
                    {review !== 'none' && <span className={`badge ${REVIEW_STATE_TONE[review]}`}>{REVIEW_STATE_LABEL[review]}</span>}
                    {current && <span className="view-rail-here">Open</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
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

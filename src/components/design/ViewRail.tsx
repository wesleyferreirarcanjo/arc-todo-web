import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Badge, GroupLabel, Icon, ListRow } from 'arc-frontend/react';
import { boardSize, type BoardItem } from './BoardList';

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
      <Link to="/designs" data-variant="quiet" className="arc-btn view-rail-back"><Icon name="arrow-left" />Back to designs</Link>
      <div className="view-rail-pages">{pages}</div>
      <section className="view-rail-section" aria-label="Boards">
        <GroupLabel text="Boards" meta={String(boards.length)} />
        {!boards.length && <p className="design-panel-empty">This page has no boards.</p>}
        <ul className="design-page-list">
          {boards.map((b) => {
            const current = b.id === currentBoardId;
            return (
              <li key={b.id}>
                <ListRow title={b.name} detail={boardSize(b)} selected={current} data-rail-pick
                  meta={current ? 'Viewing' : undefined} metaTone="link"
                  end={changedBoardIds?.has(b.id) && <Badge tone="warning">Changed</Badge>} onClick={() => onBoard(b.id)} />
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

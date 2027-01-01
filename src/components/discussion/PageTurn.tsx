import { Link, useLocation } from 'react-router-dom';
import { Icon } from 'arc-frontend/react';
import type { DiscussionPageRef } from '../../lib/api/discussions';

/** Back and forward between the pages of one discussion. */
export function PageTurn({ id, pages = [], label }: { id: string; pages?: DiscussionPageRef[]; label: string }) {
  const { search } = useLocation();
  const at = pages.findIndex((p) => p.id === id);
  if (pages.length < 2 || at < 0) return null;
  const before = pages[at - 1];
  const after = pages[at + 1];
  const to = (page: DiscussionPageRef) => ({ pathname: `/discuss/${page.id}`, search });
  return (
    <nav className="discussion-turn" aria-label={label}>
      {before ? (
        <Link to={to(before)} state={{ turned: true }} rel="prev" aria-label={`Back to ${before.title}`}>
          <Icon name="arrow-left" />Back
        </Link>
      ) : <span />}
      <span className="discussion-turn-at">Page {at + 1} of {pages.length}</span>
      {after ? (
        <Link to={to(after)} state={{ turned: true }} rel="next" aria-label={`Next, ${after.title}`}>
          Next<Icon name="arrow-right" />
        </Link>
      ) : <span />}
    </nav>
  );
}

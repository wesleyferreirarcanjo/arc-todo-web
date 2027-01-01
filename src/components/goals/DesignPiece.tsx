/** One press from a goal to the design page made for it, where it is approved or sent back. */
import { useNavigate } from 'react-router-dom';
import { Button } from 'arc-frontend/react';
import type { Goal } from '../../lib/api/goals';

/** The API puts the page that waits for a review first. */
export function DesignPiece({ goal }: { goal: Goal }) {
  const navigate = useNavigate();
  const page = goal.links?.find((link) => link.kind === 'design');
  if (!page) return null;
  const waiting = page.review === 'waiting' && goal.stage !== 'done';
  return (
    <Button className="goal-design" icon="design" title={page.label} onClick={() => navigate(page.url)}>
      {waiting ? 'Review design' : 'Open design'}
    </Button>
  );
}

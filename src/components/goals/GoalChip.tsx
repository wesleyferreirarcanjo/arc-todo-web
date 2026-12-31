/** On the page of a workflow, drawing, video or discussion: the goal it works for (#arc-1338). */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Icon, Popover } from 'arc-frontend/react';
import { useIsAdmin } from '../../context/AuthContext';
import { fetchGoalsOf, type GoalLink } from '../../lib/api/goals';

type Found = Awaited<ReturnType<typeof fetchGoalsOf>>;

interface GoalChipProps {
  orgId?: string;
  projectId?: string;
  kind: GoalLink['kind'];
  refId?: string;
}

/** The address of the goal window on the Goals page. */
const address = (displayId: string) => `/goals?goal=${encodeURIComponent(displayId.replace(/^#/, ''))}`;

export function GoalChip(props: GoalChipProps) {
  // The Goals page is for admins only.
  return useIsAdmin() ? <Chip key={`${props.kind}:${props.refId}`} {...props} /> : null;
}

/** The slot keeps its size from the start, so the header does not move when the goal arrives. */
function Chip({ orgId, projectId, kind, refId }: GoalChipProps) {
  const [goals, setGoals] = useState<Found>([]);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (!orgId || !projectId || !refId) return undefined;
    let cancelled = false;
    fetchGoalsOf(orgId, projectId, kind, refId)
      .then((found) => {
        if (!cancelled) setGoals(found);
      })
      .catch((error: unknown) => console.error('Could not load the goals of this page', error));
    return () => {
      cancelled = true;
    };
  }, [orgId, projectId, kind, refId]);

  const [first] = goals;
  return (
    <span className="goal-chip-slot">
      {goals.length === 1 ? (
        <Link className="goal-chip" to={address(first.displayId)} title={`${first.displayId} ${first.title}`}>
          <Icon name="tool-board" />
          <span>
            {first.displayId} {first.title}
          </span>
        </Link>
      ) : null}
      {goals.length > 1 ? (
        <Button
          className="goal-chip"
          variant="quiet"
          size="sm"
          icon="tool-board"
          aria-haspopup="dialog"
          aria-expanded={Boolean(anchor)}
          onClick={(event) => setAnchor(anchor ? null : event.currentTarget)}
        >
          {goals.length} goals
        </Button>
      ) : null}
      <Popover label="Goals" open={Boolean(anchor)} anchor={anchor} onClose={() => setAnchor(null)} width="18rem">
        <ul className="goal-chip-list">
          {goals.map((goal) => (
            <li key={goal.id}>
              <Link to={address(goal.displayId)}>
                {goal.displayId} {goal.title}
              </Link>
            </li>
          ))}
        </ul>
      </Popover>
    </span>
  );
}

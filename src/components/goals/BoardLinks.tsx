/** From Goals to the projects that did not move yet, and for an admin to the switch (#arc-1346). */
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useProjectStates } from '../../hooks/useProjectStates';
import type { ProjectState } from '../../lib/api/goalSwitch';

export function BoardLinks() {
  const states = useProjectStates();
  return states ? <Links states={states} /> : null;
}

function Links({ states }: { states: ProjectState[] }) {
  const { isAdmin } = useAuth();
  const old = states.filter((row) => !row.goalsSince).length;
  return (
    <>
      {old && old < states.length ? (
        <Link to="/board?old=1" data-variant="link" className="arc-btn">
          Projects on the old board ({old})
        </Link>
      ) : null}
      {isAdmin ? (
        <Link to="/goals/move" data-variant="quiet" className="arc-btn">
          Move projects
        </Link>
      ) : null}
    </>
  );
}

/** From Goals to the projects that did not move yet (#arc-1346). */
import { Link } from 'react-router-dom';
import { useProjectStates } from '../../hooks/useProjectStates';

export function BoardLinks() {
  const states = useProjectStates();
  const old = states?.filter((row) => !row.goalsSince).length ?? 0;
  return states && old && old < states.length ? (
    <Link to="/board?old=1" data-variant="link" className="arc-btn">
      Projects on the old board ({old})
    </Link>
  ) : null;
}

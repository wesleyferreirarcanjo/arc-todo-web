/** What `GoalsPage` hands to each of its slots. */
import type { GoalCard, GoalProjectSummary } from '../../lib/api/goals';
import type { GoalsRoute } from '../../lib/goals/route';

export interface GoalsSlotProps {
  route: GoalsRoute;
  /** Changes the address. Fields left out stay; pass `null` to clear one. */
  go: (patch: Partial<GoalsRoute>, options?: { replace?: boolean }) => void;
  /** Every project the person can read, with live changes, in the order set when the page opened. */
  projects: GoalProjectSummary[];
  /** The project of `route.project`, or null. */
  project: GoalProjectSummary | null;
  /** Opens the goal window: sets `goal` in the address. */
  openGoal: (goal: Pick<GoalCard, 'displayId'>) => void;
  /** The goals in the start tray. */
  picked: string[];
  /** Hands goals to the start tray. */
  onStart: (goalIds: string[]) => void;
}

export interface GoalWindowSlotProps extends GoalsSlotProps {
  /** True after "New" in the header. */
  creating: boolean;
  onCreateClose: () => void;
  /** The goals "Needs you" goes through, set at its press. */
  run?: GoalCard[] | null;
  onRun?: (run: GoalCard[] | null) => void;
}

export interface StartTraySlotProps extends GoalsSlotProps {
  goalIds: string[];
  onClose: () => void;
}

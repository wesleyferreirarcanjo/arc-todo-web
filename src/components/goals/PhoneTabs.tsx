/** The tabs of the goals page in the phone's bottom bar (#arc-1321). Draws nothing itself. */
import { useRegisterMobileShellModeTabs } from '../../context/BoardMobileShellContext';
import { useBoardGoals } from '../../hooks/useBoardGoals';
import type { GoalStage } from '../../lib/api/goals';
import { BOARD_STAGES, onBoard } from '../../lib/goals/model';
import type { GoalsSlotProps } from './slots';

interface Props extends Pick<GoalsSlotProps, 'route' | 'go' | 'project'> {
  stage: GoalStage;
  onStage: (stage: GoalStage) => void;
  /** Goals that need the person. */
  needs: number;
}

export function PhoneTabs({ route, go, project, stage, onStage, needs }: Props) {
  const { goals } = useBoardGoals();
  const scope = (goals ?? []).filter(
    (goal) =>
      goal.projectId === project?.projectId && onBoard(goal) && (!route.system || goal.systemId === route.system),
  );

  useRegisterMobileShellModeTabs({
    ariaLabel: 'Goals views',
    items: project
      ? BOARD_STAGES.map(({ id, label }) => ({
          id,
          label,
          count: scope.filter((goal) => goal.stage === id).length,
          guide: id === 'backlog' ? 'views' : undefined,
        }))
      : [
          { id: 'you', label: 'For you', count: needs || undefined },
          { id: 'projects', label: 'Projects' },
          { id: 'backlog', label: 'Backlog', guide: 'views' },
        ],
    // Across projects the board is "For you".
    activeId:
      route.view === 'backlog' ? 'backlog' : route.view === 'map' ? 'map' : project ? stage : route.view === 'board' ? 'you' : route.view,
    onChange: (id) => {
      window.scrollTo({ top: 0 });
      if (id === 'backlog') go({ view: 'backlog', goal: null });
      else if (id === 'you') go({ view: 'board', goal: null });
      else if (id === 'projects') go({ view: 'projects', goal: null });
      else {
        onStage(id as GoalStage);
        if (route.view !== 'board') go({ view: 'board', goal: null });
      }
    },
  });

  return null;
}

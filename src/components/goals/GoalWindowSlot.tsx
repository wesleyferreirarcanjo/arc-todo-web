/** Slot of the goal window and the New dialog (#arc-1319). */
import { useEffect, useRef, useState } from 'react';
import { useGoalsLive } from '../../hooks/useGoalsLive';
import { fetchGoals } from '../../lib/api/goals';
import { goalRef } from '../../lib/goals/model';
import { GoalWindow } from './GoalWindow';
import { NewGoalDialog } from './NewGoalDialog';
import type { GoalWindowSlotProps } from './slots';

/** The goals drawn on the page, first to last. */
const onPage = () => [
  ...new Set([...document.querySelectorAll<HTMLElement>('[data-goal]')].map((element) => element.dataset.goal!)),
];

export function GoalWindowSlot({ route, go, projects, project, creating, onCreateClose }: GoalWindowSlotProps) {
  const { goals } = useGoalsLive();
  const full = (number: string) => (number.includes('-') ? number : `${route.project}-${number}`).toLowerCase();
  const open = route.goal ? full(route.goal) : null;
  /** The order the arrows follow, taken from the page when the window opens. */
  const [order, setOrder] = useState<string[]>([]);
  const [numbers, setNumbers] = useState(new Map<string, string>());
  const isOpen = Boolean(open);
  const read = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      read.current = false;
      setOrder([]);
      return;
    }
    if (read.current || !projects.length) return;
    read.current = true;
    const drawn = onPage();
    setOrder(drawn.length ? drawn : projects.flatMap((row) => row.needs.map((goal) => goal.id)));
    // The page names goals by id and the address by number.
    fetchGoals({ limit: '200', ...(project ? { projectId: project.projectId } : {}) })
      .then(({ items }) => setNumbers(new Map(items.map((goal) => [goal.id, goal.displayId]))))
      .catch((error: unknown) => console.error('Could not read the goals for the arrows', error));
  }, [isOpen, projects, project]);

  const known = new Map(numbers);
  for (const row of projects) for (const goal of row.needs) known.set(goal.id, goal.displayId);
  for (const goal of goals.values()) known.set(goal.id, goal.displayId);
  const list = order.flatMap((id) => {
    const number = known.get(id);
    return number ? goalRef({ displayId: number }, null) : [];
  });

  return (
    <>
      <GoalWindow
        goalId={open}
        list={open && list.includes(open) ? list : []}
        // Replaced, so one press of "back" closes the window however far the arrows went.
        markedJob={route.job}
        onClose={() => go({ goal: null, job: undefined }, { replace: true })}
        onMove={(number) => go({ goal: goalRef({ displayId: number }, route.project), job: undefined }, { replace: true })}
      />
      <NewGoalDialog
        open={creating}
        onClose={onCreateClose}
        projectId={project?.projectId ?? null}
        systemId={route.system}
      />
    </>
  );
}

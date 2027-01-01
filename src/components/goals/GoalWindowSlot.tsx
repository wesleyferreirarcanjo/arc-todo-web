/** Slot of the goal window and the New dialog (#arc-1319). */
import { useEffect, useRef, useState } from 'react';
import { useGoalsLive } from '../../hooks/useGoalsLive';
import { fetchGoals } from '../../lib/api/goals';
import { goalRef } from '../../lib/goals/model';
import { findOnMap } from './GoalsMap';
import { GoalWindow } from './GoalWindow';
import { NeedsRun } from './NeedsRun';
import { NewGoalDialog } from './NewGoalDialog';
import type { GoalWindowSlotProps } from './slots';

/** The goals drawn on the page, first to last. */
const onPage = () => [
  ...new Set([...document.querySelectorAll<HTMLElement>('[data-goal]')].map((element) => element.dataset.goal!)),
];

export function GoalWindowSlot({ route, go, projects, project, creating, onCreateClose, run = null, onRun = () => undefined }: GoalWindowSlotProps) {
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
  /** While going through all, the arrows stay inside the questions. */
  const arrows = run ? run.map((goal) => goalRef(goal, null)) : list;
  // Replaced, so one press of "back" closes the window however far the arrows went.
  const close = () => go({ goal: null, job: undefined }, { replace: true });
  const move = (number: string) => go({ goal: goalRef({ displayId: number }, route.project), job: undefined }, { replace: true });

  return (
    <>
      <NeedsRun
        open={open}
        run={run}
        onRun={onRun}
        project={route.project}
        projects={projects}
        onClose={close}
        onMove={move}
      >
        <GoalWindow goalId={open} list={open && arrows.includes(open) ? arrows : []} markedJob={route.job} onClose={close} onMove={move}
          onMap={route.view === 'map' ? undefined : (goal, on) => {
            findOnMap(goal.id);
            go({ project: on.acronym, system: null, view: 'map', goal: null, job: undefined });
          }} />
      </NeedsRun>
      <NewGoalDialog
        open={creating}
        onClose={onCreateClose}
        projectId={project?.projectId ?? null}
        systemId={route.system}
      />
    </>
  );
}

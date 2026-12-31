import { useRef, useState } from 'react';
import { Button, GroupLabel, ListRow, Popover } from 'arc-frontend/react';
import { useGoalsLive } from '../../hooks/useGoalsLive';

/** "3 agents" in the page header: one line for each agent on a goal, grouped by project. */
export function AgentsButton({ onOpen }: { onOpen: (goalId: string) => void }) {
  const { goals, runs, projects } = useGoalsLive();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const working = runs.flatMap((run) => {
    const goal = run.task_id ? goals.get(run.task_id) : undefined;
    return goal ? [{ run, goal }] : [];
  });
  const byProject = new Map<string, typeof working>();
  for (const line of working) {
    byProject.set(line.goal.projectId, [...(byProject.get(line.goal.projectId) ?? []), line]);
  }

  return (
    <>
      <Button ref={trigger} variant="quiet" icon="agents" aria-expanded={open} onClick={() => setOpen((current) => !current)}>
        {working.length} {working.length === 1 ? 'agent' : 'agents'}
      </Button>
      <Popover
        open={open}
        label="Agents at work"
        anchor={trigger}
        align="end"
        onClose={() => setOpen(false)}
        className="goal-agents-pop"
      >
        {working.length ? null : <p className="agent-run-meta">No agent is working</p>}
        {[...byProject].map(([projectId, lines]) => (
          <section key={projectId}>
            <GroupLabel text={projects.get(projectId)?.name ?? 'Project'} inset="row" />
            {lines.map(({ run, goal }) => (
              <ListRow
                key={run.id}
                title={run.agent_name}
                detail={`${goal.displayId}: ${run.step ?? goal.title}`}
                onClick={() => {
                  setOpen(false);
                  onOpen(goal.id);
                }}
              />
            ))}
          </section>
        ))}
      </Popover>
    </>
  );
}

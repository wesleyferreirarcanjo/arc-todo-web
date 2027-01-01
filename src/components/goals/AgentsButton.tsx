import { useRef, useState } from 'react';
import { Button, GroupLabel, ListRow, Popover } from 'arc-frontend/react';
import { useGoalsLive } from '../../hooks/useGoalsLive';
import type { AgentRun } from '../../lib/api/agentRuns';

interface Props {
  onOpen: (goalId: string) => void;
  onProject: (projectId: string) => void;
}

/** "3 agents" in the page header: one line for each agent, on a goal or not, grouped by project. */
export function AgentsButton({ onOpen, onProject }: Props) {
  const { goals, runs, quiet = [], projects } = useGoalsLive();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const lines: { run: AgentRun; seenAt?: number }[] = [...runs.map((run) => ({ run })), ...quiet];
  const byProject = new Map<string, typeof lines>();
  for (const line of lines) {
    const id = goals.get(line.run.task_id ?? '')?.projectId ?? line.run.project_id ?? '';
    byProject.set(id, [...(byProject.get(id) ?? []), line]);
  }

  return (
    <>
      <Button ref={trigger} variant="quiet" icon="agents" aria-expanded={open} onClick={() => setOpen((current) => !current)}>
        {lines.length} {lines.length === 1 ? 'agent' : 'agents'}
      </Button>
      <Popover
        open={open}
        label="Agents at work"
        anchor={trigger}
        align="end"
        onClose={() => setOpen(false)}
        className="goal-agents-pop"
      >
        {lines.length ? null : <p className="agent-run-meta">No agent is working</p>}
        {[...byProject].map(([projectId, own]) => (
          <section key={projectId}>
            <GroupLabel text={projects.get(projectId)?.name ?? 'Project'} inset="row" />
            {own.map(({ run, seenAt }) => {
              const goal = run.task_id ? goals.get(run.task_id) : undefined;
              const what = goal ? `${goal.displayId}: ${run.step ?? goal.title}` : 'Working without a goal';
              const minutes = seenAt ? Math.max(1, Math.floor((Date.now() - seenAt) / 60_000)) : 0;
              return (
                <ListRow
                  key={run.id}
                  title={run.agent_name}
                  detail={minutes ? `Last seen ${minutes} min ago${goal ? ` on ${goal.displayId}` : ''}` : what}
                  onClick={() => {
                    setOpen(false);
                    if (goal) onOpen(goal.id);
                    else onProject(projectId);
                  }}
                />
              );
            })}
          </section>
        ))}
      </Popover>
    </>
  );
}

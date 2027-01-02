import { useRef, useState } from 'react';
import { Button, GroupLabel, ListRow, Popover } from 'arc-frontend/react';
import { useGoalsLive } from '../../hooks/useGoalsLive';
import { useNow } from '../../hooks/useNow';
import { agentName, runState, stateWords } from '../../lib/goals/runState';
import { useStopping } from './AgentPanel';
import { AgentShape, returnFocus } from './AgentShape';

interface Props {
  onOpen: (goalId: string) => void;
  onProject: (projectId: string) => void;
}

/** "3 agents" working, in the page header: one line for each agent, on a goal or not, grouped by project. */
export function AgentsButton({ onOpen, onProject }: Props) {
  const { goals, runs, quiet = [], seenAt, projects } = useGoalsLive();
  const isStopping = useStopping();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const listed = [...runs, ...quiet.map((seen) => seen.run)];
  const now = useNow(listed.length > 0);
  const lines = listed.map((run) => {
    const heard = seenAt?.get(run.id) ?? quiet.find((seen) => seen.run === run)?.seenAt ?? Date.parse(run.last_seen_at);
    const at = Math.max(now, heard || 0);
    const state = runState(run, heard, at, isStopping(run));
    return { run, state, words: stateWords(state, run, heard, at) };
  });
  const working = lines.filter((line) => line.state === 'working').length;
  const byProject = new Map<string, typeof lines>();
  for (const line of lines) {
    const id = goals.get(line.run.task_id ?? '')?.projectId ?? line.run.project_id ?? '';
    byProject.set(id, [...(byProject.get(id) ?? []), line]);
  }

  return (
    <>
      <Button ref={trigger} variant="quiet" icon="agents" aria-expanded={open} onClick={() => setOpen((current) => !current)}>
        {working} {working === 1 ? 'agent' : 'agents'}
      </Button>
      <Popover
        open={open}
        label="Agents at work"
        anchor={trigger}
        align="end"
        onClose={() => {
          returnFocus(trigger.current);
          setOpen(false);
        }}
        className="goal-agents-pop"
      >
        {lines.length ? null : <p className="agent-run-meta">No agent is working</p>}
        {[...byProject].map(([projectId, own]) => (
          <section key={projectId}>
            <GroupLabel text={projects.get(projectId)?.name ?? 'Project'} inset="row" />
            {own.map(({ run, state, words }) => {
              const goal = run.task_id ? goals.get(run.task_id) : undefined;
              const loose = state === 'working' ? 'Working without a goal' : 'Without a goal';
              return (
                <ListRow
                  key={run.id}
                  leading={<AgentShape state={state} />}
                  title={agentName(run)}
                  detail={goal ? `${goal.displayId}: ${run.step ?? goal.title}` : loose}
                  meta={words}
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

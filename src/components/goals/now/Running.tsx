import { Button } from 'arc-frontend/react';
import { useGoalsLive } from '../../../hooks/useGoalsLive';
import { useNow } from '../../../hooks/useNow';
import { agentName, isOver, runState, stateWords } from '../../../lib/goals/runState';
import { GoalSteps, TellForm, useRunMessages } from '../AgentPanel';
import { NowPiece, type NowProps } from '../NowPiece';

export function Running({ goal, orgId, save }: NowProps) {
  const { runs, quiet = [], seenAt } = useGoalsLive();
  const { status, isStopping, tell, stop } = useRunMessages(orgId, goal.projectId);
  const listed = [...runs, ...quiet.map((seen) => seen.run)].filter((run) => run.task_id === goal.id);
  const now = useNow(listed.length > 0);
  const heardAt = (id: string, last: string) => seenAt?.get(id) ?? Date.parse(last);
  const stateOf = (r: (typeof listed)[number]) => runState(r, heardAt(r.id, r.last_seen_at), now);
  // A stopped or lost agent takes no message and no Stop.
  const here = listed.filter((r) => !isOver(stateOf(r)));
  // ponytail: the parts and the field belong to the first agent; the list of steps names the others.
  const run = here[0];
  const working = goal.jobs.filter((job) => job.state === 'working');
  const job = working.find((j) => j.runId === run?.id) ?? working[0];
  const found = job ? job.steps.indexOf(run?.step ?? '') : -1;
  const mine = here.filter((r) => r.is_mine);
  const stopping = mine.length > 0 && mine.every(isStopping);

  // A goal brought over in the middle of work arrives stopped: its only notes are the import's.
  const arrivedStopped = goal.notes.length > 0 && goal.notes.every((note) => note.agent === 'import');
  const title = goal.stopped
    ? arrivedStopped
      ? 'Stopped when it moved to Goals'
      : 'Stopped by you'
    : run
      ? [
          `${agentName(run)}: ${job && job.title !== agentName(run) ? job.title : (run.step ?? 'working')}`,
          ...(stateOf(run) === 'quiet' ? [stateWords('quiet', run, heardAt(run.id, run.last_seen_at), now)] : []),
        ].join(' · ')
      : (job?.title ?? 'Next for a free agent');

  return (
    <NowPiece
      eyebrow={goal.stopped ? 'Stopped' : 'Running'}
      title={title}
      actions={
        goal.stopped ? (
          <Button variant="primary" icon="play" onClick={() => void save({ stopped: false })}>
            Let it carry on
          </Button>
        ) : mine.length ? (
          <Button
            className="goal-agent-stop"
            variant="quiet-danger"
            icon="stop"
            aria-disabled={stopping || undefined}
            onClick={() => mine.forEach((r) => void stop(r))}
          >
            {stopping ? 'Stopping' : 'Stop'}
          </Button>
        ) : null
      }
    >
      {goal.stopped ? <p className="goal-soft">A note was left, so any agent can go on.</p> : null}
      {!goal.stopped && job?.steps.length ? (
        <GoalSteps steps={job.steps} at={found >= 0 ? found : (job.stepAt ?? -1)} />
      ) : null}
      {!goal.stopped && run ? (
        run.is_mine ? (
          <TellForm onSend={(text) => tell(run, text)} />
        ) : (
          <p className="goal-soft">Running as {run.owner_name}</p>
        )
      ) : null}
      <p className="agent-run-status" role="status">
        {status}
      </p>
    </NowPiece>
  );
}

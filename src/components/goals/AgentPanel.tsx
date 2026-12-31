import { useEffect, useState, type FormEvent } from 'react';
import { Button, Field, Icon, IconButton } from 'arc-frontend/react';
import { sendAgentRunMessage, type AgentRun } from '../../lib/api/agentRuns';
import { fetchGoal, type GoalCard, type Job } from '../../lib/api/goals';

const TELL_MAX = 500;

/** Runs asked to stop, with what they had received then. It outlives the popover. */
const stopping = new Map<string, string | null>();

export function AgentPanel({ goal, run, orgId }: { goal: GoalCard; run: AgentRun; orgId: string }) {
  const [job, setJob] = useState<Job | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState('');
  const [, render] = useState(0);
  const isStopping = stopping.has(run.id) && stopping.get(run.id) === run.last_delivered_at;

  useEffect(() => {
    let cancelled = false;
    fetchGoal(orgId, goal.projectId, goal.id)
      .then(({ jobs }) => {
        if (cancelled) return;
        // ponytail: a job does not name its run, so parallel agents are told apart by the step text.
        const working = jobs.filter((j) => j.state === 'working');
        setJob(working.find((j) => j.steps.includes(run.step ?? '')) ?? working[0] ?? null);
      })
      .catch((error: unknown) => console.error('Could not load the job of the agent', error));
    return () => {
      cancelled = true;
    };
  }, [orgId, goal, run.step, run.state]);

  const found = job ? job.steps.indexOf(run.step ?? '') : -1;
  const at = found >= 0 ? found : (job?.stepAt ?? -1);

  async function deliver(kind: 'stop' | 'redirect', body?: string): Promise<boolean> {
    setStatus('');
    try {
      await sendAgentRunMessage(orgId, goal.projectId, run.id, kind, body);
      return true;
    } catch (error) {
      console.error('Could not send to the agent', error);
      setStatus(error instanceof Error && error.message ? error.message : 'Could not send. Try again.');
      return false;
    }
  }

  async function tell(event: FormEvent) {
    event.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    if (await deliver('redirect', body)) {
      setText('');
      setStatus('Sent');
    }
    setSending(false);
  }

  async function stop() {
    if (isStopping) return;
    stopping.set(run.id, run.last_delivered_at);
    render((n) => n + 1);
    if (!(await deliver('stop'))) {
      stopping.delete(run.id);
      render((n) => n + 1);
    }
  }

  return (
    <>
      <p className="agent-run-name">{run.agent_name}</p>
      {job ? <p className="agent-run-meta">{job.title}</p> : null}
      {job && job.steps.length ? (
        <ol className="goal-steps">
          {job.steps.map((step, i) => (
            <li
              key={`${i}-${step}`}
              data-state={i < at ? 'done' : i === at ? 'now' : 'next'}
              aria-current={i === at ? 'step' : undefined}
            >
              <Icon name={i < at ? 'check' : i === at ? 'play' : 'clock'} />
              <span>{step}</span>
            </li>
          ))}
        </ol>
      ) : run.step ? (
        <p>{run.step}</p>
      ) : null}
      {run.is_mine ? (
        <>
          <form className="goal-tell" onSubmit={tell} noValidate>
            <Field
              label="Tell it something"
              value={text}
              maxLength={TELL_MAX}
              autoComplete="off"
              onChange={(event) => setText(event.currentTarget.value)}
            />
            <IconButton type="submit" icon="send" label="Send to the agent" variant="secondary" busy={sending} />
          </form>
          <Button
            className="goal-agent-stop"
            size="sm"
            variant="quiet-danger"
            icon="stop"
            aria-disabled={isStopping || undefined}
            onClick={() => void stop()}
          >
            {isStopping ? 'Stopping' : 'Stop'}
          </Button>
        </>
      ) : (
        <p className="agent-run-meta">Running as {run.owner_name}</p>
      )}
      <p className="agent-run-status" role="status">
        {status}
      </p>
    </>
  );
}

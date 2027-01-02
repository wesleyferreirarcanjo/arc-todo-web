import { useEffect, useId, useState, useSyncExternalStore, type FormEvent } from 'react';
import { Button, Field, Icon, IconButton } from 'arc-frontend/react';
import { sendAgentRunMessage, type AgentRun } from '../../lib/api/agentRuns';
import { fetchGoal, type GoalCard, type Job } from '../../lib/api/goals';
import { agentName } from '../../lib/goals/runState';

const TELL_MAX = 500;

/** Runs asked to stop, with what they had received then. It outlives the popover. */
const stopping = new Map<string, string | null>();
const listeners = new Set<() => void>();
let asked = 0;

const changed = () => {
  asked += 1;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** The API says who is stopping, on every open page; a press here counts before it answers. */
export function useStopping() {
  useSyncExternalStore(subscribe, () => asked);
  return (run: AgentRun) => !!run.stopping || (stopping.has(run.id) && stopping.get(run.id) === run.last_delivered_at);
}

/** Stop and Send for the agents of one project, with the words that say how it went. */
export function useRunMessages(orgId: string, projectId: string) {
  const [status, setStatus] = useState('');
  const isStopping = useStopping();

  async function deliver(run: AgentRun, kind: 'stop' | 'redirect', body?: string): Promise<boolean> {
    setStatus('');
    try {
      await sendAgentRunMessage(orgId, projectId, run.id, kind, body);
      return true;
    } catch (error) {
      console.error('Could not send to the agent', error);
      setStatus(error instanceof Error && error.message ? error.message : 'Could not send. Try again.');
      return false;
    }
  }

  async function tell(run: AgentRun, body: string): Promise<boolean> {
    const sent = await deliver(run, 'redirect', body);
    if (sent) setStatus('Sent');
    return sent;
  }

  async function stop(run: AgentRun) {
    if (isStopping(run)) return;
    stopping.set(run.id, run.last_delivered_at);
    changed();
    if (!(await deliver(run, 'stop'))) {
      stopping.delete(run.id);
      changed();
    }
  }

  return { status, isStopping, tell, stop };
}

/** The small parts inside one step of a module, with the one the agent is on marked. */
export function GoalSteps({ steps, at }: { steps: string[]; at: number }) {
  const label = useId();
  return (
    <div className="goal-substeps">
      <p id={label}>Inside this step</p>
      <ol className="goal-steps" aria-labelledby={label}>
        {steps.map((step, i) => (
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
    </div>
  );
}

/** "Tell it something" and Send. The text stays until the API took it. */
export function TellForm({ onSend }: { onSend: (text: string) => Promise<boolean> }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    if (await onSend(body)) setText('');
    setSending(false);
  }

  return (
    <form className="goal-tell" onSubmit={submit} noValidate>
      <Field
        label="Tell it something"
        value={text}
        maxLength={TELL_MAX}
        autoComplete="off"
        onChange={(event) => setText(event.currentTarget.value)}
      />
      <IconButton type="submit" icon="send" label="Send to the agent" variant="secondary" busy={sending} />
    </form>
  );
}

interface PanelProps {
  goal: GoalCard;
  run: AgentRun;
  orgId: string;
  /** It stopped or was lost: nothing can be sent to it. */
  over?: boolean;
}

export function AgentPanel({ goal, run, orgId, over }: PanelProps) {
  const [job, setJob] = useState<Job | null>(null);
  const { status, isStopping, tell, stop } = useRunMessages(orgId, goal.projectId);

  useEffect(() => {
    let cancelled = false;
    fetchGoal(orgId, goal.projectId, goal.id)
      .then(({ jobs }) => {
        if (cancelled) return;
        // ponytail: an API that does not name the run tells parallel agents apart by the text alone.
        const working = jobs.filter((j) => j.state === 'working');
        setJob(
          working.find((j) => j.runId === run.id) ??
            working.find((j) => j.steps.includes(run.step ?? '')) ??
            working[0] ??
            null,
        );
      })
      .catch((error: unknown) => console.error('Could not load the step of the agent', error));
    return () => {
      cancelled = true;
    };
  }, [orgId, goal, run.id, run.step, run.state]);

  const found = job ? job.steps.indexOf(run.step ?? '') : -1;
  const at = found >= 0 ? found : (job?.stepAt ?? -1);

  return (
    <>
      <p className="agent-run-name">{agentName(run)}</p>
      {job && job.title !== agentName(run) ? <p className="agent-run-meta">{job.title}</p> : null}
      {job && job.steps.length ? (
        <GoalSteps steps={job.steps} at={at} />
      ) : run.step ? (
        <p>{run.step}</p>
      ) : null}
      {over ? null : run.is_mine ? (
        <>
          <TellForm onSend={(body) => tell(run, body)} />
          <Button
            className="goal-agent-stop"
            size="sm"
            variant="quiet-danger"
            icon="stop"
            aria-disabled={isStopping(run) || undefined}
            onClick={() => void stop(run)}
          >
            {isStopping(run) ? 'Stopping' : 'Stop'}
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

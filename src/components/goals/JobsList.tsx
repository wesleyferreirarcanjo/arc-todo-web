import { Icon } from 'arc-frontend/react';
import type { AgentRun } from '../../lib/api/agentRuns';
import type { Job } from '../../lib/api/goals';

function detail(job: Job, runs: AgentRun[]): string {
  if (job.state === 'done') return 'Done';
  if (job.state === 'waiting') return 'Waiting';
  const run = runs.find((r) => r.id === job.runId);
  const step = run?.step ?? (job.stepAt === null ? null : job.steps[job.stepAt]);
  if (run) return `${run.agent_name}: ${step ?? 'working'}`;
  return step ?? 'Working';
}

export function JobsList({ jobs, runs, marked }: { jobs: Job[]; runs: AgentRun[]; marked?: string }) {
  if (!jobs.length) return null;
  return (
    <section className="goal-part">
      <h3>Jobs</h3>
      <ul className="goal-rows">
        {jobs.map((job) => (
          <li
            key={job.id}
            data-done={job.state === 'done' || undefined}
            aria-current={job.id === marked || undefined}
            ref={job.id === marked ? (row) => row?.scrollIntoView?.({ block: 'nearest' }) : undefined}
          >
            <Icon name={job.state === 'done' ? 'check' : job.state === 'working' ? 'play' : 'clock'} />
            <span>
              {job.title}
              <small>{[detail(job, runs), job.displayId].filter(Boolean).join(' · ')}</small>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

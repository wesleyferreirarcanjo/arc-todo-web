import { useId, useRef } from 'react';
import { motion } from 'framer-motion';
import { Icon, type IconProps } from 'arc-frontend/react';
import type { AgentRun } from '../../lib/api/agentRuns';
import type { Job } from '../../lib/api/goals';
import { useNow } from '../../hooks/useNow';
import { agentName, runState, stateWords } from '../../lib/goals/runState';
import { useMotionTransition } from '../../lib/motion/useMotionTransition';
import { StepCard } from './OldCard';

const GROUPS: { state: Job['state']; label: string; icon: IconProps['name'] }[] = [
  { state: 'done', label: 'Finished', icon: 'check' },
  { state: 'working', label: 'Working now', icon: 'play' },
  { state: 'waiting', label: 'Next', icon: 'clock' },
];

function detail(job: Job, jobs: Job[], runs: AgentRun[], seenAt: Map<string, number> | undefined, now: number): string | null {
  if (job.state === 'done') return null;
  if (job.state === 'waiting') {
    const titles = (job.waitsFor ?? []).map((number) => jobs.find((other) => other.displayId === number)?.title ?? number);
    if (titles.length) return `Waits for ${titles.join(', ')}`;
    return job.ruleWait ? `Waits: ${job.ruleWait.goal} is changing ${job.ruleWait.rule}` : null;
  }
  const run = runs.find((r) => r.id === job.runId);
  const step = run?.step ?? (job.stepAt === null ? null : job.steps[job.stepAt]);
  if (!run) return step ?? 'Working';
  const heard = seenAt?.get(run.id) ?? Date.parse(run.last_seen_at);
  const at = Math.max(now, heard || 0);
  const state = runState(run, heard, at);
  // The title of the step is its agent's name too: once is enough.
  const name = agentName(run) === job.title ? null : agentName(run);
  const doing = state === 'working' ? (step ?? 'working') : [step, stateWords(state, run, heard, at)].filter(Boolean).join(' · ');
  return name ? `${name}: ${doing}` : doing;
}

export interface JobsListProps {
  jobs: Job[];
  runs: AgentRun[];
  /** When each agent was last heard. */
  seenAt?: Map<string, number>;
  /** How many agents the AI planned for the goal. */
  agents?: number | null;
  marked?: string;
  orgId: string;
  projectId: string;
}

/** The steps of a module: finished, working now and next. */
export function JobsList({ jobs, runs, seenAt, agents, marked, orgId, projectId }: JobsListProps) {
  const id = useId();
  const now = useNow(runs.length > 0);
  /** The opened cards. A step that changes group is drawn anew and stays open. */
  const opened = useRef(new Set(marked ? [marked] : []));
  /** The marked step is brought into view once, or it pulls the person back at every news. */
  const shownMarked = useRef<string>(undefined);
  const { base, travel, reducedMotion } = useMotionTransition();
  if (!jobs.length) return null;
  return (
    <section className="goal-part">
      <h3>Steps</h3>
      {agents ? <p className="goal-soft">{`${agents} ${agents === 1 ? 'agent' : 'agents'} planned`}</p> : null}
      {GROUPS.map((group) => {
        const rows = jobs.filter((job) => job.state === group.state);
        if (!rows.length) return null;
        return (
          <div key={group.state} className="goal-step-group">
            <p id={`${id}-${group.state}`}>{group.label}</p>
            <ul className="goal-rows" aria-labelledby={`${id}-${group.state}`}>
              {rows.map((job) => (
                <motion.li
                  key={job.id}
                  // A step that changes group travels there.
                  layoutId={reducedMotion ? undefined : `${id}-${job.id}`}
                  layout={reducedMotion ? false : 'position'}
                  transition={{ ...base, layout: travel }}
                  data-done={job.state === 'done' || undefined}
                  aria-current={job.id === marked || undefined}
                  ref={
                    job.id === marked
                      ? (row: HTMLLIElement | null) => {
                          if (!row || shownMarked.current === job.id) return;
                          shownMarked.current = job.id;
                          row.scrollIntoView?.({ block: 'nearest' });
                        }
                      : undefined
                  }
                >
                  <Icon name={group.icon} />
                  <div className="goal-step-body">
                    <span>
                      {job.title}
                      <small>{[detail(job, jobs, runs, seenAt, now), job.displayId].filter(Boolean).join(' · ')}</small>
                    </span>
                    {job.card ? (
                      <StepCard
                        at={{ orgId, projectId, taskId: job.id }}
                        card={job.card}
                        defaultOpen={opened.current.has(job.id)}
                        onToggle={(open) => {
                          if (open) opened.current.add(job.id);
                          else opened.current.delete(job.id);
                        }}
                      />
                    ) : null}
                  </div>
                </motion.li>
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}

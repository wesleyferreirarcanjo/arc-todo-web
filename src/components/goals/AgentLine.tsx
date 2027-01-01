import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { Popover, Pressable } from 'arc-frontend/react';
import { useGoalsLive } from '../../hooks/useGoalsLive';
import type { AgentRun } from '../../lib/api/agentRuns';
import type { GoalCard } from '../../lib/api/goals';
import { AgentPanel } from './AgentPanel';

/** Without news for this long the card no longer says that it works. */
export const NO_NEWS_MS = 2 * 60_000;
const TICK_MS = 10_000;
const NAMES: [RegExp, string][] = [[/^claude[- ]code\b/i, 'Claude'], [/^codex\b/i, 'Codex']];

/** Clicks and drags inside the line and its popover must not reach the card. */
const stop = (event: SyntheticEvent) => event.stopPropagation();

const nameOf = (run: AgentRun) => NAMES.reduce((name, [from, to]) => name.replace(from, to), run.agent_name);

/** "just now", "20 s ago": in steps of ten, as often as the line is drawn again. */
function ago(ms: number): string {
  const seconds = Math.floor(ms / TICK_MS) * 10;
  return seconds < 10 ? 'just now' : seconds < 60 ? `${seconds} s ago` : `${Math.floor(seconds / 60)} min ago`;
}

function Line({ goal, run, seenAt, now, orgId }: { goal: GoalCard; run: AgentRun; seenAt: number; now: number; orgId: string }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const silent = Math.max(0, now - seenAt);
  const quiet = silent >= NO_NEWS_MS;
  const name = nameOf(run);
  return (
    <>
      <Pressable ref={trigger} className="goal-agent-line" aria-expanded={open} onClick={() => setOpen((current) => !current)}>
        <i key={seenAt} className="goal-agent-dot" data-quiet={quiet || undefined} aria-hidden="true" />
        <span className="goal-agent-name">{quiet ? `No news from ${name}` : name}</span>
        <span>{quiet ? ` · ${Math.floor(silent / 60_000)} min` : ` is working · ${ago(silent)}`}</span>
      </Pressable>
      <Popover open={open} label={`${name} on ${goal.displayId}`} anchor={trigger} onClose={() => setOpen(false)}
        className="agent-run-pop goal-agent-pop">
        <AgentPanel goal={goal} run={run} orgId={orgId} />
      </Popover>
    </>
  );
}

/** Under the title of a running card: who works on it and when it was last heard, or that nobody does. */
export function AgentLine({ goal }: { goal: GoalCard }) {
  const { runs, quiet = [], seenAt, projects, connected } = useGoalsLive();
  const [now, setNow] = useState(Date.now);
  const orgId = projects.get(goal.projectId)?.organizationId;
  // An agent that only read the goal holds no job of it and does not work on it.
  // A stopped goal keeps the line until the agent has heard the stop.
  const agents = [...runs, ...quiet.map((seen) => seen.run)].filter(
    (run) => run.task_id === goal.id && run.job_id && !(goal.stopped && run.pending === 0),
  );
  const any = agents.length > 0;

  useEffect(() => {
    if (!any) return;
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, [any]);

  if (orgId && any) {
    return (
      <div className="goal-agent-lines" data-guide="agent" onPointerDown={stop} onClick={stop} onKeyDown={stop}>
        {agents.map((run) => {
          const seen = seenAt?.get(run.id) ?? Date.parse(run.last_seen_at);
          // News can be newer than the last tick.
          return <Line key={run.id} goal={goal} run={run} seenAt={seen} now={Math.max(now, seen)} orgId={orgId} />;
        })}
      </div>
    );
  }
  if (goal.stopped) return <p className="goal-card-status"><span>Stopped</span></p>;
  // Without the live list nobody knows who works.
  if (!connected) return null;
  if (goal.reason) return <p className="goal-card-status"><span>{goal.reason}</span></p>;
  const heard = goal.work?.heardAt ? new Date(goal.work.heardAt) : null;
  const today = heard?.toDateString() === new Date(now).toDateString();
  return (
    <div className="goal-agent-gone">
      <p>Nobody is working on this</p>
      {heard ? <p>Last news {heard.toLocaleString(undefined, today ? { timeStyle: 'short' } : { dateStyle: 'medium' })}</p> : null}
    </div>
  );
}

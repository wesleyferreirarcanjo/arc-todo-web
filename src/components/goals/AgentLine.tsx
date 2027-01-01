import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { Popover, Pressable } from 'arc-frontend/react';
import { useGoalsLive } from '../../hooks/useGoalsLive';
import type { AgentRun } from '../../lib/api/agentRuns';
import type { GoalCard } from '../../lib/api/goals';
import { AgentPanel } from './AgentPanel';

/** Without news for this long the card no longer says that it works. */
export const NO_NEWS_MS = 2 * 60_000;
/** Lines a card shows; the other agents are behind "and N more". */
const MOST_LINES = 3;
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

interface LineProps {
  goal: GoalCard;
  run: AgentRun;
  seenAt: number;
  now: number;
  orgId: string;
  open: boolean;
  onToggle: (open: boolean) => void;
}

function Line({ goal, run, seenAt, now, orgId, open, onToggle }: LineProps) {
  const trigger = useRef<HTMLButtonElement>(null);
  const silent = Math.max(0, now - seenAt);
  const quiet = silent >= NO_NEWS_MS;
  const name = nameOf(run);
  return (
    <>
      <Pressable ref={trigger} className="goal-agent-line" aria-expanded={open} onClick={() => onToggle(!open)}>
        <i key={seenAt} className="goal-agent-dot" data-quiet={quiet || undefined} aria-hidden="true" />
        <span className="goal-agent-name">{quiet ? `No news from ${name}` : name}</span>
        <span>{quiet ? ` · ${Math.floor(silent / 60_000)} min` : ` is working · ${ago(silent)}`}</span>
      </Pressable>
      <Popover open={open} label={`${name} on ${goal.displayId}`} anchor={trigger} onClose={() => onToggle(false)}
        className="agent-run-pop goal-agent-pop">
        <AgentPanel goal={goal} run={run} orgId={orgId} />
      </Popover>
    </>
  );
}

/** Under the title of a running card: who works on it and when it was last heard, or that nobody does. */
export function AgentLine({ goal, onOpen }: { goal: GoalCard; onOpen: () => void }) {
  const { runs, quiet = [], seenAt, projects, connected } = useGoalsLive();
  const [now, setNow] = useState(Date.now);
  /** The run whose panel is open. */
  const [openId, setOpenId] = useState<string | null>(null);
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
    const heardAt = (run: AgentRun) => seenAt?.get(run.id) ?? Date.parse(run.last_seen_at);
    let shown = agents;
    if (agents.length > MOST_LINES) {
      // The longest without news first, so that a silent agent is never among the hidden ones.
      const oldest = [...agents].sort((a, b) => heardAt(a) - heardAt(b));
      shown = oldest.slice(0, MOST_LINES);
      // An open panel keeps its line, whatever the others report.
      const opened = oldest.find((run) => run.id === openId);
      if (opened && !shown.includes(opened)) shown[MOST_LINES - 1] = opened;
    }
    const more = agents.length - shown.length;
    return (
      <div className="goal-agent-lines" data-guide="agent" onPointerDown={stop} onClick={stop} onKeyDown={stop}>
        {shown.map((run) => {
          const seen = heardAt(run);
          return (
            <Line
              key={run.id}
              goal={goal}
              run={run}
              seenAt={seen}
              // News can be newer than the last tick.
              now={Math.max(now, seen)}
              orgId={orgId}
              open={run.id === openId}
              onToggle={(open) => setOpenId(open ? run.id : null)}
            />
          );
        })}
        {more ? (
          <Pressable className="goal-agent-line" aria-label={`and ${more} more agents on ${goal.displayId}`} onClick={onOpen}>
            and {more} more
          </Pressable>
        ) : null}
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

import { useRef, useState, type SyntheticEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { IconButton, ListRow, Popover, Pressable } from 'arc-frontend/react';
import { useGoalsLive } from '../../hooks/useGoalsLive';
import { useNow } from '../../hooks/useNow';
import type { AgentRun } from '../../lib/api/agentRuns';
import type { GoalCard } from '../../lib/api/goals';
import { agentName, isOver, runState, stateWords, type RunState } from '../../lib/goals/runState';
import { useMotionTransition } from '../../lib/motion/useMotionTransition';
import { AgentPanel, useStopping } from './AgentPanel';
import { AgentShape, returnFocus } from './AgentShape';

/** Lines for agents that are not working; the others are behind "N more". */
const MOST_LINES = 3;

/** Clicks and drags inside the line and its popover must not reach the card. */
const stop = (event: SyntheticEvent) => event.stopPropagation();

interface Agent {
  run: AgentRun;
  seenAt: number;
  state: RunState;
  words: string;
}

/** All agents of the goal, and behind each one its panel. */
function Agents({ goal, agents, orgId }: { goal: GoalCard; agents: Agent[]; orgId: string }) {
  const [openId, setOpenId] = useState<string | null>(null);
  /** The row the person came back from, which takes the focus again. */
  const [from, setFrom] = useState<string | null>(null);
  const open = agents.find((agent) => agent.run.id === openId);
  if (open) {
    return (
      <>
        <div className="goal-agent-back">
          <IconButton autoFocus icon="chevron-left" label="Back to all agents" variant="quiet"
            onClick={() => { setFrom(open.run.id); setOpenId(null); }} />
          <AgentShape state={open.state} />
          <span>{open.words}</span>
        </div>
        <AgentPanel goal={goal} run={open.run} orgId={orgId} over={isOver(open.state)} />
      </>
    );
  }
  return (
    <ul className="goal-agent-list">
      {agents.map(({ run, state, words }) => (
        <li key={run.id}>
          <ListRow
            autoFocus={run.id === from}
            leading={<AgentShape state={state} />}
            title={agentName(run)}
            detail={run.step ?? undefined}
            meta={words}
            onClick={() => setOpenId(run.id)}
          />
        </li>
      ))}
    </ul>
  );
}

/** Under the title of a running card: how many agents work on it and which do not, or that nobody does. */
export function AgentLine({ goal }: { goal: GoalCard }) {
  const { runs, quiet = [], seenAt, projects, connected } = useGoalsLive();
  const isStopping = useStopping();
  const { fast, reducedMotion } = useMotionTransition();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const orgId = projects.get(goal.projectId)?.organizationId;
  // An agent that only read the goal holds no job of it and does not work on it.
  const listed = [...runs, ...quiet.map((seen) => seen.run)].filter((run) => run.task_id === goal.id && run.job_id);
  // A Stop is heard by one agent at a time: a stopped goal keeps the line while any other one goes on.
  const going = (run: AgentRun) => !(run.stopped ?? run.pending === 0) && !run.end_kind;
  const any = goal.stopped ? listed.some(going) : listed.length > 0;
  const now = useNow(any);

  if (orgId && any) {
    const agents: Agent[] = listed.map((run) => {
      const heard = seenAt?.get(run.id) ?? Date.parse(run.last_seen_at);
      // News can be newer than the last tick.
      const at = Math.max(now, heard || 0);
      const state = runState(run, heard, at, isStopping(run));
      return { run, seenAt: heard, state, words: stateWords(state, run, heard, at) };
    });
    const line = ({ run, state, words }: Agent) => ({ key: run.id, state, name: agentName(run), rest: words });
    let lines: { key: string; state?: RunState; name: string; rest?: string }[];
    if (agents.length === 1) lines = [line(agents[0])];
    else {
      const working = agents.filter((agent) => agent.state === 'working').length;
      // The longest without news first.
      const others = agents.filter((agent) => agent.state !== 'working').sort((a, b) => a.seenAt - b.seenAt);
      lines = [
        {
          key: 'count',
          state: working ? 'working' : undefined,
          name: `${working} working${goal.jobs.done ? ` · ${goal.jobs.done} finished` : ''}`,
        },
        ...others.slice(0, MOST_LINES).map(line),
        ...(others.length > MOST_LINES ? [{ key: 'more', name: `${others.length - MOST_LINES} more` }] : []),
      ];
    }
    const fade = reducedMotion ? {} : { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: fast };
    return (
      <div className="goal-agent-lines" data-guide="agent" onPointerDown={stop} onClick={stop} onKeyDown={stop}>
        <Pressable
          ref={trigger}
          className="goal-agent-line"
          aria-expanded={open}
          aria-label={`Agents on ${goal.displayId}: ${lines.map((l) => [l.name, l.rest].filter(Boolean).join(' · ')).join(', ')}`}
          onClick={() => setOpen(!open)}
        >
          <AnimatePresence initial={false}>
            {lines.map((l) => (
              <motion.span key={l.key} className="goal-agent-row" {...fade}>
                {l.state ? <AgentShape state={l.state} /> : <i className="goal-agent-shape" aria-hidden="true" />}
                <span className="goal-agent-text">
                  <span className="goal-agent-name">{l.name}</span>
                  {l.rest ? <span className="goal-agent-state"><span> · </span>{l.rest}</span> : null}
                </span>
              </motion.span>
            ))}
          </AnimatePresence>
        </Pressable>
        <Popover open={open} label={`Agents on ${goal.displayId}`} anchor={trigger}
          onClose={() => { returnFocus(trigger.current); setOpen(false); }}
          className="agent-run-pop goal-agent-pop">
          <Agents goal={goal} agents={agents} orgId={orgId} />
        </Popover>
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

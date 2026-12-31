import { useRef, useState, type SyntheticEvent } from 'react';
import { motion } from 'framer-motion';
import { Popover, Pressable } from 'arc-frontend/react';
import { useGoalsLive } from '../../hooks/useGoalsLive';
import type { AgentRun } from '../../lib/api/agentRuns';
import type { GoalCard } from '../../lib/api/goals';
import { useMotionTransition } from '../../lib/motion/useMotionTransition';
import { AgentPanel } from './AgentPanel';

/** Clicks and drags inside the chip and its popover must not reach the card. */
const stop = (event: SyntheticEvent) => event.stopPropagation();

/** The agents to show on a card: none once it is not running or needs the person. */
function agentsOn(goal: GoalCard, runs: AgentRun[]): AgentRun[] {
  if (goal.stage !== 'running' || goal.need) return [];
  // A stopped goal keeps the chip until the agent has heard the stop.
  return runs.filter((run) => run.task_id === goal.id && !(goal.stopped && run.pending === 0));
}

function Chip({ goal, run, orgId }: { goal: GoalCard; run: AgentRun; orgId: string }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Pressable
        ref={trigger}
        className="badge agent-run-trigger goal-agent-chip"
        aria-expanded={open}
        aria-label={`${run.agent_name} is working on ${goal.displayId}`}
        onClick={() => setOpen((current) => !current)}
      >
        {run.agent_name}
      </Pressable>
      <Popover
        open={open}
        label={`${run.agent_name} is working`}
        anchor={trigger}
        onClose={() => setOpen(false)}
        className="agent-run-pop goal-agent-pop"
      >
        <AgentPanel goal={goal} run={run} orgId={orgId} />
      </Popover>
    </>
  );
}

/** Top right of a running card: the agent's name, which opens its panel. */
export function AgentChip({ goal }: { goal: GoalCard }) {
  const { runs, projects } = useGoalsLive();
  const orgId = projects.get(goal.projectId)?.organizationId;
  const agents = agentsOn(goal, runs);
  if (!orgId || !agents.length) return null;
  return (
    <span className="agent-run goal-agents" data-guide="agent" onPointerDown={stop} onClick={stop} onKeyDown={stop}>
      {agents.map((run) => (
        <Chip key={run.id} goal={goal} run={run} orgId={orgId} />
      ))}
    </span>
  );
}

/** The line under the title. Its height is fixed, so a new step never moves the card. */
export function AgentStep({ goal }: { goal: GoalCard }) {
  const { runs } = useGoalsLive();
  const { fast, reducedMotion } = useMotionTransition();
  const step = agentsOn(goal, runs).find((run) => run.step)?.step;
  if (!step) return null;
  return (
    <p className="goal-agent-step">
      <motion.span key={step} initial={reducedMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={fast}>
        {step}
      </motion.span>
    </p>
  );
}
